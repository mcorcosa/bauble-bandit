import { expect, test } from 'vitest';
import { createCampaignAttempt } from '../src/domain';
import { BaubleSwipeMotion } from '../src/presentation/BaubleSwipeMotion';
import { projectBaublePreview, projectTiles } from '../src/presentation/playProjection';

const board = createCampaignAttempt(1).board;

test('a fast swipe gives the full-size dip and the rise multiple frames', () => {
  const motion = new BaubleSwipeMotion();
  const shift = { axis: 'row', index: 0, offset: 1 } as const;
  const id = board.cells[5];
  const samples = [];
  motion.follow(1);
  while (motion.catchingUp) {
    motion.advance(1000 / 60);
    const preview = { shift, offset: motion.offset };
    const tiles = projectBaublePreview(projectTiles({ board, preview }), { preview });
    const tile = tiles.find(tile => tile.id === id && tile.x > -.5 && tile.x < 5.5)!;
    samples.push({ offset: motion.offset, tuck: tile.wrap?.tuck ?? 0, scale: tile.scale });
  }
  expect(samples).toHaveLength(9);
  expect(samples.filter(s => s.offset < .31 && s.tuck > 0 && s.scale === 1)).toHaveLength(2);
  expect(samples.filter(s => s.offset > .5 && s.offset < .69 && s.tuck > 0)).toHaveLength(2);
  expect(samples.filter(s => s.offset < .5 && s.scale < .9)).toHaveLength(1);
  expect(samples.at(-1)).toEqual({ offset: 1, tuck: 0, scale: 1 });
});

test('rapid multi-cell and reversed swipes catch up to the exact input within the time cap', () => {
  const motion = new BaubleSwipeMotion();
  motion.follow(4);
  motion.advance(60);
  expect(motion.offset).toBe(1.5);
  motion.follow(-3);
  motion.advance(159);
  expect(motion.offset).toBeGreaterThan(-3);
  motion.advance(1);
  expect(motion.offset).toBe(-3);
  expect(motion.catchingUp).toBe(false);
  motion.reset();
  expect(motion.offset).toBe(0);
});

test('a baked swipe approaches the target smoothly within the original time cap', () => {
  const motion = new BaubleSwipeMotion(true);
  motion.follow(4);
  motion.advance(40);
  expect(motion.offset).toBe(1.75);
  motion.follow(-3);
  expect(motion.offset).toBe(1.75);
  motion.advance(159);
  expect(motion.catchingUp).toBe(true);
  expect(motion.offset).toBeGreaterThan(-3);
  motion.advance(1);
  expect(motion.offset).toBe(-3);
});

test.each(['row', 'column'] as const)('a wrapped 3D %s tucks at both edges and is whole when settled', axis => {
  const shift = { axis, index: 0, offset: 1 };
  const id = board.cells[axis === 'row' ? 5 : 30];
  function tilesAt(offset: number) {
    const preview = { shift, offset };
    const flat = projectTiles({ board, preview });
    return { flat, depth: projectBaublePreview(flat, { preview }) };
  }

  const inside = (offset: number) => tilesAt(offset).depth.find(tile => {
    const center = (axis === 'row' ? tile.x : tile.y) + .5;
    return tile.id === id && center > 0 && center < 6;
  })!;
  expect(inside(.1)).toMatchObject({ scale: 1, alpha: 1 });
  expect(inside(.3)).toMatchObject({ scale: 1, alpha: 1 });
  expect(inside(.3).wrap?.tuck).toBeGreaterThan(0);
  expect(inside(.3).wrap?.travel).toBeGreaterThan(.5);
  expect(inside(.3).wrap?.tuck).toBeLessThan(.25);
  const exitTile = inside(.4), entryTile = inside(.6);
  expect(entryTile.wrap!.tuck).toBeCloseTo(exitTile.wrap!.tuck);
  expect(exitTile.wrap!.tuck).toBeLessThan(.51);
  expect(inside(.45).wrap!.tuck).toBeGreaterThan(.65);
  expect(inside(.55).wrap!.tuck).toBeCloseTo(inside(.45).wrap!.tuck);
  const axisInset = axis === 'row' ? 'insetX' : 'insetY';
  expect(exitTile.wrap![axisInset]).toBeLessThan(0);
  expect(entryTile.wrap![axisInset]).toBeCloseTo(-exitTile.wrap![axisInset]);
  expect(exitTile.scale).toBeLessThan(.8);
  expect(entryTile.scale).toBeCloseTo(exitTile.scale);
  expect(exitTile.alpha).toBe(1);
  expect(entryTile.alpha).toBe(1);
  const leaving = tilesAt(.4);
  expect(leaving.depth.find(tile => tile.id === board.cells[7])).toBe(leaving.flat.find(tile => tile.id === board.cells[7]));

  const seam = tilesAt(.5).depth.filter(tile => tile.id === id);
  expect(seam).toHaveLength(2);
  expect(seam.every(tile => tile.alpha === 1 && tile.wrap?.tuck === 1 && tile.scale < .5)).toBe(true);
  expect(inside(1)).toMatchObject({ scale: 1, alpha: 1 });
  expect(projectTiles({ board }).every(tile => tile.wrap === undefined)).toBe(true);
});

test('a multi-cell reverse drag hides the same identity at the seam in the other direction', () => {
  const preview = { shift: { axis: 'row', index: 0, offset: -3 } as const, offset: -2.5 };
  const tiles = projectBaublePreview(projectTiles({ board, preview }), { preview });
  expect(tiles.filter(tile => tile.id === board.cells[2]).map(tile => tile.wrap?.tuck)).toEqual([1, 1]);
  expect(tiles.find(tile => tile.id === board.cells[3] && tile.x >= 0)?.scale).toBe(1);
});

test('only potential match IDs light up and grow close to the matching alignment', () => {
  const id = board.cells[21]!;
  const preview = { shift: { axis: 'row', index: 2, offset: 1 } as const, offset: 1 };
  const potentialMatches = [id];
  const flat = projectTiles({ board, preview });
  const matching = projectBaublePreview(flat, { preview, potentialMatches });
  expect(matching.find(tile => tile.id === id)).toMatchObject({ matchGlow: 1, scale: 1.075 });
  expect(matching.find(tile => tile.id === board.cells[23])).toBe(flat.find(tile => tile.id === board.cells[23]));
  expect(projectBaublePreview(flat, { preview, potentialMatches }, true).find(tile => tile.id === id))
    .toMatchObject({ matchGlow: 1, scale: 1 });
  expect(projectBaublePreview(flat, { preview: { ...preview, offset: .86 }, potentialMatches }).find(tile => tile.id === id)?.matchGlow)
    .toBeUndefined();
  expect(projectBaublePreview(flat, { potentialMatches })).toBe(flat);
});
