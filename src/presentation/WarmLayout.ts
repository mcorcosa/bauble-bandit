import { GAME_LAYOUT } from './layout';

/** User-refined Warm header, centered ice badge/bar and unchanged board/cells. */
export const WARM_LAYOUT = {
  screen: { width: 390, height: 680 },
  board: { ...GAME_LAYOUT.board, y: 280 },
  companion: { x: 54, y: 113, size: 124 },
  bubble: { x: 92, y: 61, width: 145, height: 57 },
  score: { x: 288, captionY: 100, numberY: 120, maxWidth: 184 },
  level: { x: 49, captionY: 188, baseline: 220, factorY: 252, scale: 1, contentOffsetY: 0, cubeSize: 54 },
  bar: { x: 88, y: 205, width: 280, height: 30, targetX: 356, targetY: 220 },
} as const;
