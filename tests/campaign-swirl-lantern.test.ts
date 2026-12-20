import { Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { BLOCKER_STRESS_MS } from '../src/application/BlockerBreakPlayback';
import { planBoosterStrike } from '../src/application/BoosterStrikePlayback';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { applyEvent } from '../src/application/PlaySession';
import { attemptCampaignShift, createCampaignAttempt, SIZE, type CampaignLevelId, type Shift } from '../src/domain';
import { chainedBoosterBlasts } from '../src/domain/boosters';
import { boardPoint, screenPoint } from '../src/presentation/BakedDepth';
import { BakedShellBreak } from '../src/presentation/BakedShellBreak';
import { SHELL_SPLIT_MS } from '../src/presentation/baubleBreakTiming';
import { BoosterEffects } from '../src/presentation/BoosterEffects';
import { projectTiles } from '../src/presentation/playProjection';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });
const at = (cell: { row: number; column: number }) => cell.row * SIZE + cell.column;

function playLantern(level: CampaignLevelId, route: readonly Shift[]) {
  let state = createCampaignAttempt(level);
  for (const shift of route.slice(0, -1)) state = attemptCampaignShift(state, shift).state;
  const result = attemptCampaignShift(state, route.at(-1)!);
  if (!result.accepted) throw new Error('Rejected Lantern fixture swipe');
  let board = state.board;
  for (const event of result.events) {
    if (event.boosterBlasts?.some(blast => blast.kind === 'color-sweep')) return { board, state, result, event };
    board = applyEvent(board, event);
  }
  throw new Error('Fixture did not fire a Lantern');
}

test('L8 launches one curved mini per target and starts the original textured shell at each landing', () => {
  const { event, board } = playLantern(8, [row(2, -2)]);
  const strike = planBoosterStrike(board, event, false)!;
  const [beat] = strike.beats;
  const originId = board.cells[at(beat.blast.origin)];
  const targets = beat.blast.cells.filter(cell => board.cells[at(cell)] !== originId);
  expect(targets).toHaveLength(5);
  expect(beat.targets.map(({ cell }) => at(cell)).sort()).toEqual(targets.map(at).sort());
  expect(beat.targets.every(({ flightMs }) => flightMs >= 650 && flightMs <= 880)).toBe(true);
  expect(strike.hits).toHaveLength(6);

  const effects = new BoosterEffects();
  const textures = new Map(event.removed.map(piece => [`body-${piece.color}-2`, Texture.WHITE]));
  const shells = new BakedShellBreak(textures, 2);
  const show = (age: number) => {
    const frame = { board, boosterStrike: { strike, age } };
    effects.update(frame, false);
    shells.update(frame, false);
    return projectTiles(frame);
  };
  const visible = () => effects.lantern.root.visible ? effects.lantern.root.children.filter(rotor => rotor.visible) : [];
  const lanternAt = (age: number) => show(age).find(tile => tile.id === originId);
  expect(lanternAt(beat.windupMs / 2)?.rotation).toBeCloseTo(Math.PI);
  const swollen = lanternAt(beat.windupMs - 1);
  expect(swollen).toMatchObject({ x: beat.blast.origin.column, y: beat.blast.origin.row });
  expect(swollen?.scale).toBeCloseTo(1.36);
  expect(effects.lantern.root.visible).toBe(false);
  expect(effects.root.context.instructions).toHaveLength(6); // three luminous arms, two layers each
  expect(lanternAt(beat.windupMs)).toBeUndefined();
  expect(visible()).toHaveLength(1);
  const first = beat.targets[0];
  show(beat.windupMs + first.flightMs / 2);
  expect(visible()).toHaveLength(5);
  expect(effects.root.context.instructions).toHaveLength(5 * 5);
  const rotor = visible()[0];
  expect(rotor.getLocalBounds().width * rotor.scale.x).toBeGreaterThan(24);
  const dx = (first.cell.column - beat.blast.origin.column) * 60, dy = (first.cell.row - beat.blast.origin.row) * 60;
  const fromX = (beat.blast.origin.column + .5) * 60, fromY = (beat.blast.origin.row + .5) * 60;
  expect(Math.abs(dx * (rotor.y - fromY) - dy * (rotor.x - fromX)) / Math.hypot(dx, dy)).toBeGreaterThan(10);

  for (const { cell, flightMs, delayMs = 0 } of beat.targets) {
    const id = board.cells[at(cell)];
    const time = beat.windupMs + flightMs + delayMs;
    const { x, y } = screenPoint(boardPoint((cell.column + .5) * 60, (cell.row + .5) * 60, 0));
    const shell = () => shells.root.children.find(tile => tile.visible && tile.x === x && tile.y === y);
    const label = `lantern-mini:${cell.row}:${cell.column}`;
    expect(show(time - 1).some(tile => tile.id === id)).toBe(true);
    expect(visible().some(mini => mini.label === label)).toBe(true);
    expect(shell()).toBeUndefined();
    expect(show(time).some(tile => tile.id === id)).toBe(false);
    expect(visible().some(mini => mini.label === label)).toBe(false);
    expect(shell()?.getChildByLabel('baked-crack-lines')?.visible).toBe(true);
    show(time + SHELL_SPLIT_MS);
    expect(shell()?.children.filter(part => part.visible && part.label === 'baked-shell-fragment')).toHaveLength(4);
  }
  expect(strike.hits.map(hit => at(hit.cell)).sort()).toEqual(beat.blast.cells.map(at).sort());
  shells.destroy();
  effects.root.destroy();
  effects.lantern.root.destroy({ children: true });
});

test('reduced motion previews large stationary minis for 300–345ms before staggered clear', () => {
  const { event, board } = playLantern(8, [row(2, -2)]);
  const strike = planBoosterStrike(board, event, true)!;
  const effects = new BoosterEffects();
  const cues = (age: number) => {
    const frame = { board, boosterStrike: { strike, age } };
    effects.update(frame, true);
    if (!effects.lantern.root.visible) return [];
    return effects.lantern.root.children.filter(mini => mini.visible)
      .map(mini => ({ x: mini.x, y: mini.y, scale: mini.scale.x, rotation: mini.rotation, id: mini.label }));
  };
  const first = cues(0);
  expect(first).toHaveLength(5);
  expect(first.every(mini => mini.rotation === 0 && mini.scale === .75)).toBe(true);
  expect(cues(299)).toEqual(first);
  expect(cues(300)).toEqual(first.slice(4));
  expect(cues(345)).toEqual([]);
  expect(strike.hits.every(hit => hit.atMs === 300 || hit.atMs === 345)).toBe(true);
  expect(strike.beats[0].targets.every(target => target.flightMs === 0)).toBe(true);
  effects.root.destroy();
  effects.lantern.root.destroy({ children: true });
});

test('a crowded sweep still launches to all 35 other cells in a bounded wave', () => {
  const { event, board } = playLantern(8, [row(2, -2)]);
  const full = { ...board, pieces: Object.fromEntries(Object.values(board.pieces)
    .map(piece => [piece.id, { ...piece, booster: undefined, color: 'green' }])) };
  const boosterBlasts = chainedBoosterBlasts(full, new Set(), { booster: 'color-sweep', index: 0 });
  const strike = planBoosterStrike(full, { ...event, boosterBlasts, removed: Object.values(full.pieces) }, false)!;
  expect(strike.beats[0].targets).toHaveLength(35);
  expect(strike.earlyRemoved.size).toBe(36);
  expect(strike.beats[0].targets.at(-1)).toMatchObject({ flightMs: 880, delayMs: 334 });
  expect(strike.revealMs + strike.holdMs).toBeLessThan(1600);
});

test('a Lantern can hand off to a live Bell, and an overlapping Lantern never re-hits a swept cell', () => {
  const { event, board } = playLantern(10, [column(1, -2), column(4, 2), row(4, -2)]);
  const strike = planBoosterStrike(board, event, false)!;
  const [lantern, bell] = strike.beats;
  expect([lantern.blast.kind, bell.blast.kind]).toEqual(['color-sweep', 'bomb']);
  const id = board.cells[at(bell.blast.origin)];
  const relay = projectTiles({ board, boosterStrike: { strike, age: bell.startMs + 50 } }).find(tile => tile.id === id);
  expect(relay).toMatchObject({ booster: 'bomb', scale: 1.38 });
  expect(bell.startMs).toBe(lantern.endMs);

  const pair = playLantern(10, [column(1, -2), row(2, -2), column(4, 2)]);
  const chain = planBoosterStrike(pair.board, pair.event, false)!;
  const [first, second] = chain.beats;
  expect(second.blast.kind).toBe('color-sweep');
  const swept = new Set(first.blast.cells.map(at));
  expect(second.targets.every(target => !swept.has(at(target.cell)))).toBe(true);
  expect(chain.earlyRemoved.size).toBe(chain.hits.length);
});

test('L99 a frozen Lantern victim starts the existing ice break at contact and is collected only once', () => {
  const { event, state, result } = playLantern(99, [column(4, 3), row(2, 2)]);
  const playback = new CampaignPlayback(state, () => true, () => {});
  const hits = vi.fn();
  playback.observePlayback({ advance() {}, clear() {}, strikeHits: hits });
  playback.replay(result);
  while (playback.replaying && !playback.frame.boosterStrike) playback.update(1);
  const { strike, age } = playback.frame.boosterStrike!;
  const frozen = strike.hits.find(hit => hit.piece.locked)!;
  expect(event.removed.some(piece => piece.id === frozen.piece.id)).toBe(true);
  playback.update(frozen.atMs - age - 1);
  expect(playback.blockerBreaks.forId(frozen.piece.id)).toBeUndefined();
  playback.update(1);
  expect(playback.blockerBreaks.forId(frozen.piece.id)?.age).toBe(BLOCKER_STRESS_MS);
  expect(projectTiles(playback.frame).some(tile => tile.id === frozen.piece.id)).toBe(false);
  playback.update(5000);
  expect(hits.mock.calls.flatMap(call => call[2]).filter(hit => hit.piece.id === frozen.piece.id)).toHaveLength(1);
  expect(playback.state).toEqual(result.state);
});
