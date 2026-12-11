import type { ResolutionEvent } from '../domain';

export const BOARD_IMPACT_MS = 420;
const BOARD_IMPACT_GAIN = .25;

/** Session-owned recoil: survives renderer replacement, freezes on pause, never gates input. */
export class BoardImpactPlayback {
  age = BOARD_IMPACT_MS;
  strength = 0;
  direction = 1;
  clear(event: ResolutionEvent, minimumMagnitude = 0): void {
    const groups = event.score?.groups ?? [];
    const largest = Math.max(0, ...groups.map(group => group.ids.length));
    const magnitude = Math.max(minimumMagnitude, event.cascade, groups.length, largest >= 5 ? 3 : 1);
    const ice = event.removed.filter(piece => piece.locked).length;
    if (magnitude < 3) return;
    this.strength = Math.min(3.2, Math.max(ice ? 1.4 + Math.min(3, ice) * .3 : 0, 1 + (magnitude - 2) * .55));
    this.direction = event.cascade % 2 ? 1 : -1;
    this.age = 0;
  }
  advance(milliseconds: number): void { this.age = Math.min(BOARD_IMPACT_MS, this.age + milliseconds); }
  reset(): void { this.age = BOARD_IMPACT_MS; this.strength = 0; }
  pose(reduced = false) {
    if (reduced || this.age >= BOARD_IMPACT_MS || !this.strength)
      return { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
    const age = this.age, power = this.strength * BOARD_IMPACT_GAIN;
    const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
    // Fast outward punch, opposite rebound, then a quiet exact return.
    const pulse = age < 55 ? 1 - (1 - age / 55) ** 3
      : age < 160 ? 1 - 1.4 * smooth((age - 55) / 105)
      : -.4 * (1 - smooth((age - 160) / 260));
    const recoil = Math.sin(Math.min(1, age / BOARD_IMPACT_MS) * Math.PI * 4) * (1 - age / BOARD_IMPACT_MS) ** 2;
    return { x: recoil * 2.4 * power * this.direction, y: -pulse * 1.8 * power,
      scaleX: 1 + .014 * pulse * power, scaleY: 1 + .009 * pulse * power,
      rotation: recoil * .0035 * power * this.direction };
  }
}
