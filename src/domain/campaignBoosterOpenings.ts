import type { CampaignCue, CampaignOpening } from './campaignDifficulty';
import type { CampaignLevelId } from './campaignLevels';

interface CampaignBoosterOpening extends CampaignOpening {
  readonly lesson?: readonly CampaignCue[];
}

/** Authored starts for the booster tutorials and practice. */
export const CAMPAIGN_BOOSTER_OPENINGS: Readonly<Partial<Record<CampaignLevelId, CampaignBoosterOpening>>> = {
  3: {
    opening: [
      ['red', 'purple', 'green', 'red', 'blue', 'orange'],
      ['blue', 'blue', 'yellow', 'green', 'green', 'orange'],
      ['orange', 'purple', 'green', 'purple', 'orange', 'yellow'],
      ['green', 'yellow', 'green', 'yellow', 'purple', 'red'],
      ['yellow', 'green', 'orange', 'green', 'red', 'purple'],
      ['green', 'purple', 'orange', 'green', 'blue', 'red'],
    ],
    refillSeed: 614974598,
    lesson: [
      { shift: { axis: 'row', index: 1, offset: -1 },
        source: 9, destination: 8, message: 'Match 5 joined baubles to make a Bomb.' },
      { shift: { axis: 'row', index: 3, offset: 1 },
        source: 20, destination: 21, message: 'Match the Bomb to blast nearby baubles.' },
    ],
  },
  4: {
    opening: [
      ['red', 'purple', 'orange', 'purple', 'green', 'blue'],
      ['red', 'blue', 'yellow', 'blue', 'red', 'green'],
      ['purple', 'red', 'red', 'green', 'yellow', 'purple'],
      ['green', 'orange', 'purple', 'orange', 'red', 'orange'],
      ['red', 'purple', 'orange', 'green', 'orange', 'yellow'],
      ['red', 'green', 'blue', 'green', 'blue', 'red'],
    ],
    refillSeed: 2986184845,
  },
  6: {
    opening: [
      ['orange', 'blue', 'orange', 'yellow', 'blue', 'yellow'],
      ['blue', 'orange', 'blue', 'yellow', 'green', 'green'],
      ['yellow', 'red', 'red', 'purple', 'yellow', 'blue'],
      ['orange', 'yellow', 'blue', 'red', 'red', 'green'],
      ['orange', 'green', 'red', 'blue', 'blue', 'green'],
      ['red', 'green', 'red', 'yellow', 'purple', 'blue'],
    ],
    refillSeed: 1767858563,
    lesson: [
      { shift: { axis: 'row', index: 3, offset: -1 },
        source: 21, destination: 20, message: 'Match 6 joined baubles to make a Crossburst.' },
      { shift: { axis: 'column', index: 1, offset: -1 },
        source: 25, destination: 19, message: 'Match the Crossburst to clear its row and column.' },
    ],
  },
  7: {
    opening: [
      ['yellow', 'green', 'blue', 'red', 'green', 'blue'],
      ['blue', 'purple', 'orange', 'blue', 'orange', 'purple'],
      ['blue', 'purple', 'blue', 'green', 'orange', 'green'],
      ['orange', 'green', 'purple', 'red', 'purple', 'orange'],
      ['purple', 'red', 'blue', 'orange', 'orange', 'blue'],
      ['orange', 'blue', 'purple', 'yellow', 'yellow', 'orange'],
    ],
    refillSeed: 2854467159,
  },
  8: {
    opening: [
      ['blue', 'orange', 'red', 'blue', 'red', 'yellow'],
      ['orange', 'yellow', 'orange', 'orange', 'blue', 'yellow'],
      ['orange', 'red', 'green', 'green', 'orange', 'orange'],
      ['red', 'green', 'yellow', 'orange', 'yellow', 'red'],
      ['yellow', 'red', 'yellow', 'orange', 'purple', 'yellow'],
      ['green', 'orange', 'blue', 'green', 'orange', 'orange'],
    ],
    refillSeed: 294744650,
    lesson: [
      { shift: { axis: 'row', index: 2, offset: -1 },
        source: 14, destination: 13, message: 'Match 7 joined baubles to make a Color Sweep.' },
      { shift: { axis: 'row', index: 4, offset: 1 },
        source: 27, destination: 28, message: 'Match the Sweep to clear every bauble of its color.' },
    ],
  },
  9: {
    opening: [
      ['orange', 'purple', 'yellow', 'yellow', 'purple', 'purple'],
      ['yellow', 'yellow', 'red', 'orange', 'blue', 'green'],
      ['orange', 'red', 'orange', 'blue', 'orange', 'orange'],
      ['orange', 'blue', 'green', 'orange', 'green', 'purple'],
      ['purple', 'yellow', 'red', 'green', 'orange', 'red'],
      ['blue', 'green', 'yellow', 'blue', 'green', 'yellow'],
    ],
    refillSeed: 4233281959,
    lesson: [
      { shift: { axis: 'column', index: 2, offset: 1 },
        source: 2, destination: 8, message: 'Make a Bomb first.' },
      { shift: { axis: 'row', index: 2, offset: -1 },
        source: 14, destination: 13, message: 'Now make a Crossburst near the Bomb.' },
      { shift: { axis: 'row', index: 3, offset: -1 },
        source: 20, destination: 19, message: 'Match one booster to set off the other.' },
    ],
  },
  10: {
    opening: [
      ['green', 'red', 'orange', 'red', 'yellow', 'red'],
      ['yellow', 'orange', 'green', 'red', 'purple', 'purple'],
      ['red', 'purple', 'yellow', 'green', 'blue', 'red'],
      ['red', 'blue', 'red', 'red', 'orange', 'red'],
      ['blue', 'red', 'blue', 'green', 'red', 'orange'],
      ['blue', 'red', 'green', 'orange', 'red', 'purple'],
    ],
    refillSeed: 3801575640,
  },
};
