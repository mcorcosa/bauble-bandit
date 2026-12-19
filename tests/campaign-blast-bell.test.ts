import { expect, test, vi } from 'vitest';
import { planBoosterStrike } from '../src/application/BoosterStrikePlayback';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { applyEvent } from '../src/application/PlaySession';
import { attemptCampaignShift, createCampaignAttempt, SIZE, type CampaignLevelId, type Shift } from '../src/domain';
import { BoosterEffects } from '../src/presentation/BoosterEffects';
import { projectTiles } from '../src/presentation/playProjection';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });

function playBell(level: CampaignLevelId, route: readonly Shift[]) {
  let state = createCampaignAttempt(level);
  for (const shift of route.slice(0, -1)) state = attemptCampaignShift(state, shift).state;
  const result = attemptCampaignShift(state, route.at(-1)!);
  if (!result.accepted) throw new Error('Rejected fixture swipe');
  let board = state.board;
  for (const event of result.events) {
    if (event.boosterBlasts?.some(blast => blast.kind === 'bomb')) return { state, result, event, board };
    board = applyEvent(board, event);
  }
  throw new Error('Fixture did not ring a Blast Bell');
}

test.each([
  { level: 77, route: [row(3, 1)], count: 8 },
  { level: 3, route: [column(2, 2)], count: 5 },
  { level: 19, route: [row(4, 3), row(5, 3)], count: 3 },
] as const)('L$level sends sparks and local contact particles to exactly its $count occupied neighbors', ({ level, route, count }) => {
    const { board, event } = playBell(level, route);
    const strike = planBoosterStrike(board, event, false)!;
    const [beat] = strike.beats;
    expect(beat.targets).toHaveLength(count);
    expect(beat.targets.map(({ cell }) => cell)).toEqual(beat.blast.cells.filter(cell =>
      cell.row !== beat.blast.origin.row || cell.column !== beat.blast.origin.column));
    expect(beat.targets.some(({ cell }) => cell.row !== beat.blast.origin.row && cell.column !== beat.blast.origin.column)).toBe(true);
    if (level === 3) {
      const struck = new Set(beat.targets.map(({ cell }) => board.cells[cell.row * SIZE + cell.column]));
      const ordinary = event.score!.groups.flatMap(group => group.ids).filter(id => !beat.blast.cells.some(cell =>
        board.cells[cell.row * SIZE + cell.column] === id));
      expect(ordinary.length).toBeGreaterThan(0);
      expect(ordinary.every(id => !struck.has(id))).toBe(true);
    }
    const effects = new BoosterEffects();
    const lines = vi.spyOn(effects.root, 'lineTo');
    const arcs = vi.spyOn(effects.root, 'bezierCurveTo');
    const circles = vi.spyOn(effects.root, 'circle');
    effects.update({ board, boosterStrike: { strike, age: beat.windupMs + 50 } }, false);
    // Three clipped concentric strokes expand around the Bell while the separate sparks travel.
    expect(lines.mock.calls.length).toBeGreaterThan(count * 3);
    expect(arcs).not.toHaveBeenCalled();
    expect(circles).toHaveBeenCalledTimes(count * 2);
    lines.mockClear();
    circles.mockClear();
    effects.update({ board, boosterStrike: { strike, age: strike.revealMs + 16 } }, false);
    expect(lines).not.toHaveBeenCalled();
    expect(arcs).not.toHaveBeenCalled();
    const particlesOnly = circles.mock.calls.filter(([, , radius]) => radius < 3);
    expect(particlesOnly).toHaveLength(count * 7);
    for (const [index, target] of beat.targets.entries()) {
      const particles = particlesOnly.slice(index * 7, index * 7 + 7);
      const centroid = (axis: 0 | 1) => particles.reduce((total, dot) => total + dot[axis], 0) / particles.length;
      expect(centroid(0)).toBeCloseTo((target.cell.column + .5) * 60, 0);
      expect(centroid(1)).toBeCloseTo((target.cell.row + .5) * 60, 0);
    }
    effects.update({ board, boosterStrike: { strike, age: strike.revealMs + 89 } }, false);
    expect(effects.root.context.instructions).toHaveLength(0);
    effects.root.destroy();
  },
);

test('only actual hit identities wobble, each starts at contact, and the original tile carries its badge', () => {
  const { board, event } = playBell(77, [row(3, 1)]);
  const strike = planBoosterStrike(board, event, false)!;
  const [beat] = strike.beats;
  const index = ({ row, column }: { row: number; column: number }) => row * SIZE + column;
  const adjacent = beat.targets.find(target => target.flightMs === 132)!;
  const id = board.cells[index(adjacent.cell)]!;
  const marked = { ...board, pieces: { ...board.pieces, [id]: { ...board.pieces[id], starred: true, locked: true } } };
  const native = projectTiles({ board: marked });
  const posesAt = (age: number) => projectTiles({ board: marked, boosterStrike: { strike, age } });
  const source = index(beat.blast.origin);
  const beforeContact = posesAt(beat.windupMs + adjacent.flightMs - 1);
  expect(posesAt(60)[source].scale).toBeCloseTo(1.38);
  expect(beforeContact.filter((_, position) => position !== source))
    .toEqual(native.filter((_, position) => position !== source));

  const contact = beat.windupMs + adjacent.flightMs;
  const firstPeak = posesAt(contact + 14)[index(adjacent.cell)];
  const rebound = posesAt(contact + 43)[index(adjacent.cell)];
  const secondPeak = posesAt(contact + 72)[index(adjacent.cell)];
  expect(firstPeak).toMatchObject({ id, starred: true, locked: true, scale: 1 });
  expect(Math.hypot(firstPeak.x - adjacent.cell.column, firstPeak.y - adjacent.cell.row)).toBeGreaterThan(.07);
  expect(firstPeak.rotation * rebound.rotation).toBeLessThan(0);
  expect(firstPeak.rotation * secondPeak.rotation).toBeGreaterThan(0);

  const targetCells = new Set(beat.targets.map(target => index(target.cell)));
  const wobble = posesAt(strike.revealMs + 16);
  expect(wobble.filter((_, position) => !targetCells.has(position))).toEqual(native.filter((_, position) => !targetCells.has(position)));
  expect(wobble.filter((tile, position) => tile.rotation !== native[position].rotation)).toHaveLength(8);
  expect(posesAt(strike.revealMs + 117)).toEqual(native);
});

test.each([false, true])('Bell lead keeps occupied identities and releases frozen, score, sound and collection observers at impact (reduced = %s)', reduced => {
  const { state, result, board, event } = playBell(93, [column(2, -2), column(5, -2)]);
  const playback = new CampaignPlayback(state, () => true, () => {}, reduced);
  const clear = vi.fn();
  playback.observePlayback({ advance() {}, clear });
  playback.replay(result);
  while (playback.replaying && !playback.frame.boosterStrike) playback.update(1);
  const frame = playback.frame.boosterStrike!;
  const { beats, revealMs, holdMs } = frame.strike;
  const [first, second] = beats;
  expect(first.targets.some(({ cell }) => cell.row === second.blast.origin.row && cell.column === second.blast.origin.column)).toBe(true);
  expect(second.startMs).toBe(first.endMs);
  expect(playback.frame.board).toEqual(board);
  clear.mockClear();
  const stable = playback.boardImpact.pose();
  playback.update(first.windupMs / 2);
  const getPose = (index: number) => projectTiles(playback.frame, reduced).find(tile => tile.id === board.cells[index])!;
  const originIndex = (index: number) => beats[index].blast.origin.row * SIZE + beats[index].blast.origin.column;
  expect(getPose(originIndex(0)).rotation).toBeCloseTo(reduced ? 0 : .23);
  expect(getPose(originIndex(0)).scale).toBeCloseTo(reduced ? 1.34 : 1.38);
  expect(getPose(originIndex(1)).rotation).toBe(0);
  playback.update(second.startMs + second.windupMs / 2 - first.windupMs / 2);
  expect(getPose(originIndex(0)).scale).toBe(1);
  expect(getPose(originIndex(1)).scale).toBeCloseTo(reduced ? 1.34 : 1.38);
  expect(getPose(originIndex(1)).rotation).toBeCloseTo(reduced ? 0 : .23);
  expect(playback.boardImpact.pose()).toEqual(stable);
  const frozen = event.removed.find(piece => piece.locked)!;
  expect(playback.blockerBreaks.forId(frozen.id)).toBeUndefined();
  playback.update(revealMs - second.startMs - second.windupMs / 2);
  expect(projectTiles(playback.frame, reduced).filter(tile => tile.alpha === 1)).toHaveLength(SIZE * SIZE);
  expect(clear).not.toHaveBeenCalled();
  if (!reduced) expect(playback.blockerBreaks.forId(frozen.id)?.age).toBe(0);
  playback.update(reduced ? holdMs : 260);
  expect(playback.frame.boosterStrike).toBeUndefined();
  expect(playback.frame.transition).toMatchObject({ event, boosterStrikeImpact: true, progress: 0 });
  expect(clear).toHaveBeenCalledExactlyOnceWith(board, event);
  if (!reduced) expect(playback.blockerBreaks.forId(frozen.id)?.age).toBe(260);
  playback.update(32);
  if (!reduced) expect(playback.boardImpact.pose()).not.toEqual(stable);
  else expect(playback.boardImpact.pose(reduced)).toEqual(stable);
  playback.update(60_000);
  expect(playback.state).toEqual(result.state);
});

test('reduced motion holds only the native-color Bell at a stationary enlarged pose', () => {
  const { board, event } = playBell(77, [row(3, 1)]);
  const strike = planBoosterStrike(board, event, true)!;
  const effects = new BoosterEffects();
  const lines = vi.spyOn(effects.root, 'lineTo');
  const arcs = vi.spyOn(effects.root, 'bezierCurveTo');
  effects.update({ board, boosterStrike: { strike, age: 40 } }, true);
  expect(arcs).not.toHaveBeenCalled();
  const ring = projectTiles({ board, boosterStrike: { strike, age: 40 } }, true);
  effects.update({ board, boosterStrike: { strike, age: strike.revealMs } }, true);
  const hold = projectTiles({ board, boosterStrike: { strike, age: strike.revealMs } }, true);
  expect(hold).toEqual(ring);
  expect(hold.filter(tile => tile.scale > 1)).toEqual([expect.objectContaining({ booster: 'bomb', scale: 1.34 })]);
  expect(hold.every(tile => tile.rotation === 0)).toBe(true);
  expect(lines).not.toHaveBeenCalled();
  expect(arcs).not.toHaveBeenCalled();
  expect(effects.root.context.instructions).toHaveLength(8 * 4);
  effects.root.destroy();
});

test('a Bell hands off to the struck Cross Key and draws its own four-arm cue before impact', () => {
  const { board, event } = playBell(9, [column(2, 1), row(2, -1), row(3, -1)]);
  const strike = planBoosterStrike(board, event, false)!;
  const [first, next] = strike.beats;
  expect(next.blast.kind).toBe('crossburst');
  expect(first.targets.some(({ cell }) => cell.row === next.blast.origin.row && cell.column === next.blast.origin.column)).toBe(true);
  const effects = new BoosterEffects();
  const lines = vi.spyOn(effects.root, 'lineTo');
  effects.update({ board, boosterStrike: { strike, age: next.startMs + next.windupMs + 24 } }, false);
  expect(lines).toHaveBeenCalledTimes(4 * 4);
  expect(effects.root.visible).toBe(true);
  effects.update({ board, transition: { event, after: applyEvent(board, event), progress: 0, boosterStrikeImpact: true } }, false);
  expect(effects.root.visible).toBe(false);
  effects.root.destroy();
});
