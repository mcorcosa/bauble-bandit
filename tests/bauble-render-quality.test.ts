import { expect, test } from 'vitest';
import { baubleGeometry } from '../src/presentation/BaubleBoard3DArt';
import { baubleRenderDensity } from '../src/presentation/BaubleRenderBudget';

test('supersampling depends on the display size and stays within the fixed limits', () => {
  expect(baubleRenderDensity(.75)).toBe(1.5);
  expect(baubleRenderDensity(1)).toBe(1.5);
  expect(baubleRenderDensity(2)).toBe(2.5);
  expect(baubleRenderDensity(3)).toBe(3);
});

test('the bauble mesh uses fewer than half the previous tessellation indices', () => {
  const geometry = baubleGeometry();
  geometry.computeBoundingBox();
  expect(geometry.index!.count).toBeLessThan(5976 / 2);
  expect(geometry.boundingBox!.max.x - geometry.boundingBox!.min.x).toBeCloseTo(47.6, 3);
  geometry.dispose();
});
