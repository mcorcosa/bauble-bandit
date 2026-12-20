import { attemptCampaignShift, legalMoves, SIZE, type Board, type CampaignAttempt, type Shift } from '../domain';
import { campaignAttemptRevision, campaignOpeningCue, CAMPAIGN_FIRST_SWIPES_REVISION } from '../domain/campaignDifficulty';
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
  const teachesShortSwipe = campaignAttemptRevision(attempt) === CAMPAIGN_FIRST_SWIPES_REVISION;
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
    // The first scored groups identify the match visible before the blast and cascades.
    const first = clears[0];
    const matched = new Set(first?.score?.groups.flatMap(group => group.ids));
    const anchors = anchorsFor(board, shift);
    const direct = anchors.filter(anchor => matched.has(anchor.piece));
    // Equivalent signs reach the same settled board, but different baubles can
    // stay in bounds during the drag. This also applies to an exact half-shift.
    const alternate = authored ? [] : anchorsFor(board, { ...shift, offset: shift.offset - Math.sign(shift.offset) * SIZE });
    const allDirect = [...direct, ...alternate.filter(anchor => matched.has(anchor.piece))];
    const cueAnchor = authored ? anchors.find(anchor => anchor.source === cue.source) : undefined;
    const isObjective = (anchor: IdleHintMove) => {
      const piece = board.pieces[anchor.piece];
      return unfinished.some(goal => goal.kind === 'stars' ? piece.starred : goal.kind !== 'points' && goal.color === piece.color);
    };
    const firedOrigins = new Set(first?.boosterBlasts?.map(({ origin }) => origin.row * SIZE + origin.column));
    const fires = (anchor: IdleHintMove) => firedOrigins.has(anchor.destination);
    const objectiveAnchor = cueAnchor && matched.has(cueAnchor.piece) && isObjective(cueAnchor)
      ? cueAnchor : allDirect.find(anchor => fires(anchor) && isObjective(anchor)) ?? allDirect.find(isObjective);
    const firingAnchor = allDirect.find(fires);
    const directFallback = Math.abs(shift.offset) * 2 === SIZE ? allDirect[0] : direct[0];
    const anchor = objectiveAnchor ?? cueAnchor ?? firingAnchor ?? directFallback ?? anchors[0];
    const thaws = clears.some(event => event.removed.some(piece => piece.locked));
    const teaches = authored && clears.some(event => event.boosterBlasts?.length || event.added.some(piece => piece.booster));
    return [{ anchor, objectiveAnchor, progress,
      outcome: result.state.outcome.status, authored: !!authored, lesson: !!authored && (thaws || teaches),
      progressingCue: !!authored && progress > 0 && result.state.outcome.status !== 'retry', thaws }];
  });
  const outcomeRank = { won: 2, playing: 1, retry: 0 } as const;
  // Preserve a viable teaching swipe that advances a goal, even if another swipe could win now.
  const best = candidates.sort((a, b) => Number(b.progressingCue) - Number(a.progressingCue)
    || outcomeRank[b.outcome] - outcomeRank[a.outcome]
    || Number(b.progress > 0) - Number(a.progress > 0) || Number(!!b.objectiveAnchor) - Number(!!a.objectiveAnchor)
    || (teachesShortSwipe ? Number(Math.abs(b.anchor.shift.offset) === 1) - Number(Math.abs(a.anchor.shift.offset) === 1) : 0)
    || b.progress - a.progress || Number(b.lesson) - Number(a.lesson)
    || Number(b.authored) - Number(a.authored) || Number(b.thaws) - Number(a.thaws)
    || Math.abs(a.anchor.shift.offset) - Math.abs(b.anchor.shift.offset))[0];
  return best?.anchor;
}
