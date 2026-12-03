/** Terminal presentation clock starts only after the final replay step settles. */
export const END_GAME_POPUP_MS = 4150;
export const END_GAME_FALL_MS = 2150;
export const END_GAME_EMPTY_MS = 3600;
export interface TerminalHeadlinePose { visible: boolean; alpha: number; scale: number; y: number }
export function terminalHeadline(elapsed: number | undefined, reduced = false): TerminalHeadlinePose {
  if (elapsed === undefined || elapsed < 650 || elapsed >= 4000) return { visible: false, alpha: 0, scale: 1, y: 154 };
  const age = elapsed - 650, fade = elapsed < 3600 ? 1 : Math.max(0, 1 - (elapsed - 3600) / 400);
  const scale = reduced ? 1 : age < 200 ? .85 + .28 * (1 - (1 - age / 200) ** 2)
    : age < 400 ? 1.13 - .13 * (age - 200) / 200 : 1;
  return { visible: true, alpha: Math.min(1, age / (reduced ? 200 : 120)) * fade,
    scale, y: reduced ? 154 : 164 - 10 * Math.min(1, age / 400) };
}
/** Identity/cell-only variation, deliberately independent of all game RNG. Closed-form gravity. */
export function terminalTile(index: number, id: string, elapsed: number, reduced = false) {
  if (reduced) return { x: 0, y: 0, rotation: 0, alpha: 1 - Math.max(0, Math.min(1, (elapsed - END_GAME_FALL_MS) / 1450)) };
  let hash = index + 1;
  for (let i = 0; i < id.length; i++) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
  const stagger = (index * 73 + hash % 97) % 426;
  const time = Math.max(0, Math.min(1, (elapsed - END_GAME_FALL_MS - stagger) / 1025));
  const row = Math.floor(index / 6), distance = 420 + (5 - row) * 12;
  return { x: (hash % 13 - 6) * time / 60, y: distance * time * time / 60,
    rotation: (hash % 19 - 9) * Math.PI / 180 * time * time, alpha: 1 };
}
