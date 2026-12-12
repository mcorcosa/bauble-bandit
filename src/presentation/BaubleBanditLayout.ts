import { GAME_LAYOUT } from './layout';

export const BANDIT_PAPER = 0xf3eee8;
export const BANDIT_INK = 0x104f49;
export const BANDIT_TEAL = 0x17645f;
export const BANDIT_CREAM = 0xfff3dc;

export const BANDIT_LAYOUT = {
  board: { ...GAME_LAYOUT.board, y: 223 },
  score: { x: 21, y: 109, width: 155, height: 33 },
  level: { x: 83, y: 151, width: 93, height: 26 },
  progress: { x: 84, y: 193, width: 91, height: 6, targetX: 171, targetY: 196 },
  controls: {
    hint: { x: 21, y: 150, width: 52, height: 54 },
    menu: { x: 16, y: 611, width: 76, height: 44 },
    sound: { x: 274, y: 611, width: 100, height: 44 },
  },
} as const;

export const BANDIT_CAMPAIGN_LAYOUT = {
  board: { x: 2, y: 204, width: 386, height: 386 },
  cueY: 584,
  statusY: 590,
  controlsY: 626,
} as const;
