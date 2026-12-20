import { expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  CAMPAIGN_LEVELS, LAST_CAMPAIGN_LEVEL, SIZE, assertBoard, attemptCampaignShift,
  createCampaignAttempt, findMatches, isLineLocked, legalMoves, retryCampaignAttempt,
  type CampaignAttempt, type CampaignColor, type CampaignLevelId, type Piece, type Shift,
} from '../../src/domain/index';
import {
  campaignAttemptRevision, campaignBoosterCeiling, campaignDefinition, campaignOpeningCue, campaignPolicy, currentCampaignRevision, LATE_CAMPAIGN_REVISION,
  campaignReplenishesStars, preBoostersCampaignRevision, CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_STAR_QUOTA_REVISION,
  CAMPAIGN_EARLY_COLOR_REVISION, CAMPAIGN_LATE_COLOR_REVISION, CAMPAIGN_MOVE_BUDGET_REVISION,
  CAMPAIGN_LENGTH_REVISION, CAMPAIGN_LEVEL_18_RELIEF_REVISION, CAMPAIGN_LONG_STAGE_REVISION, LEGACY_CAMPAIGN_REVISION,
  CAMPAIGN_STAR_INCREASE_REVISION,
  CAMPAIGN_LEVEL_59_SCORE_REVISION, CAMPAIGN_LEVEL_69_RELIEF_REVISION, CAMPAIGN_LEVEL_70_SCORE_REVISION, CAMPAIGN_LEVEL_80_SCORE_REVISION,
  CAMPAIGN_LEVEL_86_RELIEF_REVISION, CAMPAIGN_LEVEL_89_RELIEF_REVISION, CAMPAIGN_LEVEL_95_BUDGET_REVISION, CAMPAIGN_LEVEL_106_BUDGET_REVISION,
  CAMPAIGN_FIRST_SWIPES_REVISION,
  preBudgetCampaignRevision, preLengthCampaignRevision, preLongStageCampaignRevision,
  hasCampaignDefinition, CAMPAIGN_STARS_REVISION, CAMPAIGN_DEBUT_REVISION, CAMPAIGN_GOALS_REVISION, CAMPAIGN_SCORE_REVISION, REVISED_CAMPAIGN_REVISION,
} from '../../src/domain/campaignDifficulty';
import { PRE_EXTENSION_LAST_LEVEL, type ExtensionCampaignLevelId, type LateCampaignLevelId } from '../../src/domain/campaignLevels';
import { CAMPAIGN_EXTENSION_TUNING } from '../../src/domain/campaignExtensionTuning';
import { CAMPAIGN_TUNING, type RevisedCampaignLevel } from '../../src/domain/campaignTuning';
import replays from './campaign-winning-replays.json';
import { selectCampaignHint } from '../../src/application/CampaignHint';
import { beforeFirstSwipesProof, beforeBudgetProof, beforeEarlyColorProof, beforeLateColorProof, beforeLengthProof, beforeLevel18ReliefProof, beforeLevel59ScoreProof, beforeLevel69ReliefProof, beforeLevel70ScoreProof, beforeLevel80ScoreProof, beforeLevel86ReliefProof, beforeLevel89ReliefProof, beforeLevel95BudgetProof, beforeLevel106BudgetProof, beforeLongStageProof, beforeStarIncreaseProof, beforeStarQuotaProof, preBoostersProof } from './campaign-proof-history';
import quotaArchive from './campaign-star-quota-revision-archive.json';
import lateScoreArchive from './campaign-late-color-revision-archive.json';
import earlyScoreArchive from './campaign-early-color-revision-archive.json';
import moveBudgetArchive from './campaign-move-budget-archive.json';
import longStageArchive from './campaign-long-stage-archive.json';
import starIncreaseArchive from './campaign-star-increase-revision-archive.json';
import archivedMixed from './campaign-mixed-revision-2.json';
import archivedScores from './campaign-score-revision-archive.json';
import archivedDebuts from './campaign-debut-revision-archive.json';
import starsArchive from './campaign-star-revision-archive.json';
import { applyEvent } from '../../src/application/PlaySession';

test.each([1, 2] as const)('Level %i offers an objective-producing reply after every distinct legal opener', level => {
  const opening = createCampaignAttempt(level);
  const legal = legalMoves(opening.board);
  expect(legal).toHaveLength(level === 1 ? 30 : 24);
  for (const shift of legal) {
    const first = attemptCampaignShift(opening, shift);
    expect(first.accepted).toBe(true);
    if (first.state.outcome.status === 'won') continue;
    expect(first.state.outcome.status).toBe('playing');
    const replies = legalMoves(first.state.board).map(move => attemptCampaignShift(first.state, move));
    expect(replies.some(reply => reply.accepted && reply.state.outcome.status !== 'retry' &&
      reply.state.goals[0].collected > first.state.goals[0].collected), JSON.stringify(shift)).toBe(true);
  }
  let state = opening;
  for (const distance of level === 1 ? [1, 1] : [1, 2]) {
    const hint = selectCampaignHint(state)!;
    expect(Math.abs(hint.shift.offset)).toBe(distance);
    const result = attemptCampaignShift(state, hint.shift);
    expect(result.events.find(event => event.type === 'clear')?.score?.groups.flatMap(group => group.ids)).toContain(hint.piece);
    expect(state.board.pieces[hint.piece].color).toBe(state.goals[0].color);
    state = result.state;
  }
  expect(state.outcome.status).toBe('won');
});

test.each([4, 5] as const)('Level %i has at least ten goal-producing one-cell opening choices', level => {
  const opening = createCampaignAttempt(level);
  const helpful = legalMoves(opening.board).filter(shift => shift.offset === 1 || shift.offset === 5)
    .map(shift => attemptCampaignShift(opening, shift)).filter(result => result.state.goals.some(goal => goal.collected > 0));
  expect(helpful.length).toBeGreaterThanOrEqual(10);
  expect(opening.goals.every((_, index) => helpful.some(move => move.state.goals[index].collected > 0))).toBe(true);
  expect(Math.abs(selectCampaignHint(opening)!.shift.offset)).toBe(1);
});

test('Level 4 guided play advances an unfinished goal on every turn', () => {
  let state = createCampaignAttempt(4);
  for (let count = 0; count < 4; count++) {
    const result = attemptCampaignShift(state, selectCampaignHint(state)!.shift);
    expect(result.accepted).toBe(true);
    expect(result.state.goals.some((goal, index) => state.goals[index].collected < goal.target &&
      goal.collected > state.goals[index].collected)).toBe(true);
    state = result.state;
  }
  expect(state.outcome.status).toBe('won');
});

test.each([1, 2, 4, 5] as const)('Level %i preserves its earlier rules and archived proof', level => {
  expect(currentCampaignRevision(level)).toBe(CAMPAIGN_FIRST_SWIPES_REVISION);
  const early = campaignDefinition(level, CAMPAIGN_LENGTH_REVISION);
  const revised = campaignDefinition(level);
  expect(revised.goals).toEqual(early.goals);
  expect(revised.moveBudget).toBe(early.moveBudget);
  expect(campaignPolicy(level, CAMPAIGN_FIRST_SWIPES_REVISION)).toEqual(campaignPolicy(level, CAMPAIGN_LENGTH_REVISION));
  let state = createCampaignAttempt(level, CAMPAIGN_LENGTH_REVISION);
  for (const shift of beforeFirstSwipesProof(level).moves as Shift[]) {
    const result = attemptCampaignShift(state, shift);
    expect(result.accepted).toBe(true);
    state = result.state;
  }
  expect(state.outcome.status).toBe('won');
  expect(state.goals.map(goal => goal.collected)).toEqual(beforeFirstSwipesProof(level).collected);
});
const historicalStarProofs = new Map(starsArchive.levels.map(row => [row.proof.level, row]));
const preStarsProof = (level: number) => historicalStarProofs.get(level)?.proof ?? preBoostersProof(level);
const preStarsRevision = (level: CampaignLevelId) =>
  (historicalStarProofs.get(level)?.sourceRevision as 2 | 4 | 6 | undefined) ?? preBoostersCampaignRevision(level);

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function accepted(state: CampaignAttempt, shift: Shift) {
  const turn = attemptCampaignShift(state, shift);
  if (!turn.accepted) throw new Error(`Fixture slide was rejected: ${JSON.stringify(shift)}, ${turn.reason}`);
  return turn;
}

function clearedByCascade(turn: ReturnType<typeof accepted>): string[][] {
  return turn.events.filter(event => event.type === 'clear').map(event => event.removed.map(piece => piece.color));
}

test('all 200 levels have a distinct six-by-six opening and one winning replay', () => {
  const levels = Array.from({ length: 200 }, (_, index) => index + 1);
  expect(LAST_CAMPAIGN_LEVEL).toBe(levels.length);
  expect(Object.keys(CAMPAIGN_LEVELS).map(Number)).toEqual(levels);
  expect(replays.map(({ level }) => level)).toEqual(levels);
  const openings = Object.values(CAMPAIGN_LEVELS).map(({ opening, goals }) => {
    expect(opening).toHaveLength(SIZE);
    for (const row of opening) expect(row).toHaveLength(SIZE);
    expect(goals.length).toBeGreaterThan(0);
    expect(goals.length).toBeLessThanOrEqual(3);
    expect(new Set(goals.map(({ color, kind }) => color ?? kind)).size).toBe(goals.length);
    return opening.flat().join(',');
  });
  expect(new Set(openings).size).toBe(levels.length);
});

const publishedReplays = replays.slice(0, PRE_EXTENSION_LAST_LEVEL).map(({ level }) => beforeStarQuotaProof(level));

test('only the 84 later star levels change, and revision 9 changes only their star quota', () => {
  const introTargets = new Map([[35, 2], [36, 3], [38, 3]]);
  const adjusted = [];
  for (const { level: n } of replays) {
    const level = n as CampaignLevelId;
    const previous = n <= 2 ? LEGACY_CAMPAIGN_REVISION : CAMPAIGN_BOOSTERS_REVISION;
    const prior = campaignDefinition(level, previous);
    const stars = prior.goals.find(goal => goal.kind === 'stars');
    const active = preBudgetCampaignRevision(level);
    const current = campaignDefinition(level, active);
    if (active >= CAMPAIGN_LATE_COLOR_REVISION) continue;
    if (!stars || introTargets.has(n)) {
      expect(active, 'L' + n).toBe(previous);
      expect(current, 'L' + n).toEqual(prior);
      expect(stars?.target, 'L' + n).toBe(introTargets.get(n));
      continue;
    }

    adjusted.push(n);
    const revision = CAMPAIGN_STAR_QUOTA_REVISION;
    expect(active, 'L' + n).toBe(revision);
    const target = current.goals.find(goal => goal.kind === 'stars')!.target;
    expect(target, 'L' + n).toBeGreaterThan(stars.target);
    expect(current, 'L' + n).toEqual({
      ...prior,
      goals: prior.goals.map(goal => goal.kind === 'stars' ? { ...goal, target } : goal),
    });
    expect(campaignPolicy(level, revision), 'L' + n).toEqual(campaignPolicy(level, previous));
    expect(campaignBoosterCeiling(level, revision), 'L' + n).toBe(campaignBoosterCeiling(level, previous));
    expect(campaignReplenishesStars(level, revision), 'L' + n).toBe(true);
    expect(campaignOpeningCue(createCampaignAttempt(level, active)), 'L' + n).toEqual(campaignOpeningCue(createCampaignAttempt(level, previous)));
  }
  expect(adjusted).toHaveLength(84);
  expect(quotaArchive.map(proof => proof.level)).toEqual(adjusted);
});

test('only the 12 late score replacements gain a color revision and shorten consecutive score runs', () => {
  const scoreRuns: number[][] = [];
  const changed: number[] = [];
  let scoreBefore = 0;
  for (const { level: n } of replays) {
    const level = n as CampaignLevelId;
    const revision = preBudgetCampaignRevision(level);
    const current = campaignDefinition(level, revision);
    if (level <= PRE_EXTENSION_LAST_LEVEL) {
      expect(hasCampaignDefinition(level, CAMPAIGN_LATE_COLOR_REVISION)).toBe(false);
      continue;
    }

    const before = campaignDefinition(level, CAMPAIGN_BOOSTERS_REVISION);
    if (before.goals.some(goal => goal.kind === 'points')) scoreBefore++;
    if (current.goals.some(goal => goal.kind === 'points')) {
      const lastRun = scoreRuns.at(-1);
      if (lastRun?.at(-1) === level - 1) lastRun.push(level);
      else scoreRuns.push([level]);
    }
    if (revision !== CAMPAIGN_LATE_COLOR_REVISION) {
      expect(hasCampaignDefinition(level, CAMPAIGN_LATE_COLOR_REVISION)).toBe(false);
      continue;
    }

    changed.push(level);
    expect(before.goals, 'L' + level).toMatchObject([{ kind: 'points' }]);
    const moveBudget = level === 162 || level === 181 ? 30 : before.moveBudget;
    if (level === 162 || level === 181) expect(before.moveBudget).toBe(24);
    expect(current).toEqual({ ...before, goals: current.goals, moveBudget });
    expect(current.goals).toHaveLength(level === 129 ? 2 : 1);
    const palette = campaignPolicy(level, revision);
    for (const { color, target } of current.goals) {
      expect(palette.colors).toContain(color);
      expect(current.opening.flat()).toContain(color);
      expect(target).toBeGreaterThan(0);
    }
    expect(palette).toEqual(campaignPolicy(level, CAMPAIGN_BOOSTERS_REVISION));
    expect(campaignBoosterCeiling(level, revision)).toBe(campaignBoosterCeiling(level, CAMPAIGN_BOOSTERS_REVISION));
    expect(campaignReplenishesStars(level, revision)).toBe(false);
    expect(campaignOpeningCue(createCampaignAttempt(level))).toEqual(campaignOpeningCue(createCampaignAttempt(level, CAMPAIGN_BOOSTERS_REVISION)));
  }
  expect(changed).toEqual([109, 115, 128, 129, 134, 142, 162, 177, 181, 189, 195, 199]);
  expect(lateScoreArchive.map(proof => proof.level)).toEqual(changed);
  expect(scoreBefore).toBe(40);
  expect(scoreRuns.flat()).toHaveLength(28);
  expect(scoreRuns.filter(run => run.length > 1)).toEqual([[140, 141]]);
  expect(hash(replays.map(({ level }) => beforeLateColorProof(level)))).toBe('c7733823779601f8ca5bba787e9a84e5a6fe94cb71f90ddedcefd63a10b21b15');
});

test('three early score boards get a single color quota and break the 79–80 score pair', () => {
  const expected = new Map<number, [CampaignColor, number, number]>([
    [66, ['blue', 19, 20]], [79, ['red', 17, 21]], [98, ['gray', 24, 22]],
  ]);
  const revision = CAMPAIGN_EARLY_COLOR_REVISION;
  const scores: CampaignLevelId[] = [];
  let oldScoreCount = 0;
  for (const { level: n } of replays) {
    const level = n as CampaignLevelId;
    const quota = expected.get(level);
    expect(hasCampaignDefinition(level, revision), 'L' + n).toBe(Boolean(quota));
    if (level > PRE_EXTENSION_LAST_LEVEL) continue;
    const active = preBudgetCampaignRevision(level);
    const current = campaignDefinition(level, active);
    const before = campaignDefinition(level, quota ? CAMPAIGN_BOOSTERS_REVISION : active);
    if (before.goals.some(goal => goal.kind === 'points')) oldScoreCount++;
    if (current.goals.some(goal => goal.kind === 'points')) scores.push(level);
    if (!quota) continue;
    const [color, target, moveBudget] = quota;
    expect(active).toBe(revision);
    expect(before.goals).toMatchObject([{ kind: 'points' }]);
    expect(before.moveBudget).toBe(moveBudget);
    expect(current).toEqual({ ...before, goals: [{ color, target }] });
    expect(current.opening.flat()).toContain(color);
    const policy = campaignPolicy(level, revision);
    expect(policy.colors).toContain(color);
    expect(policy).toEqual(campaignPolicy(level, CAMPAIGN_BOOSTERS_REVISION));
    expect(campaignBoosterCeiling(level, revision)).toBe(campaignBoosterCeiling(level, CAMPAIGN_BOOSTERS_REVISION));
    expect(campaignReplenishesStars(level, revision)).toBe(false);
  }
  expect(earlyScoreArchive.map(proof => proof.level)).toEqual([...expected.keys()]);
  expect(oldScoreCount).toBe(17);
  expect(scores).toHaveLength(14);
  expect(scores.slice(1).every((level, index) => level - scores[index] > 1)).toBe(true);
  expect(hash(replays.map(({ level }) => beforeEarlyColorProof(level)))).toBe('fe45f7c9c2a0bfe56b26900c7c2e0a26615b90b4c3cbd7d38b44d22a2d3cd759');
});

test('revision 12 scopes one- or two-move cuts and keeps the original winning swipes', () => {
  const changed: number[] = [];
  const twoMoves: number[] = [];
  const protectedLevels = [16, 17, 21, 22, 24, 31, 32, 35, 36, 38, 39, 41, 42, 45, 50, 100, 101, 200];
  for (const { level: n } of replays) {
    const level = n as CampaignLevelId;
    const proof = beforeLongStageProof(level);
    const source = preBudgetCampaignRevision(level);
    const old = beforeBudgetProof(level);
    const active = preLongStageCampaignRevision(level);
    if (active === source) {
      expect(hasCampaignDefinition(level, CAMPAIGN_MOVE_BUDGET_REVISION), 'L' + level).toBe(false);
      continue;
    }

    changed.push(level);
    expect(active, 'L' + level).toBe(CAMPAIGN_MOVE_BUDGET_REVISION);
    expect(level).toBeGreaterThan(15);
    expect(protectedLevels).not.toContain(level);
    const previous = campaignDefinition(level, source);
    const current = campaignDefinition(level, active);
    const cut = previous.moveBudget - current.moveBudget;
    expect([1, 2]).toContain(cut);
    if (cut === 2) twoMoves.push(level);
    expect(current).toEqual({ ...previous, moveBudget: proof.budget });
    expect(proof).toEqual({ ...old, budget: proof.budget });
    expect(proof.budget - proof.moves.length).toBeGreaterThanOrEqual(2);
    expect(campaignOpeningCue(createCampaignAttempt(level, source))).toBeUndefined();
    expect(campaignOpeningCue(createCampaignAttempt(level, active))).toBeUndefined();
    expect(campaignPolicy(level, active)).toEqual(campaignPolicy(level, source));
    expect(campaignBoosterCeiling(level, active)).toBe(campaignBoosterCeiling(level, source));
    expect(campaignReplenishesStars(level, active)).toBe(campaignReplenishesStars(level, source));
  }
  expect(twoMoves).toEqual([87, 95, 103, 140]);
  expect(changed).toEqual([20, 23, 26, 29, 33, 54, 61, 76, 84, 87, 95, 98, 103, 113, 127, 138, 140, 149, 155, 164, 175, 197]);
  expect(moveBudgetArchive.map(({ proof }) => proof.level)).toEqual(changed);
  expect(hash(replays.map(({ level }) => beforeBudgetProof(level)))).toBe('cdff4dfaf61657fc38bd60fc8f66506dbc2012f1426d3c10b56ecaf265f41d24');
});

test('long stages raise one target and the budget while retaining their previous definitions and rules', () => {
  const protectedLevels = [16, 17, 21, 22, 24, 31, 32, 35, 36, 38, 39, 41, 42, 45, 50, 100, 101, 162, 181, 200];
  const adjusted: number[] = [];
  for (const { level: n } of replays) {
    const level = n as CampaignLevelId;
    const proof = beforeLengthProof(level);
    const before = preLongStageCampaignRevision(level);
    const active = preLengthCampaignRevision(level);
    if (active === before) {
      expect(hasCampaignDefinition(level, CAMPAIGN_LONG_STAGE_REVISION)).toBe(false);
      continue;
    }

    adjusted.push(level);
    expect(active).toBe(CAMPAIGN_LONG_STAGE_REVISION);
    expect(level).toBeGreaterThan(15);
    expect(protectedLevels).not.toContain(level);
    expect(campaignOpeningCue(createCampaignAttempt(level, before))).toBeUndefined();
    const previous = campaignDefinition(level, before);
    const current = campaignDefinition(level, active);
    expect(current).toEqual({ ...previous, moveBudget: proof.budget, goals: current.goals });
    expect(current.moveBudget - previous.moveBudget).toBeGreaterThanOrEqual(4);
    expect(current.moveBudget - previous.moveBudget).toBeLessThanOrEqual(6);
    expect(current.goals.map(goal => goal.color ?? goal.kind)).toEqual(previous.goals.map(goal => goal.color ?? goal.kind));
    const changed = current.goals.filter((goal, index) => goal.target !== previous.goals[index].target);
    expect(changed).toHaveLength(1);
    expect(changed[0].target).toBeGreaterThan(previous.goals.find(goal => (goal.color ?? goal.kind) === (changed[0].color ?? changed[0].kind))!.target);
    expect(campaignPolicy(level, active)).toEqual(campaignPolicy(level, before));
    expect(campaignBoosterCeiling(level, active)).toBe(campaignBoosterCeiling(level, before));
    expect(campaignReplenishesStars(level, active)).toBe(campaignReplenishesStars(level, before));
    expect(proof.budget - proof.moves.length).toBeGreaterThanOrEqual(2);
  }
  expect(adjusted).toEqual([27, 49, 66, 88, 103, 121, 136, 158, 182]);
  expect(adjusted).toEqual(longStageArchive.map(({ proof }) => proof.level));
  expect(hash(replays.map(({ level }) => beforeLongStageProof(level)))).toBe('3769d60746e0c6627476778c8230bb070950f95a56767127a95d1f396704854a');
});

test('all 200 revision 14 stages raise authored targets and budgets without changing opening rules', () => {
  for (const proof of replays) {
    const level = proof.level as CampaignLevelId;
    const source = preLengthCampaignRevision(level);
    const prior = campaignDefinition(level, source);
    const current = campaignDefinition(level, CAMPAIGN_LENGTH_REVISION);
    expect(current).toEqual({ ...prior, moveBudget: beforeLevel18ReliefProof(level).budget, goals: current.goals });
    expect(current.moveBudget).toBeGreaterThan(prior.moveBudget);
    expect(current.goals.map(goal => goal.color ?? goal.kind)).toEqual(prior.goals.map(goal => goal.color ?? goal.kind));
    expect(current.goals.some((goal, index) => goal.target > prior.goals[index].target)).toBe(true);
    expect(current.goals.every((goal, index) => goal.target >= prior.goals[index].target)).toBe(true);
    expect(campaignPolicy(level, CAMPAIGN_LENGTH_REVISION)).toEqual(campaignPolicy(level, source));
    expect(campaignBoosterCeiling(level, CAMPAIGN_LENGTH_REVISION)).toBe(campaignBoosterCeiling(level, source));
    expect(campaignReplenishesStars(level, CAMPAIGN_LENGTH_REVISION)).toBe(campaignReplenishesStars(level, source));
  }
});

test('only Level 18 defines revision 15, with the same opening, policy and winning shifts', () => {
  for (const proof of replays) {
    const level = proof.level as CampaignLevelId;
    expect(hasCampaignDefinition(level, CAMPAIGN_LEVEL_18_RELIEF_REVISION)).toBe(level === 18);
  }
  const prior = campaignDefinition(18, CAMPAIGN_LENGTH_REVISION);
  expect(prior.moveBudget).toBe(16);
  expect(campaignDefinition(18)).toEqual({ ...prior, moveBudget: 17 });
  const current = currentCampaignRevision(18);
  expect(campaignPolicy(18, current)).toEqual(campaignPolicy(18, CAMPAIGN_LENGTH_REVISION));
  expect(campaignBoosterCeiling(18, current)).toBe(campaignBoosterCeiling(18, CAMPAIGN_LENGTH_REVISION));
  expect(campaignReplenishesStars(18, current)).toBe(campaignReplenishesStars(18, CAMPAIGN_LENGTH_REVISION));
  const archived = beforeLevel18ReliefProof(18);
  expect(archived.budget).toBe(16);
  expect(replays[17]).toEqual({ ...archived, budget: 17 });
  const oldWin = (archived.moves as Shift[]).reduce((state, shift) => accepted(state, shift).state,
    createCampaignAttempt(18, CAMPAIGN_LENGTH_REVISION));
  expect(oldWin).toMatchObject({ outcome: { status: 'won' }, movesRemaining: 3 });
});

test('revision 16 increases every star goal by one or two and preserves all other authored settings', () => {
  const affected: number[] = [];
  for (const proof of replays) {
    const level = proof.level as CampaignLevelId;
    const previousRevision = level === 18 ? CAMPAIGN_LEVEL_18_RELIEF_REVISION : CAMPAIGN_LENGTH_REVISION;
    const prior = campaignDefinition(level, previousRevision);
    const priorStar = prior.goals.find(goal => goal.kind === 'stars');
    const currentRevision = currentCampaignRevision(level);
    expect(hasCampaignDefinition(level, CAMPAIGN_STAR_INCREASE_REVISION), 'L' + level).toBe(!!priorStar);
    if (!priorStar) {
      expect(currentRevision).not.toBe(CAMPAIGN_STAR_INCREASE_REVISION);
      continue;
    }
    affected.push(level);
    if (![70, 80, 86, 95, 106].includes(level)) expect(currentRevision).toBe(CAMPAIGN_STAR_INCREASE_REVISION);
    const current = campaignDefinition(level, CAMPAIGN_STAR_INCREASE_REVISION);
    const target = current.goals.find(goal => goal.kind === 'stars')!.target;
    expect([1, 2]).toContain(target - priorStar.target);
    if ([35, 36, 38, 39, 40, 45, 200].includes(level)) expect(target).toBe(priorStar.target + 1);
    expect(current).toEqual({ ...prior, goals: prior.goals.map(goal => goal.kind === 'stars' ? { ...goal, target } : goal) });
    expect(campaignPolicy(level, currentRevision)).toEqual(campaignPolicy(level, previousRevision));
    expect(campaignBoosterCeiling(level, currentRevision)).toBe(campaignBoosterCeiling(level, previousRevision));
    expect(campaignReplenishesStars(level, currentRevision)).toBe(true);
    expect(campaignReplenishesStars(level, previousRevision)).toBe(true);
    expect(campaignOpeningCue(createCampaignAttempt(level))).toEqual(campaignOpeningCue(createCampaignAttempt(level, previousRevision)));
  }
  expect(affected).toHaveLength(87);
  expect(starIncreaseArchive.map(proof => proof.level)).toEqual(affected);
  expect(hash(replays.map(({ level }) => beforeStarIncreaseProof(level)))).toBe('5db07356351184a727659dfb7af5fbf55cffd150ce78ff8f7a2aab7782320738');
});

test('the Level 35 guided swipe still picks up one star toward the four-star goal', () => {
  const opening = createCampaignAttempt(35);
  const cue = campaignOpeningCue(opening)!;
  expect(cue.message).toBe('Match stars. More appear as baubles refill.');
  expect(replays[34].moves[0]).toEqual(cue.shift);
  const turn = accepted(opening, cue.shift);
  expect(turn.state.outcome.status).toBe('playing');
  expect(turn.state.goals).toEqual([{ kind: 'stars', target: 4, collected: 1 }]);
});

test('only fresh Level 59 gains the 18,000-point target and both definitions win on the same last swipe', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_59_SCORE_REVISION)).toBe(level === 59);
  }
  const prior = campaignDefinition(59, CAMPAIGN_LENGTH_REVISION);
  const current = currentCampaignRevision(59);
  expect(current).toBe(CAMPAIGN_LEVEL_59_SCORE_REVISION);
  expect(prior).toMatchObject({ moveBudget: 23, goals: [{ kind: 'points', target: 17_750 }] });
  expect(campaignDefinition(59)).toEqual({ ...prior, goals: [{ kind: 'points', target: 18_000 }] });
  expect(campaignPolicy(59, current)).toEqual(campaignPolicy(59, CAMPAIGN_LENGTH_REVISION));
  expect(campaignBoosterCeiling(59, current)).toBe(campaignBoosterCeiling(59, CAMPAIGN_LENGTH_REVISION));
  expect(campaignReplenishesStars(59, current)).toBe(campaignReplenishesStars(59, CAMPAIGN_LENGTH_REVISION));
  const archived = beforeLevel59ScoreProof(59);
  expect(replays[58]).toEqual({ ...archived, targets: [['points', 18_000]] });
  expect(archived.moves).toHaveLength(21);
  for (const revision of [CAMPAIGN_LENGTH_REVISION, current] as const) {
    let state = createCampaignAttempt(59, revision);
    for (const shift of archived.moves as Shift[]) {
      expect(state.outcome.status).toBe('playing');
      state = accepted(state, shift).state;
    }
    expect(state).toMatchObject({ score: 18_800, movesRemaining: 2, outcome: { status: 'won' } });
  }
});

test('only Level 69 defines revision 18 and gains three moves with the same board, policy and winning shifts', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_69_RELIEF_REVISION)).toBe(level === 69);
  }
  const prior = campaignDefinition(69, CAMPAIGN_LENGTH_REVISION);
  const current = currentCampaignRevision(69);
  expect(current).toBe(CAMPAIGN_LEVEL_69_RELIEF_REVISION);
  expect(prior.moveBudget).toBe(25);
  expect(campaignDefinition(69)).toEqual({ ...prior, moveBudget: 28 });
  expect(campaignPolicy(69, current)).toEqual(campaignPolicy(69, CAMPAIGN_LENGTH_REVISION));
  expect(campaignBoosterCeiling(69, current)).toBe(campaignBoosterCeiling(69, CAMPAIGN_LENGTH_REVISION));
  expect(campaignReplenishesStars(69, current)).toBe(campaignReplenishesStars(69, CAMPAIGN_LENGTH_REVISION));
  const archived = beforeLevel69ReliefProof(69);
  expect(replays[68]).toEqual({ ...archived, budget: 28 });
  const playProof = (state: CampaignAttempt) => (archived.moves as Shift[]).reduce((state, shift) => accepted(state, shift).state, state);
  const oldWin = playProof(createCampaignAttempt(69, CAMPAIGN_LENGTH_REVISION));
  expect(oldWin).toMatchObject({ movesRemaining: 3, outcome: { status: 'won' } });
  expect(playProof(createCampaignAttempt(69))).toEqual({ ...oldWin, definitionRevision: current, movesRemaining: 6 });
});

test('only Level 70 defines revision 19, keeps its 10 stars, and extends the original proof to 18,000 points', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_70_SCORE_REVISION)).toBe(level === 70);
  }
  const prior = campaignDefinition(70, CAMPAIGN_STAR_INCREASE_REVISION);
  const current = currentCampaignRevision(70);
  expect(current).toBe(CAMPAIGN_LEVEL_70_SCORE_REVISION);
  expect(prior).toMatchObject({ moveBudget: 26, goals: [{ kind: 'stars', target: 10 }, { kind: 'points', target: 16_500 }] });
  expect(campaignDefinition(70)).toEqual({ ...prior, goals: [{ kind: 'stars', target: 10 }, { kind: 'points', target: 18_000 }] });
  expect(campaignPolicy(70, current)).toEqual(campaignPolicy(70, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignBoosterCeiling(70, current)).toBe(campaignBoosterCeiling(70, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignReplenishesStars(70, current)).toBe(true);
  const { moves: original } = beforeLevel70ScoreProof(70);
  const { moves } = replays[69];
  expect(moves.slice(0, original.length)).toEqual(original);
  const playProof = (state: CampaignAttempt, swipes: Shift[]) => swipes.reduce((state, shift) => {
    expect(state.outcome.status).toBe('playing');
    return accepted(state, shift).state;
  }, state);
  const oldWin = playProof(createCampaignAttempt(70, CAMPAIGN_STAR_INCREASE_REVISION), original as Shift[]);
  expect(oldWin).toMatchObject({ score: 16_551, movesRemaining: 3, outcome: { status: 'won' } });
  const prefix = playProof(createCampaignAttempt(70), original as Shift[]);
  expect(prefix).toMatchObject({ score: 16_551, movesRemaining: 3, outcome: { status: 'playing' } });
  const newWin = playProof(prefix, moves.slice(original.length) as Shift[]);
  expect(newWin).toMatchObject({ score: 18_051, movesRemaining: 0, outcome: { status: 'won' } });
});

test('only Level 80 defines revision 20 and extends its 10-star proof to 20,000 points', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_80_SCORE_REVISION)).toBe(level === 80);
  }
  const prior = campaignDefinition(80, CAMPAIGN_STAR_INCREASE_REVISION);
  const current = currentCampaignRevision(80);
  expect(current).toBe(CAMPAIGN_LEVEL_80_SCORE_REVISION);
  expect(prior).toMatchObject({ moveBudget: 27, goals: [{ kind: 'stars', target: 10 }, { kind: 'points', target: 17_250 }] });
  expect(campaignDefinition(80)).toEqual({ ...prior, goals: [{ kind: 'stars', target: 10 }, { kind: 'points', target: 20_000 }] });
  expect(campaignPolicy(80, current)).toEqual(campaignPolicy(80, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignBoosterCeiling(80, current)).toBe(campaignBoosterCeiling(80, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignReplenishesStars(80, current)).toBe(true);
  const { moves: original } = beforeLevel80ScoreProof(80);
  const { moves } = replays[79];
  expect(moves.slice(0, original.length)).toEqual(original);
  const playProof = (state: CampaignAttempt, swipes: Shift[]) => swipes.reduce((state, shift) => {
    expect(state.outcome.status).toBe('playing');
    return accepted(state, shift).state;
  }, state);
  const oldWin = playProof(createCampaignAttempt(80, CAMPAIGN_STAR_INCREASE_REVISION), original as Shift[]);
  expect(oldWin).toMatchObject({ score: 17_676, movesRemaining: 3, outcome: { status: 'won' } });
  const prefix = playProof(createCampaignAttempt(80), original as Shift[]);
  expect(prefix).toMatchObject({ score: 17_676, movesRemaining: 3, outcome: { status: 'playing' } });
  const newWin = playProof(prefix, moves.slice(original.length) as Shift[]);
  expect(newWin).toMatchObject({ score: 20_976, movesRemaining: 1, outcome: { status: 'won' } });
});

test('only Level 86 defines revision 21 and gains two moves with the same board, goals, policy and winning shifts', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_86_RELIEF_REVISION)).toBe(level === 86);
  }
  const prior = campaignDefinition(86, CAMPAIGN_STAR_INCREASE_REVISION);
  const current = currentCampaignRevision(86);
  expect(current).toBe(CAMPAIGN_LEVEL_86_RELIEF_REVISION);
  expect(prior.moveBudget).toBe(29);
  expect(campaignDefinition(86)).toEqual({ ...prior, moveBudget: 31 });
  expect(campaignPolicy(86, current)).toEqual(campaignPolicy(86, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignBoosterCeiling(86, current)).toBe(campaignBoosterCeiling(86, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignReplenishesStars(86, current)).toBe(true);
  const archived = beforeLevel86ReliefProof(86);
  expect(replays[85]).toEqual({ ...archived, budget: 31 });
  const playProof = (opening: CampaignAttempt) => (archived.moves as Shift[]).reduce((state, shift) => {
    expect(state.outcome.status).toBe('playing');
    return accepted(state, shift).state;
  }, opening);
  const oldWin = playProof(createCampaignAttempt(86, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(oldWin).toMatchObject({ movesRemaining: 3, outcome: { status: 'won' } });
  expect(playProof(createCampaignAttempt(86))).toEqual({ ...oldWin, definitionRevision: current, movesRemaining: 5 });
});

test('only Level 89 defines revision 22 and gains two moves with the same board, goals, policy and winning shifts', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_89_RELIEF_REVISION)).toBe(level === 89);
  }
  const prior = campaignDefinition(89, CAMPAIGN_LENGTH_REVISION);
  const current = currentCampaignRevision(89);
  expect(current).toBe(CAMPAIGN_LEVEL_89_RELIEF_REVISION);
  expect(prior.moveBudget).toBe(26);
  expect(campaignDefinition(89)).toEqual({ ...prior, moveBudget: 28 });
  expect(campaignPolicy(89, current)).toEqual(campaignPolicy(89, CAMPAIGN_LENGTH_REVISION));
  expect(campaignBoosterCeiling(89, current)).toBe(campaignBoosterCeiling(89, CAMPAIGN_LENGTH_REVISION));
  expect(campaignReplenishesStars(89, current)).toBe(campaignReplenishesStars(89, CAMPAIGN_LENGTH_REVISION));
  const archived = beforeLevel89ReliefProof(89);
  expect(replays[88]).toEqual({ ...archived, budget: 28 });
  const playProof = (opening: CampaignAttempt) => (archived.moves as Shift[]).reduce((state, shift) => {
    expect(state.outcome.status).toBe('playing');
    return accepted(state, shift).state;
  }, opening);
  const oldWin = playProof(createCampaignAttempt(89, CAMPAIGN_LENGTH_REVISION));
  expect(oldWin).toMatchObject({ movesRemaining: 3, outcome: { status: 'won' } });
  expect(playProof(createCampaignAttempt(89))).toEqual({ ...oldWin, definitionRevision: current, movesRemaining: 5 });
});

test('only Level 95 defines revision 23 and its revised route wins at 21 moves', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_95_BUDGET_REVISION)).toBe(level === 95);
  }
  const prior = campaignDefinition(95, CAMPAIGN_STAR_INCREASE_REVISION);
  const current = currentCampaignRevision(95);
  expect(current).toBe(CAMPAIGN_LEVEL_95_BUDGET_REVISION);
  expect(prior).toMatchObject({ moveBudget: 26, goals: [{ kind: 'stars', target: 12 }, { kind: 'points', target: 13_500 }] });
  expect(campaignDefinition(95)).toEqual({ ...prior, moveBudget: 21 });
  expect(campaignPolicy(95, current)).toEqual(campaignPolicy(95, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignBoosterCeiling(95, current)).toBe(campaignBoosterCeiling(95, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignReplenishesStars(95, current)).toBe(true);
  const original = beforeLevel95BudgetProof(95).moves as Shift[];
  const revised = replays[94].moves as Shift[];
  expect(revised.slice(0, 14)).toEqual(original.slice(0, 14));
  const playProof = (opening: CampaignAttempt, swipes: Shift[]) => swipes.reduce((state, shift) => {
    expect(state.outcome.status).toBe('playing');
    return accepted(state, shift).state;
  }, opening);
  expect(playProof(createCampaignAttempt(95, CAMPAIGN_STAR_INCREASE_REVISION), original).outcome.status).toBe('won');
  expect(playProof(createCampaignAttempt(95), original.slice(0, 21)).outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  const newWin = playProof(createCampaignAttempt(95), revised);
  expect(newWin).toMatchObject({ score: 14_363, movesRemaining: 0, outcome: { status: 'won' } });
  expect(newWin.goals.map(goal => goal.collected)).toEqual([12, 14_363]);
});

test('only Level 106 defines revision 24 and its revised route wins at 24 moves', () => {
  for (const { level } of replays) {
    expect(hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_LEVEL_106_BUDGET_REVISION)).toBe(level === 106);
  }
  const prior = campaignDefinition(106, CAMPAIGN_STAR_INCREASE_REVISION);
  const current = currentCampaignRevision(106);
  expect(current).toBe(CAMPAIGN_LEVEL_106_BUDGET_REVISION);
  expect(prior).toMatchObject({ moveBudget: 29, goals: [{ kind: 'stars', target: 12 }, { kind: 'points', target: 18_000 }] });
  expect(campaignDefinition(106)).toEqual({ ...prior, moveBudget: 24 });
  expect(campaignPolicy(106, current)).toEqual(campaignPolicy(106, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignBoosterCeiling(106, current)).toBe(campaignBoosterCeiling(106, CAMPAIGN_STAR_INCREASE_REVISION));
  expect(campaignReplenishesStars(106, current)).toBe(true);
  const original = beforeLevel106BudgetProof(106).moves as Shift[];
  const revised = replays[105].moves as Shift[];
  expect(revised.slice(0, 22)).toEqual(original.slice(0, 22));
  const playProof = (opening: CampaignAttempt, swipes: Shift[]) => swipes.reduce((state, shift) => {
    expect(state.outcome.status).toBe('playing');
    return accepted(state, shift).state;
  }, opening);
  expect(playProof(createCampaignAttempt(106, CAMPAIGN_STAR_INCREASE_REVISION), original).outcome.status).toBe('won');
  expect(playProof(createCampaignAttempt(106), original.slice(0, 24)).outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  const newWin = playProof(createCampaignAttempt(106), revised);
  expect(newWin).toMatchObject({ score: 20_125, movesRemaining: 0, outcome: { status: 'won' } });
  expect(newWin.goals.map(goal => goal.collected)).toEqual([12, 20_125]);
});

test('Levels 1–100 preserve the captured current and historical definitions, policies and winning replays', () => {
  const definitions = publishedReplays.map(({ level: n }) => {
    const level = n as CampaignLevelId;
    return {
      level, current: level >= 3 ? CAMPAIGN_BOOSTERS_REVISION : LEGACY_CAMPAIGN_REVISION,
      revisions: ([1, 2, 3, 4, 5, 6, 7, 8] as const).filter(revision => hasCampaignDefinition(level, revision))
        .map(revision => [revision, campaignDefinition(level, revision), campaignPolicy(level, revision),
          campaignBoosterCeiling(level, revision), campaignReplenishesStars(level, revision)]),
    };
  });
  expect(definitions.flatMap(row => row.revisions)).toHaveLength(282);
  expect(hash(definitions)).toBe('4e0fd4dcf8728e00e5c71dd8b7fafde77cbe4787430b36c45d24b47234c81fc8');
  expect(hash(publishedReplays)).toBe('b9dd78bd0c32f23ae6e5e0e32856526e241b372680ee8d8519ee6992fc5d9833');
});

test('the extension uses the current rules and opens icy boards with a visible thaw', () => {
  const rowOf = (index: number) => Math.floor(index / SIZE);
  const colOf = (index: number) => index % SIZE;
  for (const { level: n, moves } of replays.slice(PRE_EXTENSION_LAST_LEVEL)) {
    const level = n as ExtensionCampaignLevelId;
    const tuning = CAMPAIGN_EXTENSION_TUNING[level];
    const start = createCampaignAttempt(level);
    const { goals, locked = [], starred = [] } = campaignDefinition(level);
    const revision = preBudgetCampaignRevision(level);
    const expectedRevision = lateScoreArchive.some(proof => proof.level === level) ? CAMPAIGN_LATE_COLOR_REVISION
      : goals.some(goal => goal.kind === 'stars') ? CAMPAIGN_STAR_QUOTA_REVISION : CAMPAIGN_BOOSTERS_REVISION;
    expect(revision, n.toString()).toBe(expectedRevision);
    expect(hasCampaignDefinition(level, LATE_CAMPAIGN_REVISION), n.toString()).toBe(false);
    expect(campaignBoosterCeiling(level, CAMPAIGN_BOOSTERS_REVISION), n.toString()).toBe('color-sweep');
    expect(campaignReplenishesStars(level, CAMPAIGN_BOOSTERS_REVISION)).toBe(goals.some(goal => goal.kind === 'stars'));
    if (tuning.excludedColor) expect(campaignPolicy(level, CAMPAIGN_BOOSTERS_REVISION).colors).not.toContain(tuning.excludedColor);
    expect(starred).toHaveLength(tuning.starsAtStart ?? 0);
    expect(starred.every(index => !locked.includes(index))).toBe(true);
    const openers = legalMoves(start.board).filter(shift => shift.offset === 1 || shift.offset === 5);
    expect(openers.filter(shift => accepted(start, shift).state.outcome.status !== 'retry').length).toBeGreaterThanOrEqual(2);
    expect(locked.map(index => start.board.pieces['p' + index].color)).toEqual(tuning.ice?.colors ?? []);
    if (!tuning.ice) continue;

    const rows = new Set(locked.map(rowOf)).size;
    const columns = new Set(locked.map(colOf)).size;
    switch (tuning.ice.placement) {
      case 'shared-row': expect([rows, columns]).toEqual([1, locked.length]); break;
      case 'shared-column': expect([rows, columns]).toEqual([locked.length, 1]); break;
      case 'separate-lines': expect([rows, columns]).toEqual([locked.length, locked.length]); break;
      case 'two-rows-two-columns': expect([rows, columns]).toEqual([2, 2]); break;
      case 'interior':
      case 'edge':
        expect([rowOf(locked[0]), colOf(locked[0])].some(edge => edge === 0 || edge === SIZE - 1))
          .toBe(tuning.ice.placement === 'edge');
        break;
    }
    const first = accepted(start, moves[0] as Shift);
    expect(first.events.find(event => event.type === 'clear')?.removed.some(piece => piece.locked)).toBe(true);
    const won = moves.slice(1).reduce((state, shift) => accepted(state, shift as Shift).state, first.state);
    expect(Object.values(won.board.pieces).some(piece => piece.locked)).toBe(false);
  }
});

test.each(replays)('L$level opens stable and replays to a win inside its move budget', ({ level, budget, targets, moves, collected }) => {
  const opening = createCampaignAttempt(level as CampaignLevelId);
  const { colors: startingPalette } = campaignPolicy(opening.level, campaignAttemptRevision(opening));
  const reopened = createCampaignAttempt(level as CampaignLevelId);
  expect(opening).toEqual(reopened);
  expect(opening.board).not.toBe(reopened.board);
  expect(opening.outcome).toEqual({ status: 'playing' });
  expect(opening.movesRemaining).toBe(budget);
  expect(opening.goals.map(goal => [goal.color ?? goal.kind, goal.target, goal.collected]))
    .toEqual(targets.map(([kind, target]) => [kind, target, 0]));
  expect(new Set(Object.values(opening.board.pieces).map(piece => piece.color))).toEqual(new Set(startingPalette));
  assertBoard(opening.board, true);
  expect(findMatches(opening.board)).toHaveLength(0);
  expect(legalMoves(opening.board).length).toBeGreaterThan(0);

  let state = opening;
  moves.forEach((move, index) => {
    expect(Math.abs(move.offset)).toBeGreaterThan(0);
    expect(Math.abs(move.offset)).toBeLessThanOrEqual(3);
    const turn = accepted(state, move as Shift);
    expect(turn.state.movesRemaining).toBe(budget - index - 1);
    expect(turn.state.outcome.status).toBe(index === moves.length - 1 ? 'won' : 'playing');
    expect(turn.events.map(event => event.type)).toEqual([
      'shift',
      ...Array.from({ length: turn.cascades }, () => ['clear', 'gravity', 'refill']).flat(),
    ]);
    for (const event of turn.events) {
      for (const piece of event.added) {
        expect(startingPalette).toContain(piece.color);
        expect(piece.locked).toBeUndefined();
        if (piece.starred) expect(event.type).toBe('refill');
      }
    }
    const spawned = turn.events.flatMap(event => event.added.filter(piece => piece.starred));
    const starGoal = turn.state.goals.find(goal => goal.kind === 'stars');
    const beforeStars = Object.values(state.board.pieces).filter(piece => piece.starred);
    const afterStars = Object.values(turn.state.board.pieces).filter(piece => piece.starred);
    expect(turn.events.reduce(applyEvent, state.board)).toEqual(turn.state.board);
    if (campaignReplenishesStars(opening.level, campaignAttemptRevision(opening)) && turn.state.outcome.status === 'playing') {
      const room = Math.min(level <= 50 ? 2 : 3, starGoal!.target - starGoal!.collected);
      const oldSurvivors = afterStars.filter(piece => Number(piece.id.slice(1)) < state.nextId);
      const survivingRefill = turn.events.some(event => event.type === 'refill' &&
        event.added.some(piece => turn.state.board.pieces[piece.id]));
      expect(spawned.length).toBe(Number(oldSurvivors.length < room && survivingRefill));
      expect(afterStars.length).toBeLessThanOrEqual(Math.max(room, beforeStars.length));
    } else {
      expect(spawned).toHaveLength(0);
    }
    for (const piece of spawned) {
      expect(Number(piece.id.slice(1))).toBeGreaterThanOrEqual(state.nextId);
      expect(turn.state.board.pieces[piece.id]).toEqual(piece);
    }
    const cleared = turn.events.filter(event => event.type === 'clear').flatMap(event => event.removed);
    expect(new Set(cleared.map(piece => piece.id)).size).toBe(cleared.length);
    expect(turn.state.goals).toEqual(state.goals.map(goal => ({
      ...goal,
      collected: goal.kind === 'points' ? turn.state.score : goal.collected + cleared.filter(
        piece => goal.kind === 'stars' ? piece.starred : piece.color === goal.color,
      ).length,
    })));
    assertBoard(turn.state.board, true);
    expect(findMatches(turn.state.board)).toHaveLength(0);
    state = turn.state;
  });

  expect(state.goals.map(goal => goal.collected)).toEqual(collected);
  expect(retryCampaignAttempt(state)).toEqual(opening);
});

test('preserves the exact accepted Level 1–15 definitions and proof entries', () => {
  expect(hash(replays.slice(0, 15).map(({ level: n }) => {
    const level = n as CampaignLevelId;
    return campaignDefinition(level, preBoostersCampaignRevision(level));
  }))).toBe('4b8660564791112c844b59c3a426e3629e52ba7692edcbb69f4abaaa765d2d5a');
  expect(hash(replays.slice(0, 15).map(({ level }) => preBoostersProof(level))))
    .toBe('0a0c97319a825e4e47c370503277b5901a675ef9fd5c054c3e14c6c62575dd45');
  expect([beforeLengthProof(1), beforeLengthProof(2)]).toEqual([preBoostersProof(1), preBoostersProof(2)]);
});

test('current attempts keep score thresholds separate from color quotas on every level', () => {
  const entries = Object.entries(CAMPAIGN_LEVELS);
  for (const [id, { goals }] of entries) {
    expect(goals.some(goal => goal.color !== undefined) && goals.some(goal => goal.kind === 'points'), id).toBe(false);
    expect(hasCampaignDefinition(Number(id) as CampaignLevelId, CAMPAIGN_GOALS_REVISION), id)
      .toBe(archivedMixed.some(proof => proof.level === Number(id)));
  }
  expect(entries.filter(([id]) => preBoostersCampaignRevision(Number(id) as CampaignLevelId) === CAMPAIGN_GOALS_REVISION)
    .map(([id]) => Number(id))).toEqual([26, 30, 37, 47]);
  expect(entries.filter(([id]) => hasCampaignDefinition(Number(id) as CampaignLevelId, CAMPAIGN_SCORE_REVISION))
    .map(([id]) => Number(id))).toEqual([24, 28, 45, 49]);
  expect(entries.filter(([id]) => preBoostersCampaignRevision(Number(id) as CampaignLevelId) === CAMPAIGN_SCORE_REVISION)
    .map(([id]) => Number(id))).toEqual([24, 28]);
  expect(campaignDefinition(24, CAMPAIGN_BOOSTERS_REVISION).goals).toEqual([{ kind: 'points', target: 10500 }]);
  expect(campaignDefinition(28, CAMPAIGN_BOOSTERS_REVISION).goals).toEqual([{ kind: 'points', target: 13000 }]);
  expect(campaignDefinition(45, CAMPAIGN_BOOSTERS_REVISION).goals).toEqual([{ kind: 'stars', target: 3 }, { kind: 'points', target: 10500 }]);
  expect(campaignDefinition(49, CAMPAIGN_BOOSTERS_REVISION).goals).toEqual([{ kind: 'stars', target: 3 }, { kind: 'points', target: 12500 }]);
});

const debutGoals = [
  { level: 16, color: 'cyan', target: 12, first: 3, budget: 13, followUpTarget: 13 },
  { level: 31, color: 'pink', target: 12, first: 3, budget: 14, followUpTarget: 15 },
  { level: 41, color: 'gray', target: 9, first: 4, budget: 15, followUpTarget: 15 },
] as const;

test('every color added after Level 1 has a quota on its first active palette', () => {
  const firstPalette = campaignPolicy(1, currentCampaignRevision(1)).colors;
  expect(firstPalette).toHaveLength(6);
  const seen = new Set<CampaignColor>(firstPalette);
  const debuts: { level: CampaignLevelId; color: CampaignColor }[] = [];
  for (let index = 2; index <= LAST_CAMPAIGN_LEVEL; index++) {
    const level = index as CampaignLevelId;
    for (const color of campaignPolicy(level, currentCampaignRevision(level)).colors) {
      if (seen.has(color)) continue;
      expect(CAMPAIGN_LEVELS[level].goals.some(goal => goal.color === color && goal.target > 0),
        'missing debut quota for ' + color + ' on Level ' + level).toBe(true);
      debuts.push({ level, color });
      seen.add(color);
    }
  }
  expect(debuts).toEqual(debutGoals.map(({ level, color }) => ({ level, color })));
  expect(Object.keys(CAMPAIGN_LEVELS).map(Number).filter(level =>
    hasCampaignDefinition(level as CampaignLevelId, CAMPAIGN_DEBUT_REVISION)))
    .toEqual(debutGoals.map(({ level }) => level));
});

test.each(debutGoals)('L$level gives its unchanged teaching swipe credit toward the $color quota', ({
  level, color, target, first, budget, followUpTarget,
}) => {
  const { goals: pastGoals, ...pastBoard } = campaignDefinition(level, REVISED_CAMPAIGN_REVISION);
  const { goals, ...board } = campaignDefinition(level, preLengthCampaignRevision(level));
  const archived = archivedDebuts.find(proof => proof.level === level)!;
  expect(board).toEqual(pastBoard);
  expect(board.moveBudget).toBe(budget);
  expect(pastGoals.map(goal => [goal.color, goal.target])).toEqual(archived.targets);
  expect(goals).toEqual([{ color, target }]);
  const next = (level + 1) as CampaignLevelId;
  expect(campaignDefinition(next, preLengthCampaignRevision(next)).goals).toEqual([{ color, target: followUpTarget }]);
  const oldOpening = createCampaignAttempt(level, REVISED_CAMPAIGN_REVISION);
  const opening = createCampaignAttempt(level, preLengthCampaignRevision(level));
  expect(campaignAttemptRevision(opening)).toBe(CAMPAIGN_BOOSTERS_REVISION);
  expect(campaignPolicy(level, CAMPAIGN_DEBUT_REVISION)).toEqual(campaignPolicy(level, REVISED_CAMPAIGN_REVISION));
  const cue = campaignOpeningCue(opening)!;
  expect(cue).toEqual(campaignOpeningCue(oldOpening));
  expect(cue.shift).toEqual(archived.moves[0]);
  expect(cue.shift).toEqual(replays[level - 1].moves[0]);
  const oldSwipe = accepted(oldOpening, cue.shift);
  const swipe = accepted(opening, cue.shift);
  expect(swipe.events).toEqual(oldSwipe.events);
  expect(swipe.state.rng).toBe(oldSwipe.state.rng);
  expect(swipe.state.goals).toEqual([{ color, target, collected: first }]);
  expect(swipe.state.outcome.status).toBe('playing');
});

test.each(archivedMixed)('L$level keeps its exact revision 2 rules and uses the same fixed board in revision 3', ({ level, moves, targets, collected }) => {
  const id = level as CampaignLevelId;
  const { goals: oldGoals, ...oldBoard } = campaignDefinition(id, REVISED_CAMPAIGN_REVISION);
  const { goals: newGoals, ...newBoard } = campaignDefinition(id, CAMPAIGN_GOALS_REVISION);
  expect(oldGoals.map(goal => [goal.color ?? goal.kind, goal.target])).toEqual(targets);
  const removed = level === 49 ? 'gray' : 'points';
  expect(newGoals).toEqual(oldGoals.filter(goal => (goal.color ?? goal.kind) !== removed));
  expect(newBoard).toEqual(oldBoard);
  expect(campaignPolicy(id, CAMPAIGN_GOALS_REVISION)).toEqual(campaignPolicy(id, REVISED_CAMPAIGN_REVISION));
  let newState = createCampaignAttempt(id, CAMPAIGN_GOALS_REVISION);
  let oldState = createCampaignAttempt(id, REVISED_CAMPAIGN_REVISION);
  const revisionThreeProof = archivedScores.find(proof => proof.level === level) ?? preBoostersProof(level);
  expect(revisionThreeProof.moves).toEqual(moves.slice(0, revisionThreeProof.moves.length));
  for (const [index, move] of moves.entries()) {
    expect(oldState.outcome.status).toBe('playing');
    const turn = accepted(oldState, move as Shift);
    oldState = turn.state;
    if (index >= revisionThreeProof.moves.length) continue;
    expect(newState.outcome.status).toBe('playing');
    const currentTurn = accepted(newState, move as Shift);
    newState = currentTurn.state;
    expect(currentTurn.events).toEqual(turn.events);
    expect(newState.board).toEqual(oldState.board);
    expect(newState.score).toBe(oldState.score);
    expect(newState.rng).toBe(oldState.rng);
  }
  expect(oldState.outcome.status).toBe('won');
  expect(oldState.goals.map(goal => goal.collected)).toEqual(collected);
  expect(newState.outcome.status).toBe('won');
  expect(newState.goals.map(goal => goal.collected)).toEqual(revisionThreeProof.collected);
});

test.each(archivedScores)('L$level revision 4 changes only the threshold and keeps the previous replay playable on its source revision', ({
  level, sourceRevision, moves, budget, targets, collected, continuation,
}) => {
  const id = level as CampaignLevelId;
  const originalRevision = sourceRevision as typeof REVISED_CAMPAIGN_REVISION | typeof CAMPAIGN_GOALS_REVISION;
  const { goals: prior, ...original } = campaignDefinition(id, originalRevision);
  const { goals: current, ...tuned } = campaignDefinition(id, CAMPAIGN_SCORE_REVISION);
  expect(tuned).toEqual(original);
  expect(campaignPolicy(id, CAMPAIGN_SCORE_REVISION)).toEqual(campaignPolicy(id, originalRevision));
  expect(current.filter(goal => goal.kind !== 'points')).toEqual(prior.filter(goal => goal.kind !== 'points'));
  expect(prior.map(goal => [goal.color ?? goal.kind, goal.target])).toEqual(targets);
  const priorStart = createCampaignAttempt(id, originalRevision);
  const priorWon = (moves as Shift[]).reduce((state, shift) => accepted(state, shift).state, priorStart);
  expect(priorStart.movesRemaining).toBe(budget);
  expect(priorWon.outcome.status).toBe('won');
  expect(priorWon.goals.map(goal => goal.collected)).toEqual(collected);

  const proof = preStarsProof(level);
  expect(proof.moves.slice(0, continuation.prefixLength)).toEqual(moves.slice(0, continuation.prefixLength));
  expect(budget - proof.moves.length).toBeGreaterThanOrEqual(2);
  expect(budget - proof.moves.length).toBeLessThanOrEqual(5);
  let oldState = priorStart;
  let currentState = createCampaignAttempt(id, CAMPAIGN_SCORE_REVISION);
  for (const shift of moves.slice(0, continuation.prefixLength) as Shift[]) {
    const oldTurn = accepted(oldState, shift);
    const newTurn = accepted(currentState, shift);
    expect(newTurn.events).toEqual(oldTurn.events);
    expect(newTurn.state.score).toBe(oldTurn.state.score);
    expect(newTurn.state.rng).toBe(oldTurn.state.rng);
    oldState = oldTurn.state;
    currentState = newTurn.state;
  }
});

test('Level 16–50 tuning matches every approved plan row in objective order', () => {
  const plan = readFileSync(new URL('../../docs/handoff/campaign-100-plan.md', import.meta.url), 'utf8');
  const rows = [...plan.matchAll(/^\| (\d+) \| (.+?) \| (.+?) \| (.+?) \| (\d+) \|$/gm)]
    .filter(([, level]) => Number(level) >= 16 && Number(level) <= 50);
  const palettes = ['', '', '', '', '', '', '', '7 with cyan', '8 with pink', 'All 9'];
  const placements = { edge: 'edge', interior: 'interior', 'shared-row': 'one row',
    'shared-column': 'one column', 'separate-lines': 'distinct rows and columns',
    'two-rows-two-columns': 'two rows and two columns' };
  const title = (color: string) => color[0].toUpperCase() + color.slice(1);
  expect(rows).toHaveLength(35);
  for (const [, id, palette, frozen, goals, budget] of rows) {
    const level = Number(id) as RevisedCampaignLevel;
    const tuning = CAMPAIGN_TUNING[level];
    expect(palettes[tuning.paletteSize], id).toBe(palette);
    expect(tuning.moveBudget, id).toBe(Number(budget));
    const { ice } = tuning;
    expect(ice ? ice.colors.length + ' · ' + ice.colors.map(title).join(', ') + ' (' + placements[ice.placement] + ')' : '0', id)
      .toBe(frozen);
    const actualGoals = campaignDefinition(level, preStarsRevision(level)).goals.map(goal => {
      if (goal.kind === 'points') return goal.target.toLocaleString('en') + ' points';
      if (goal.kind === 'stars') return 'Collect ' + goal.target + (goal.target === 1 ? ' star' : ' stars') + ' (' + tuning.starsAtStart + ' marked at start)';
      return title(goal.color!) + ' ×' + goal.target;
    });
    const kind = (goal: string) => goal.endsWith(' points') ? 'points' : goal;
    if (preStarsRevision(level) === CAMPAIGN_SCORE_REVISION) {
      expect(actualGoals.map(kind), id).toEqual(goals.split(' + ').map(kind));
    } else {
      expect(actualGoals.join(' + '), id).toBe(goals);
    }
  }
});

const rowAt = (index: number) => Math.floor(index / SIZE);
const colAt = (index: number) => index % SIZE;
const isEdge = (index: number) => [rowAt(index), colAt(index)].some(lane => lane === 0 || lane === SIZE - 1);

test('all 97 pre-expansion definitions and the first 50 replay entries match the captured baseline', () => {
  const definitions = Array.from({ length: 50 }, (_, index) => {
    const level = (index + 1) as CampaignLevelId;
    return {
      level, current: preStarsRevision(level),
      revisions: ([1, 2, 3, 4, 5] as const).filter(revision => hasCampaignDefinition(level, revision))
        .map(revision => [revision, campaignDefinition(level, revision), campaignPolicy(level, revision)]),
    };
  });
  expect(hash(definitions)).toBe('9539c9b8f6ce315f0a92af91fd62061de93ea7339634682f211807d010850649');
  expect(hash(replays.slice(0, 50).map(({ level }) => preStarsProof(level))))
    .toBe('5ecebc783f17204c342c06540064c0d5fd6ab85b286f96bb77b0f013ffaed383');
});

test('Levels 51–100 keep the planned palettes, ice placement, star counts, objective order and budgets', () => {
  const plan = readFileSync(new URL('../../docs/handoff/campaign-100-plan.md', import.meta.url), 'utf8');
  const rows = [...plan.matchAll(/^\| (\d+) \| (.+?) \| (.+?) \| (.+?) \| (\d+) \|$/gm)]
    .filter(([, level]) => Number(level) > 50 && Number(level) <= PRE_EXTENSION_LAST_LEVEL);
  const allColors = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'cyan', 'pink', 'gray'];
  const calibratedScores: Partial<Record<LateCampaignLevelId, number>> = {
    56: 11000, 59: 14000, 66: 13500, 68: 15000, 70: 13000, 76: 15000,
    79: 11200, 80: 13500, 84: 14500, 98: 15000, 100: 15000,
  };
  const title = (color: string) => color[0].toUpperCase() + color.slice(1);
  const candidateMoves = (state: CampaignAttempt) => legalMoves(state.board).filter(shift => shift.offset === 1 || shift.offset === 5);
  expect(rows).toHaveLength(50);
  for (const [, id, palette, frozen, specification, budget] of rows) {
    const level = Number(id) as LateCampaignLevelId;
    const { goals, locked = [], starred = [], moveBudget } = campaignDefinition(level, LATE_CAMPAIGN_REVISION);
    expect(preStarsRevision(level), id).toBe(LATE_CAMPAIGN_REVISION);
    expect(hasCampaignDefinition(level, REVISED_CAMPAIGN_REVISION), id).toBe(false);
    expect(campaignPolicy(level, LATE_CAMPAIGN_REVISION).colors, id)
      .toEqual(allColors.filter(color => palette !== '8 without ' + color));
    expect(moveBudget, id).toBe(Number(budget));
    const actualGoals = goals.map(goal => {
      if (goal.kind === 'points') return goal.target.toLocaleString('en') + ' points';
      if (goal.kind === 'stars') return 'Collect ' + goal.target + ' stars (' + starred.length + ' marked at start)';
      return title(goal.color!) + ' ×' + goal.target;
    });
    const calibrated = calibratedScores[level];
    expect(actualGoals, id).toEqual(specification.split(' + ').map(goal =>
      calibrated !== undefined && goal.endsWith(' points') ? calibrated.toLocaleString('en') + ' points' : goal));
    expect(starred.length, id).toBe(goals.some(goal => goal.kind === 'stars') ? Number(/\((\d+) marked/.exec(specification)![1]) : 0);

    const start = createCampaignAttempt(level);
    const changes = candidateMoves(start).map(shift => accepted(start, shift));
    expect(changes.filter(turn => turn.state.outcome.status !== 'retry').length, id).toBeGreaterThanOrEqual(2);
    const ice = /^(\d) · (.+) \((.*)\)$/.exec(frozen);
    if (!ice) {
      expect(locked, id).toEqual([]);
      continue;
    }
    expect(locked.map(index => title(start.board.pieces['p' + index].color)), id).toEqual(ice[2].split(', '));
    expect(locked.every(index => !starred.includes(index)), id).toBe(true);
    const rows = new Set(locked.map(rowAt)).size;
    const columns = new Set(locked.map(colAt)).size;
    const placement = ice[3];
    if (locked.length === 1) expect(isEdge(locked[0]), id).toBe(placement === 'edge');
    else if (placement === 'one row') expect([rows, columns], id).toEqual([1, locked.length]);
    else if (placement === 'one column') expect([rows, columns], id).toEqual([locked.length, 1]);
    else if (placement === 'two rows and two columns') expect([rows, columns], id).toEqual([2, 2]);
    else expect([rows, columns], id).toEqual([locked.length, locked.length]);

    for (const index of locked) {
      expect(attemptCampaignShift(start, row(rowAt(index), 1)), id).toMatchObject({ accepted: false, state: start, reason: 'locked' });
      expect(attemptCampaignShift(start, column(colAt(index), 1)), id).toMatchObject({ accepted: false, state: start, reason: 'locked' });
    }
    const [opener, ...followUps] = replays[level - 1].moves as Shift[];
    const first = accepted(start, opener);
    expect(first.events.find(event => event.type === 'clear')!.removed.some(piece => piece.locked), id).toBe(true);
    const won = followUps.reduce((state, shift) => accepted(state, shift).state, first.state);
    expect(Object.values(won.board.pieces).some(piece => piece.locked), id).toBe(false);
  }
});

test('revision 6 Level 100 thaws on the first swipe and both archived follow-ups win', () => {
  const alternate = JSON.parse(readFileSync(new URL('./campaign-finale-replay.json', import.meta.url), 'utf8')) as typeof replays[number];
  const primary = preStarsProof(100);
  expect(alternate.moves[0]).toEqual(primary.moves[0]);
  expect(alternate.moves[1]).not.toEqual(primary.moves[1]);
  const opening = createCampaignAttempt(100, LATE_CAMPAIGN_REVISION);
  const first = accepted(opening, alternate.moves[0] as Shift);
  expect(first.events.find(event => event.type === 'clear')!.removed.some(piece => piece.locked)).toBe(true);
  let state = first.state;
  for (const [index, move] of alternate.moves.slice(1).entries()) {
    state = accepted(state, move as Shift).state;
    expect(state.outcome.status).toBe(index === alternate.moves.length - 2 ? 'won' : 'playing');
  }
  expect(state.movesRemaining).toBeGreaterThanOrEqual(0);
  expect(state.goals.map(goal => goal.collected)).toEqual(alternate.collected);
  expect(Object.values(state.board.pieces).some(piece => piece.locked)).toBe(false);
});

const iceLevels = Object.entries(CAMPAIGN_TUNING).filter(([, tuning]) => tuning.ice)
  .map(([level, tuning]) => ({ level: Number(level) as RevisedCampaignLevel, ice: tuning.ice! }));

test.each(iceLevels)('L$level freezes the specified lanes and has a surviving immediate thaw', ({ level, ice }) => {
  const start = createCampaignAttempt(level);
  const { locked = [] } = CAMPAIGN_LEVELS[level];
  expect(locked.map(index => start.board.pieces['p' + index].color)).toEqual(ice.colors);
  expect(start.board.cells.flatMap((id, index) => id && start.board.pieces[id].locked ? [index] : [])).toEqual([...locked].sort((a, b) => a - b));
  const [a, b] = locked;
  if (ice.placement === 'edge' || ice.placement === 'interior') expect(isEdge(a)).toBe(ice.placement === 'edge');
  else {
    expect(rowAt(a) === rowAt(b)).toBe(ice.placement === 'shared-row');
    expect(colAt(a) === colAt(b)).toBe(ice.placement === 'shared-column');
  }
  for (const index of locked) {
    for (const shift of [row(rowAt(index), 1), column(colAt(index), 1)]) {
      const blocked = attemptCampaignShift(start, shift);
      expect(blocked).toMatchObject({ accepted: false, reason: 'locked', state: start });
      expect(blocked.state).toBe(start);
    }
  }
  const moves = replays[level - 1].moves as Shift[];
  const first = accepted(start, moves[0]);
  const thaw = first.events.find(event => event.type === 'clear')!.removed.filter(piece => piece.locked);
  expect(thaw.length).toBeGreaterThan(0);
  if (level === 46) expect(moves[0].axis).toBe('column');
  if (level === 46 || level === 50) expect(thaw).toHaveLength(1);
  expect(first.state.outcome.status).toBe('playing');
  expect(isLineLocked(start.board, moves[0])).toBe(false);
  const alternatives = legalMoves(start.board).filter(shift => shift.offset === 1 || shift.offset === 5)
    .map(shift => ({ ...shift, offset: shift.offset === 5 ? -1 : 1 }))
    .filter(shift => shift.axis !== moves[0].axis || shift.index !== moves[0].index || shift.offset !== moves[0].offset);
  expect(alternatives.some(shift => accepted(start, shift).state.outcome.status !== 'retry')).toBe(true);
  let state = first.state;
  for (const shift of moves.slice(1)) state = accepted(state, shift).state;
  expect(Object.values(state.board.pieces).some(piece => piece.locked)).toBe(false);
});

test.each([16, 21, 31, 35, 41] as const)('L%i cues its first teaching clear', level => {
  const state = createCampaignAttempt(level);
  const { shift, source, destination } = campaignOpeningCue(state)!;
  expect(shift).toEqual(replays[level - 1].moves[0]);
  const turn = accepted(state, shift);
  const firstClear = turn.events.find(event => event.type === 'clear')!.removed;
  const target = CAMPAIGN_TUNING[level].cue!;
  expect(firstClear.some(piece => 'color' in target ? piece.color === target.color : 'star' in target ? piece.starred : piece.locked)).toBe(true);
  expect(turn.events[0].movements).toContainEqual({
    id: state.board.cells[source], from: { row: rowAt(source), column: colAt(source) },
    to: { row: rowAt(destination), column: colAt(destination) },
  });
  expect(campaignOpeningCue(turn.state)).toBeUndefined();
  expect(campaignOpeningCue(retryCampaignAttempt(state))?.shift).toEqual(shift);
});

test.each([35, 36, 38, 39, 40, 45, 48, 49, 50] as const)('historical L%i starts with its planned marked pieces', level => {
  const opening = createCampaignAttempt(level, preStarsRevision(level));
  const marks = Object.values(opening.board.pieces).filter(piece => piece.starred);
  expect(marks).toHaveLength(CAMPAIGN_TUNING[level].starsAtStart!);
  if (level === 45) expect(marks.every(piece => !piece.locked)).toBe(true);
});

test('the revised final three-goal board gives a last-move win when the remaining goal is met', () => {
  const proof = replays[49].moves as Shift[];
  const before = proof.slice(0, -1).reduce((state, shift) => accepted(state, shift).state, createCampaignAttempt(50));
  expect(before.goals.some(goal => goal.collected < goal.target)).toBe(true);
  const last = accepted({ ...before, movesRemaining: 1 }, proof.at(-1)!);
  expect(last.state.movesRemaining).toBe(0);
  expect(last.state.outcome.status).toBe('won');
  expect(last.state.goals.every(goal => goal.collected >= goal.target)).toBe(true);
});

test('the legacy L1 wraps row 2 right one space and wins on its first swipe', () => {
  const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
  const turn = accepted(opening, row(2, 1));
  expect(turn.events[0].movements).toContainEqual({
    id: opening.board.cells[17], from: { row: 2, column: 5 }, to: { row: 2, column: 0 },
  });
  expect(clearedByCascade(turn)).toEqual([['red', 'red', 'red']]);
  expect(turn.state.outcome).toEqual({ status: 'won' });
  expect(turn.state.movesRemaining).toBe(3);
  const afterWin = attemptCampaignShift(turn.state, row(2, 1));
  expect(afterWin).toMatchObject({ accepted: false, reason: 'finished' });
  expect(afterWin.state).toBe(turn.state);
});

test('current L1 retains the taught wrap, then needs one more real clear on its winning proof', () => {
  const opening = createCampaignAttempt(1);
  const cue = campaignOpeningCue(opening)!;
  expect(cue).toEqual(campaignOpeningCue(createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION)));
  const first = accepted(opening, cue.shift);
  expect(clearedByCascade(first)).toEqual([['red', 'red', 'red']]);
  expect(first.state.goals).toEqual([{ color: 'red', collected: 3, target: 5 }]);
  expect(first.state.outcome).toEqual({ status: 'playing' });
  expect(campaignOpeningCue(retryCampaignAttempt(first.state))).toEqual(cue);
  const followup = accepted(first.state, replays[0].moves[1] as Shift);
  expect(followup.state.outcome.status).toBe('won');
  expect(clearedByCascade(followup).length).toBeGreaterThan(0);
});

test('L2 wraps column 2 down one space to join the visible blue pair', () => {
  const opening = createCampaignAttempt(2);
  const turn = accepted(opening, column(2, 1));
  expect(turn.events[0].movements).toContainEqual({
    id: opening.board.cells[32], from: { row: 5, column: 2 }, to: { row: 0, column: 2 },
  });
  expect(clearedByCascade(turn)).toEqual([['blue', 'blue', 'blue']]);
  expect(turn.state.goals).toEqual([{ color: 'blue', collected: 3, target: 7 }]);
  expect(turn.state.outcome).toEqual({ status: 'playing' });
});

test('historical L4 column 3 up clears blue and enables the green clear on column 4 up', () => {
  const opening = createCampaignAttempt(4, preBoostersCampaignRevision(4));
  const greenSlide = column(4, -1);
  const early = attemptCampaignShift(opening, greenSlide);
  expect(early).toMatchObject({ accepted: false, reason: 'no-match' });
  expect(early.state).toBe(opening);

  const setup = accepted(opening, column(3, -1));
  expect(clearedByCascade(setup)).toEqual([['blue', 'blue', 'blue']]);
  expect(setup.state.goals.map(goal => goal.collected)).toEqual([0, 0]);
  const followUp = accepted(setup.state, greenSlide);
  expect(clearedByCascade(followUp)).toEqual([['green', 'green', 'green']]);
  expect(followUp.state.goals.map(goal => goal.collected)).toEqual([3, 0]);
});

test('invalid and no-match slides preserve a partially played attempt and its next refill', () => {
  const state = accepted(createCampaignAttempt(2), column(2, 1)).state;
  const snapshot = structuredClone(state);
  const winningSlide = row(1, -1);
  const expected = accepted(snapshot, winningSlide);
  const invalid = attemptCampaignShift(state, row(1, 0));
  const noMatch = attemptCampaignShift(state, row(1, SIZE));

  expect(invalid).toMatchObject({ accepted: false, reason: 'invalid-shift', events: [] });
  expect(noMatch).toMatchObject({ accepted: false, reason: 'no-match' });
  expect(invalid.state).toBe(state);
  expect(noMatch.state).toBe(state);
  expect(state).toEqual(snapshot);
  expect(accepted(state, winningSlide)).toEqual(expected);
});

test('a last-move win tallies all cascades and still settles after the goal is reached', () => {
  const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
  const beforeLast = [column(3, -1), row(0, 1), row(0, -1)].reduce(
    (state, move) => accepted(state, move).state, opening,
  );
  expect(beforeLast.movesRemaining).toBe(1);
  expect(beforeLast.goals[0].collected).toBe(0);
  const turn = accepted(beforeLast, row(0, -1));

  expect(clearedByCascade(turn)).toEqual([
    ['red', 'orange', 'orange', 'red', 'red', 'orange'],
    ['red', 'red', 'red'],
    ['green', 'green', 'green', 'green', 'green'],
  ]);
  expect(turn.state.goals[0].collected).toBe(6);
  expect(turn.events.at(-1)).toMatchObject({ type: 'refill', cascade: 3 });
  expect(findMatches(turn.state.board)).toHaveLength(0);
  expect(turn.state.movesRemaining).toBe(0);
  expect(turn.state.outcome).toEqual({ status: 'won' });
});

test('exhausting the budget with an unmet goal yields Retry and restores the opening', () => {
  const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
  const retry = [column(3, -1), row(1, -1), row(0, -1), column(0, -1)].reduce(
    (state, move) => accepted(state, move).state, opening,
  );
  expect(retry.movesRemaining).toBe(0);
  expect(retry.goals[0].collected).toBe(0);
  expect(legalMoves(retry.board).length).toBeGreaterThan(0);
  expect(retry.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  const blocked = attemptCampaignShift(retry, legalMoves(retry.board)[0]);
  expect(blocked).toMatchObject({ accepted: false, reason: 'finished' });
  expect(blocked.state).toBe(retry);
  const restarted = retryCampaignAttempt(retry);
  expect(restarted).toEqual(opening);
  expect(accepted(restarted, row(2, 1))).toEqual(accepted(opening, row(2, 1)));
});

/** This stable board and seed clear red on column 0 down and refill to a board with no legal shifts. */
function beforeDeadBoard(level: CampaignLevelId): CampaignAttempt {
  const colors = {
    R: 'red', O: 'orange', Y: 'yellow', G: 'green', B: 'blue', P: 'purple',
  } as const;
  const layout = 'ORRGBP YYGBPR GGBPRO BBPROY PPROYG RROYGB'.replaceAll(' ', '');
  const cells = Array.from(layout, (_, index) => `p${index}`);
  const pieces = Object.fromEntries(cells.map((id, index) => {
    const color = colors[layout[index] as keyof typeof colors];
    const piece: Piece = { id, color, kind: 'base', footprint: [{ row: 0, column: 0 }] };
    return [id, piece];
  }));
  return { ...createCampaignAttempt(level, LEGACY_CAMPAIGN_REVISION), board: { cells, pieces }, rng: 12 };
}

test('the same dead refill wins with its goal met and yields Retry with its goal unmet', () => {
  const move = column(0, 1);
  const withRedGoal = beforeDeadBoard(1);
  expect(findMatches(withRedGoal.board)).toHaveLength(0);
  expect(legalMoves(withRedGoal.board)).toContainEqual(move);

  const win = accepted(withRedGoal, move);
  expect(clearedByCascade(win)).toEqual([['red', 'red', 'red']]);
  expect(legalMoves(win.state.board)).toHaveLength(0);
  expect(win.state.movesRemaining).toBe(3);
  expect(win.state.outcome).toEqual({ status: 'won' });

  const lastMoveWin = accepted({ ...withRedGoal, movesRemaining: 1 }, move);
  expect(lastMoveWin.state.board).toEqual(win.state.board);
  expect(lastMoveWin.state.movesRemaining).toBe(0);
  expect(lastMoveWin.state.outcome).toEqual({ status: 'won' });

  const retry = accepted(beforeDeadBoard(2), move);
  expect(retry.state.board).toEqual(win.state.board);
  expect(retry.state.movesRemaining).toBe(6);
  expect(retry.state.goals[0].collected).toBe(0);
  expect(retry.state.outcome).toEqual({ status: 'retry', reason: 'no-legal-shifts' });
  expect(retryCampaignAttempt(retry.state)).toEqual(createCampaignAttempt(2, LEGACY_CAMPAIGN_REVISION));
});

test('preserves all revisions 1–6, prior winning proofs and their complete baseline traces', () => {
  const traces = publishedReplays.map(({ level }) => {
    const id = level as CampaignLevelId;
    const revision = preStarsRevision(id);
    const opening = createCampaignAttempt(id, revision);
    let state = opening;
    const proof = preStarsProof(level);
    const steps = proof.moves.map(move => {
      const turn = accepted(state, move as Shift);
      state = turn.state;
      return turn;
    });
    expect(state.outcome.status).toBe('won');
    expect(state.goals.map(goal => goal.collected)).toEqual(proof.collected);
    return { level, revision, replayHash: hash({ opening, steps }) };
  });
  const definitions = traces.map(({ level, revision }) => {
    const id = level as CampaignLevelId;
    return {
      level, current: revision,
      revisions: ([1, 2, 3, 4, 5, 6] as const).filter(n => hasCampaignDefinition(id, n))
        .map(n => [n, campaignDefinition(id, n), campaignPolicy(id, n)]),
    };
  });
  expect(hash(definitions)).toBe(starsArchive.historicalDefinitionsHash);
  expect(hash(publishedReplays.map(({ level }) => preStarsProof(level)))).toBe(starsArchive.historicalReplayHash);
  expect(hash(traces)).toBe(starsArchive.historicalReplayTraceHash);
  expect(replays.filter(({ level }) => preBoostersCampaignRevision(level as CampaignLevelId) === CAMPAIGN_STARS_REVISION)
    .map(({ level }) => level)).toEqual(starsArchive.levels.map(({ level }) => level));
});

test.each(starsArchive.levels)('revision 7 L$level keeps the prior opening, refill and non-star rules within budget', row => {
  const level = row.level as CampaignLevelId;
  const revision = preStarsRevision(level);
  const old = campaignDefinition(level, revision);
  const current = campaignDefinition(level, CAMPAIGN_STARS_REVISION);
  const proof = preBoostersProof(level);
  expect(row.revision).toBe(CAMPAIGN_STARS_REVISION);
  expect(old.goals.find(goal => goal.kind === 'stars')?.target).toBe(row.oldTarget);
  expect(old.starred).toHaveLength(row.oldOpening);
  expect(current.starred).toHaveLength(row.opening);
  expect(current.starred).toEqual(old.starred?.slice(0, row.opening));
  expect(current.goals).toEqual(old.goals.map(goal => goal.kind === 'stars' ? { ...goal, target: row.target } : goal));
  expect(row.opening).toBeLessThan(row.target);
  expect(row.oldOpening).toBeGreaterThanOrEqual(row.oldTarget);
  expect(current.moveBudget).toBe(row.budget);
  expect(current.moveBudget).toBe(old.moveBudget);
  expect(current.opening).toEqual(old.opening);
  expect(current.locked).toEqual(old.locked);
  expect(current.refillSeed).toBe(old.refillSeed);
  expect(current.cue).toEqual(level === 35 ? { ...old.cue, message: 'Match stars. More appear as baubles refill.' } : old.cue);
  expect(campaignPolicy(level, CAMPAIGN_STARS_REVISION)).toEqual(campaignPolicy(level, revision));
  expect(current.moveBudget - proof.moves.length).toBe(row.movesLeft);
  expect(proof.moves.filter(move => Math.abs(move.offset) > 1)).toHaveLength(row.longSwipes);
});

test('Level 35 teaches a refill star that survives playback and can be collected on the next swipe', () => {
  const opening = createCampaignAttempt(35, CAMPAIGN_BOOSTERS_REVISION);
  const first = campaignOpeningCue(opening)!.shift;
  const second = column(2, -1);
  const rejected = attemptCampaignShift(opening, row(0, 0));
  expect(rejected.accepted).toBe(false);
  expect(rejected.state).toBe(opening);
  const turn = accepted(rejected.state, first);
  expect(turn.state.movesRemaining).toBe(12);
  expect(turn.state.goals[0]).toEqual({ kind: 'stars', target: 2, collected: 1 });
  expect(turn.events.find(event => event.type === 'clear')!.starsCollected).toBe(1);
  expect(turn.events.at(-1)?.added.filter(piece => piece.starred).map(piece => piece.id)).toEqual(['p37']);
  expect(turn.state.board.pieces.p37.starred).toBe(true);
  expect(accepted(retryCampaignAttempt(turn.state), first)).toEqual(turn);
  const oldTurn = accepted(createCampaignAttempt(35, REVISED_CAMPAIGN_REVISION), first);
  expect([turn.state.rng, turn.state.nextId, turn.state.score]).toEqual([oldTurn.state.rng, oldTurn.state.nextId, oldTurn.state.score]);
  expect(turn.state.board.cells).toEqual(oldTurn.state.board.cells);
  const failed = accepted({ ...opening, movesRemaining: 1 }, first);
  expect(failed.state.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  expect(failed.state.board).toEqual(oldTurn.state.board);
  const win = accepted(turn.state, second);
  expect(win.state.movesRemaining).toBe(11);
  expect(win.state.outcome.status).toBe('won');
  expect(win.events.find(event => event.type === 'clear')!.removed).toContainEqual(turn.state.board.pieces.p37);
  const lastMoveWin = accepted({ ...turn.state, movesRemaining: 1 }, second);
  expect(lastMoveWin.state).toEqual({ ...win.state, movesRemaining: 0 });
});

test('a later cascade counts a refill star and a different refill identity keeps its badge through more cascades', () => {
  const opening = createCampaignAttempt(40, CAMPAIGN_STARS_REVISION);
  const [first, second] = preBoostersProof(40).moves as Shift[];
  const mid = accepted(opening, first).state;
  const turn = accepted(mid, second);
  expect(turn.cascades).toBe(7);
  const clear = turn.events.find(event => event.type === 'clear' && event.starsCollected)!;
  expect(clear.cascade).toBe(6);
  expect(clear.removed.filter(piece => piece.starred)).toEqual([mid.board.pieces.p36]);
  expect(turn.state.goals.find(goal => goal.kind === 'stars')?.collected).toBe(1);
  const refill = turn.events.find(event => event.added.some(piece => piece.starred))!;
  expect(refill).toMatchObject({ type: 'refill', cascade: 4 });
  expect(refill.added.filter(piece => piece.starred)).toEqual([turn.state.board.pieces.p49]);
  expect(turn.events.reduce(applyEvent, mid.board)).toEqual(turn.state.board);
});
