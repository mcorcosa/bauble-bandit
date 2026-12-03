import type { DEFAULT_COLORS } from './index';

export type CampaignLevelId = 1 | 2 | 3 | 4 | 5;
export type CampaignColor = typeof DEFAULT_COLORS[0 | 1 | 2 | 3 | 4 | 5];

export interface CampaignGoal {
  readonly color: CampaignColor;
  readonly target: number;
}

export interface CampaignLevelDefinition {
  readonly moveBudget: number;
  readonly goals: readonly CampaignGoal[];
  readonly opening: readonly (readonly CampaignColor[])[];
  readonly refillSeed: number;
}

/** Rows are listed top to bottom. Seeds start the refill stream for the first accepted move. */
export const CAMPAIGN_LEVELS: Readonly<Record<CampaignLevelId, CampaignLevelDefinition>> = {
  1: {
    moveBudget: 4,
    goals: [{ color: 'red', target: 3 }],
    opening: [
      ['red', 'red', 'purple', 'blue', 'green', 'yellow'],
      ['orange', 'orange', 'yellow', 'red', 'purple', 'red'],
      ['green', 'red', 'orange', 'blue', 'blue', 'purple'],
      ['yellow', 'orange', 'red', 'red', 'purple', 'green'],
      ['red', 'green', 'yellow', 'blue', 'orange', 'yellow'],
      ['orange', 'green', 'purple', 'blue', 'red', 'purple'],
    ],
    refillSeed: 4107652438,
  },
  2: {
    moveBudget: 7,
    goals: [{ color: 'blue', target: 6 }],
    opening: [
      ['red', 'green', 'blue', 'orange', 'red', 'orange'],
      ['blue', 'red', 'red', 'blue', 'blue', 'red'],
      ['yellow', 'orange', 'green', 'yellow', 'purple', 'blue'],
      ['orange', 'green', 'orange', 'red', 'green', 'blue'],
      ['green', 'purple', 'red', 'blue', 'purple', 'green'],
      ['blue', 'purple', 'yellow', 'red', 'green', 'orange'],
    ],
    refillSeed: 989235833,
  },
  3: {
    moveBudget: 9,
    goals: [{ color: 'yellow', target: 6 }, { color: 'green', target: 6 }],
    opening: [
      ['red', 'red', 'orange', 'yellow', 'purple', 'orange'],
      ['purple', 'yellow', 'orange', 'yellow', 'orange', 'purple'],
      ['red', 'blue', 'red', 'green', 'purple', 'orange'],
      ['red', 'orange', 'blue', 'green', 'yellow', 'blue'],
      ['green', 'orange', 'red', 'blue', 'yellow', 'purple'],
      ['purple', 'green', 'red', 'green', 'red', 'red'],
    ],
    refillSeed: 366804586,
  },
  4: {
    moveBudget: 11,
    goals: [{ color: 'green', target: 9 }, { color: 'purple', target: 6 }],
    opening: [
      ['red', 'orange', 'red', 'purple', 'yellow', 'orange'],
      ['orange', 'green', 'purple', 'yellow', 'blue', 'blue'],
      ['yellow', 'yellow', 'purple', 'blue', 'purple', 'red'],
      ['green', 'red', 'red', 'green', 'yellow', 'purple'],
      ['purple', 'blue', 'yellow', 'orange', 'yellow', 'green'],
      ['purple', 'yellow', 'green', 'purple', 'green', 'blue'],
    ],
    refillSeed: 2799940581,
  },
  5: {
    moveBudget: 14,
    goals: [{ color: 'red', target: 9 }, { color: 'blue', target: 9 }, { color: 'purple', target: 6 }],
    opening: [
      ['red', 'orange', 'orange', 'red', 'red', 'yellow'],
      ['purple', 'purple', 'yellow', 'orange', 'green', 'yellow'],
      ['orange', 'red', 'yellow', 'purple', 'orange', 'blue'],
      ['yellow', 'green', 'purple', 'orange', 'blue', 'green'],
      ['orange', 'purple', 'orange', 'red', 'yellow', 'orange'],
      ['purple', 'yellow', 'green', 'yellow', 'blue', 'orange'],
    ],
    refillSeed: 1075601032,
  },
};
