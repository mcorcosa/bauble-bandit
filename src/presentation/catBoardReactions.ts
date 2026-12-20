import type { CampaignAttempt, ResolutionEvent } from '../domain';
import { mixPose, REST, type FacePose } from './CatPortrait';

/** Durations in milliseconds. Each beat ends on an exposure of a registered face sheet. */
type Beat = readonly [number, FacePose['expression'], number];
const acting = {
  'near-miss': [[165, 'pounce', .8], [240, 'pocket', 1], [475, 'pocket', 1], [190, 'pocket', 0]],
  combo: [[160, 'pounce-right', .86], [260, 'milestone', 1], [480, 'milestone', 1], [230, 'milestone', 0]],
  ice: [[85, 'blink', 1], [65, 'blink', 1], [205, 'bulb', 1], [355, 'bulb', 1], [220, 'bulb', 0]],
  chain: [[145, 'bulb', 1], [175, 'bulb', 1], [270, 'clamp', 1], [510, 'clamp', 1], [230, 'clamp', 0]],
} as const satisfies Record<string, readonly Beat[]>;

export type BoardReaction = keyof typeof acting;
export function isBoardReaction(name: string): name is BoardReaction {
  return Object.hasOwn(acting, name);
}

export function reactionPose(name: BoardReaction, age: number, reduced: boolean, start = REST): FacePose | undefined {
  const beats = acting[name];
  if (reduced) {
    const [, expression, amount] = beats[beats.length - 2];
    return age < 420 ? { expression, amount } : undefined;
  }
  let from = start;
  for (const [duration, expression, amount] of beats) {
    const target = { expression, amount };
    if (age < duration) {
      const t = age / duration;
      return mixPose(from, target, t*t*(3-2*t));
    }
    age -= duration;
    from = target;
  }
}

/** Judge only the clear that is actually on screen. */
export function clearReaction(event: ResolutionEvent): BoardReaction | undefined {
  if ((event.boosterBlasts?.length ?? 0) > 1) return 'chain';
  if (event.removed.some(piece => piece.locked)) return 'ice';
  if (event.cascade >= 2 || (event.score?.groups.length ?? 0) >= 2 || event.removed.length >= 5) return 'combo';
}

export function finishedOneShort(before: CampaignAttempt, after: CampaignAttempt): boolean {
  return after.outcome.status === 'playing' && after.movesRemaining <= 3 && after.movesRemaining < before.movesRemaining &&
    after.goals.reduce((sum, goal) => sum + Math.max(0, goal.target - goal.collected), 0) === 1;
}
