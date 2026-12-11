import { expect, test } from 'vitest';
import {
  achievementBook, achievementMoveMetrics, isValidAchievementMetrics,
  mergeAchievementMetrics, totalAchievementMetrics, type AchievementMetrics,
} from '../src/application/CampaignAchievements';
import { attemptCampaignShift, createCampaignAttempt, DEFAULT_COLORS, type CampaignAttempt, type CampaignLevelId, type Shift } from '../src/domain';
import replays from './domain/campaign-winning-replays.json';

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
  expect(book.filter(tier => tier.earned).map(tier => tier.id)).toEqual(['level-10', 'baubles-100']);
  expect(book.filter(tier => tier.progress >= tier.target).map(tier => tier.id))
    .toEqual(['level-10', 'baubles-100', 'baubles-500', 'baubles-2000']);
  for (const color of DEFAULT_COLORS) {
    expect(book.filter(tier => tier.id.startsWith(`color-${color}-`)).map(tier => [tier.target, tier.coins]))
      .toEqual([[50,2],[250,4],[750,8],[2000,16]]);
  }
});

test.each([
  { second: 'p20', expectedChain: 1, total: 26, red: 4, yellow: 6, group: 5, followUps: 2 },
  { second: 'p14', expectedChain: 2, total: 28, red: 8, yellow: 4, group: 4, followUps: 4 },
])('firing two boosters yields chain progress $expectedChain with the second at $second', fixture => {
  const opening = createCampaignAttempt(1);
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
  const [first, second, third] = replays[9].moves as Shift[];
  const move = play(play(play(createCampaignAttempt(10), first).state, second).state, third);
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
    .toEqual({ baubles: 42, 'color-red': 14, group: 7, 'swipe-stars': 2, 'last-move-wins': 2 });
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

test('all 200 reference wins earn the approved route payouts through the catalog', () => {
  const bests: AchievementMetrics[] = [];
  const checkpoints: Record<number, [tiers: number, coins: number]> = { 5: [5,12], 10: [22,85], 25: [32,143], 200: [85,860] };
  expect(replays).toHaveLength(200);
  for (const { level, moves, collected } of replays) {
    let state = createCampaignAttempt(level as CampaignLevelId);
    let metrics: AchievementMetrics = {};
    for (const shift of moves as Shift[]) {
      const move = play(state, shift);
      metrics = mergeAchievementMetrics(metrics, achievementMoveMetrics(move), 'accumulate');
      state = move.state;
    }
    expect(state.outcome.status).toBe('won');
    expect(state.goals.map(goal => goal.collected)).toEqual(collected);
    expect(isValidAchievementMetrics(metrics)).toBe(true);
    bests.push(metrics);
    if (checkpoints[level]) {
      const eligible = achievementBook(totalAchievementMetrics(bests), level, []).filter(tier => tier.progress >= tier.target);
      expect([eligible.length, eligible.reduce((sum, tier) => sum + tier.coins, 0)]).toEqual(checkpoints[level]);
    }
  }
  expect(totalAchievementMetrics(bests)).toMatchObject({
    baubles: 22550, ice: 239, stars: 714, group: 7, 'follow-ups': 10, 'last-move-wins': 15,
    boosters: 129, 'made-bomb': 114, 'made-crossburst': 12, 'made-color-sweep': 3, chain: 2,
  });
});
