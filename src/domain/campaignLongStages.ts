import type { CampaignColor, CampaignLevelId } from './campaignLevels';

interface CampaignLongStage {
  readonly goal: CampaignColor | 'stars' | 'points';
  readonly target: number;
  readonly moveBudget: number;
}

/** Longer stages retain the previous board and raise one of its existing targets. */
export const CAMPAIGN_LONG_STAGES: Readonly<Partial<Record<CampaignLevelId, CampaignLongStage>>> = {
  27: { goal: 'red', target: 23, moveBudget: 22 },
  49: { goal: 'points', target: 15500, moveBudget: 23 },
  66: { goal: 'blue', target: 23, moveBudget: 24 },
  88: { goal: 'points', target: 13800, moveBudget: 27 },
  103: { goal: 'points', target: 18000, moveBudget: 24 },
  121: { goal: 'stars', target: 19, moveBudget: 25 },
  136: { goal: 'pink', target: 26, moveBudget: 28 },
  158: { goal: 'points', target: 20750, moveBudget: 28 },
  182: { goal: 'stars', target: 21, moveBudget: 27 },
};
