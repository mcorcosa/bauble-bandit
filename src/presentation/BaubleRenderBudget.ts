/** A little supersampling based only on the displayed size and device density. */
export function baubleRenderDensity(displayDensity: number): number {
  return Math.min(3, Math.max(1.5, Math.ceil(displayDensity * 1.18 * 4) / 4));
}
