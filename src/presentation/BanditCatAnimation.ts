import type { BanditCatRig, CatPose } from './BanditCatRig';

export const CAT_IDLE_PERIOD_MS = 7600;
export const CAT_IDLE_START_MS = 2200;
export const CAT_IDLE_END_MS = 3380;

/** Future clips use the same named channels and return offsets, independent of geometry or saves. */
export function catIdleClip(timeMS: number): CatPose {
  const t = (timeMS % CAT_IDLE_PERIOD_MS) - CAT_IDLE_START_MS;
  if (t < 0 || t > CAT_IDLE_END_MS - CAT_IDLE_START_MS) return {};
  const blink = t < 240 ? Math.sin(Math.PI * t / 240) ** 2 : 0;
  const settle = Math.sin(Math.PI * t / (CAT_IDLE_END_MS - CAT_IDLE_START_MS)) ** 2;
  return {
    'blink.L': { scale: [1, 1 - .96 * blink, 1] },
    'blink.R': { scale: [1, 1 - .96 * blink, 1] },
    'ear.R': { rotation: [0, 0, .035 * settle] },
    'tail.02': { rotation: [0, .025 * settle, 0] },
    'tail.03': { rotation: [0, 0, .03 * settle] },
    'tail.04': { rotation: [0, 0, .04 * settle] },
  };
}

/** No RAF or wall-clock timers: the campaign owns time, visibility and pause. */
export class BanditCatAnimation {
  private elapsed = 0;
  private sample = -1;
  private moving = false;
  private reduced?: boolean;
  constructor(private readonly rig: BanditCatRig) {}

  update(deltaMS: number, reduced: boolean): boolean {
    const preferenceChanged = this.reduced !== reduced;
    this.reduced = reduced;
    if (reduced) {
      if (preferenceChanged) { this.reset(); return true; }
      return false;
    }
    this.elapsed += Math.min(100, Math.max(0, deltaMS));
    const phase = this.elapsed % CAT_IDLE_PERIOD_MS;
    const moving = phase >= CAT_IDLE_START_MS && phase <= CAT_IDLE_END_MS;
    const sample = Math.floor(this.elapsed / (1000 / 24));
    if (!preferenceChanged && ((!moving && !this.moving) || sample === this.sample)) return false;
    this.sample = sample; this.moving = moving;
    this.rig.pose(catIdleClip(sample * 1000 / 24));
    return true;
  }

  reset(): void { this.elapsed = 0; this.sample = -1; this.moving = false; this.rig.reset(); }
}
