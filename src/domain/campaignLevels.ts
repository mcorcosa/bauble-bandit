import { CAMPAIGN_EXPANSION } from './campaignExpansion';
import type { DEFAULT_COLORS } from './index';

export const PRE_EXPANSION_LAST_LEVEL = 50;
export const PRE_EXTENSION_LAST_LEVEL = 100;
export const LAST_CAMPAIGN_LEVEL = 200;
export type PreExpansionCampaignLevelId =
  | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
  | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20
  | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30
  | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40
  | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | typeof PRE_EXPANSION_LAST_LEVEL;
export type LateCampaignLevelId =
  | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60
  | 61 | 62 | 63 | 64 | 65 | 66 | 67 | 68 | 69 | 70
  | 71 | 72 | 73 | 74 | 75 | 76 | 77 | 78 | 79 | 80
  | 81 | 82 | 83 | 84 | 85 | 86 | 87 | 88 | 89 | 90
  | 91 | 92 | 93 | 94 | 95 | 96 | 97 | 98 | 99 | typeof PRE_EXTENSION_LAST_LEVEL;
export type ExtensionCampaignLevelId =
  | 101 | 102 | 103 | 104 | 105 | 106 | 107 | 108 | 109 | 110
  | 111 | 112 | 113 | 114 | 115 | 116 | 117 | 118 | 119 | 120
  | 121 | 122 | 123 | 124 | 125 | 126 | 127 | 128 | 129 | 130
  | 131 | 132 | 133 | 134 | 135 | 136 | 137 | 138 | 139 | 140
  | 141 | 142 | 143 | 144 | 145 | 146 | 147 | 148 | 149 | 150
  | 151 | 152 | 153 | 154 | 155 | 156 | 157 | 158 | 159 | 160
  | 161 | 162 | 163 | 164 | 165 | 166 | 167 | 168 | 169 | 170
  | 171 | 172 | 173 | 174 | 175 | 176 | 177 | 178 | 179 | 180
  | 181 | 182 | 183 | 184 | 185 | 186 | 187 | 188 | 189 | 190
  | 191 | 192 | 193 | 194 | 195 | 196 | 197 | 198 | 199 | typeof LAST_CAMPAIGN_LEVEL;
export type CampaignLevelId = PreExpansionCampaignLevelId | LateCampaignLevelId | ExtensionCampaignLevelId;
export type CampaignColor = typeof DEFAULT_COLORS[number];

export type CampaignColorGoal = { readonly color: CampaignColor; readonly kind?: never; readonly target: number };
export type CampaignGoal = CampaignColorGoal |
  { readonly kind: 'points' | 'stars'; readonly color?: never; readonly target: number };

export interface CampaignLevelDefinition {
  readonly moveBudget: number;
  readonly goals: readonly CampaignGoal[];
  readonly opening: readonly (readonly CampaignColor[])[];
  readonly refillSeed: number;
}

/** Rows are listed top to bottom. Seeds start the refill stream for the first accepted move. */
export const LEGACY_CAMPAIGN_LEVELS: Readonly<Record<PreExpansionCampaignLevelId, CampaignLevelDefinition>> = {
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
  ...CAMPAIGN_EXPANSION,
};
