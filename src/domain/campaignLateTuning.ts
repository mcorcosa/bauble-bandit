import type { CampaignColor, CampaignColorGoal, CampaignGoal, CampaignLevelId, LateCampaignLevelId } from './campaignLevels';
import type { CampaignTuning } from './campaignTuning';

interface LateCampaignTuning extends Pick<CampaignTuning, 'moveBudget' | 'goals' | 'ice' | 'starsAtStart'> {
  readonly excludedColor?: 'orange' | 'blue';
}

const color = (color: CampaignColor, target: number): CampaignGoal => ({ color, target });
const points = (target: number): CampaignGoal => ({ kind: 'points', target });
const stars = (target: number): CampaignGoal => ({ kind: 'stars', target });

export const CAMPAIGN_EARLY_COLOR_QUOTAS: Readonly<Partial<Record<CampaignLevelId, CampaignColorGoal>>> = {
  66: { color: 'blue', target: 19 },
  79: { color: 'red', target: 17 },
  98: { color: 'gray', target: 24 },
};

export const LATE_CAMPAIGN_TUNING: Readonly<Record<LateCampaignLevelId, LateCampaignTuning>> = {
  51: { excludedColor: 'orange', moveBudget: 17, goals: [color('cyan', 20), color('pink', 18)] },
  52: { moveBudget: 19, goals: [color('purple', 21), color('red', 17)], ice: { colors: ['red', 'purple'], placement: 'shared-row' } },
  53: { excludedColor: 'blue', moveBudget: 18, goals: [color('gray', 20)], ice: { colors: ['gray'], placement: 'edge' } },
  54: { moveBudget: 18, goals: [stars(2), color('pink', 19)], starsAtStart: 3 },
  55: { excludedColor: 'orange', moveBudget: 19, goals: [color('yellow', 22), color('green', 20)], ice: { colors: ['yellow', 'green'], placement: 'separate-lines' } },
  56: { moveBudget: 19, goals: [stars(2), points(11000)], ice: { colors: ['cyan'], placement: 'interior' }, starsAtStart: 2 },
  57: { excludedColor: 'blue', moveBudget: 19, goals: [color('gray', 22), color('pink', 20), color('yellow', 16)] },
  58: { moveBudget: 20, goals: [color('purple', 23), stars(2)], ice: { colors: ['blue', 'purple'], placement: 'shared-column' }, starsAtStart: 3 },
  59: { excludedColor: 'orange', moveBudget: 19, goals: [points(14000)] },
  60: { moveBudget: 21, goals: [color('red', 22), color('gray', 18), stars(2)], ice: { colors: ['red', 'gray'], placement: 'separate-lines' }, starsAtStart: 3 },
  61: { moveBudget: 18, goals: [stars(3)], starsAtStart: 3 },
  62: { excludedColor: 'orange', moveBudget: 20, goals: [color('cyan', 22), color('green', 20)], ice: { colors: ['cyan', 'green'], placement: 'shared-row' } },
  63: { moveBudget: 20, goals: [color('pink', 22), color('yellow', 18)], ice: { colors: ['pink', 'yellow'], placement: 'separate-lines' } },
  64: { excludedColor: 'blue', moveBudget: 19, goals: [color('purple', 20), stars(2)], ice: { colors: ['purple'], placement: 'edge' }, starsAtStart: 3 },
  65: { moveBudget: 21, goals: [color('gray', 23), stars(3)], ice: { colors: ['gray', 'red'], placement: 'shared-column' }, starsAtStart: 3 },
  66: { excludedColor: 'orange', moveBudget: 20, goals: [points(13500)] },
  67: { moveBudget: 21, goals: [color('orange', 22), color('pink', 21), stars(2)], ice: { colors: ['orange', 'pink'], placement: 'separate-lines' }, starsAtStart: 3 },
  68: { excludedColor: 'blue', moveBudget: 21, goals: [stars(3), points(15000)], ice: { colors: ['green'], placement: 'interior' }, starsAtStart: 3 },
  69: { moveBudget: 21, goals: [color('red', 24), color('blue', 22), color('yellow', 19)] },
  70: { moveBudget: 22, goals: [stars(3), points(13000)], ice: { colors: ['gray', 'purple'], placement: 'separate-lines' }, starsAtStart: 3 },
  71: { excludedColor: 'orange', moveBudget: 19, goals: [color('blue', 22), color('cyan', 20)], ice: { colors: ['blue', 'cyan'], placement: 'shared-row' } },
  72: { moveBudget: 21, goals: [color('purple', 24), color('yellow', 20)], ice: { colors: ['yellow', 'purple'], placement: 'separate-lines' } },
  73: { excludedColor: 'blue', moveBudget: 20, goals: [stars(3), color('pink', 23)], starsAtStart: 3 },
  74: { moveBudget: 21, goals: [color('red', 24), stars(2)], ice: { colors: ['red', 'green'], placement: 'shared-column' }, starsAtStart: 3 },
  75: { moveBudget: 22, goals: [color('cyan', 22), color('gray', 21), stars(3)], ice: { colors: ['cyan', 'gray'], placement: 'separate-lines' }, starsAtStart: 3 },
  76: { excludedColor: 'orange', moveBudget: 20, goals: [points(15000)], ice: { colors: ['blue'], placement: 'edge' } },
  77: { moveBudget: 21, goals: [color('pink', 25), color('orange', 21), color('green', 18)], ice: { colors: ['pink', 'orange'], placement: 'shared-row' } },
  78: { excludedColor: 'blue', moveBudget: 22, goals: [stars(3), color('yellow', 24)], ice: { colors: ['purple', 'yellow'], placement: 'separate-lines' }, starsAtStart: 3 },
  79: { moveBudget: 21, goals: [points(11200)] },
  80: { moveBudget: 22, goals: [stars(3), points(13500)], ice: { colors: ['green', 'blue'], placement: 'separate-lines' }, starsAtStart: 3 },
  81: { moveBudget: 22, goals: [stars(2), color('yellow', 18)], ice: { colors: ['red', 'yellow', 'blue'], placement: 'shared-row' }, starsAtStart: 2 },
  82: { excludedColor: 'orange', moveBudget: 21, goals: [color('gray', 25), color('cyan', 22)], ice: { colors: ['gray'], placement: 'interior' } },
  83: { moveBudget: 22, goals: [color('pink', 24), color('purple', 20), stars(2)], ice: { colors: ['orange', 'pink', 'purple'], placement: 'two-rows-two-columns' }, starsAtStart: 3 },
  84: { excludedColor: 'blue', moveBudget: 21, goals: [stars(3), points(14500)], starsAtStart: 3 },
  85: { moveBudget: 22, goals: [color('blue', 25), color('red', 23)], ice: { colors: ['blue', 'red'], placement: 'separate-lines' } },
  86: { moveBudget: 23, goals: [color('gray', 24), color('green', 21), stars(2)], ice: { colors: ['green', 'cyan', 'gray'], placement: 'separate-lines' }, starsAtStart: 3 },
  87: { excludedColor: 'orange', moveBudget: 22, goals: [color('purple', 26), color('yellow', 23)], ice: { colors: ['yellow', 'purple'], placement: 'shared-column' } },
  88: { moveBudget: 23, goals: [stars(3), points(10300)], ice: { colors: ['pink', 'orange', 'red'], placement: 'two-rows-two-columns' }, starsAtStart: 3 },
  89: { excludedColor: 'blue', moveBudget: 22, goals: [color('green', 26), color('orange', 24), color('gray', 19)] },
  90: { moveBudget: 24, goals: [color('cyan', 26), stars(3)], ice: { colors: ['blue', 'yellow', 'cyan'], placement: 'separate-lines' }, starsAtStart: 3 },
  91: { excludedColor: 'orange', moveBudget: 21, goals: [color('purple', 26), stars(2)], ice: { colors: ['purple'], placement: 'edge' }, starsAtStart: 3 },
  92: { moveBudget: 23, goals: [color('gray', 25), color('orange', 23)], ice: { colors: ['gray', 'orange'], placement: 'separate-lines' } },
  93: { moveBudget: 24, goals: [color('red', 27), color('pink', 24), stars(3)], ice: { colors: ['blue', 'red', 'pink'], placement: 'two-rows-two-columns' }, starsAtStart: 3 },
  94: { excludedColor: 'blue', moveBudget: 20, goals: [stars(3)], starsAtStart: 3 },
  95: { moveBudget: 24, goals: [stars(3), points(11200)], ice: { colors: ['green', 'yellow', 'gray'], placement: 'separate-lines' }, starsAtStart: 3 },
  96: { excludedColor: 'orange', moveBudget: 23, goals: [color('cyan', 27), color('purple', 24)], ice: { colors: ['cyan', 'purple'], placement: 'shared-row' } },
  97: { moveBudget: 24, goals: [color('orange', 26), color('blue', 25), stars(3)], ice: { colors: ['red', 'blue', 'orange'], placement: 'two-rows-two-columns' }, starsAtStart: 3 },
  98: { excludedColor: 'blue', moveBudget: 22, goals: [points(15000)] },
  99: { moveBudget: 24, goals: [color('yellow', 27), stars(3)], ice: { colors: ['yellow', 'green', 'purple'], placement: 'separate-lines' }, starsAtStart: 3 },
  100: { moveBudget: 25, goals: [stars(3), points(15000)], ice: { colors: ['cyan', 'pink', 'gray'], placement: 'separate-lines' }, starsAtStart: 3 },
};
