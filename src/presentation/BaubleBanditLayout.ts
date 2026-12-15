import { GAME_LAYOUT, LOGICAL_SCREEN, type LayoutRect } from './layout';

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

export const PORTRAIT_BOOSTER_TRAY = { x: 20, y: 590, width: 350, height: 60 } satisfies LayoutRect;

export interface CampaignLayout {
  screen: { width: number; height: number };
  boardX: number;
  boardY: number;
  hudX: number;
  hudY: number;
  tray: LayoutRect;
  walletY: number;
  walletX: number;
  utilityY: number;
  lesson: LayoutRect;
  landscape: boolean;
}

const portrait: CampaignLayout = {
  screen: LOGICAL_SCREEN,
  boardX: 0, boardY: 0,
  hudX: 0, hudY: 0,
  tray: PORTRAIT_BOOSTER_TRAY, walletY: 665, walletX: 195,
  utilityY: 0,
  lesson: { x: 20, y: 588, width: 350, height: 66 },
  landscape: false,
};

const guidedPortrait: CampaignLayout = {
  ...portrait,
  screen: { width: 390, height: 748 },
  tray: { ...PORTRAIT_BOOSTER_TRAY, y: 660 }, walletY: 731,
};

const landscapeBoardX = 403;
const landscape: CampaignLayout = {
  ...portrait,
  screen: { width: 800, height: 450 },
  boardX: landscapeBoardX, boardY: 3 - BANDIT_CAMPAIGN_LAYOUT.board.y,
  hudX: 9, hudY: 14,
  tray: { ...PORTRAIT_BOOSTER_TRAY, x: landscapeBoardX + BANDIT_CAMPAIGN_LAYOUT.board.x,
    y: 386, width: BANDIT_CAMPAIGN_LAYOUT.board.width, height: 56 },
  walletX: 94, walletY: 356,
  utilityY: 329,
  lesson: { x: 20, y: 211, width: 350, height: 91 },
  landscape: true,
};

const landscapeWithoutLesson: CampaignLayout = {
  ...landscape, hudY: 32, walletY: 277, utilityY: 250,
};

export function campaignLayout(width: number, height: number, guided: boolean): CampaignLayout {
  if (width >= height * 1.24) return guided ? landscape : landscapeWithoutLesson;
  return guided ? guidedPortrait : portrait;
}

export function fitViewport(width: number, height: number, frame: { width: number; height: number }) {
  const scale = Math.min(width / frame.width, height / frame.height) || 1;
  return { scale, x: (width - frame.width * scale) / 2, y: (height - frame.height * scale) / 2 };
}
