import { attemptCampaignShift, findMatches, legalMoves, shiftBoard, SIZE, type CampaignAttempt, type Shift } from '../domain';
import { campaignOpeningCue } from '../domain/campaignDifficulty';
import type { IdleHintMove } from './IdleHintPlayback';

function shortestOffset(offset: number): number {
  const forward = ((offset % SIZE) + SIZE) % SIZE;
  return forward > SIZE / 2 || (forward === SIZE / 2 && offset < 0) ? forward - SIZE : forward;
}

/** Evaluate settled alternatives without submitting a move or replacing the attempt's RNG. */
export function selectCampaignHint(attempt: CampaignAttempt): IdleHintMove | undefined {
  if (attempt.outcome.status !== 'playing') return;
  const { board, goals } = attempt;
  const cue = campaignOpeningCue(attempt);
  const candidates = legalMoves(board).flatMap(move => {
    const authored = cue && move.axis === cue.shift.axis && move.index === cue.shift.index && (move.offset - cue.shift.offset) % SIZE === 0;
    const shift: Shift = { ...move, offset: shortestOffset(authored ? cue.shift.offset : move.offset) };
    const result = attemptCampaignShift(attempt, shift);
    if (!result.accepted) return [];
    const progress = goals.reduce((sum, goal, index) => {
      const missing = goal.target - goal.collected;
      return missing > 0 ? sum + Math.min(missing, result.state.goals[index].collected - goal.collected) / missing : sum;
    }, 0);
    const clears = result.events.filter(event => event.type === 'clear');
    const thaws = clears.some(event => event.removed.some(piece => piece.locked));
    const teaches = authored && clears.some(event => event.boosterBlasts?.length || event.added.some(piece => piece.booster));
    return [{ shift, source: authored ? cue.source : undefined, progress,
      outcome: result.state.outcome.status, authored: !!authored, lesson: !!authored && (thaws || teaches),
      progressingCue: !!authored && progress > 0 && result.state.outcome.status !== 'retry', thaws }];
  });
  const outcomeRank = { won: 2, playing: 1, retry: 0 } as const;
  // Preserve a viable teaching swipe that advances a goal, even if another swipe could win now.
  const best = candidates.sort((a, b) => Number(b.progressingCue) - Number(a.progressingCue)
    || outcomeRank[b.outcome] - outcomeRank[a.outcome]
    || Number(b.progress > 0) - Number(a.progress > 0) || b.progress - a.progress || Number(b.lesson) - Number(a.lesson)
    || Number(b.authored) - Number(a.authored) || Number(b.thaws) - Number(a.thaws)
    || Math.abs(a.shift.offset) - Math.abs(b.shift.offset))[0];
  if (!best) return;

  const { shift } = best;
  const row = shift.axis === 'row';
  const matches = new Set(findMatches(shiftBoard(board, shift)));
  const anchors = Array.from({ length: SIZE }, (_, index) => index).flatMap(start => {
    const end = start + shift.offset;
    if (end < 0 || end >= SIZE) return [];
    const source = row ? shift.index * SIZE + start : start * SIZE + shift.index;
    const destination = row ? shift.index * SIZE + end : end * SIZE + shift.index;
    return [{ source, destination, piece: board.cells[source]! }];
  });
  const anchor = anchors.find(item => item.source === best.source) ?? anchors.find(item => matches.has(item.piece)) ?? anchors[0];
  return { shift, ...anchor };
}
