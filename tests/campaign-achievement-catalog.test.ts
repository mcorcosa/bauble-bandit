import { expect, test } from 'vitest';
import {
  achievementBook, achievementMoveMetrics, isValidAchievementMetrics,
  mergeAchievementMetrics, totalAchievementMetrics, type AchievementMetrics,
} from '../src/application/CampaignAchievements';
import { attemptCampaignShift, createCampaignAttempt, DEFAULT_COLORS, type CampaignAttempt, type CampaignLevelId, type Shift } from '../src/domain';
import replays from './domain/campaign-winning-replays.json';
import {
  CAMPAIGN_LENGTH_REVISION, CAMPAIGN_LEVEL_18_RELIEF_REVISION, CAMPAIGN_STAR_INCREASE_REVISION, hasCampaignDefinition, preLengthCampaignRevision,
} from '../src/domain/campaignDifficulty';
import { beforeLengthProof, beforeLevel18ReliefProof, beforeLevel59ScoreProof } from './domain/campaign-proof-history';

function referenceFixture(level: CampaignLevelId, revision: 13 | 14 | 16) {
  const proof = revision === 13 ? beforeLengthProof(level) : revision === 14 ? beforeLevel18ReliefProof(level) : beforeLevel59ScoreProof(level);
  const atStarIncrease = hasCampaignDefinition(level, CAMPAIGN_STAR_INCREASE_REVISION) ? CAMPAIGN_STAR_INCREASE_REVISION
    : level === 18 ? CAMPAIGN_LEVEL_18_RELIEF_REVISION : CAMPAIGN_LENGTH_REVISION;
  const state = createCampaignAttempt(level, revision === 13 ? preLengthCampaignRevision(level)
    : revision === 14 ? CAMPAIGN_LENGTH_REVISION : atStarIncrease);
  return { state, moves: proof.moves as Shift[], collected: proof.collected };
}

function play(state: CampaignAttempt, shift: Shift) {
  const result = attemptCampaignShift(state, shift);
  if (!result.accepted) throw new Error(`Level ${state.level} rejected a fixture move (${result.reason})`);
  return result;
}

test('88 individually identifiable tiers pay exactly 940 coins and reflect the persisted award IDs', () => {
  const book = achievementBook({ baubles: 2000 }, 10, ['level-10', 'baubles-100']);
  expect(book).toHaveLength(88);
  expect(new Set(book.map(tier => tier.id)).size).toBe(88);
  expect(new Set(book.map(tier => tier.title)).size).toBe(88);
  expect(book.reduce((sum, tier) => sum + tier.coins, 0)).toBe(940);
  expect(book.filter(tier => tier.id.startsWith('baubles-')).map(tier => [tier.id, tier.target, tier.coins])).toEqual([
    ['baubles-100', 100, 2], ['baubles-500', 1000, 4], ['baubles-2000', 2000, 8],
    ['baubles-7500', 7500, 15], ['baubles-20000', 20000, 30],
  ]);
  expect(book.filter(tier => tier.id.startsWith('baubles-')).every(tier => tier.title.startsWith('Bye Bye Baubles · '))).toBe(true);
  expect(book.filter(tier => tier.earned).map(tier => tier.id)).toEqual(['level-10', 'baubles-100']);
  expect(book.filter(tier => tier.progress >= tier.target).map(tier => tier.id))
    .toEqual(['level-10', 'baubles-100', 'baubles-500', 'baubles-2000']);
  for (const color of DEFAULT_COLORS) {
    expect(book.filter(tier => tier.id.startsWith(`color-${color}-`)).map(tier => [tier.target, tier.coins]))
      .toEqual([[400,2],[700,4],[1400,8],[2000,16]]);
  }
});

test.each([
  { second: 'p20', expectedChain: 1, total: 26, red: 4, yellow: 6, group: 5, followUps: 2 },
  { second: 'p14', expectedChain: 2, total: 28, red: 8, yellow: 4, group: 4, followUps: 4 },
])('firing two boosters yields chain progress $expectedChain with the second at $second', fixture => {
  const opening = createCampaignAttempt(1, preLengthCampaignRevision(1));
  const pieces = opening.board.pieces;
  // The swipe matches red p13, p20 and p21. Both p20 and orange p14 are in
  // p13's radius, so only the orange placement needs the Bell to set it off.
  const state: CampaignAttempt = { ...opening, movesRemaining: 1, board: { ...opening.board, pieces: {
    ...pieces,
    p13: { ...pieces.p13, booster: 'bomb' },
    [fixture.second]: { ...pieces[fixture.second], booster: 'crossburst' },
    p7: { ...pieces.p7, locked: true, starred: true }, p8: { ...pieces.p8, locked: true, starred: true },
  } } };
  const move = play(state, { axis: 'row', index: 2, offset: 1 });
  const waves = move.events.filter(event => event.type === 'clear');
  expect(waves[0].score?.groups.map(group => group.ids)).toEqual([['p13','p20','p21']]);
  expect(waves[0].boosterBlasts?.map(blast => blast.kind)).toEqual(['bomb','crossburst']);
  const metrics = achievementMoveMetrics(move);
  expect(metrics).toMatchObject({
    baubles: fixture.total, 'color-red': fixture.red, 'color-yellow': fixture.yellow, group: fixture.group,
    chain: fixture.expectedChain, 'follow-ups': fixture.followUps, 'last-move-wins': 1,
    ice: 2, stars: 2, 'swipe-ice': 2, 'swipe-stars': 2,
  });
  expect(metrics.boosters ?? 0).toBe(0);
});

test('a follow-up with groups of five and three earns a five-match and no booster', () => {
  const { state, moves: [first, second, third] } = referenceFixture(10, 13);
  const move = play(play(play(state, first).state, second).state, third);
  expect(move.events.filter(event => event.type === 'clear').map(event => event.score!.groups.map(group => group.ids.length)))
    .toEqual([[3], [5,3], [3]]);
  expect(achievementMoveMetrics(move)).toEqual({
    baubles: 14, 'color-blue': 3, 'color-orange': 3, 'color-yellow': 5, 'color-green': 3, group: 5, 'follow-ups': 2,
  });
});

test.each([[3, 'bomb'], [6, 'crossburst'], [8, 'color-sweep']] as const)('Level %i credits the natural %s birth', (level, kind) => {
  const [earn, fire] = replays[level - 1].moves as Shift[];
  const created = play(createCampaignAttempt(level), earn);
  expect(achievementMoveMetrics(created)).toMatchObject({ boosters: 1, [`made-${kind}`]: 1 });
  const fired = play(created.state, fire);
  expect(fired.events.some(event => event.boosterBlasts?.some(blast => blast.kind === kind))).toBe(true);
  expect(achievementMoveMetrics(fired).boosters ?? 0).toBe(0);
});

test('a Blast Bell created and fired in the same swipe earns one creation', () => {
  const first = play(createCampaignAttempt(3), { axis: 'row', index: 0, offset: 2 });
  const second = play(first.state, { axis: 'row', index: 3, offset: -1 });
  const move = play(second.state, { axis: 'column', index: 2, offset: 2 });
  const [opening, cascade] = move.events.filter(event => event.type === 'clear');
  const [bell] = opening.added;
  expect(bell.booster).toBe('bomb');
  expect(cascade.removed.map(piece => piece.id)).toContain(bell.id);
  expect(cascade.boosterBlasts?.[0].kind).toBe('bomb');
  expect(achievementMoveMetrics(move)).toMatchObject({ boosters: 1, 'made-bomb': 1, chain: 1 });
});

test('attempt totals, per-level highs, and campaign totals preserve independent bests and distinct last-move wins', () => {
  const attempt = mergeAchievementMetrics(
    { baubles: 10, 'color-red': 3, group: 6, 'swipe-stars': 2, 'last-move-wins': 1 },
    { baubles: 12, 'color-red': 5, group: 5, 'swipe-stars': 1, 'last-move-wins': 1 }, 'accumulate',
  );
  expect(attempt).toEqual({ baubles: 22, 'color-red': 8, group: 6, 'swipe-stars': 2, 'last-move-wins': 1 });
  const best = mergeAchievementMetrics(attempt, { baubles: 17, 'color-red': 14, group: 7 }, 'best');
  expect(best).toEqual({ ...attempt, 'color-red': 14, group: 7 });
  expect(mergeAchievementMetrics(best, attempt, 'best')).toEqual(best);
  expect(totalAchievementMetrics([best, { baubles: 20, group: 5, 'swipe-stars': 1, 'last-move-wins': 1 }]))
    .toEqual({ baubles: 42, 'color-red': 14, group: 7, 'group-ranks': 2, 'swipe-stars': 2, 'last-move-wins': 2 });
});

test('one spectacular board earns one step per feat, and qualifying boards can arrive in any order', () => {
  const record = { group: 10, 'follow-ups': 10 };
  const ids = (bests: AchievementMetrics[]) => achievementBook(totalAchievementMetrics(bests), 0, [])
    .filter(tier => tier.progress >= tier.target).map(tier => tier.id);
  expect(ids([record])).toEqual(['group-5','follow-ups-1']);
  expect(ids([record, { group: 5, 'follow-ups': 2 }])).toEqual(['group-5','group-6','follow-ups-1','follow-ups-2']);
  expect(ids([record, {group: 7}, {group: 6}, {group: 9}, {group: 5}, {group: 8}]))
    .toEqual(['group-5','group-6','group-7','group-8','group-9','group-10','follow-ups-1']);
});

test.each([
  { revision: 13, earned: ['group-7', 'follow-ups-2'] },
  { revision: 14, earned: ['group-7'] },
] as const)('the Level 7 ten-match earns the expected new tiers after six revision $revision reference wins', ({ revision, earned }) => {
  const bests: AchievementMetrics[] = [];
  for (const level of [1, 2, 3, 4, 5, 6] as const) {
    const fixture = referenceFixture(level, revision);
    let state = fixture.state;
    let best: AchievementMetrics = {};
    for (const shift of fixture.moves) {
      const move = play(state, shift);
      best = mergeAchievementMetrics(best, achievementMoveMetrics(move), 'accumulate');
      state = move.state;
    }
    bests.push(best);
  }
  const first = play(referenceFixture(7, revision).state, {axis: 'column', index: 2, offset: -2});
  const second = play(first.state, {axis: 'column', index: 2, offset: -1});
  const before = achievementMoveMetrics(first);
  const after = mergeAchievementMetrics(before, achievementMoveMetrics(second), 'accumulate');
  const eligible = (attempt: AchievementMetrics) => achievementBook(totalAchievementMetrics([...bests, attempt]), 7, [])
    .filter(tier => tier.progress >= tier.target).map(tier => tier.id);
  const already = new Set(eligible(before));
  expect(after.group).toBe(10);
  expect(eligible(after).filter(id => !already.has(id))).toEqual(earned);
});

test('only maps with known, nonnegative safe-integer counters pass decoding', () => {
  expect(isValidAchievementMetrics({})).toBe(true);
  expect(isValidAchievementMetrics({ 'color-purple': 0, stars: Number.MAX_SAFE_INTEGER })).toBe(true);
  for (const invalid of [null, [], 0, 'stars', new Date(), { stars: 0.1 }, { stars: -1 }, { stars: NaN },
    { ice: Infinity }, { stars: Number.MAX_SAFE_INTEGER + 1 }, { color: 2 }, { level: 10 }, { toString: 3 },
    { 'last-move-wins': 2 }, { chain: 3 }, { group: 37 }]) {
    expect(isValidAchievementMetrics(invalid)).toBe(false);
  }
  const saturated = totalAchievementMetrics([{ stars: Number.MAX_SAFE_INTEGER }, { stars: 1 }]);
  expect(saturated.stars).toBe(Number.MAX_SAFE_INTEGER);
});

test.each([
  { revision: 13, checkpoints: [[3,6], [8,36], [10,44], [10,44], [12,56], [84,840]],
    totals: { baubles: 22699, ice: 239, stars: 722, group: 7, 'follow-ups': 10, 'last-move-wins': 15,
      boosters: 136, 'made-bomb': 120, 'made-crossburst': 13, 'made-color-sweep': 3, chain: 2 } },
  { revision: 14, checkpoints: [[4,10], [10,51], [12,55], [12,55], [21,87], [81,792]],
    totals: { baubles: 29037, ice: 239, stars: 873, group: 7, 'follow-ups': 9, 'last-move-wins': 3,
      boosters: 217, 'made-bomb': 189, 'made-crossburst': 26, 'made-color-sweep': 2, chain: 2 } },
  { revision: 16, checkpoints: [[4,10], [10,51], [12,55], [12,55], [21,87], [81,792]],
    totals: { baubles: 29167, ice: 239, stars: 980, group: 7, 'follow-ups': 9, 'last-move-wins': 5,
      boosters: 219, 'made-bomb': 191, 'made-crossburst': 26, 'made-color-sweep': 2, chain: 2 } },
] as const)('all 200 revision $revision reference wins earn the measured route payouts', ({ revision, checkpoints, totals }) => {
  const bests: AchievementMetrics[] = [];
  const checkpointLevels = [5, 10, 15, 16, 25, 200];
  expect(replays).toHaveLength(200);
  for (const { level } of replays) {
    const fixture = referenceFixture(level as CampaignLevelId, revision);
    let state = fixture.state;
    let metrics: AchievementMetrics = {};
    for (const shift of fixture.moves) {
      const move = play(state, shift);
      metrics = mergeAchievementMetrics(metrics, achievementMoveMetrics(move), 'accumulate');
      state = move.state;
    }
    expect(state.outcome.status).toBe('won');
    expect(state.goals.map(goal => goal.collected)).toEqual(fixture.collected);
    expect(isValidAchievementMetrics(metrics)).toBe(true);
    bests.push(metrics);
    const checkpoint = checkpointLevels.indexOf(level);
    if (checkpoint !== -1) {
      const eligible = achievementBook(totalAchievementMetrics(bests), level, []).filter(tier => tier.progress >= tier.target);
      expect([eligible.length, eligible.reduce((sum, tier) => sum + tier.coins, 0)]).toEqual(checkpoints[checkpoint]);
    }
  }
  expect(totalAchievementMetrics(bests)).toMatchObject(totals);
});
