import {
  LEGACY_CAMPAIGN_LEVELS, PRE_EXTENSION_LAST_LEVEL, type CampaignColor, type CampaignLevelDefinition, type CampaignLevelId,
  type ExtensionCampaignLevelId, type LateCampaignLevelId, type PreExpansionCampaignLevelId,
} from './campaignLevels';
import { CAMPAIGN_STARS } from './campaignStars';
import { CAMPAIGN_STAR_QUOTAS } from './campaignStarQuotas';
import { CAMPAIGN_LATE_COLOR_QUOTAS } from './campaignLateColorQuotas';
import { CAMPAIGN_MOVE_BUDGETS } from './campaignMoveBudgets';
import { CAMPAIGN_BOOSTER_OPENINGS } from './campaignBoosterOpenings';
import { CAMPAIGN_OPENINGS } from './campaignOpenings';
import { LATE_CAMPAIGN_OPENINGS } from './campaignLateOpenings';
import { CAMPAIGN_EARLY_COLOR_QUOTAS, LATE_CAMPAIGN_TUNING } from './campaignLateTuning';
import { CAMPAIGN_EXTENSION_OPENINGS } from './campaignExtensionOpenings';
import { CAMPAIGN_EXTENSION_TUNING } from './campaignExtensionTuning';
import {
  CAMPAIGN_REVISION_3_GOALS, CAMPAIGN_REVISION_4_TARGETS, CAMPAIGN_REVISION_5_GOALS, CAMPAIGN_TUNING, type RevisedCampaignLevel,
} from './campaignTuning';
import { DEFAULT_COLORS, attemptCampaignShift, createCampaignAttempt, type CampaignAttempt, type RefillRerolls, type Shift } from './index';
import type { BoosterKind } from './boosters';

export const LEGACY_CAMPAIGN_REVISION = 1;
export const REVISED_CAMPAIGN_REVISION = 2;
export const CAMPAIGN_GOALS_REVISION = 3;
export const CAMPAIGN_SCORE_REVISION = 4;
export const CAMPAIGN_DEBUT_REVISION = 5;
export const LATE_CAMPAIGN_REVISION = 6;
export const CAMPAIGN_STARS_REVISION = 7;
export const CAMPAIGN_BOOSTERS_REVISION = 8;
export const CAMPAIGN_STAR_QUOTA_REVISION = 9;
export const CAMPAIGN_LATE_COLOR_REVISION = 10;
export const CAMPAIGN_EARLY_COLOR_REVISION = 11;
export const CAMPAIGN_MOVE_BUDGET_REVISION = 12;
const DEFINITION_REVISIONS = [
  LEGACY_CAMPAIGN_REVISION, REVISED_CAMPAIGN_REVISION, CAMPAIGN_GOALS_REVISION, CAMPAIGN_SCORE_REVISION, CAMPAIGN_DEBUT_REVISION,
  LATE_CAMPAIGN_REVISION, CAMPAIGN_STARS_REVISION, CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_STAR_QUOTA_REVISION,
  CAMPAIGN_LATE_COLOR_REVISION, CAMPAIGN_EARLY_COLOR_REVISION, CAMPAIGN_MOVE_BUDGET_REVISION,
] as const;
export type CampaignDefinitionRevision = typeof DEFINITION_REVISIONS[number];

export function isCampaignDefinitionRevision(value: unknown): value is CampaignDefinitionRevision {
  return DEFINITION_REVISIONS.some(revision => value === revision);
}

export interface CampaignCue {
  readonly shift: Shift;
  readonly source: number;
  readonly destination: number;
  readonly message: string;
}

export interface CampaignOpening {
  readonly opening: CampaignLevelDefinition['opening'];
  readonly refillSeed: number;
  readonly locked?: readonly number[];
  readonly starred?: readonly number[];
  readonly cue?: CampaignCue;
}

export type CampaignDefinition = CampaignLevelDefinition & CampaignOpening;

const LEGACY_CUES: Readonly<Partial<Record<CampaignLevelId, CampaignCue>>> = {
  1: { shift: { axis: 'row', index: 2, offset: 1 }, source: 13, destination: 14, message: 'Swipe the third row right one space.' },
  2: { shift: { axis: 'column', index: 2, offset: 1 }, source: 2, destination: 8, message: 'Slide the third column down one space.' },
};

export function isRevisedCampaignLevel(level: CampaignLevelId): level is RevisedCampaignLevel {
  return Object.hasOwn(CAMPAIGN_TUNING, level);
}

function isLateCampaignLevel(level: CampaignLevelId): level is LateCampaignLevelId {
  return Object.hasOwn(LATE_CAMPAIGN_TUNING, level);
}

function isExtensionCampaignLevel(level: CampaignLevelId): level is ExtensionCampaignLevelId {
  return level > PRE_EXTENSION_LAST_LEVEL;
}

export function currentCampaignRevision(level: CampaignLevelId): CampaignDefinitionRevision {
  if (Object.hasOwn(CAMPAIGN_MOVE_BUDGETS, level)) return CAMPAIGN_MOVE_BUDGET_REVISION;
  return preBudgetCampaignRevision(level);
}

export function preBudgetCampaignRevision(level: CampaignLevelId): CampaignDefinitionRevision {
  if (Object.hasOwn(CAMPAIGN_EARLY_COLOR_QUOTAS, level)) return CAMPAIGN_EARLY_COLOR_REVISION;
  if (Object.hasOwn(CAMPAIGN_LATE_COLOR_QUOTAS, level)) return CAMPAIGN_LATE_COLOR_REVISION;
  if (Object.hasOwn(CAMPAIGN_STAR_QUOTAS, level)) return CAMPAIGN_STAR_QUOTA_REVISION;
  return level >= 3 ? CAMPAIGN_BOOSTERS_REVISION : preBoostersCampaignRevision(level);
}

export function preBoostersCampaignRevision(level: CampaignLevelId): CampaignDefinitionRevision {
  // The new block was first authored with boosters and has no earlier definition.
  if (isExtensionCampaignLevel(level)) return CAMPAIGN_BOOSTERS_REVISION;
  return CAMPAIGN_STARS[level] ? CAMPAIGN_STARS_REVISION : preStarsCampaignRevision(level);
}

function preStarsCampaignRevision(level: CampaignLevelId): Exclude<CampaignDefinitionRevision, typeof CAMPAIGN_BOOSTERS_REVISION> {
  if (isLateCampaignLevel(level)) return LATE_CAMPAIGN_REVISION;
  if (Object.hasOwn(CAMPAIGN_REVISION_5_GOALS, level)) return CAMPAIGN_DEBUT_REVISION;
  if (Object.hasOwn(CAMPAIGN_REVISION_4_TARGETS, level)) return CAMPAIGN_SCORE_REVISION;
  if (Object.hasOwn(CAMPAIGN_REVISION_3_GOALS, level)) return CAMPAIGN_GOALS_REVISION;
  return isRevisedCampaignLevel(level) ? REVISED_CAMPAIGN_REVISION : LEGACY_CAMPAIGN_REVISION;
}

export function hasCampaignDefinition(level: CampaignLevelId, revision: CampaignDefinitionRevision): boolean {
  if (revision === CAMPAIGN_MOVE_BUDGET_REVISION) return Object.hasOwn(CAMPAIGN_MOVE_BUDGETS, level);
  if (revision === CAMPAIGN_EARLY_COLOR_REVISION) return Object.hasOwn(CAMPAIGN_EARLY_COLOR_QUOTAS, level);
  if (revision === CAMPAIGN_LATE_COLOR_REVISION) return Object.hasOwn(CAMPAIGN_LATE_COLOR_QUOTAS, level);
  if (revision === CAMPAIGN_STAR_QUOTA_REVISION) return Object.hasOwn(CAMPAIGN_STAR_QUOTAS, level);
  if (isExtensionCampaignLevel(level)) {
    return revision === CAMPAIGN_BOOSTERS_REVISION && Object.hasOwn(CAMPAIGN_EXTENSION_OPENINGS, level);
  }
  if (revision === CAMPAIGN_BOOSTERS_REVISION) return level >= 3 && level <= PRE_EXTENSION_LAST_LEVEL;
  if (revision === CAMPAIGN_STARS_REVISION) return Object.hasOwn(CAMPAIGN_STARS, level);
  if (revision === LATE_CAMPAIGN_REVISION) return Object.hasOwn(LATE_CAMPAIGN_OPENINGS, level);
  if (revision === LEGACY_CAMPAIGN_REVISION) return Object.hasOwn(LEGACY_CAMPAIGN_LEVELS, level);
  if (revision === REVISED_CAMPAIGN_REVISION) return isRevisedCampaignLevel(level);
  if (revision === CAMPAIGN_GOALS_REVISION) return Object.hasOwn(CAMPAIGN_REVISION_3_GOALS, level);
  if (revision === CAMPAIGN_SCORE_REVISION) return Object.hasOwn(CAMPAIGN_REVISION_4_TARGETS, level);
  return revision === CAMPAIGN_DEBUT_REVISION && Object.hasOwn(CAMPAIGN_REVISION_5_GOALS, level);
}

export function campaignAttemptRevision(state: CampaignAttempt): CampaignDefinitionRevision {
  return state.definitionRevision ?? LEGACY_CAMPAIGN_REVISION;
}

export function campaignDefinition(
  level: CampaignLevelId, revision = currentCampaignRevision(level),
): CampaignDefinition {
  if (!hasCampaignDefinition(level, revision)) throw new Error('Unknown campaign level or definition revision');
  if (revision === CAMPAIGN_MOVE_BUDGET_REVISION) {
    const prior = campaignDefinition(level, preBudgetCampaignRevision(level));
    return { ...prior, moveBudget: CAMPAIGN_MOVE_BUDGETS[level]! };
  }
  if (revision === CAMPAIGN_EARLY_COLOR_REVISION) {
    return { ...campaignDefinition(level, CAMPAIGN_BOOSTERS_REVISION), goals: [CAMPAIGN_EARLY_COLOR_QUOTAS[level]!] };
  }
  if (revision === CAMPAIGN_LATE_COLOR_REVISION) {
    return { ...campaignDefinition(level, CAMPAIGN_BOOSTERS_REVISION), ...CAMPAIGN_LATE_COLOR_QUOTAS[level]! };
  }
  if (revision === CAMPAIGN_STAR_QUOTA_REVISION) {
    const prior = campaignDefinition(level, CAMPAIGN_BOOSTERS_REVISION);
    const target = CAMPAIGN_STAR_QUOTAS[level]!;
    return { ...prior, goals: prior.goals.map(goal => goal.kind === 'stars' ? { ...goal, target } : goal) };
  }
  if (isExtensionCampaignLevel(level)) {
    const { goals, moveBudget } = CAMPAIGN_EXTENSION_TUNING[level];
    return { goals, moveBudget, ...CAMPAIGN_EXTENSION_OPENINGS[level]! };
  }
  if (revision === CAMPAIGN_BOOSTERS_REVISION) {
    const prior = campaignDefinition(level, preBoostersCampaignRevision(level));
    const authored = CAMPAIGN_BOOSTER_OPENINGS[level];
    if (!authored) return prior;
    const { opening, refillSeed, lesson } = authored;
    return { ...prior, opening, refillSeed, ...(lesson ? { cue: lesson[0] } : {}) };
  }
  if (revision === CAMPAIGN_STARS_REVISION) {
    const prior = campaignDefinition(level, preStarsCampaignRevision(level));
    const { target, openingStars } = CAMPAIGN_STARS[level]!;
    return {
      ...prior,
      goals: prior.goals.map(goal => goal.kind === 'stars' ? { ...goal, target } : goal),
      starred: prior.starred?.slice(0, openingStars),
      ...(level === 35 && prior.cue ? { cue: { ...prior.cue, message: 'Match stars. More appear as baubles refill.' } } : {}),
    };
  }
  if (revision === LEGACY_CAMPAIGN_REVISION) return LEGACY_CAMPAIGN_LEVELS[level as PreExpansionCampaignLevelId];
  if (revision === LATE_CAMPAIGN_REVISION) {
    const lateLevel = level as LateCampaignLevelId;
    const { goals, moveBudget } = LATE_CAMPAIGN_TUNING[lateLevel];
    return { goals, moveBudget, ...LATE_CAMPAIGN_OPENINGS[lateLevel]! };
  }
  const authoredLevel = level as RevisedCampaignLevel;
  const opening = CAMPAIGN_OPENINGS[authoredLevel];
  if (!opening) throw new Error('Missing authored campaign opening for Level ' + level);
  const tuning = CAMPAIGN_TUNING[authoredLevel];
  if (revision === CAMPAIGN_DEBUT_REVISION) {
    return { moveBudget: tuning.moveBudget, goals: CAMPAIGN_REVISION_5_GOALS[authoredLevel]!, ...opening };
  }
  const priorGoals = revision >= CAMPAIGN_GOALS_REVISION
    ? CAMPAIGN_REVISION_3_GOALS[authoredLevel] ?? tuning.goals : tuning.goals;
  const scoreTarget = revision === CAMPAIGN_SCORE_REVISION ? CAMPAIGN_REVISION_4_TARGETS[authoredLevel] : undefined;
  const goals = scoreTarget === undefined ? priorGoals : priorGoals.map(goal =>
    goal.kind === 'points' ? { ...goal, target: scoreTarget } : goal);
  return { moveBudget: tuning.moveBudget, goals, ...opening };
}

export function campaignPolicy(level: CampaignLevelId, revision: CampaignDefinitionRevision): {
  readonly colors: readonly CampaignColor[];
  readonly refillRerolls: RefillRerolls;
} {
  if (revision === CAMPAIGN_MOVE_BUDGET_REVISION) return campaignPolicy(level, preBudgetCampaignRevision(level));
  if (revision > CAMPAIGN_BOOSTERS_REVISION) return campaignPolicy(level, CAMPAIGN_BOOSTERS_REVISION);
  if (isExtensionCampaignLevel(level)) {
    const { excludedColor } = CAMPAIGN_EXTENSION_TUNING[level];
    return { colors: DEFAULT_COLORS.filter(color => color !== excludedColor), refillRerolls: 1 };
  }
  if (revision === CAMPAIGN_BOOSTERS_REVISION) return campaignPolicy(level, preBoostersCampaignRevision(level));
  if (revision === CAMPAIGN_STARS_REVISION) return campaignPolicy(level, preStarsCampaignRevision(level));
  if (revision === LATE_CAMPAIGN_REVISION && isLateCampaignLevel(level)) {
    const { excludedColor } = LATE_CAMPAIGN_TUNING[level];
    return { colors: DEFAULT_COLORS.filter(color => color !== excludedColor), refillRerolls: 1 };
  }
  const size = revision !== LEGACY_CAMPAIGN_REVISION && isRevisedCampaignLevel(level)
    ? CAMPAIGN_TUNING[level].paletteSize : 6;
  return { colors: DEFAULT_COLORS.slice(0, size), refillRerolls: 1 };
}

export function campaignBoosterCeiling(level: CampaignLevelId, revision: CampaignDefinitionRevision): BoosterKind | undefined {
  if (revision < CAMPAIGN_BOOSTERS_REVISION || level < 3) return;
  if (level < 6) return 'bomb';
  if (level < 8) return 'crossburst';
  return 'color-sweep';
}

export function campaignReplenishesStars(level: CampaignLevelId, revision: CampaignDefinitionRevision): boolean {
  if (revision === CAMPAIGN_MOVE_BUDGET_REVISION) return campaignReplenishesStars(level, preBudgetCampaignRevision(level));
  if (revision > CAMPAIGN_BOOSTERS_REVISION) return campaignReplenishesStars(level, CAMPAIGN_BOOSTERS_REVISION);
  if (isExtensionCampaignLevel(level)) {
    return revision === CAMPAIGN_BOOSTERS_REVISION && CAMPAIGN_EXTENSION_TUNING[level].starsAtStart !== undefined;
  }
  return revision === CAMPAIGN_STARS_REVISION ||
    (revision === CAMPAIGN_BOOSTERS_REVISION && preBoostersCampaignRevision(level) === CAMPAIGN_STARS_REVISION);
}

export const CAMPAIGN_LEVELS = Object.fromEntries(
  Object.keys(LEGACY_CAMPAIGN_LEVELS).concat(Object.keys(LATE_CAMPAIGN_OPENINGS), Object.keys(CAMPAIGN_EXTENSION_OPENINGS)).map(key => {
    const level = Number(key) as CampaignLevelId;
    return [level, campaignDefinition(level)];
  }),
) as Readonly<Record<CampaignLevelId, CampaignDefinition>>;

export function campaignOpeningCue(state: CampaignAttempt): CampaignCue | undefined {
  if (state.outcome.status !== 'playing') return;
  const { level } = state;
  const revision = campaignAttemptRevision(state);
  if (revision === CAMPAIGN_BOOSTERS_REVISION && CAMPAIGN_BOOSTER_OPENINGS[level]?.lesson) {
    return boosterLessonCue(state);
  }
  const definition = campaignDefinition(level, revision);
  if (state.movesRemaining !== definition.moveBudget || state.nextId !== state.board.cells.length) return;
  return definition.cue ?? LEGACY_CUES[state.level];
}

const lessonStates = new Map<CampaignLevelId, readonly { before: CampaignAttempt; cue: CampaignCue }[]>();

/** Use the authored cue only while the saved attempt is at the corresponding lesson position. */
function boosterLessonCue(state: CampaignAttempt): CampaignCue | undefined {
  let steps = lessonStates.get(state.level);
  if (!steps) {
    let before = createCampaignAttempt(state.level, CAMPAIGN_BOOSTERS_REVISION);
    const authoredSteps = [];
    for (const cue of CAMPAIGN_BOOSTER_OPENINGS[state.level]?.lesson ?? []) {
      authoredSteps.push({ before, cue });
      const turn = attemptCampaignShift(before, cue.shift);
      if (!turn.accepted) break;
      before = turn.state;
    }
    lessonStates.set(state.level, authoredSteps);
    steps = authoredSteps;
  }
  return steps.find(({ before }) => before.movesRemaining === state.movesRemaining && before.rng === state.rng &&
    before.nextId === state.nextId && before.board.cells.every((id, i) => id === state.board.cells[i]))?.cue;
}

export function campaignTerminalResult(state: CampaignAttempt) {
  if (state.outcome.status === 'playing') return;
  const definitionRevision = campaignAttemptRevision(state);
  const budget = campaignDefinition(state.level, definitionRevision).moveBudget;
  return {
    level: state.level,
    definitionRevision,
    tuningRevision: definitionRevision,
    won: state.outcome.status === 'won',
    lossReason: state.outcome.status === 'retry' ? state.outcome.reason : null,
    budget,
    movesSpent: budget - state.movesRemaining,
    movesLeft: state.movesRemaining,
    score: state.score,
    objectives: state.goals.map(({ kind, color, target, collected }) =>
      ({ kind: kind ?? 'color', ...(color ? { color } : {}), target, collected })),
  };
}
