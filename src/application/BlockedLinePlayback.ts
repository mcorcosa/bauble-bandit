import type { Shift } from '../domain';
export const BLOCKED_LINE_MS = 320;
export const FROZEN_BUBBLE_MS = 900;
export interface BlockedLineReaction {
  axis: Shift['axis']; index: number; direction: number; elapsed: number;
  readonly lockIds: readonly string[]; readonly nearestId: string;
}
/** Closed-form resistance/impact; no command, board mutation or game randomness. */
export function blockedLinePose(elapsed: number, reduced = false) {
  const time = Math.max(0, Math.min(BLOCKED_LINE_MS, elapsed));
  if (time >= BLOCKED_LINE_MS) return { offset: 0, flash: 0, flakes: 0, spread: 0, drop: 0 };
  if (reduced) return { offset: 0, flash: .7 * (1 - time / BLOCKED_LINE_MS), flakes: 0, spread: 0, drop: 0 };
  const spring = Math.max(0, (time - 80) / 240);
  const offset = time < 80 ? 9 * (1 - (1 - time / 80) ** 2)
    : 9 * (1 - spring) ** 2 * Math.cos(spring * Math.PI * 2);
  const burst = Math.max(0, Math.min(1, (time - 35) / 285));
  return { offset, flash: time < 70 ? .75 + .25 * time / 70 : Math.max(0, 1 - (time - 70) / 250),
    flakes: time < 35 ? 0 : (1 - burst) ** 1.5, spread: 18 + 9 * burst, drop: -18 + 38 * burst * burst };
}
