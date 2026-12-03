import { expect, it } from 'vitest';
import { calculateScore, createGame, type Board, type ResolutionEvent } from '../src/domain';
import { eventDuration, type PlayFrame } from '../src/application/PlaySession';
import { projectTiles } from '../src/presentation/playProjection';
import { MatchBurstFx } from '../src/presentation/MatchBurstFx';

function fixture(sizes: number[], progress = .42): PlayFrame {
  const board = createGame(72).board;
  let start = 0;
  const groups = sizes.map(size => {
    const ids = board.cells.slice(start, start += size) as string[];
    return { ids, locksCleared: 0 };
  });
  const ids = groups.flatMap(group => group.ids), removed = new Set(ids);
  const after: Board = { cells: board.cells.map(id => id && removed.has(id) ? null : id),
    pieces: Object.fromEntries(Object.entries(board.pieces).filter(([id]) => !removed.has(id))) };
  const score = calculateScore(groups, 1);
  const event: ResolutionEvent = { type: 'clear', removed: ids.map(id => board.pieces[id]), score,
    cascade: 1, cells: [], movements: [], added: [], scoreDelta: score.delta };
  return { board, transition: { event, after, progress } };
}

it('awards tiers per connected group, never by summing separate triples', () => {
  const frame = fixture([3, 4, 5]);
  const tiles = projectTiles(frame);
  expect(tiles[0].scale).toBeCloseTo(1.2);
  expect(tiles[3].scale).toBeCloseTo(1.4);
  expect(tiles[7].scale).toBeCloseTo(1.6);
  expect(tiles[12]).toMatchObject({ scale: 1, alpha: 1, rotation: 0 });
  expect(eventDuration(fixture([3, 3]).transition!.event)).toBe(190);
  expect(eventDuration(fixture([4]).transition!.event)).toBe(300);
  expect(eventDuration(fixture([5]).transition!.event)).toBe(460);
  expect(eventDuration(fixture([8]).transition!.event)).toBe(460);
});

it('uses fade only for reduced motion and keeps tiered movement bounded', () => {
  for (const size of [3, 4, 5, 12]) for (const progress of [0, .15, .32, .6, .9, 1]) {
    const frame = fixture([size], progress);
    for (const tile of projectTiles(frame)) {
      expect(tile.alpha).toBeGreaterThanOrEqual(0); expect(tile.alpha).toBeLessThanOrEqual(1);
      expect(tile.scale).toBeGreaterThan(0); expect(tile.scale).toBeLessThanOrEqual(1.6);
    }
    expect(projectTiles(frame, true)[0]).toMatchObject({ scale: 1, rotation: 0, y: 0, alpha: 1 - progress });
  }
});

it('reuses burst geometry, distinguishes tiers and clears on navigation frames or reduced motion', () => {
  const fx = new MatchBurstFx(), views = [...fx.root.children];
  fx.update(fixture([3, 4, 5]), false);
  expect(views.filter(view => view.visible)).toHaveLength(2);
  expect(views[0].children.filter(child => child.visible)).toHaveLength(9); // Ring + eight sparks.
  expect(views[1].children.filter(child => child.visible)).toHaveLength(14); // Two rings + twelve sparks.
  const objects = views.flatMap(view => view.children);
  for (let i = 0; i <= 10; i++) fx.update(fixture([4, 5], i / 10), false);
  expect(fx.root.children).toEqual(views);
  expect(views.flatMap(view => view.children)).toEqual(objects);
  fx.update(fixture([4, 5]), true); expect(views.every(view => !view.visible)).toBe(true);
  fx.update(fixture([4, 5]), false);
  fx.update({ board: fixture([3]).board }, false); expect(views.every(view => !view.visible)).toBe(true);
  fx.root.destroy({ children: true });
});
