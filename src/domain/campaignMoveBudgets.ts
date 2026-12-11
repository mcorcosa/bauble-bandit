import type { CampaignLevelId } from './campaignLevels';

/** Current budgets for the levels adjusted after revision 11. */
export const CAMPAIGN_MOVE_BUDGETS: Readonly<Partial<Record<CampaignLevelId, number>>> = {
  20: 15,
  23: 13,
  26: 15,
  29: 16,
  33: 15,
  54: 17,
  61: 17,
  76: 19,
  84: 20,
  87: 20,
  95: 22,
  98: 21,
  103: 20,
  113: 19,
  127: 23,
  138: 20,
  140: 24,
  149: 20,
  155: 20,
  164: 21,
  175: 21,
  197: 22,
};
