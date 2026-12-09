import { Material } from 'three';
import { expect, test } from 'vitest';
import { BLOCKER_STRESS_MS } from '../src/application/BlockerBreakPlayback';
import { baubleIceGeometry, baubleIceLockGeometry, baubleIceMaterial, baubleIcePose } from '../src/presentation/BaubleIceArt';

test('the frozen tile uses a real beveled volume and a separate raised padlock', () => {
  const ice = baubleIceGeometry();
  const lock = baubleIceLockGeometry();
  ice.computeBoundingBox();
  lock.computeBoundingBox();
  expect(ice.boundingBox!.min.toArray()).toEqual([-25.5, -26.5, -24.5]);
  expect(ice.boundingBox!.max.toArray()).toEqual([25.5, 26.5, 24.5]);
  expect(ice.attributes.normal.count).toBeLessThan(400);
  expect(lock.boundingBox!.max.z).toBeGreaterThan(1.3);
  expect(lock.attributes.color.count).toBe(lock.attributes.position.count);
  const material: Material = baubleIceMaterial([]);
  expect(material.transparent).toBe(true);
  expect(material.depthWrite).toBe(false);
  ice.dispose();
  lock.dispose();
  material.dispose();
});

test('the cube flashes on collision and leaves on the existing rupture cue', () => {
  expect(baubleIcePose(1, false)).toEqual({ alpha: 1, scale: 1, stress: 0, flash: 0 });
  expect(baubleIcePose(.25, false)?.scale).toBeCloseTo(1.1444);
  expect(baubleIcePose(1, false, undefined, 60)?.flash).toBeGreaterThan(.9);
  expect(baubleIcePose(1, false, BLOCKER_STRESS_MS - 1)?.stress).toBeGreaterThan(.99);
  expect(baubleIcePose(1, true, BLOCKER_STRESS_MS / 2)?.scale).toBe(1);
  expect(baubleIcePose(1, false, BLOCKER_STRESS_MS)).toBeUndefined();
});
