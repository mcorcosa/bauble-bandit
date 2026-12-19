import { GAME_LAYOUT, LOGICAL_SCREEN, type LayoutRect } from './layout';

export const BANDIT_PAPER = 0xf3eee8;
export const BANDIT_INK = 0x104f49;
export const BANDIT_TEAL = 0x17645f;
export const BANDIT_CREAM = 0xfff3dc;
export const BOUGH_INK = 0xffeed0;
export const BOUGH_GOLD = 0xe9c485;
export const BOUGH_PINE = 0x08251b;
export const BOUGH_FONT = ['Georgia', 'Times New Roman', 'serif'];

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

export const PORTRAIT_BOOSTER_TRAY = { x: 16, y: 618, width: 358, height: 72 } satisfies LayoutRect;

export interface CampaignLayout {
  screen: { width: number; height: number };
  boardX: number;
  boardY: number;
  boardScale: number;
  tray: LayoutRect;
  walletY: number;
  walletX: number;
  lesson: LayoutRect;
  landscape: boolean;
}

const portrait: CampaignLayout = {
  screen: { ...LOGICAL_SCREEN, height: 730 },
  boardX: 0, boardY: 0, boardScale: 1,
  tray: PORTRAIT_BOOSTER_TRAY, walletY: 710, walletX: 195,
  lesson: { x: 16, y: 590, width: 358, height: 64 },
  landscape: false,
};

const guidedPortrait: CampaignLayout = {
  ...portrait,
  screen: { width: 390, height: 770 },
  tray: { ...PORTRAIT_BOOSTER_TRAY, y: 660 }, walletY: 752,
};

export const LANDSCAPE_CAMPAIGN = {
  screen: { width: 907, height: 510 },
  board: { x: 482, y: 10, width: 410, height: 410 },
  tray: { x: 482, y: 428, width: 410, height: 76 },
  lesson: { x: 20, y: 394, width: 432, height: 62 },
  utility: { x: 340, y: 460, width: 112, height: 44 },
  status: { x: 20, y: 265, width: 432, height: 112 },
  goalsY: 295,
  wallet: { x: 202, y: 365 },
  achievements: { x: 279, y: 354 },
  notice: { x: 20, y: 460, width: 300, height: 44 },
  art: { x: 125, logoY: 90, mascotY: 137, dismissedLogoY: 148, dismissedMascotY: 214 },
} as const;

const landscapeBoardScale = LANDSCAPE_CAMPAIGN.board.width / BANDIT_CAMPAIGN_LAYOUT.board.width;
const landscape: CampaignLayout = {
  screen: LANDSCAPE_CAMPAIGN.screen,
  boardX: LANDSCAPE_CAMPAIGN.board.x - BANDIT_CAMPAIGN_LAYOUT.board.x * landscapeBoardScale,
  boardY: LANDSCAPE_CAMPAIGN.board.y - BANDIT_CAMPAIGN_LAYOUT.board.y * landscapeBoardScale,
  boardScale: landscapeBoardScale,
  tray: LANDSCAPE_CAMPAIGN.tray,
  walletX: LANDSCAPE_CAMPAIGN.wallet.x, walletY: LANDSCAPE_CAMPAIGN.wallet.y,
  lesson: LANDSCAPE_CAMPAIGN.lesson,
  landscape: true,
};

export function campaignLayout(width: number, height: number, guided: boolean): CampaignLayout {
  if (width >= height * 1.24) return landscape;
  return guided ? guidedPortrait : portrait;
}

export function fitViewport(width: number, height: number, frame: { width: number; height: number }) {
  const scale = Math.min(width / frame.width, height / frame.height) || 1;
  return { scale, x: (width - frame.width * scale) / 2, y: (height - frame.height * scale) / 2 };
}
