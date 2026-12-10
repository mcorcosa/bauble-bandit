import { expect, test } from 'vitest';
import { applyEvent } from '../../src/application/PlaySession';
import {
  attemptCampaignShift, attemptCampaignTurn, createCampaignAttempt, createCampaignOpeningAttempt, findMatchGroups, findMatches, isLineLocked,
  legalMoves, retryCampaignAttempt, shiftBoard, SIZE, type CampaignAttempt, type CampaignColor, type Shift,
} from '../../src/domain';
import { BLAST_POINTS } from '../../src/domain/boosters';
import { campaignDefinition, campaignOpeningCue, currentCampaignRevision } from '../../src/domain/campaignDifficulty';
import replays from './campaign-winning-replays.json';

function play(state: CampaignAttempt, shift: Shift) {
  const result = attemptCampaignShift(state, shift);
  if (!result.accepted) throw new Error(`L${state.level} rejected fixture move: ${result.reason}`);
  const clears = result.events.filter(event => event.type === 'clear');
  return { ...result, clears };
}

test('a targeted blast chains an earned booster, clears ice and stars, and can win with one remaining swipe', () => {
  const opening = createCampaignAttempt(8);
  const { cells, pieces } = opening.board;
  const neighbor = cells[15]!, frozen = cells[3]!;
  const board = { ...opening.board, pieces: { ...pieces,
    [neighbor]: { ...pieces[neighbor], booster: 'crossburst' as const },
    [frozen]: { ...pieces[frozen], locked: true, starred: true },
  } };
  const state: CampaignAttempt = { ...opening, board, movesRemaining: 1, goals: [
    { kind: 'stars', target: 1, collected: 0 }, { kind: 'points', target: 1, collected: 0 },
  ] };
  for (const index of [-1, 36, 3, 15, 2.5]) {
    expect(attemptCampaignTurn(state, { booster: 'bomb', index })).toMatchObject({ accepted: false, state, events: [] });
  }
  const fire = attemptCampaignTurn(state, { booster: 'bomb', index: 14 });
  expect(fire.accepted).toBe(true);
  if (!fire.accepted) throw new Error('Expected a valid target');
  const wave = fire.events[0];
  expect(wave.boosterBlasts?.map(({ kind, origin }) => ({ kind, origin }))).toEqual([
    { kind: 'bomb', origin: { row: 2, column: 2 } }, { kind: 'crossburst', origin: { row: 2, column: 3 } },
  ]);
  expect(wave.removed).toContainEqual(board.pieces[frozen]);
  expect(wave.starsCollected).toBeGreaterThanOrEqual(1);
  expect(wave.scoreDelta).toBe(new Set(wave.removed.map(piece => piece.id)).size * BLAST_POINTS);
  expect(fire.state.outcome.status).toBe('won');
  expect(fire.state.movesRemaining).toBe(1);
  expect(fire.state.goals[1].collected).toBe(fire.state.score);
  expect(fire.events.reduce(applyEvent, board)).toEqual(fire.state.board);
  expect(attemptCampaignTurn(fire.state, { booster: 'bomb', index: 14 }).accepted).toBe(false);
  expect(attemptCampaignTurn({ ...state, movesRemaining: 0 }, { booster: 'bomb', index: 14 }).accepted).toBe(false);
});

test('a seven-piece match downgrades to the strongest unlocked booster and four never earn one', () => {
  const definition = campaignDefinition(8);
  const sweepShift = campaignOpeningCue(createCampaignAttempt(8))!.shift;
  for (const [level, kind] of [[1, undefined], [2, undefined], [3, 'bomb'], [5, 'bomb'],
    [6, 'crossburst'], [7, 'crossburst'], [8, 'color-sweep'], [10, 'color-sweep']] as const) {
    const opening = createCampaignOpeningAttempt(level, currentCampaignRevision(level), definition);
    const { clears } = play(opening, sweepShift);
    const first = clears[0];
    expect(first.score!.groups.some(group => group.ids.length === 7)).toBe(true);
    expect(first.added.map(piece => piece.booster)).toEqual(kind ? [kind] : []);
    expect(clears.slice(1).every(event => event.added.length === 0)).toBe(true);
    expect(first.boosterBlasts).toBeUndefined();
  }
  const opening = createCampaignAttempt(8);
  const four = legalMoves(opening.board).find(shift => {
    const groups = findMatchGroups(shiftBoard(opening.board, shift));
    return groups.some(group => group.length === 4) && groups.every(group => group.length < 5);
  })!;
  expect(play(opening, four).clears.every(event => event.added.length === 0)).toBe(true);
});

test.each([[3, 'bomb', 5], [6, 'crossburst', 6], [8, 'color-sweep', 7]] as const)(
  'L%i guides one earn and one fire with the actual board, then releases the player', (level, kind, size) => {
    const start = createCampaignAttempt(level);
    const [earn, fire] = replays[level - 1].moves as Shift[];
    const openingCue = campaignOpeningCue(start)!;
    expect(openingCue.shift).toEqual(earn);
    expect(Math.abs(earn.offset)).toBe(1);
    expect(Math.abs(fire.offset)).toBe(1);
    const first = play(start, earn);
    const [wave] = first.clears;
    expect(wave.score?.groups.some(group => group.ids.length === size)).toBe(true);
    expect(wave.added).toHaveLength(1);
    const [reward] = wave.added;
    expect(reward.booster).toBe(kind);
    const shifted = applyEvent(start.board, first.events[0]);
    const anchor = wave.cells.find(change => change.after === reward.id)!;
    const group = wave.score!.groups.find(group => group.ids.includes(anchor.before!))!;
    const laneCoordinate = (id: string) => {
      const index = shifted.cells.indexOf(id);
      const row = Math.floor(index / SIZE), column = index % SIZE;
      return earn.axis === 'row' ? [row, column] : [column, row];
    };
    const anchorOptions = group.ids.filter(id => laneCoordinate(id)[0] === earn.index)
      .sort((a, b) => Math.abs(laneCoordinate(a)[1] - 2.5) - Math.abs(laneCoordinate(b)[1] - 2.5));
    expect(anchor.before).toBe(anchorOptions[0]);
    expect(reward.color).toBe(shifted.pieces[anchor.before!].color);
    expect(first.state.board.pieces[reward.id]).toEqual(reward);
    expect(wave.removed).not.toContainEqual(reward);
    expect(play(start, { ...earn, offset: earn.offset + SIZE }).events).toEqual(first.events);
    const reload = structuredClone(first.state);
    expect(campaignOpeningCue(reload)?.shift).toEqual(fire);
    const second = play(reload, fire);
    const blast = second.clears[0].boosterBlasts?.[0];
    expect(blast?.kind).toBe(kind);
    expect(second.clears[0].removed).toContainEqual(reward);
    expect(second.clears[0].blastBonus).toBeGreaterThan(0);
    expect(second.state.movesRemaining).toBe(start.movesRemaining - 2);
    expect(campaignOpeningCue(second.state)).toBeUndefined();
    expect(campaignOpeningCue(retryCampaignAttempt(second.state))).toEqual(openingCue);

    const alternate = legalMoves(start.board).find(shift => shift.axis !== earn.axis || shift.index !== earn.index)!;
    expect(campaignOpeningCue(play(start, alternate).state)).toBeUndefined();
  },
);

test('L9 hits an unmatched booster, awards overlap once, and counts blast-only stars, colors and ice', () => {
  const start = createCampaignAttempt(9);
  const [bomb, crossburst, chain] = replays[8].moves as Shift[];
  const afterBomb = play(start, bomb).state;
  expect(campaignOpeningCue(afterBomb)?.shift).toEqual(crossburst);
  const primed = play(afterBomb, crossburst).state;
  expect(campaignOpeningCue(primed)).toMatchObject({ shift: chain, message: 'Match one booster to set off the other.' });
  const shifted = shiftBoard(primed.board, chain);
  const baseline = play(primed, chain).clears[0];
  const matched = new Set(findMatches(shifted));
  const [source, chained] = baseline.boosterBlasts!;
  const idAt = ({ row, column }: { row: number; column: number }) => shifted.cells[row * SIZE + column]!;
  expect(new Set([source.kind, chained.kind])).toEqual(new Set(['bomb', 'crossburst']));
  expect(source.cells).toContainEqual(chained.origin);
  expect(matched.has(idAt(chained.origin))).toBe(false);
  expect(source.cells.some(cell => chained.cells.some(other => other.row === cell.row && other.column === cell.column))).toBe(true);

  const extras = new Set(baseline.boosterBlasts!.flatMap(blast => blast.cells.map(idAt)).filter(id => !matched.has(id)));
  const locked = [...extras].find(id => {
    const index = shifted.cells.indexOf(id);
    return (chain.axis === 'row' ? Math.floor(index / SIZE) : index % SIZE) !== chain.index && !shifted.pieces[id].booster;
  })!;
  const color = shifted.pieces[locked].color as CampaignColor;
  const board = { ...primed.board, pieces: { ...primed.board.pieces, [locked]: { ...primed.board.pieces[locked], locked: true, starred: true } } };
  const location = board.cells.indexOf(locked);
  const frozenLine = { axis: 'row', index: Math.floor(location / SIZE) } as const;
  expect(isLineLocked(board, frozenLine)).toBe(true);
  const move = play({ ...primed, board, goals: [{ kind: 'stars', target: 1, collected: 0 }, { color, target: 1, collected: 0 }] }, chain);
  const [wave] = move.clears;
  expect(wave.removed).toHaveLength(matched.size + extras.size);
  expect(new Set(wave.removed.map(piece => piece.id)).size).toBe(wave.removed.length);
  expect(wave.blastBonus).toBe(extras.size * BLAST_POINTS);
  expect(wave.scoreDelta).toBe(wave.score!.delta + wave.blastBonus!);
  expect(wave.starsCollected).toBe(1);
  expect(move.clears.slice(1).filter(event => !event.boosterBlasts).every(event => event.scoreDelta === event.score!.delta)).toBe(true);
  expect(move.state.score - primed.score).toBe(move.clears.reduce((sum, event) => sum + event.scoreDelta, 0));
  expect(move.state.goals[0].collected).toBe(1);
  expect(move.state.goals[1].collected).toBe(move.clears.flatMap(event => event.removed).filter(piece => piece.color === color).length);
  expect(isLineLocked(move.state.board, frozenLine)).toBe(false);
  expect(move.events.reduce(applyEvent, board)).toEqual(move.state.board);

  const points = play({ ...primed, goals: [{ kind: 'points', target: primed.score + baseline.scoreDelta, collected: primed.score }] }, chain);
  expect(points.state.goals[0].collected).toBe(points.state.score);
  expect(points.state.outcome.status).toBe('won');
});

test('L4 offers an unguided Bomb and L10 offers three distinct one-cell booster choices', () => {
  for (const [level, kinds] of [[4, ['bomb']], [10, ['bomb', 'crossburst', 'color-sweep']]] as const) {
    const start = createCampaignAttempt(level);
    expect(campaignOpeningCue(start)).toBeUndefined();
    const swipes = legalMoves(start.board).filter(shift => shift.offset === 1 || shift.offset === SIZE - 1);
    const earns = new Set(swipes.flatMap(shift => play(start, shift).clears[0].added.map(piece => piece.booster)));
    expect([...earns].sort()).toEqual([...kinds].sort());
    expect(swipes.some(shift => !play(start, shift).clears[0].added.length)).toBe(true);
  }
});
