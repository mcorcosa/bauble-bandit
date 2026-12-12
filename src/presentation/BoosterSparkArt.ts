import type { Graphics } from 'pixi.js';

type Point = { x: number; y: number };
export const SPARK_GOLD = 0xffb52c;
const CREAM = 0xfff4c3;

/** Points are ordered from the comet head back along its real path. */
export function comet(g: Graphics, points: readonly Point[], size: number, direction?: Point): void {
  const head = points[0];
  if (!head) return;
  for (let index = points.length - 1; index > 0; index--) {
    const a = points[index - 1], b = points[index];
    const weight = 1 - index / points.length;
    g.beginPath().moveTo(b.x, b.y).lineTo(a.x, a.y)
      .stroke({ color: SPARK_GOLD, width: size * (0.25 + 1.15 * weight), alpha: weight, cap: 'round' });
  }
  if (direction) {
    const point = (forward: number, side: number) => [head.x + size * (direction.x * forward - direction.y * side),
      head.y + size * (direction.y * forward + direction.x * side)];
    g.beginPath().poly([...point(0, 0), ...point(-2.2, 1.22), ...point(-1.65, 0), ...point(-2.2, -1.22)])
      .fill(CREAM).stroke({ color: 0xc87b25, width: size * .22, join: 'round' });
  } else {
    g.beginPath().circle(head.x, head.y, size).fill({ color: SPARK_GOLD, alpha: .73 });
    g.beginPath().circle(head.x, head.y, size * .59).fill(CREAM);
  }
}

export function sparkDust(g: Graphics, points: readonly Point[], age: number, seed = 0): void {
  for (const [index, point] of points.entries()) {
    const a = seed + index * 2.4 + Math.floor(age / 55) * .34;
    const distance = 3 + index * 2.25;
    g.beginPath().circle(point.x + Math.cos(a) * distance, point.y + Math.sin(a) * distance, 1.3 - index * .13)
      .fill({ color: index % 2 ? SPARK_GOLD : CREAM, alpha: .8 - index * .16 });
  }
}

export const CONTACT_SPARK_MS = 142;
export function contactSparks(g: Graphics, point: Point, age: number, seed: number, reduced = false, size = 1): void {
  if (age < 0 || age >= CONTACT_SPARK_MS) return;
  const fade = 1 - age / CONTACT_SPARK_MS;
  const count = reduced ? 4 : 7;
  for (let index = 0; index < count; index++) {
    const a = index * Math.PI * 2 / count + seed * .71;
    const distance = (reduced ? 7 : 6 + (1 - fade ** 2) * (9 + index % 3 * 3)) * size;
    g.beginPath().circle(point.x + Math.cos(a) * distance, point.y + Math.sin(a) * distance,
      (1.3 + index % 3 * .58) * size * (reduced ? 1 : .45 + .55 * fade))
      .fill({ color: index % 2 ? SPARK_GOLD : CREAM, alpha: fade });
  }
}
