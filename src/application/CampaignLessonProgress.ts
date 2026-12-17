import { attemptCampaignTurn, createCampaignAttempt, type CampaignAttempt, type CampaignShiftResult } from '../domain';
import { BOOSTER_KINDS, CAMPAIGN_BOOSTERS, placeRandomBooster, type BoosterKind } from '../domain/boosters';
import { campaignAttemptRevision, campaignBoosterCeiling, campaignDefinition } from '../domain/campaignDifficulty';
import { achievementMoveMetrics } from './CampaignAchievements';
import type { SavedCampaignAttempt } from './CampaignProgress';
import { withRetryGift } from './CampaignRetryGift';

type Lesson = 'match' | 'chain' | BoosterKind;

export function campaignLessonInstruction(attempt: CampaignAttempt): Lesson | undefined {
  const { level } = attempt;
  if (level <= 2) return 'match';
  if (!campaignBoosterCeiling(level, campaignAttemptRevision(attempt))) return;
  return level === 9 ? 'chain' : BOOSTER_KINDS.find(kind => CAMPAIGN_BOOSTERS[kind].level === level);
}

export function completesCampaignLesson(move: CampaignShiftResult): boolean {
  if (!move.accepted || move.events[0]?.type !== 'shift') return false;
  const instruction = campaignLessonInstruction(move.state);
  if (!instruction) return false;
  if (instruction === 'chain') return achievementMoveMetrics(move).chain === 2;
  return move.events.some(event => {
    if (event.type !== 'clear') return false;
    if (instruction === 'match') return true;
    if (event.added.some(piece => piece.booster === instruction)) return true;
    // The activation copy asks for a match with this booster. A blast from
    // another booster may set it off without its bauble being matched.
    const matched = new Set(event.score?.groups.flatMap(group => group.ids));
    return event.boosterBlasts?.some(({ kind, origin }) => kind === instruction &&
      event.cells.some(({ cell, before }) => cell.row === origin.row && cell.column === origin.column &&
        before !== null && matched.has(before)));
  });
}

export function completedCampaignLesson(attempt: SavedCampaignAttempt): boolean {
  const instruction = campaignLessonInstruction(attempt.state);
  if (!instruction) return false;
  const { state, shifts, placements = [] } = attempt;
  const revision = campaignAttemptRevision(state);
  if (instruction === 'match') {
    // Legacy opening levels record only the settled board and spent moves.
    return shifts ? shifts.some(turn => 'axis' in turn)
      : state.movesRemaining < campaignDefinition(state.level, revision).moveBudget;
  }
  if (!shifts?.length) return false;

  let boardState = createCampaignAttempt(state.level, revision);
  if (attempt.openingGift) boardState = withRetryGift(boardState, attempt.id).state;
  let ordinal = 0;
  // The store validates this history. Replay the short guided attempt to recover
  // the same clear evidence after reload, including any intervening placements.
  for (const [turnIndex, turn] of shifts.entries()) {
    while (placements[ordinal]?.afterTurn === turnIndex) {
      const { kind } = placements[ordinal];
      const placed = placeRandomBooster(boardState.board, kind, boardState.rng, attempt.id, ordinal++);
      if (!placed) return false;
      boardState = { ...boardState, board: placed.board };
    }
    const move = attemptCampaignTurn(boardState, turn);
    if (completesCampaignLesson(move)) return true;
    boardState = move.state;
  }
  return false;
}
