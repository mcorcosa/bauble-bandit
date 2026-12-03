const clamp = (value: number) => Math.max(0, Math.min(1, value));
const soften = (value: number) => { const t = clamp(value); return t * t * t * (t * (t * 6 - 15) + 10); };

/** A relaxed inhale, a little suspension, a longer exhale, then a quiet rest. */
export function companionBreath(age: number): number {
  const t = Math.max(0, age) % 4600;
  if (t < 1450) return soften(t / 1450);
  if (t < 1630) return 1;
  if (t < 3730) return 1 - soften((t - 1630) / 2100);
  return 0;
}

const JOY_KEYS = [
  // time, vertical offset, width, height, tilt
  [0, 0, 1, 1, 0],
  [75, 3, 1.09, .91, -.025],
  [175, -23, .94, 1.11, .045],
  [300, -27, 1.015, .985, .055],
  [440, 0, 1.12, .88, -.025],
  [530, -5, .975, 1.04, .012],
  [650, 0, 1.015, .985, 0],
  [900, 0, 1, 1, 0],
] as const;

/** Anticipation, takeoff, hang time, soft landing and a small secondary settle. */
export function companionJoy(age: number, strength = 1) {
  if (age <= 0 || age >= 900) return { y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
  const power = Math.max(0, Math.min(1.4, strength));
  let i = 1;
  while (JOY_KEYS[i][0] < age) i++;
  const from = JOY_KEYS[i - 1], to = JOY_KEYS[i];
  const t = soften((age - from[0]) / (to[0] - from[0]));
  const mix = (index: 1 | 2 | 3 | 4) => from[index] + (to[index] - from[index]) * t;
  return { y: mix(1) * power, scaleX: 1 + (mix(2) - 1) * power,
    scaleY: 1 + (mix(3) - 1) * power, rotation: mix(4) * power };
}

export const COMPANION_DANCE_MS = 3100;
const DANCE_KEYS = [
  // time, side step, lift, width, height, tilt
  [650, 0, 0, 1.015, .985, 0],
  [870, -4, -5, .98, 1.04, -.07],
  [1070, -7, 0, 1.08, .92, -.09],
  [1280, 0, -8, .96, 1.06, .015],
  [1500, 7, 0, 1.07, .93, .09],
  [1720, 4, -5, .98, 1.035, .06],
  [1950, -6, 0, 1.065, .935, -.085],
  [2190, 0, -9, .97, 1.045, -.015],
  [2420, 5, 0, 1.055, .945, .07],
  [2650, -3, -3, .99, 1.02, -.045],
  [2880, 0, 0, 1.01, .99, .012],
  [3100, 0, 0, 1, 1, 0],
] as const;

/** The first happy jump flows into alternating side steps and a gentle final settle. */
export function companionDance(age: number, strength = 1) {
  if (age <= 650) return { x: 0, ...companionJoy(age, strength) };
  if (age >= COMPANION_DANCE_MS) return { x: 0, ...companionJoy(0) };
  const power = Math.max(0, Math.min(1.4, strength));
  let i = 1; while (DANCE_KEYS[i][0] < age) i++;
  const from = DANCE_KEYS[i - 1], to = DANCE_KEYS[i], t = soften((age - from[0]) / (to[0] - from[0]));
  const mix = (index: 1 | 2 | 3 | 4 | 5) => from[index] + (to[index] - from[index]) * t;
  return { x: mix(1) * power, y: mix(2) * power, scaleX: 1 + (mix(3) - 1) * power,
    scaleY: 1 + (mix(4) - 1) * power, rotation: mix(5) * power };
}
