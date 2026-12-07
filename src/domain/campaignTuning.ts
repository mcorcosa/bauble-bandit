import type { CampaignColor, CampaignGoal, PreExpansionCampaignLevelId } from './campaignLevels';

export type CampaignIcePlacement = 'edge' | 'interior' | 'shared-row' | 'shared-column' | 'separate-lines' | 'two-rows-two-columns';
type CueTarget = { readonly color: CampaignColor } | { readonly thaw: true } | { readonly star: true };

export interface CampaignTuning {
  readonly paletteSize: 7 | 8 | 9;
  readonly moveBudget: number;
  readonly goals: readonly CampaignGoal[];
  readonly ice?: { readonly colors: readonly CampaignColor[]; readonly placement: CampaignIcePlacement };
  readonly starsAtStart?: number;
  readonly starsOutsideIce?: true;
  readonly cue?: CueTarget & { readonly message: string };
}

export type RevisedCampaignLevel = Exclude<PreExpansionCampaignLevelId, 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15>;

const color = (color: CampaignColor, target: number): CampaignGoal => ({ color, target });
const points = (target: number): CampaignGoal => ({ kind: 'points', target });
const stars = (target: number): CampaignGoal => ({ kind: 'stars', target });

export const CAMPAIGN_TUNING: Readonly<Record<RevisedCampaignLevel, CampaignTuning>> = {
  16: { paletteSize: 7, moveBudget: 13, goals: [color('orange', 15)], cue: { color: 'cyan', message: 'Match the cyan dots.' } },
  17: { paletteSize: 7, moveBudget: 13, goals: [color('cyan', 13)] },
  18: { paletteSize: 7, moveBudget: 14, goals: [color('cyan', 14), color('green', 12)] },
  19: { paletteSize: 7, moveBudget: 14, goals: [color('blue', 16), color('red', 14)] },
  20: { paletteSize: 7, moveBudget: 16, goals: [color('cyan', 16), color('yellow', 14), color('orange', 12)] },
  21: { paletteSize: 7, moveBudget: 14, goals: [color('yellow', 12)], ice: { colors: ['yellow'], placement: 'edge' }, cue: { thaw: true, message: 'Match the frozen yellow to break the ice.' } },
  22: { paletteSize: 7, moveBudget: 15, goals: [color('red', 15), color('green', 12)], ice: { colors: ['red'], placement: 'edge' } },
  23: { paletteSize: 7, moveBudget: 14, goals: [color('cyan', 17), color('blue', 14)] },
  24: { paletteSize: 7, moveBudget: 13, goals: [points(3600)] },
  25: { paletteSize: 7, moveBudget: 15, goals: [color('blue', 18), color('orange', 14)], ice: { colors: ['blue'], placement: 'edge' } },
  26: { paletteSize: 7, moveBudget: 16, goals: [color('green', 16), color('cyan', 14), points(4800)] },
  27: { paletteSize: 7, moveBudget: 16, goals: [color('purple', 16), color('red', 15)], ice: { colors: ['purple'], placement: 'interior' } },
  28: { paletteSize: 7, moveBudget: 15, goals: [points(5200)] },
  29: { paletteSize: 7, moveBudget: 17, goals: [color('cyan', 17), color('blue', 15), color('yellow', 12)], ice: { colors: ['cyan'], placement: 'edge' } },
  30: { paletteSize: 7, moveBudget: 17, goals: [color('green', 19), color('purple', 15), points(5600)], ice: { colors: ['green'], placement: 'interior' } },
  31: { paletteSize: 8, moveBudget: 14, goals: [color('blue', 16)], cue: { color: 'pink', message: 'Match the pink scallops.' } },
  32: { paletteSize: 8, moveBudget: 15, goals: [color('pink', 15)] },
  33: { paletteSize: 8, moveBudget: 16, goals: [color('pink', 16), color('red', 14)] },
  34: { paletteSize: 8, moveBudget: 16, goals: [color('orange', 18), color('pink', 14)], ice: { colors: ['orange'], placement: 'edge' } },
  35: { paletteSize: 8, moveBudget: 13, goals: [stars(1)], starsAtStart: 1, cue: { star: true, message: 'Match the bauble with the star badge.' } },
  36: { paletteSize: 8, moveBudget: 15, goals: [stars(1), color('cyan', 15)], starsAtStart: 1 },
  37: { paletteSize: 8, moveBudget: 17, goals: [color('pink', 18), color('purple', 13), points(6200)], ice: { colors: ['purple'], placement: 'edge' } },
  38: { paletteSize: 8, moveBudget: 15, goals: [stars(2)], starsAtStart: 2 },
  39: { paletteSize: 8, moveBudget: 17, goals: [color('yellow', 17), stars(1)], ice: { colors: ['yellow'], placement: 'interior' }, starsAtStart: 1 },
  40: { paletteSize: 8, moveBudget: 18, goals: [color('pink', 19), color('blue', 17), stars(2)], ice: { colors: ['green'], placement: 'edge' }, starsAtStart: 2 },
  41: { paletteSize: 9, moveBudget: 15, goals: [color('red', 18)], cue: { color: 'gray', message: 'Match the gray diamonds.' } },
  42: { paletteSize: 9, moveBudget: 15, goals: [color('gray', 15)] },
  43: { paletteSize: 9, moveBudget: 16, goals: [color('gray', 16), color('orange', 14)], ice: { colors: ['gray'], placement: 'edge' } },
  44: { paletteSize: 9, moveBudget: 18, goals: [color('cyan', 18), color('pink', 16), color('gray', 14)] },
  45: { paletteSize: 9, moveBudget: 18, goals: [stars(2), points(6800)], ice: { colors: ['blue'], placement: 'interior' }, starsAtStart: 2, starsOutsideIce: true },
  46: { paletteSize: 9, moveBudget: 18, goals: [color('red', 18), color('blue', 16)], ice: { colors: ['red', 'blue'], placement: 'shared-row' } },
  47: { paletteSize: 9, moveBudget: 18, goals: [color('gray', 20), color('pink', 17), points(7000)] },
  48: { paletteSize: 9, moveBudget: 19, goals: [color('green', 19), color('purple', 17), stars(1)], ice: { colors: ['green', 'purple'], placement: 'shared-column' }, starsAtStart: 1 },
  49: { paletteSize: 9, moveBudget: 19, goals: [stars(2), color('gray', 19), points(7400)], ice: { colors: ['cyan'], placement: 'edge' }, starsAtStart: 3 },
  50: { paletteSize: 9, moveBudget: 20, goals: [color('gray', 21), color('yellow', 19), stars(2)], ice: { colors: ['yellow', 'gray'], placement: 'separate-lines' }, starsAtStart: 2 },
};

/** Revision 3 changes objectives while retaining the authored revision 2 boards and refill rules. */
export const CAMPAIGN_REVISION_3_GOALS: Readonly<Partial<Record<RevisedCampaignLevel, readonly CampaignGoal[]>>> = {
  26: [color('green', 16), color('cyan', 14)],
  30: [color('green', 19), color('purple', 15)],
  37: [color('pink', 18), color('purple', 13)],
  47: [color('gray', 20), color('pink', 17)],
  49: [stars(2), points(7400)],
};

export const CAMPAIGN_REVISION_4_TARGETS: Readonly<Partial<Record<RevisedCampaignLevel, number>>> = {
  24: 10500,
  28: 13000,
  45: 10500,
  49: 12500,
};

export const CAMPAIGN_REVISION_5_GOALS: Readonly<Partial<Record<RevisedCampaignLevel, readonly CampaignGoal[]>>> = {
  16: [color('cyan', 12)],
  31: [color('pink', 12)],
  41: [color('gray', 9)],
};
