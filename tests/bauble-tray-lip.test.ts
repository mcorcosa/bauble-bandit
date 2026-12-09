import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { trayLipGeometry } from '../src/presentation/BaubleBoard3DArt';

test('the opaque rim covers all four edges and rolls down to the open deck', () => {
  const edge = 360;
  const geometry = trayLipGeometry(edge);
  const material = new MeshBasicMaterial();
  const rim = new Mesh(geometry, material);
  const ray = new Raycaster(new Vector3(0, 0, 50), new Vector3(0, 0, -1));
  const height = (x: number, y: number) => {
    ray.ray.origin.set(x, y, 50);
    return ray.intersectObject(rim)[0]?.point.z;
  };
  for (const [x, y] of [[10, 180], [350, 180], [180, 10], [180, 350]]) {
    expect(height(x, y)).toBeGreaterThan(17);
  }
  expect(height(18, 180)).toBeLessThan(3);
  expect(height(30, 180)).toBeUndefined();
  expect(height(180, 336)).toBeGreaterThan(3);
  expect(height(180, 24)).toBeUndefined();
  expect(height(180, 180)).toBeUndefined();
  geometry.dispose();
  material.dispose();
});
