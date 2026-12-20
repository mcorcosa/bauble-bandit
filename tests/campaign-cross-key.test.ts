import { expect, test, vi } from 'vitest';
import { Mesh, Texture } from 'pixi.js';
import { KEY_CELL_MS, planBoosterStrike } from '../src/application/BoosterStrikePlayback';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { applyEvent, eventDuration } from '../src/application/PlaySession';
import { attemptCampaignShift, createCampaignAttempt, SIZE, type CampaignLevelId, type Shift } from '../src/domain';
import { BoosterEffects } from '../src/presentation/BoosterEffects';
import { boardPoint, screenPoint } from '../src/presentation/BakedDepth';
import { BakedShellBreak } from '../src/presentation/BakedShellBreak';
import { breaksBaubleShell, SHELL_GONE_MS, SHELL_SPLIT_MS } from '../src/presentation/baubleBreakTiming';
import { projectTiles } from '../src/presentation/playProjection';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });
const at = ({ row, column }: { row: number; column: number }) => row * SIZE + column;

test('ordinary matched shells squeeze and rebound together before the existing split time', () => {
  const opening = createCampaignAttempt(1);
  const result = attemptCampaignShift(opening, row(2, 1));
  expect(result.accepted).toBe(true);
  const event = result.events.find(event => event.type === 'clear')!;
  const shifted = applyEvent(opening.board, result.events[0]);
  const after = applyEvent(shifted, event);
  const shells = new BakedShellBreak(new Map(event.removed.map(piece => [`body-${piece.color}-2`, Texture.WHITE])), 2);
  const update = (age: number, reduced = false) => shells.update({ board: shifted,
    transition: { event, after, progress: age / eventDuration(event) } }, reduced);
  update(0);
  const matched = shells.root.children.filter(tile => tile.visible);
  expect(matched).toHaveLength(3);
  const size = matched.map(tile => tile.scale.x);
  update(36);
  matched.forEach((tile, index) => {
    expect(tile.scale.x / size[index]).toBeCloseTo(1.10);
    expect(tile.scale.y / size[index]).toBeCloseTo(.82);
    expect(tile.getChildByLabel('baked-crack-lines')?.visible).toBe(false);
  });
  update(70);
  matched.forEach((tile, index) => {
    expect(tile.scale.y / size[index]).toBeCloseTo(1.13);
    expect(tile.getChildByLabel('baked-shell-whole')?.visible).toBe(true);
  });
  // The frame receives normalized progress, so bracket the time boundary by a subframe epsilon.
  update(SHELL_SPLIT_MS + .001);
  matched.forEach(tile => {
    expect(tile.getChildByLabel('baked-shell-whole')?.visible).toBe(false);
    expect(tile.children.filter(child => child instanceof Mesh && child.visible)).toHaveLength(4);
  });
  update(36, true);
  expect(shells.root.visible).toBe(false);
  shells.destroy();
});

function playKey(level: CampaignLevelId, route: readonly Shift[]) {
  let state = createCampaignAttempt(level);
  for (const shift of route.slice(0, -1)) state = attemptCampaignShift(state, shift).state;
  const result = attemptCampaignShift(state, route.at(-1)!);
  if (!result.accepted) throw new Error('Rejected Cross Key fixture swipe');
  let board = state.board;
  for (const event of result.events) {
    if (event.boosterBlasts?.some(blast => blast.kind === 'crossburst')) return { state, result, event, board };
    board = applyEvent(board, event);
  }
  throw new Error('Fixture did not fire a Cross Key');
}

test.each([
  { level: 10, route: [row(2, -2)], reaches: [1, 2, 3, 4] },
  { level: 6, route: [row(3, -1), column(1, -1)], reaches: [2, 3, 5] },
] as const)('L$level sends only its occupied lane arms and retires each glint at its last bauble', ({ level, route, reaches }) => {
  const { event, board } = playKey(level, route);
  const strike = planBoosterStrike(board, event, false)!;
  const [beat] = strike.beats;
  expect(beat.windupMs).toBe(100);
  expect(beat.arms.map(arm => arm.flightMs / KEY_CELL_MS).sort()).toEqual(reaches);
  expect(beat.targets).toHaveLength(10);
  expect(beat.targets.every(({ cell }) => cell.row === beat.blast.origin.row || cell.column === beat.blast.origin.column)).toBe(true);
  const effects = new BoosterEffects();
  const glints = vi.spyOn(effects.root, 'circle');
  const streaks = vi.spyOn(effects.root, 'lineTo');
  const tips = vi.spyOn(effects.root, 'poly');
  effects.update({ board, boosterStrike: { strike, age: 99 } }, false);
  expect(effects.root.context.instructions).toHaveLength(0);
  for (const distance of [0.5, ...reaches]) {
    glints.mockClear();
    streaks.mockClear();
    tips.mockClear();
    const active = reaches.filter(reach => reach > distance).length;
    effects.update({ board, boosterStrike: { strike, age: beat.windupMs + distance * KEY_CELL_MS } }, false);
    expect(streaks).toHaveBeenCalledTimes(active * 4);
    expect(tips).not.toHaveBeenCalled();
    const newContacts = beat.targets.filter(target => {
      const age = distance * KEY_CELL_MS - target.flightMs;
      return age >= 0 && age < 88;
    }).length;
    const contactRings = beat.targets.filter(target => {
      const age = distance * KEY_CELL_MS - target.flightMs;
      return age >= 0 && age < 45;
    }).length;
    expect(glints).toHaveBeenCalledTimes(active + newContacts * 7 + contactRings);
  }
  effects.root.destroy();
});

test('the Key swells in place and straightens before firing, then clears each target at contact', () => {
  const { event, board } = playKey(10, [row(2, -2)]);
  const strike = planBoosterStrike(board, event, false)!;
  const [beat] = strike.beats;
  const { origin } = beat.blast;
  const diagonal = at({ row: origin.row - 1, column: origin.column - 1 });
  const target = beat.targets.find(({ cell }) => cell.row === origin.row && cell.column === origin.column + 1)!;
  const id = board.cells[at(target.cell)]!;
  const marked = { ...board, pieces: { ...board.pieces, [id]: { ...board.pieces[id], starred: true } } };
  const normal = projectTiles({ board: marked });
  const pose = (age: number) => projectTiles({ board: marked, boosterStrike: { strike, age } });
  const { id: originId, x, y } = normal[at(origin)];
  const keyAt = (age: number) => pose(age).find(tile => tile.id === originId);
  expect(keyAt(0)).toMatchObject({ x, y, scale: 1, rotation: 0 });
  expect(keyAt(63)).toMatchObject({ x, y, scale: 1.38, rotation: Math.PI / 12 });
  expect(keyAt(99)).toMatchObject({ x, y, scale: 1.38 });
  expect(keyAt(99)?.rotation).toBeCloseTo(0);
  expect(keyAt(100)).toBeUndefined();
  for (const { cell, flightMs } of beat.targets) {
    const time = beat.windupMs + flightMs;
    const untouched = normal[at(cell)];
    expect(pose(time - 1).find(tile => tile.id === untouched.id)).toEqual(untouched);
    expect(pose(time).some(tile => tile.id === untouched.id)).toBe(false);
    expect(pose(time).find(tile => tile.id === normal[diagonal].id)).toEqual(normal[diagonal]);
    expect(strike.hits.find(hit => hit.piece.id === untouched.id)).toMatchObject({ atMs: time,
      dx: Math.sign(cell.column - origin.column), dy: Math.sign(cell.row - origin.row) });
  }
  expect(pose(156)).toHaveLength(31);
});

test('a Key struck by a Bell stays centered and enlarged through its existing relay launch', () => {
  const { event, board } = playKey(9, [column(2, 1), row(2, -1), row(3, -1)]);
  const strike = planBoosterStrike(board, event, false)!;
  const [bell, key] = strike.beats;
  expect([bell.blast.kind, key.blast.kind]).toEqual(['bomb', 'crossburst']);
  const { id, x, y } = projectTiles({ board })[at(key.blast.origin)];
  const launch = key.startMs + key.windupMs;
  const keyAt = (age: number) => projectTiles({ board, boosterStrike: { strike, age } }).find(tile => tile.id === id);
  expect(keyAt(key.startMs + 63)).toMatchObject({ x, y, scale: 1.38, rotation: Math.PI / 12 });
  expect(keyAt(launch)).toMatchObject({ x, y, scale: 1.38, rotation: 0 });
  expect(keyAt(launch + 35)).toBeDefined();
  expect(keyAt(launch + 36)).toBeUndefined();
});

test('a Cross Key hands off to the fired Bell before committed score or collection playback', () => {
  const { state, result, event, board } = playKey(87, [column(2, 2), column(3, -1)]);
  const playback = new CampaignPlayback(state, () => true, () => {});
  const observe = vi.fn();
  const impacts = vi.fn();
  playback.observePlayback({ advance() {}, clear: observe, strikeHits: impacts });
  playback.replay(result);
  while (playback.replaying && !playback.frame.boosterStrike) playback.update(1);
  const { strike } = playback.frame.boosterStrike!;
  const [key, bell] = strike.beats;
  expect([key.blast.kind, bell.blast.kind]).toEqual(['crossburst', 'bomb']);
  expect(key.targets.some(({ cell }) => at(cell) === at(bell.blast.origin))).toBe(true);
  expect(bell.startMs).toBe(key.endMs);
  const bellId = board.cells[at(bell.blast.origin)]!;
  const received = strike.hits.find(hit => hit.piece.id === bellId)!;
  expect(received.atMs).toBeLessThan(bell.startMs + bell.windupMs);
  observe.mockClear();
  playback.update(bell.startMs + 50);
  expect(projectTiles(playback.frame).filter(tile => tile.id === bellId))
    .toEqual([expect.objectContaining({ booster: 'bomb', scale: 1.38, locked: false, starred: false })]);
  const decorated = { ...board, pieces: { ...board.pieces, [bellId]: { ...board.pieces[bellId], starred: true, locked: true } } };
  expect(projectTiles({ ...playback.frame, board: decorated }).find(tile => tile.id === bellId))
    .toMatchObject({ booster: 'bomb', locked: false, starred: false });
  expect(playback.state).toBe(state);
  expect(observe).not.toHaveBeenCalled();
  const locked = event.removed.some(piece => piece.locked && !strike.earlyRemoved.has(piece.id));
  playback.update(strike.revealMs - bell.startMs - 50 + (locked ? 260 : strike.holdMs));
  expect(observe).toHaveBeenCalledExactlyOnceWith(board, event);
  expect(playback.frame.transition).toMatchObject({ event, boosterStrikeImpact: true, progress: 0 });
  expect(impacts.mock.calls.flatMap(call => call[2])).toEqual(strike.hits);
  expect(projectTiles(playback.frame).some(tile => strike.earlyRemoved.has(tile.id))).toBe(false);
  playback.update(460);
  expect(projectTiles(playback.frame).some(tile => strike.earlyRemoved.has(tile.id))).toBe(false);
  playback.update(60_000);
  expect(playback.state).toEqual(result.state);
});

test('ordinary Key targets each use the normal textured break across the strike and batch clear', () => {
  const { state, result, event, board } = playKey(10, [row(2, -2)]);
  const playback = new CampaignPlayback(state, () => true, () => {});
  const textures = new Map(event.removed.map(piece => [`body-${piece.color}-2`, Texture.WHITE]));
  const shells = new BakedShellBreak(textures, 2);
  const tileAt = (index: number) => {
    const { x, y } = screenPoint(boardPoint((index % SIZE + .5) * 60, (Math.floor(index / SIZE) + .5) * 60, 0));
    return shells.root.children.find(tile => tile.visible && tile.x === x && tile.y === y);
  };
  const advance = (ms: number) => {
    playback.update(ms);
    shells.update(playback.frame, false);
  };
  const play = (ms: number) => {
    const clock = playback.frame.boosterStrike ?? playback.frame.strikeFractures;
    advance(ms - clock!.age);
  };
  playback.replay(result);
  while (playback.replaying && !playback.frame.boosterStrike) playback.update(1);
  const { strike } = playback.frame.boosterStrike!;
  const ordinary = strike.hits.filter(hit => breaksBaubleShell(hit.piece));
  const first = ordinary[0], last = ordinary.at(-1)!;
  const ordinaryMatch = event.removed.find(piece => !strike.earlyRemoved.has(piece.id) && breaksBaubleShell(piece))!;
  const matchingIndex = board.cells.indexOf(ordinaryMatch.id);
  const near = () => tileAt(at(first.cell));
  const far = () => tileAt(at(last.cell));
  const shards = (tile: ReturnType<typeof tileAt>) => tile?.children.filter(part => part instanceof Mesh && part.visible);

  play(first.atMs - 1);
  expect(near()).toBeUndefined();
  play(first.atMs);
  const intact = near()!;
  expect(intact.getChildByLabel('baked-crack-lines')?.visible).toBe(true);
  expect(shards(intact)).toHaveLength(0);
  expect(far()).toBeUndefined();
  expect(projectTiles(playback.frame).some(tile => tile.id === first.piece.id)).toBe(false);
  expect(shells.cracking).toBe(false);

  play(last.atMs);
  expect(near()).toBe(intact);
  expect(shards(intact)).toHaveLength(4);
  expect(shards(intact)?.every(part => part instanceof Mesh && part.texture === Texture.WHITE)).toBe(true);
  const finalTile = far()!;
  expect(finalTile.getChildByLabel('baked-crack-lines')?.visible).toBe(true);
  expect(tileAt(matchingIndex)).toBeUndefined();

  play(strike.revealMs + strike.holdMs);
  expect(playback.frame.transition).toMatchObject({ event, progress: 0 });
  expect(playback.frame.boosterStrike).toBeUndefined();
  expect(far()).toBe(finalTile);
  expect(tileAt(matchingIndex)?.getChildByLabel('baked-crack-lines')?.visible).toBe(true);
  expect(shells.cracking).toBe(true);
  play(last.atMs + SHELL_SPLIT_MS);
  expect(shards(finalTile)).toHaveLength(4);
  play(last.atMs + SHELL_GONE_MS);
  expect(far()).toBeUndefined();
  expect(shards(tileAt(matchingIndex))).toHaveLength(4);
  play(strike.revealMs + strike.holdMs + eventDuration(event));
  expect(playback.frame.transition?.event.type).toBe('gravity');
  expect(shells.root.visible).toBe(false);
  expect(projectTiles(playback.frame).some(tile => tile.id === last.piece.id)).toBe(false);
  shells.update({ board, boosterStrike: { strike, age: last.atMs } }, true);
  expect(shells.root.visible).toBe(false);
  shells.destroy();
});

test('reduced motion keeps the larger Key and lane ticks stationary', () => {
  const { board, event } = playKey(10, [row(2, -2)]);
  const strike = planBoosterStrike(board, event, true)!;
  const effects = new BoosterEffects();
  const lines = vi.spyOn(effects.root, 'lineTo');
  const glints = vi.spyOn(effects.root, 'circle');
  const first = { board, boosterStrike: { strike, age: 24 } };
  const hold = { board, boosterStrike: { strike, age: strike.revealMs + 20 } };
  effects.update(first, true);
  const ends = [...lines.mock.calls];
  expect(ends).toHaveLength(10);
  lines.mockClear();
  effects.update(hold, true);
  expect(lines.mock.calls).toEqual(ends);
  expect(glints).toHaveBeenCalled();
  const normal = projectTiles({ board }, true);
  const keyId = board.cells[at(strike.beats[0].blast.origin)];
  const enlarged = normal.map(tile => tile.id === keyId ? { ...tile, scale: 1.34 } : tile);
  expect(projectTiles(first, true)).toEqual(enlarged);
  expect(projectTiles({ ...first, boosterStrike: { strike, age: 49 } }, true)).toEqual(enlarged);
  expect(projectTiles(hold, true)).toEqual(normal.filter(tile => !strike.earlyRemoved.has(tile.id)));
  const times = [...new Set(strike.hits.map(hit => hit.atMs))];
  expect(times).toEqual([50, 80, 110, 140, 170]);
  effects.root.destroy();
});

test('a shared Lantern and Key victim is notified once when one update spans the whole replay', () => {
  const { state, board, event } = playKey(10, [row(2, -2)]);
  const [key] = event.boosterBlasts!;
  const origin = key.cells.find(cell => at(cell) !== at(key.origin))!;
  const shared = board.cells[at(origin)];
  const mixed = { ...event, boosterBlasts: [{ kind: 'color-sweep', origin, cells: [origin] } as const, key] };
  const impacts = vi.fn();
  const playback = new CampaignPlayback({ ...state, board }, () => true, () => {});
  playback.observePlayback({ advance() {}, clear() {}, strikeHits: impacts });
  playback.replay({ state, events: [mixed] });
  playback.update(5000);
  const hits = impacts.mock.calls.flatMap(call => call[2]);
  expect(hits.filter(hit => hit.piece.id === shared)).toMatchObject([{ source: 'color-sweep', piece: { id: shared } }]);
  expect(new Set(hits.map(hit => hit.piece.id)).size).toBe(11);
});
