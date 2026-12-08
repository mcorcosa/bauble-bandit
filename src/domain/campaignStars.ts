import type { CampaignLevelId } from './campaignLevels';

interface CampaignStarTuning {
  readonly target: number;
  readonly openingStars: number;
}

export const CAMPAIGN_STARS: Readonly<Partial<Record<CampaignLevelId, CampaignStarTuning>>> = {
  35: { target: 2, openingStars: 1 },
  36: { target: 3, openingStars: 1 },
  38: { target: 3, openingStars: 1 },
  39: { target: 3, openingStars: 1 },
  40: { target: 3, openingStars: 1 },
  45: { target: 3, openingStars: 1 },
  48: { target: 3, openingStars: 1 },
  49: { target: 3, openingStars: 1 },
  50: { target: 3, openingStars: 1 },
  54: { target: 3, openingStars: 1 },
  56: { target: 3, openingStars: 1 },
  58: { target: 3, openingStars: 1 },
  60: { target: 3, openingStars: 1 },
  61: { target: 4, openingStars: 1 },
  64: { target: 3, openingStars: 1 },
  65: { target: 4, openingStars: 1 },
  67: { target: 3, openingStars: 1 },
  68: { target: 4, openingStars: 1 },
  70: { target: 4, openingStars: 1 },
  73: { target: 4, openingStars: 1 },
  74: { target: 4, openingStars: 1 },
  75: { target: 4, openingStars: 1 },
  78: { target: 4, openingStars: 1 },
  80: { target: 4, openingStars: 1 },
  81: { target: 4, openingStars: 1 },
  83: { target: 3, openingStars: 1 },
  84: { target: 4, openingStars: 1 },
  86: { target: 3, openingStars: 1 },
  88: { target: 4, openingStars: 1 },
  90: { target: 4, openingStars: 1 },
  91: { target: 4, openingStars: 1 },
  93: { target: 4, openingStars: 1 },
  94: { target: 5, openingStars: 2 },
  95: { target: 5, openingStars: 2 },
  97: { target: 4, openingStars: 1 },
  99: { target: 5, openingStars: 2 },
  100: { target: 6, openingStars: 2 },
};
