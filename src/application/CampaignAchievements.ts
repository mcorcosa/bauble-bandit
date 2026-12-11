import { DEFAULT_COLORS, SIZE, type CampaignShiftResult, type ResolutionEvent } from '../domain';
import { CAMPAIGN_BOOSTERS, type BoosterKind } from '../domain/boosters';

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

type AchievementTier = Omit<CampaignAchievementEntry, 'progress' | 'earned'> & { readonly metric: string };
type TierPrices = readonly (readonly [target: number, coins: number])[];

function tiers(metric: string, category: string, name: string, prices: TierPrices, describe: (n: number) => string): AchievementTier[] {
  return prices.map(([target, coins]) => ({
    metric, id: `${metric}-${target}`, category, target, coins,
    title: prices.length === 1 ? name : `${name} · ${target.toLocaleString('en-US')}`,
    description: describe(target),
  }));
}

const count = (n: number, noun: string) => `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;

function boosterTiers(kind: BoosterKind, prices: TierPrices) {
  const name = CAMPAIGN_BOOSTERS[kind].name;
  return tiers(`made-${kind}`, 'Booster crafting', `${name} Maker`, prices, n => `Create ${count(n, name)} with matches.`);
}

// Order and IDs are shared with the award ledger and the unread notice queue.
const catalog = [
  ...tiers('level', 'Campaign', 'Bandit’s Trail', [[10,5],[25,10],[50,15],[75,20],[100,30],[150,40],[200,60]],
    n => `Reach Level ${n}.`),
  ...tiers('baubles', 'Collection', 'Bauble Bandit', [[100,2],[500,4],[2000,8],[7500,15],[20000,30]],
    n => `Break ${count(n, 'bauble')} of any color.`),
  ...DEFAULT_COLORS.flatMap(color => tiers(`color-${color}`, 'Color collection', `${color[0].toUpperCase()}${color.slice(1)} Collector`,
    [[50,2],[250,4],[750,8],[2000,16]], n => `Break ${count(n, `${color} bauble`)}.`)),
  ...tiers('ice', 'Collection', 'Icebreaker', [[1,2],[10,5],[50,12],[200,25]], n => `Break ${count(n, 'frozen bauble')}.`),
  ...tiers('stars', 'Collection', 'Star Collector', [[5,2],[25,5],[100,12],[500,25]], n => `Collect ${count(n, 'star')}.`),
  ...tiers('group', 'Swipe feats', 'Big Match', [[5,2],[6,4],[7,8],[8,15],[9,25],[10,40]],
    n => `Match ${n} baubles of one color in a connected group.`),
  ...tiers('follow-ups', 'Swipe feats', 'Domino Effect', [[1,2],[2,4],[4,10],[6,20]],
    n => `Trigger ${count(n, 'follow-up clear')} after the opening match on one swipe.`),
  ...tiers('swipe-ice', 'Swipe feats', 'Double Thaw', [[2,10]], n => `Break ${count(n, 'frozen bauble')} on one swipe.`),
  ...tiers('swipe-stars', 'Swipe feats', 'Shooting Stars', [[2,5],[3,15]], n => `Collect ${count(n, 'star')} on one swipe.`),
  ...tiers('chain', 'Swipe feats', 'Chain Reaction', [[2,10]], () => 'Trigger 2 boosters by setting one off with the other.'),
  ...tiers('last-move-wins', 'Campaign', 'By a Whisker', [[1,3],[3,8],[10,20]],
    n => n === 1 ? 'Win a level on the last swipe.' : `Win ${count(n, 'different level')} on the last swipe.`),
  ...tiers('boosters', 'Booster crafting', 'Booster Maker', [[5,2],[20,5],[50,10],[100,20]], n => `Create ${count(n, 'booster')} with matches.`),
  ...boosterTiers('bomb', [[3,2],[15,5],[50,10],[100,20]]),
  ...boosterTiers('crossburst', [[1,2],[3,5],[6,10],[12,20]]),
  ...boosterTiers('color-sweep', [[1,3],[2,8],[3,20]]),
];

const metricKeys = new Set(catalog.map(tier => tier.metric).filter(metric => metric !== 'level'));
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
  return levelBests.reduce<Record<string, number>>((total, best) => combineMetrics(total, best, 'total'), {});
}

export function achievementBook(metrics: AchievementMetrics, reachedLevel: number, earnedIds: readonly string[]): readonly CampaignAchievementEntry[] {
  const earned = new Set(earnedIds);
  return catalog.map(({ metric, ...tier }) => ({
    ...tier,
    progress: Math.min(tier.target, metric === 'level' ? reachedLevel : metrics[metric] ?? 0),
    earned: earned.has(tier.id),
  }));
}
