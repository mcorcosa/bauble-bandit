import { expect, test, vi } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { selectCampaignHint } from '../src/application/CampaignHint';
import { FROZEN_BUBBLE_MS } from '../src/application/BlockedLinePlayback';
import { attemptCampaignShift, createCampaignAttempt, isLineLocked, shiftBoard, SIZE, type Shift } from '../src/domain';
import { CAMPAIGN_LENGTH_REVISION, LEGACY_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import { campaignHintAlpha, projectTiles } from '../src/presentation/playProjection';

test('locks to the touched axis, owns one pointer, and releases a one-cell wrap', () => {
  const submit = vi.fn();
  const state = createCampaignAttempt(1);
  const playback = new CampaignPlayback(state, () => true, submit);
  expect(playback.frame.hint).toBeUndefined();
  playback.update(3000);
  expect(playback.frame.hint?.shift).toEqual({ axis: 'row', index: 2, offset: 1 });
  expect(playback.begin(1, 4.5, 2.5)).toBe(true);
  expect(playback.begin(2, 4.5, 2.5)).toBe(false);
  playback.move(2, 5.5, 2.5);
  expect(playback.frame.preview).toBeUndefined();
  playback.move(1, 5.5, 2.5);
  expect(playback.frame.hint).toBeUndefined();
  expect(playback.frame.preview?.offset).toBe(1);
  const wrapped = projectTiles(playback.frame).filter(tile => tile.id === state.board.cells[17]);
  expect(wrapped.map(tile => tile.x)).toEqual([0, -6]);
  playback.end(1);
  expect(submit).toHaveBeenCalledExactlyOnceWith({ axis: 'row', index: 2, offset: 1 });
  expect(playback.state).toBe(state);
});

test.each([[1, 3000], [15, 3000], [16, 5000], [200, 5000]] as const)(
  'Level %i shows a board-only hint after exactly %i ms of actionable time', (level, wait) => {
    const state = createCampaignAttempt(level);
    const submit = vi.fn();
    const playback = new CampaignPlayback(state, () => true, submit);
    const settled = projectTiles(playback.frame);
    playback.update(wait - 1);
    expect(playback.frame.hint).toBeUndefined();
    playback.update(1);
    expect(playback.frame.hint).toMatchObject({ boardOnly: true, elapsed: 0 });
    playback.update(330);
    expect(projectTiles(playback.frame, true)).toEqual(settled);
    expect(playback.frame.preview).toBeUndefined();
    expect(playback.state).toBe(state);
    expect(submit).not.toHaveBeenCalled();
  },
);

test.each([
  { axis: 'row', index: 2, offset: 2 },
  { axis: 'column', index: 2, offset: -3 },
] as const)('campaign hint ripples along the signed $axis, then settles and repeats', shift => {
  const state = createCampaignAttempt(1);
  const frame = new CampaignPlayback(state, () => true, vi.fn()).frame;
  const row = shift.axis === 'row';
  const cell = (lane: number, along: number) => row ? lane * SIZE + along : along * SIZE + lane;
  const along = shift.offset > 0 ? 1 : 4;
  const source = cell(shift.index, along);
  const destination = cell(shift.index, along + shift.offset);
  const neighbour = cell(shift.index, along + Math.sign(shift.offset));
  const still = projectTiles(frame);
  const sample = (elapsed: number, reduced = false) => projectTiles({ ...frame, hint: {
    shift, source, destination, piece: state.board.cells[source]!, elapsed, boardOnly: true,
  } }, reduced);
  const displacement = (tiles: ReturnType<typeof sample>, index: number) => row
    ? tiles[index].x - still[index].x : tiles[index].y - still[index].y;

  const first = sample(185), second = sample(1105);
  expect(displacement(first, source) * Math.sign(shift.offset)).toBeGreaterThan(.09);
  expect(Math.abs(displacement(first, neighbour))).toBeLessThan(Math.abs(displacement(first, source)));
  expect(Math.abs(displacement(sample(220), neighbour))).toBeGreaterThan(Math.abs(displacement(first, neighbour)));
  expect(displacement(second, source) * Math.sign(shift.offset)).toBeGreaterThan(.05);
  expect(Math.abs(displacement(second, source))).toBeLessThan(Math.abs(displacement(first, source)));
  expect(first[source].scale).toBeGreaterThan(first[neighbour].scale);
  expect(first[cell(3, along)]).toEqual(still[cell(3, along)]);
  expect(first.map(tile => tile.id)).toEqual(still.map(tile => tile.id));
  expect(sample(0)).toEqual(still);
  expect(sample(185, true)).toEqual(still);
  expect(sample(2000)).toEqual(still);
  expect(sample(2705)).toEqual(first);
});

test('the campaign arrow and destination fade with the two repeated beats', () => {
  const idle = campaignHintAlpha(0);
  expect(idle).toBeGreaterThan(0);
  expect(campaignHintAlpha(310)).toBeGreaterThan(campaignHintAlpha(1230));
  expect(campaignHintAlpha(1230)).toBeGreaterThan(idle);
  expect(campaignHintAlpha(1800)).toBe(idle);
  expect(campaignHintAlpha(2830)).toBe(campaignHintAlpha(310));
});

test('no-match rollbacks and taps preserve time, while a committed match restarts it after settling', () => {
  const state = createCampaignAttempt(1);
  const playback = new CampaignPlayback(state, () => true, () => {});
  const noMatch = { axis: 'row', index: 0, offset: 1 } as const;
  expect(attemptCampaignShift(state, noMatch)).toMatchObject({ accepted: false, reason: 'no-match' });
  playback.update(2900);
  for (let pointer = 1; pointer <= 2; pointer++) {
    expect(playback.begin(pointer, .5, .5)).toBe(true);
    playback.update(3000);
    playback.move(pointer, 1.5, .5);
    playback.end(pointer);
    playback.update(3000);
    expect(playback.frame.hint).toBeUndefined();
    playback.reject(noMatch, 'no-match');
    playback.update(199);
    expect(playback.frame.hint).toBeUndefined();
    playback.update(1);
  }
  expect(playback.begin(3, .5, .5)).toBe(true);
  playback.end(3);
  playback.update(99);
  expect(playback.frame.hint).toBeUndefined();
  playback.update(1);
  const shift = playback.frame.hint!.shift;
  const move = attemptCampaignShift(state, shift);
  if (!move.accepted) throw new Error('Rejected campaign hint');
  playback.replay(move, shift);
  expect(playback.frame.hint).toBeUndefined();
  while (playback.replaying) {
    playback.update(1);
    expect(playback.frame.hint).toBeUndefined();
  }
  expect(playback.hintElapsed).toBe(0);
  expect(playback.state).toBe(move.state);
  playback.update(2999);
  expect(playback.frame.hint).toBeUndefined();
  playback.update(1);
  expect(playback.frame.hint).toBeDefined();
});

test('the frozen reaction and availability gates hide the hint and pause actionable time', () => {
  let canInput = true;
  const state = createCampaignAttempt(21);
  const playback = new CampaignPlayback(state, () => canInput, () => {});
  const frozen = state.board.cells.findIndex(id => id && state.board.pieces[id].locked);
  const shift = { axis: 'row', index: Math.floor(frozen / SIZE), offset: 1 } as const;
  playback.update(4950);
  playback.reject(shift, 'locked');
  playback.update(FROZEN_BUBBLE_MS - 1);
  expect(playback.frame.hint).toBeUndefined();
  playback.update(1);
  canInput = false;
  playback.update(5000);
  expect(playback.frame.hint).toBeUndefined();
  canInput = true;
  playback.update(49);
  expect(playback.frame.hint).toBeUndefined();
  playback.update(1);
  expect(playback.frame.hint?.shift).toBeDefined();
  expect(isLineLocked(state.board, playback.frame.hint!.shift)).toBe(false);
  canInput = false;
  expect(playback.frame.hint).toBeUndefined();
  canInput = true;
  expect(playback.frame.hint?.elapsed).toBe(0);
});

test('objective intro and booster arrival each suspend hint time without disabling board input', () => {
  const playback = new CampaignPlayback(createCampaignAttempt(1), () => true, () => {});
  playback.setHintSuspended('objective-intro', true);
  playback.update(3000);
  expect(playback.frame.hint).toBeUndefined();
  expect(playback.hintElapsed).toBe(0);
  expect(playback.begin(1, .5, .5)).toBe(true);
  playback.cancel(1);
  playback.setHintSuspended('booster-arrival', true);
  playback.setHintSuspended('objective-intro', false);
  playback.update(3000);
  expect(playback.hintElapsed).toBe(0);
  playback.setHintSuspended('booster-arrival', false);
  playback.update(3000);
  expect(playback.frame.hint).toBeDefined();
});

test('campaign hints use deterministic legal row and column shifts with direct shortest paths', () => {
  const shifts: Shift[] = [];
  for (const level of [1, 2, 6, 8, 15, 16, 21, 24, 35, 40, 45, 49, 104, 170] as const) {
    const state = createCampaignAttempt(level);
    const hint = selectCampaignHint(state)!;
    expect(selectCampaignHint(structuredClone(state))).toEqual(hint);
    const { shift, piece, source, destination } = hint;
    shifts.push(shift);
    expect(Math.abs(shift.offset)).toBeLessThanOrEqual(SIZE / 2);
    expect(Math.abs(shift.offset)).toBeGreaterThan(0);
    expect(state.board.cells[source]).toBe(piece);
    expect(shiftBoard(state.board, shift).cells[destination]).toBe(piece);
    expect(destination).toBe(source + shift.offset * (shift.axis === 'row' ? 1 : SIZE));
    expect(source).toBeGreaterThanOrEqual(0);
    expect(destination).toBeLessThan(SIZE * SIZE);
    expect(isLineLocked(state.board, shift)).toBe(false);
    expect(attemptCampaignShift(state, shift).accepted).toBe(true);
  }
  expect(shifts.some(shift => shift.axis === 'row')).toBe(true);
  expect(shifts.some(shift => shift.axis === 'column')).toBe(true);
  expect(shifts.some(shift => shift.offset < -1)).toBe(true);
});

test('the reported Level 2 hint starts on the blue bauble that makes the column match', () => {
  const first = attemptCampaignShift(createCampaignAttempt(2, CAMPAIGN_LENGTH_REVISION), { axis: 'column', index: 2, offset: 1 });
  if (!first.accepted) throw new Error('Invalid Level 2 setup');
  const { state } = first;
  expect(Array.from({ length: 6 }, (_, row) => state.board.cells.slice(row * 6, row * 6 + 6)
    .map(id => state.board.pieces[id!].color[0].toUpperCase()).join('')))
    .toEqual(['RGGPPO', 'BRYORR', 'YORYPB', 'OGGRGB', 'GPOBPG', 'BPRRGO']);
  const hint = selectCampaignHint(state)!;
  expect(hint).toEqual({ shift: { axis: 'row', index: 4, offset: 2 }, source: 27, destination: 29, piece: 'p27' });
  const result = attemptCampaignShift(state, hint.shift);
  expect(result.events.find(event => event.type === 'clear')?.removed).toContainEqual(state.board.pieces[hint.piece]);
  expect(result).toMatchObject({ accepted: true, state: { goals: [{ color: 'blue', collected: 9 }] } });
});

function bellBoard(axis: Shift['axis'], replacements: Readonly<Record<number, string>> = {}, bells = [20, 31]) {
  const opening = createCampaignAttempt(40);
  const colors = { P: 'purple', R: 'red', C: 'cyan', G: 'green', K: 'pink', B: 'blue', O: 'orange', Y: 'yellow' } as const;
  const rows = ['PRCGGP', 'RCRKBO', 'KYOYKY', 'BOGCPC', 'PYCORC', 'YGRYBO'];
  const cell = (index: number) => axis === 'column' ? index : index % SIZE * SIZE + Math.floor(index / SIZE);
  const pieces = Object.fromEntries(opening.board.cells.map((id, index) => {
    const original = cell(index);
    return [id!, { ...opening.board.pieces[id!], color: replacements[original] ?? colors[rows[Math.floor(original / SIZE)][original % SIZE] as keyof typeof colors],
      ...(bells.includes(original) ? { booster: 'bomb' as const } : {}) }];
  }));
  return { ...opening, board: { ...opening.board, pieces }, goals: [{ kind: 'points' as const, target: 100000, collected: 0 }] };
}

test.each(['column', 'row'] as const)('the reported Bell hint starts on the firing Bell for a %s half-shift', axis => {
  const state = bellBoard(axis);
  const cell = (index: number) => axis === 'column' ? index : index % SIZE * SIZE + Math.floor(index / SIZE);
  const piece = state.board.cells[cell(20)]!;
  const source = cell(20), destination = cell(2);
  const shift = { axis, index: 2, offset: -3 };
  const opposite = { ...shift, offset: 3 };
  const turn = attemptCampaignShift(state, shift);
  const firstClear = turn.events.find(event => event.type === 'clear')!;
  expect(attemptCampaignShift(state, opposite).state).toEqual(turn.state);
  expect(firstClear.score?.groups[0].ids).toContain(piece);
  expect(firstClear.boosterBlasts).toMatchObject([{ kind: 'bomb', origin: { row: Math.floor(destination / SIZE), column: destination % SIZE } }]);
  const collateral = state.board.cells[cell(26)];
  expect(firstClear.removed.map(item => item.id)).toContain(collateral);
  expect(firstClear.score?.groups.flatMap(group => group.ids)).not.toContain(collateral);
  expect(selectCampaignHint(state)).toEqual({ shift, source, destination, piece });
});

test('a points hint uses the opposite half-shift to start on an ordinary direct match', () => {
  const state = bellBoard('column', { 6: 'yellow' }, []);
  const shift = { axis: 'column', index: 2, offset: -3 } as const;
  const firstClear = attemptCampaignShift(state, shift).events.find(event => event.type === 'clear')!;
  expect(firstClear.boosterBlasts).toBeUndefined();
  expect(firstClear.score?.groups[0].ids).toEqual(['p20', 'p3', 'p4']);
  expect(selectCampaignHint(state)).toEqual({ shift, source: 20, destination: 2, piece: 'p20' });
});

test('a directly matched unfinished color anchors the hint before an unrelated firing Bell', () => {
  const opening = bellBoard('column', { 2: 'orange', 9: 'cyan', 10: 'cyan' });
  const state = { ...opening, goals: [{ color: 'cyan' as const, target: 4, collected: 0 }, { color: 'red' as const, target: 99, collected: 0 }] };
  const shift = { axis: 'column', index: 2, offset: -3 } as const;
  const turn = attemptCampaignShift(state, shift);
  const firstClear = turn.events.find(event => event.type === 'clear')!;
  expect(firstClear.boosterBlasts).toMatchObject([{ kind: 'bomb', origin: { row: 0, column: 2 } }]);
  expect(firstClear.score?.groups[1].ids).toContain('p26');
  expect(turn.state.goals.map(goal => goal.collected)).toEqual([4, 1]);
  expect(selectCampaignHint(state)).toEqual({ shift, source: 26, destination: 8, piece: 'p26' });
});

test('a wrap-equivalent hint keeps the objective bauble and both ends of the swipe on the board', () => {
  const first = attemptCampaignShift(createCampaignAttempt(1, CAMPAIGN_LENGTH_REVISION), { axis: 'row', index: 2, offset: 1 });
  if (!first.accepted) throw new Error('Invalid Level 1 setup');
  const { state } = first;
  const hint = selectCampaignHint(state)!;
  expect(hint).toEqual({ shift: { axis: 'row', index: 0, offset: 4 }, source: 0, destination: 4, piece: 'p0' });
  const equivalent = { ...hint.shift, offset: -2 };
  expect(shiftBoard(state.board, hint.shift)).toEqual(shiftBoard(state.board, equivalent));
  const result = attemptCampaignShift(state, hint.shift);
  expect(result.events.find(event => event.type === 'clear')?.removed).toContainEqual(state.board.pieces[hint.piece]);
  expect(result.state.outcome.status).toBe('won');
});

test('a star goal anchors the hint on the marked bauble cleared by the shift', () => {
  const first = attemptCampaignShift(createCampaignAttempt(35), { axis: 'column', index: 1, offset: 1 });
  if (!first.accepted) throw new Error('Invalid Level 35 setup');
  const { state } = first;
  const hint = selectCampaignHint(state)!;
  const piece = state.board.pieces[hint.piece];
  expect(piece.starred).toBe(true);
  const result = attemptCampaignShift(state, hint.shift);
  expect(result.events.find(event => event.type === 'clear')?.removed).toContainEqual(piece);
  expect(result.state.goals[0].collected).toBeGreaterThan(state.goals[0].collected);
});

test.each([15, 24, 35, 40, 45] as const)('Level %i hint advances an unfinished objective when possible', level => {
  const state = createCampaignAttempt(level);
  const hint = selectCampaignHint(state)!;
  const move = attemptCampaignShift(state, hint.shift);
  expect(move.accepted).toBe(true);
  expect(move.state.goals.some((goal, index) => goal.collected > state.goals[index].collected)).toBe(true);
});

test('a goal-helping alternative beats an authored no-progress swipe, with a legal fallback for an absent color', () => {
  const opening = createCampaignAttempt(1);
  const blue = { ...opening, goals: [{ color: 'blue' as const, target: 20, collected: 0 }] };
  const cue = attemptCampaignShift(blue, { axis: 'row', index: 2, offset: 1 });
  expect(cue).toMatchObject({ accepted: true, state: { goals: [{ collected: 0 }] } });
  const helpful = attemptCampaignShift(blue, selectCampaignHint(blue)!.shift);
  expect(helpful.accepted).toBe(true);
  expect(helpful.state.goals[0].collected).toBeGreaterThan(0);

  const gray = { ...opening, goals: [{ color: 'gray' as const, target: 20, collected: 0 }] };
  const fallback = attemptCampaignShift(gray, selectCampaignHint(gray)!.shift);
  expect(fallback).toMatchObject({ accepted: true, state: { goals: [{ collected: 0 }] } });
});

test('a hint avoids a known dead refill while a playable outcome exists', () => {
  const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
  const colors = { R: 'red', O: 'orange', Y: 'yellow', G: 'green', B: 'blue', P: 'purple' } as const;
  const layout = 'ORRGBPYYGBPRGGBPROBBPROYPPROYGRROYGB';
  const pieces = Object.fromEntries(opening.board.cells.map((id, index) => [id!, {
    ...opening.board.pieces[id!], color: colors[layout[index] as keyof typeof colors],
  }]));
  const state = { ...opening, board: { ...opening.board, pieces }, rng: 12, goals: [{ color: 'red' as const, target: 20, collected: 0 }] };
  const dead = attemptCampaignShift(state, { axis: 'column', index: 0, offset: 1 });
  expect(dead).toMatchObject({ accepted: true, state: { goals: [{ collected: 3 }], outcome: { status: 'retry', reason: 'no-legal-shifts' } } });
  const hint = attemptCampaignShift(state, selectCampaignHint(state)!.shift);
  expect(hint).toMatchObject({ accepted: true, state: { outcome: { status: 'playing' } } });
});

test('replays the confirmed diffs and exposes goals and outcome only on the settled final board', () => {
  const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
  const shift: Shift = { axis: 'row', index: 2, offset: 1 };
  const turn = attemptCampaignShift(opening, shift);
  if (!turn.accepted) throw new Error('Invalid authored move');
  const playback = new CampaignPlayback(opening, () => true, () => {});
  const clear = vi.fn();
  playback.observePlayback({ advance: () => {}, clear });
  playback.replay(turn, shift);
  playback.update(129);
  expect(playback.frame.preview?.shift).toEqual(shift);
  expect(playback.begin(2, .5, .5)).toBe(false);
  playback.update(1);
  expect(clear).toHaveBeenCalledTimes(turn.cascades);
  expect(playback.frame.transition?.event.type).toBe('clear');
  expect(playback.state).toBe(opening);
  playback.update(5000);
  expect(playback.frame.board).toEqual(turn.state.board);
  expect(playback.state.goals[0].collected).toBe(3);
  expect(playback.state.movesRemaining).toBe(3);
  expect(playback.state.outcome.status).toBe('won');
  expect(playback.replaying).toBe(false);
});

test('a presented campaign swipe eases into the same committed clear without extending the replay', () => {
  const state = createCampaignAttempt(1);
  const shift = { axis: 'row', index: 2, offset: 1 } as const;
  const move = attemptCampaignShift(state, shift);
  if (!move.accepted) throw new Error('Invalid authored move');
  const playback = new CampaignPlayback(state, () => true, () => {});
  const clear = vi.fn();
  playback.observePresentation({ start: () => {}, advance: () => {}, waitingForWin: false, clear });
  playback.replay(move, shift);
  playback.update(32.5);
  expect(playback.frame.preview?.offset).toBe(.15625);
  playback.update(97.5);
  expect(playback.frame.transition?.event.type).toBe('clear');
  expect(clear).toHaveBeenCalledOnce();
});

test('a rejected drag returns to the same identity and reduced motion removes its rollback animation', () => {
  const state = createCampaignAttempt(2);
  const shift: Shift = { axis: 'column', index: 2, offset: -1 };
  const motion = new CampaignPlayback(state, () => true, () => {});
  expect(motion.begin(1, 2.5, 2.5)).toBe(true);
  motion.move(1, 2.5, 1.5);
  motion.end(1);
  motion.reject(shift, 'no-match');
  expect(motion.replaying).toBe(true);
  motion.update(100);
  expect(motion.frame.preview?.offset).toBe(-.5);
  motion.update(100);
  expect(motion.frame.board).toBe(state.board);

  const reduced = new CampaignPlayback(state, () => true, () => {}, true);
  expect(reduced.begin(1, 2.5, 2.5)).toBe(true);
  reduced.move(1, 2.5, 1.5);
  reduced.end(1);
  reduced.reject(shift, 'no-match');
  expect(reduced.replaying).toBe(false);
  expect(reduced.frame.board).toBe(state.board);
});

test('reduced motion holds the pending swipe and starts the committed clear on the shifted board', () => {
  const state = createCampaignAttempt(1);
  const shift = { axis: 'row', index: 2, offset: 1 } as const;
  const turn = attemptCampaignShift(state, shift);
  if (!turn.accepted) throw new Error('Invalid authored move');
  const reduced = new CampaignPlayback(state, () => true, () => {}, true);
  const clear = vi.fn();
  reduced.observePlayback({ advance: () => {}, clear });
  expect(reduced.begin(1, .2, 2.2)).toBe(true);
  reduced.move(1, 1.15, 2.2);
  reduced.end(1);
  expect(reduced.frame.preview?.offset).toBeCloseTo(.95);
  expect(clear).not.toHaveBeenCalled();
  reduced.replay(turn, shift);
  expect(reduced.frame.preview).toBeUndefined();
  expect(reduced.frame.transition?.event.type).toBe('clear');
  expect(reduced.frame.board.cells[12]).toBe(state.board.cells[17]);
  expect(clear).toHaveBeenCalledOnce();
  expect(reduced.state).toBe(state);
});

test('a frozen swipe uses resistance feedback without holding or translating the frozen tile', () => {
  const state = createCampaignAttempt(21);
  const lock = state.board.cells.findIndex(id => id && state.board.pieces[id].locked);
  const lane = Math.floor(lock / 6);
  const shift = { axis: 'row', index: lane, offset: 1 } as const;
  const submit = vi.fn();
  const playback = new CampaignPlayback(state, () => true, submit);
  expect(playback.begin(1, .2, lane + .2)).toBe(true);
  playback.move(1, 1.15, lane + .2);
  expect(playback.frame.preview).toBeUndefined();
  playback.end(1);
  expect(submit).toHaveBeenCalledExactlyOnceWith(shift);
  expect(playback.frame.preview).toBeUndefined();
  playback.reject(shift, 'locked');
  playback.update(80);
  expect(playback.frame.blocked?.direction).toBe(1);
  const projected = projectTiles(playback.frame);
  expect(projected.find(tile => tile.id === state.board.cells[lock])?.x).toBe(lock % 6);
  const movable = lane * 6 + (lock + 1) % 6;
  expect(projected.find(tile => tile.id === state.board.cells[movable])?.x).toBeGreaterThan(movable % 6);
});
