import type { Graphics } from 'pixi.js';

type Point = { x: number; y: number };
export const SPARK_GOLD = 0xffb52c;
const CREAM = 0xfff4c3;
export const RUBY_LIGHT = 0xff647d;
export const CROSS_LIGHT = 0xaaffd8;
const GOLD_EDGE = 0xf8cd82;

export function jewelBeam(g: Graphics, origin: Point, head: Point, scale: number): void {
  const trace = () => g.beginPath().moveTo(origin.x, origin.y).lineTo(head.x, head.y);
  trace().stroke({ color: 0x37ad84, alpha: .36, width: 18 * scale, cap: 'round' });
  trace().stroke({ color: CROSS_LIGHT, alpha: .82, width: 9 * scale, cap: 'round' });
  trace().stroke({ color: CREAM, width: 3.1 * scale, cap: 'round' });
}

/** A clipped expanding shockwave with luminous outer ruby and a narrow gilded front. */
export function bellWave(g: Graphics, center: Point, radius: number, scale: number, alpha: number,
  bounds: { left: number; top: number; right: number; bottom: number }): void {
  const ring = () => {
    g.beginPath();
    let joined = false;
    for (let i = 0; i <= 48; i++) {
      const a = i * Math.PI / 24;
      const x = center.x + Math.cos(a) * radius, y = center.y + Math.sin(a) * radius * .9;
      const inside = x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
      if (inside) {
        if (joined) g.lineTo(x, y); else g.moveTo(x, y);
      }
      joined = inside;
    }
    return g;
  };
  ring().stroke({ color: 0xcb294f, alpha: alpha * .32, width: 15 * scale, cap: 'round' });
  ring().stroke({ color: RUBY_LIGHT, alpha: alpha * .86, width: 7 * scale, cap: 'round' });
  ring().stroke({ color: GOLD_EDGE, alpha, width: 2 * scale, cap: 'round' });
}

export function swirlRibbon(g: Graphics, points: readonly Point[], color: number, alpha: number, scale = 1): void {
  if (points.length < 2) return;
  const trace = () => {
    g.beginPath().moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) g.lineTo(point.x, point.y);
    return g;
  };
  trace().stroke({ color, alpha: alpha * .46, width: 6.5 * scale, cap: 'round', join: 'round' });
  trace().stroke({ color: CREAM, alpha, width: 1.65 * scale, cap: 'round', join: 'round' });
}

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
export function contactSparks(g: Graphics, point: Point, age: number, seed: number, reduced = false, size = 1,
  color = SPARK_GOLD): void {
  if (age < 0 || age >= CONTACT_SPARK_MS) return;
  const fade = 1 - age / CONTACT_SPARK_MS;
  const count = reduced ? 4 : 7;
  for (let index = 0; index < count; index++) {
    const a = index * Math.PI * 2 / count + seed * .71;
    const distance = (reduced ? 7 : 6 + (1 - fade ** 2) * (9 + index % 3 * 3)) * size;
    g.beginPath().circle(point.x + Math.cos(a) * distance, point.y + Math.sin(a) * distance,
      (1.3 + index % 3 * .58) * size * (reduced ? 1 : .45 + .55 * fade))
      .fill({ color: index % 2 ? color : CREAM, alpha: fade });
  }
}
