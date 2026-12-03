// Time, size, extra size per tier, width, height, lift, tilt, opacity.
const POP_KEYS = [
  [0, 1, 0, 1, 1, 0, 0, 1],
  [.2, 1, 0, 1.18, .8, 0, -.045, 1],
  [.42, 1.2, .2, .88, 1.14, -.14, .07, 1],
  [.56, 1.15, .2, 1.08, .94, -.22, .025, 1],
  [.74, .82, .13, 1.1, .9, -.18, -.025, .8],
  [1, .12, 0, .72, 1.22, -.3, .12, 0],
] as const;
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Confirmed clear only: gather weight, spring up, round out, then pop away. */
export function tilePopPose(progress: number, size: number, direction = 1) {
  const t = Math.max(0, Math.min(1, progress)), tier = size >= 5 ? 2 : size === 4 ? 1 : 0;
  let i = 1;
  while (i < POP_KEYS.length - 1 && POP_KEYS[i][0] < t) i++;
  const from = POP_KEYS[i - 1], to = POP_KEYS[i], phase = ease((t - from[0]) / (to[0] - from[0]));
  const mix = (index: 1 | 2 | 3 | 4 | 5 | 6 | 7) => from[index] + (to[index] - from[index]) * phase;
  const scale = mix(1) + mix(2) * tier, stretchY = mix(4);
  const planted = 1 - ease(Math.max(0, Math.min(1, (t - .2) / .22)));
  return { scale, stretchX: mix(3), stretchY,
    y: mix(5) * (1 + tier * .45) + (1 - scale * stretchY) * .38 * planted,
    rotation: mix(6) * direction * (1 + tier * .35), alpha: mix(7) };
}
