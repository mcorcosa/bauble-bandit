import { attemptCampaignShift, findMatches, legalMoves, shiftBoard, SIZE, type Board, type CampaignAttempt, type Shift } from '../domain';
import { campaignOpeningCue } from '../domain/campaignDifficulty';
import type { IdleHintMove } from './IdleHintPlayback';

function shortestOffset(offset: number): number {
  const forward = ((offset % SIZE) + SIZE) % SIZE;
  return forward > SIZE / 2 || (forward === SIZE / 2 && offset < 0) ? forward - SIZE : forward;
}

function anchorsFor(board: Board, shift: Shift): IdleHintMove[] {
  const row = shift.axis === 'row';
  const anchors: IdleHintMove[] = [];
  for (let start = 0; start < SIZE; start++) {
    const end = start + shift.offset;
    if (end < 0 || end >= SIZE) continue;
    const source = row ? shift.index * SIZE + start : start * SIZE + shift.index;
    const destination = row ? shift.index * SIZE + end : end * SIZE + shift.index;
    anchors.push({ shift, source, destination, piece: board.cells[source]! });
  }
  return anchors;
}

/** Evaluate settled alternatives without submitting a move or replacing the attempt's RNG. */
export function selectCampaignHint(attempt: CampaignAttempt): IdleHintMove | undefined {
  if (attempt.outcome.status !== 'playing') return;
  const { board, goals } = attempt;
  const unfinished = goals.filter(goal => goal.collected < goal.target);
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
    // The first clear can explain the swipe on the current grid. Later cascades
    // still count toward move ranking, but their matches are not visible yet.
    const objectivePieces = new Set(clears[0]?.removed.filter(piece => unfinished.some(goal =>
      goal.kind === 'stars' ? piece.starred : goal.kind !== 'points' && goal.color === piece.color)).map(piece => piece.id));
    const anchors = anchorsFor(board, shift);
    const cueAnchor = authored ? anchors.find(anchor => anchor.source === cue.source) : undefined;
    const isObjective = (anchor: IdleHintMove) => objectivePieces.has(anchor.piece);
    const objectiveAnchor = (cueAnchor && isObjective(cueAnchor) ? cueAnchor : anchors.find(isObjective))
      // The opposite swipe reaches the same board and can keep a wrapping objective bauble in bounds.
      ?? (objectivePieces.size && !authored
        ? anchorsFor(board, { ...shift, offset: shift.offset - Math.sign(shift.offset) * SIZE }).find(isObjective)
        : undefined);
    const thaws = clears.some(event => event.removed.some(piece => piece.locked));
    const teaches = authored && clears.some(event => event.boosterBlasts?.length || event.added.some(piece => piece.booster));
    return [{ shift, anchors, objectiveAnchor, cueAnchor, progress,
      outcome: result.state.outcome.status, authored: !!authored, lesson: !!authored && (thaws || teaches),
      progressingCue: !!authored && progress > 0 && result.state.outcome.status !== 'retry', thaws }];
  });
  const outcomeRank = { won: 2, playing: 1, retry: 0 } as const;
  const dragLength = (candidate: (typeof candidates)[number]) => Math.abs((candidate.objectiveAnchor?.shift ?? candidate.shift).offset);
  // Preserve a viable teaching swipe that advances a goal, even if another swipe could win now.
  const best = candidates.sort((a, b) => Number(b.progressingCue) - Number(a.progressingCue)
    || outcomeRank[b.outcome] - outcomeRank[a.outcome]
    || Number(b.progress > 0) - Number(a.progress > 0) || Number(!!b.objectiveAnchor) - Number(!!a.objectiveAnchor)
    || b.progress - a.progress || Number(b.lesson) - Number(a.lesson)
    || Number(b.authored) - Number(a.authored) || Number(b.thaws) - Number(a.thaws)
    || dragLength(a) - dragLength(b))[0];
  if (!best) return;

  if (best.objectiveAnchor || best.cueAnchor) return best.objectiveAnchor ?? best.cueAnchor;
  const matches = new Set(findMatches(shiftBoard(board, best.shift)));
  return best.anchors.find(item => matches.has(item.piece)) ?? best.anchors[0];
}
