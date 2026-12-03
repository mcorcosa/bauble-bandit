export interface LockPose { readonly alpha: number; readonly scale: number; readonly flash: number; readonly flecks: number; readonly spread: number }
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Pure presentation pose; progress is the existing application replay clock (400ms). */
export function lockPose(progress: number, reduced = false, bubbles = false): LockPose {
  const t = Math.max(0, Math.min(1, progress)) * 400;
  if (t >= 400) return { alpha: 1, scale: 1, flash: 0, flecks: 0, spread: 0 };
  if (reduced) return { alpha: 1, scale: 1, flash: bubbles ? 0 : .45 * (1 - t / 400), flecks: 0, spread: 0 };
  if (bubbles) return { alpha: Math.min(1, t / 240), scale: 1 + .15 * Math.max(0, 1 - t / 240), flash: 0, flecks: 0, spread: 0 };
  let scale: number, alpha: number, flash: number;
  if (t < 60) {
    scale = mix(.88, .96, t / 60); alpha = mix(.12, .4, t / 60); flash = mix(.05, .3, t / 60);
  } else if (t < 100) {
    scale = mix(.96, 1.38, (t - 60) / 40); alpha = mix(.4, 1, (t - 60) / 40); flash = mix(.3, 1, (t - 60) / 40);
  } else if (t < 140) {
    scale = mix(1.38, 1.22, (t - 100) / 40); alpha = 1; flash = mix(1, .65, (t - 100) / 40);
  } else if (t < 220) {
    scale = mix(1.22, .96, (t - 140) / 80); alpha = 1; flash = mix(.65, .16, (t - 140) / 80);
  } else if (t < 280) {
    scale = mix(.96, 1.03, (t - 220) / 60); alpha = 1; flash = mix(.16, .08, (t - 220) / 60);
  } else {
    scale = mix(1.03, 1, (t - 280) / 120); alpha = 1; flash = mix(.08, 0, (t - 280) / 120);
  }
  const burst = Math.max(0, Math.min(1, (t - 60) / 180));
  return { alpha, scale, flash, flecks: t < 60 || t >= 240 ? 0 : (1 - burst) ** 2, spread: 27 + 12 * burst };
}
