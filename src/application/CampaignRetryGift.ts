import { attemptCampaignShift, createCampaignAttempt, type CampaignAttempt } from '../domain';
import { campaignAttemptRevision, campaignOpeningCue } from '../domain/campaignDifficulty';
import { BOOSTER_KINDS, eligibleBoosterPieces, type BoosterKind } from '../domain/boosters';
import { nextRandom } from '../domain/random';

export interface OpeningRetryGift { readonly kind: BoosterKind; readonly id: string }

const lessonSurvivors = new Map<string, ReadonlySet<string>>();

/** Separate deterministic draw, leaving the refill stream and authored lessons intact. */
export function withRetryGift(opening: CampaignAttempt, attemptId: number) {
  const key = opening.level + '/' + campaignAttemptRevision(opening);
  let survivors = lessonSurvivors.get(key);
  if (!survivors) {
    let lesson = createCampaignAttempt(opening.level, campaignAttemptRevision(opening));
    const remaining = new Set(lesson.board.cells.filter((id): id is string => id !== null));
    for (let cue = campaignOpeningCue(lesson); cue; cue = campaignOpeningCue(lesson)) {
      const move = attemptCampaignShift(lesson, cue.shift);
      if (!move.accepted) break;
      lesson = move.state;
      for (const id of remaining) {
        if (!lesson.board.pieces[id] || lesson.board.pieces[id].booster) remaining.delete(id);
      }
    }
    survivors = remaining;
    lessonSurvivors.set(key, survivors);
  }
  const eligible = eligibleBoosterPieces(opening.board).filter(id => survivors.has(id));
  if (!eligible.length) return { state: opening };
  const roll = nextRandom((opening.rng ^ Math.imul(attemptId, 0x85ebca6b)) >>> 0);
  const kind = BOOSTER_KINDS[Math.floor(roll.value * BOOSTER_KINDS.length)];
  const id = eligible[Math.floor(nextRandom(roll.seed).value * eligible.length)];
  const gift: OpeningRetryGift = { kind, id };
  const board = { ...opening.board, pieces: { ...opening.board.pieces, [id]: { ...opening.board.pieces[id], booster: kind } } };
  return { state: { ...opening, board }, gift };
}
