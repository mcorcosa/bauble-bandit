import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { baubleScoreGlyphs } from '../src/presentation/BaubleScoreGlyphs';

test('score characters have real depth, and the zero keeps its counter open', () => {
  const glyphs = baubleScoreGlyphs();
  expect(new Set(glyphs.map(glyph => glyph.character))).toEqual(new Set('+0123456789'));
  for (const { advance, geometry } of glyphs) {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(max.z - min.z).toBeGreaterThan(.2);
    expect(advance).toBeGreaterThan(.25);
    expect(geometry.attributes.color.count).toBe(geometry.attributes.position.count);
  }
  const zero = glyphs.find(glyph => glyph.character === '0')!.geometry;
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(zero, material);
  const center = zero.boundingBox!.getCenter(new Vector3());
  const ray = new Raycaster(new Vector3(center.x, center.y, 1), new Vector3(0, 0, -1));
  expect(ray.intersectObject(mesh)).toHaveLength(0);
  ray.ray.origin.x = zero.boundingBox!.min.x + .08;
  expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
  material.dispose();
  for (const { geometry } of glyphs) geometry.dispose();
});
