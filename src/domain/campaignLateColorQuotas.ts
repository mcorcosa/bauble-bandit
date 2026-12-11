import type { CampaignColorGoal, CampaignLevelId } from './campaignLevels';

interface LateColorTuning {
  readonly goals: readonly CampaignColorGoal[];
  readonly moveBudget?: number;
}

/** Color quotas replacing selected late score goals. Most retain the original move budget. */
export const CAMPAIGN_LATE_COLOR_QUOTAS: Readonly<Partial<Record<CampaignLevelId, LateColorTuning>>> = {
  109: { goals: [{ color: 'gray', target: 20 }] },
  115: { goals: [{ color: 'green', target: 19 }] },
  128: { goals: [{ color: 'pink', target: 19 }] },
  129: { goals: [{ color: 'cyan', target: 19 }, { color: 'gray', target: 19 }] },
  134: { goals: [{ color: 'yellow', target: 21 }] },
  142: { goals: [{ color: 'purple', target: 19 }] },
  162: { goals: [{ color: 'red', target: 38 }], moveBudget: 30 },
  177: { goals: [{ color: 'orange', target: 30 }] },
  181: { goals: [{ color: 'gray', target: 35 }], moveBudget: 30 },
  189: { goals: [{ color: 'cyan', target: 20 }] },
  195: { goals: [{ color: 'red', target: 22 }] },
  199: { goals: [{ color: 'blue', target: 23 }] },
};
