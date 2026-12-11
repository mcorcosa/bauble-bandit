/** Keep the board locked for the full celebration after the last checklist arrival. */
export const CAMPAIGN_WIN_HOLD_MS = 2000;

export function winExitOpacity(age: number): number {
  return Math.max(0, Math.min(1, (CAMPAIGN_WIN_HOLD_MS - age) / 135));
}
