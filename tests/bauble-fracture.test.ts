import { expect, test } from 'vitest';
import { BufferAttribute, Color, Points, Scene, Vector3 } from 'three';
import { baubleFracture, baubleFracturePattern, baubleShardPath, baubleShardPose, MAX_PARTICLES_PER_BAUBLE } from '../src/presentation/BaubleFracture';
import { BaubleShardParticles } from '../src/presentation/BaubleShardParticles';

test('larger matches, simultaneous groups, and cascades make progressively bigger breaks', () => {
  const normal = baubleFracture(3, 1, 1);
  const total = (fracture: ReturnType<typeof baubleFracture>) => fracture.shellCount + fracture.particleCount;
  expect(total(normal)).toBe(9);
  expect(total(baubleFracture(4, 1, 1))).toBe(10);
  expect(total(baubleFracture(5, 1, 1))).toBe(13);
  expect(total(baubleFracture(3, 2, 1))).toBeGreaterThan(total(normal));
  expect(total(baubleFracture(3, 1, 2))).toBeGreaterThan(total(normal));
  const combo = baubleFracture(5, 2, 3);
  expect(total(combo)).toBeGreaterThan(total(baubleFracture(5, 1, 1)));
  expect(combo.reach).toBeGreaterThan(normal.reach);
  expect(baubleFracture(36, 12, 12).particleCount).toBe(MAX_PARTICLES_PER_BAUBLE);
});

test('one reusable point cloud uploads only its live shard particles', () => {
  const scene = new Scene();
  const particles = new BaubleShardParticles(scene, 30, []);
  const cloud = scene.children[0] as Points;
  const positions = cloud.geometry.getAttribute('position');
  if (!(positions instanceof BufferAttribute)) throw new Error('Expected the shared particle position buffer');
  expect(scene.children).toHaveLength(1);
  expect(cloud.isPoints).toBe(true);
  particles.add(new Vector3(1, 2, 3), new Color(0xc04538), 9, 0, .4, true);
  particles.upload(720);
  expect(cloud.visible).toBe(true);
  expect(cloud.geometry.drawRange.count).toBe(1);
  expect(positions.updateRanges).toEqual([{ start: 0, count: 3 }]);
  particles.reset();
  particles.upload(720);
  expect(cloud.visible).toBe(false);
  expect(cloud.geometry.getAttribute('position')).toBe(positions);
  particles.destroy();
});

test('shells spread early, then close at different times with chips lingering and flashing', () => {
  const { lifetimeMs } = baubleFracture(3, 1, 1);
  const shell = (age: number, i = 0) => baubleShardPose(age, lifetimeMs, i, false);
  const chip = (age: number) => baubleShardPose(age, lifetimeMs, 0, true);
  expect(shell(0)).toMatchObject({ scale: 1, scatter: 0 });
  expect(chip(0).scale).toBe(0);
  expect(shell(90).scatter).toBeGreaterThan(.75);
  expect(shell(90).scale).toBe(1);
  expect(shell(160).scale).toBeLessThan(.7);
  expect(shell(160, 3).scale).toBeGreaterThan(shell(160).scale);
  expect(chip(180).glint).toBeGreaterThan(.9);
  expect(shell(195).scale).toBe(0);
  expect(chip(195).scale).toBeGreaterThan(0);
  expect(chip(lifetimeMs)).toMatchObject({ scale: 0, scatter: 1 });
});

test('fracture patterns are replay-stable, change between cascades, and move differently', () => {
  const cells = [14, 20, 26];
  const patterns = [1, 2, 3].map(cascade => baubleFracturePattern(cells, cascade, 0));
  expect(new Set(patterns.map(pattern => pattern.style))).toEqual(new Set(['burst', 'spiral', 'split']));
  expect(baubleFracturePattern([...cells].reverse(), 1, 0)).toEqual(patterns[0]);
  const pattern = patterns.find(item => item.style === 'split')!;
  const right = baubleShardPath(pattern, .9, .12, .23);
  const left = baubleShardPath(pattern, 2.4, .12, .23);
  expect(right).toMatchObject({ x: 1, y: 0 });
  expect(left.x).toBe(-1);
  const burst = baubleShardPath(patterns.find(item => item.style === 'burst')!, 0, .45, .76);
  const spiral = baubleShardPath(patterns.find(item => item.style === 'spiral')!, 0, .45, .76);
  expect(spiral.lift).toBeGreaterThan(burst.lift);
  expect(Math.abs(spiral.y)).toBeGreaterThan(.9);
  expect(burst.y).toBe(0);
});
