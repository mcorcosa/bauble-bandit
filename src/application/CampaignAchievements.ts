import { DEFAULT_COLORS, SIZE, type CampaignShiftResult, type ResolutionEvent } from '../domain';
import { CAMPAIGN_BOOSTERS, type BoosterKind } from '../domain/boosters';
import { PUBLIC_TITLE } from '../branding';

export type AchievementMetrics = Readonly<Record<string, number>>;

export interface CampaignAchievementEntry {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly progress: number;
  readonly target: number;
  readonly coins: number;
  readonly earned: boolean;
}

interface TierGoal { metric: string; title: string; description: string; target: number }
type TierPrices = readonly (readonly [originalTarget: number, coins: number, currentTarget?: number])[];

function tiers(metric: string, category: string, name: string, prices: TierPrices, describe: (n: number) => string) {
  const goal = (target: number): TierGoal => ({ metric, target,
    title: prices.length === 1 ? name : `${name} · ${target.toLocaleString('en-US')}`,
    description: describe(target),
  });
  return prices.map(([originalTarget, coins, currentTarget = originalTarget]) => {
    const original = goal(originalTarget);
    return { id: `${metric}-${originalTarget}`, category, coins, original,
      current: currentTarget === originalTarget ? original : goal(currentTarget) };
  });
}

const count = (n: number, noun: string) => `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;

function boosterTiers(kind: BoosterKind, prices: TierPrices) {
  const name = CAMPAIGN_BOOSTERS[kind].name;
  return tiers(`made-${kind}`, 'Booster crafting', `${name} Maker`, prices, n => `Create ${count(n, name)} with matches.`);
}

// Each successive feat needs one more qualifying board. A player can complete the boards in any order.
function acrossLevels(rows: ReturnType<typeof tiers>, description: (sizes: string) => string) {
  const steps = rows.map(row => row.current.target);
  return rows.map((row, i) => ({ ...row, current: { ...row.current,
    metric: `${row.current.metric}-ranks`, target: i + 1,
    description: i === 0 ? row.current.description : description(steps.slice(0, i + 1).map(n => `${n}+`).join(', ')),
  } }));
}

const matchSteps = tiers('group', 'Swipe feats', 'Big Match', [[5,2],[6,4],[7,8],[8,15],[9,25],[10,40]],
  n => `Match ${n} or more baubles in one connected group.`);
const cascadeSteps = tiers('follow-ups', 'Swipe feats', 'Domino Effect', [[1,2,2],[2,4,5],[4,10,8],[6,20,10]],
  n => `Trigger ${count(n, 'follow-up clear')} after the opening match on one swipe.`);

// Order and IDs are shared with the award ledger and the unread notice queue.
const catalog = [
  ...tiers('level', 'Campaign', 'Bandit’s Trail', [[10,5],[25,10],[50,15],[75,20],[100,30],[150,40],[200,60]],
    n => `Reach Level ${n}.`),
  ...tiers('baubles', 'Collection', PUBLIC_TITLE, [[100,2],[500,4,1000],[2000,8],[7500,15],[20000,30]],
    n => `Break ${count(n, 'bauble')} of any color.`),
  ...DEFAULT_COLORS.flatMap(color => tiers(`color-${color}`, 'Color collection', `${color[0].toUpperCase()}${color.slice(1)} Collector`,
    [[50,2,400],[250,4,700],[750,8,1400],[2000,16]], n => `Break ${count(n, `${color} bauble`)}.`)),
  ...tiers('ice', 'Collection', 'Icebreaker', [[1,2],[10,5],[50,12],[200,25]], n => `Break ${count(n, 'frozen bauble')}.`),
  ...tiers('stars', 'Collection', 'Star Collector', [[5,2],[25,5],[100,12],[500,25]], n => `Collect ${count(n, 'star')}.`),
  ...acrossLevels(matchSteps, sizes => `Match groups of ${sizes}, each on a different level.`),
  ...acrossLevels(cascadeSteps, sizes => `Get ${sizes} cascades on separate levels, one swipe each.`),
  ...tiers('swipe-ice', 'Swipe feats', 'Double Thaw', [[2,10]], n => `Break ${count(n, 'frozen bauble')} on one swipe.`),
  ...tiers('swipe-stars', 'Swipe feats', 'Shooting Stars', [[2,5],[3,15]], n => `Collect ${count(n, 'star')} on one swipe.`),
  ...tiers('chain', 'Swipe feats', 'Chain Reaction', [[2,10]], () => 'Trigger 2 boosters by setting one off with the other.'),
  ...tiers('last-move-wins', 'Campaign', 'By a Whisker', [[1,3],[3,8],[10,20]],
    n => n === 1 ? 'Win a level on the last swipe.' : `Win ${count(n, 'different level')} on the last swipe.`),
  ...tiers('boosters', 'Booster crafting', 'Booster Maker', [[5,2,20],[20,5,35],[50,10,65],[100,20]], n => `Create ${count(n, 'booster')} with matches.`),
  ...boosterTiers('bomb', [[3,2,10],[15,5,25],[50,10],[100,20]]),
  ...boosterTiers('crossburst', [[1,2,4],[3,5,6],[6,10,9],[12,20]]),
  ...boosterTiers('color-sweep', [[1,3,2],[2,8,3],[3,20,4]]),
];

const metricKeys = new Set(catalog.map(tier => tier.original.metric).filter(metric => metric !== 'level'));
const swipeRecords = new Set(['group', 'follow-ups', 'swipe-ice', 'swipe-stars', 'chain']);
const levelRecordLimits: AchievementMetrics = { 'last-move-wins': 1, chain: 2, group: SIZE * SIZE };

/** Saves contain individual attempt and level records. Campaign totals are derived. */
export function isValidAchievementMetrics(value: unknown): value is AchievementMetrics {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.entries(value).every(([key, n]) => metricKeys.has(key) && Number.isSafeInteger(n) &&
    n >= 0 && n <= (levelRecordLimits[key] ?? Number.MAX_SAFE_INTEGER));
}

function chainProgress(clear: ResolutionEvent): number {
  const blasts = clear.boosterBlasts;
  if (!blasts?.length) return 0;
  if (blasts.length === 1) return 1;
  // On a swipe, every booster in a scoring group fires independently. The resolver
  // queues any other firing identity only when an earlier blast reaches it.
  const matched = new Set(clear.score!.groups.flatMap(group => group.ids));
  for (const { origin } of blasts) {
    const change = clear.cells.find(({ cell }) => cell.row === origin.row && cell.column === origin.column);
    if (change?.before && !matched.has(change.before)) return 2;
  }
  return 1;
}

export function achievementMoveMetrics(move: Extract<CampaignShiftResult, { accepted: true }>): AchievementMetrics {
  const metrics: Record<string, number> = {};
  const increment = (key: string) => { metrics[key] = (metrics[key] ?? 0) + 1; };
  const swipe = move.events[0]?.type === 'shift';
  for (const event of move.events) {
    if (event.type !== 'clear') continue;
    for (const piece of event.removed) {
      increment('baubles');
      increment(`color-${piece.color}`);
      if (piece.locked) increment('ice');
      if (piece.starred) increment('stars');
    }
    for (const { booster } of event.added) {
      if (!booster) continue;
      increment('boosters');
      increment(`made-${booster}`);
    }
    if (swipe) {
      for (const group of event.score!.groups) metrics.group = Math.max(metrics.group ?? 0, group.ids.length);
      const chain = chainProgress(event);
      if (chain) metrics.chain = Math.max(metrics.chain ?? 0, chain);
    }
  }
  if (swipe) {
    if (move.cascades > 1) metrics['follow-ups'] = move.cascades - 1;
    if (metrics.ice) metrics['swipe-ice'] = metrics.ice;
    if (metrics.stars) metrics['swipe-stars'] = metrics.stars;
    if (move.state.outcome.status === 'won' && move.state.movesRemaining === 0) metrics['last-move-wins'] = 1;
  }
  return metrics;
}

function combineMetrics(result: Record<string, number>, incoming: AchievementMetrics, mode: 'accumulate' | 'best' | 'total') {
  for (const [key, value] of Object.entries(incoming)) {
    const previous = result[key] ?? 0;
    const takeBest = mode === 'best' || swipeRecords.has(key) || (key === 'last-move-wins' && mode === 'accumulate');
    result[key] = takeBest ? Math.max(previous, value) : Math.min(Number.MAX_SAFE_INTEGER, previous + value);
  }
  return result;
}

export function mergeAchievementMetrics(previous: AchievementMetrics, incoming: AchievementMetrics, mode: 'accumulate' | 'best'): AchievementMetrics {
  return combineMetrics({ ...previous }, incoming, mode);
}

export function totalAchievementMetrics(levelBests: readonly AchievementMetrics[]): AchievementMetrics {
  const totals = levelBests.reduce<Record<string, number>>((total, best) => combineMetrics(total, best, 'total'), {});
  // Use the smallest qualifying board for each step, saving stronger records for later steps.
  for (const steps of [matchSteps, cascadeSteps]) {
    const metric = steps[0].current.metric;
    const records = levelBests.map(best => best[metric] ?? 0).filter(n => n >= steps[0].current.target).sort((a,b) => a - b);
    let ranks = 0;
    for (const value of records) {
      if (value < steps[ranks].current.target) continue;
      ranks++;
      if (ranks === steps.length) break;
    }
    if (ranks) totals[`${metric}-ranks`] = ranks;
  }
  return totals;
}

export function achievementBook(metrics: AchievementMetrics, reachedLevel: number, earnedIds: readonly string[],
  originalGoals: readonly string[] | 'all' = []): readonly CampaignAchievementEntry[] {
  const earned = new Set(earnedIds);
  const originalIds = originalGoals === 'all' ? undefined : new Set(originalGoals);
  return catalog.map(({ id, category, coins, original, current }) => {
    const { metric, target, title, description } = !originalIds || originalIds.has(id) ? original : current;
    return { id, category, coins, target, title, description, earned: earned.has(id),
      progress: Math.min(target, metric === 'level' ? reachedLevel : metrics[metric] ?? 0) };
  });
}
