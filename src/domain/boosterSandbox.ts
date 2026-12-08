import {
  isValidShift, legalMoves, piece, resolveShift,
  type BoardState, type CampaignOutcome, type ResolutionEvent, type Shift,
} from './index';

export const BOOSTER_SANDBOX_GOAL = 1_000_000;

const COLORS = ['red', 'yellow', 'green', 'blue', 'purple', 'orange', 'cyan', 'pink', 'gray'];
const OPENING = ['113310', '324101', '110101', '341214', '002310', '221120'];
const REFILL_SEED = 3296121532;

export interface BoosterSandboxAttempt extends BoardState {
  readonly outcome: CampaignOutcome;
}

export type BoosterSandboxMove =
  | { readonly accepted: false; readonly reason: 'finished' | 'invalid-shift' | 'locked' | 'no-match' }
  | { readonly accepted: true; readonly state: BoosterSandboxAttempt; readonly events: readonly ResolutionEvent[] };

export function createBoosterSandbox(): BoosterSandboxAttempt {
  const pieces = [...OPENING.join('')].map((color, i) => piece(`p${i}`, COLORS[Number(color)]));
  return {
    board: { cells: pieces.map(item => item.id), pieces: Object.fromEntries(pieces.map(item => [item.id, item])) },
    rng: REFILL_SEED, nextId: pieces.length, score: 0, outcome: { status: 'playing' },
  };
}

export function attemptBoosterSandboxShift(state: BoosterSandboxAttempt, shift: Shift, swipeStart?: number): BoosterSandboxMove {
  if (state.outcome.status !== 'playing') return { accepted: false, reason: 'finished' };
  if (!isValidShift(shift)) return { accepted: false, reason: 'invalid-shift' };
  const result = resolveShift(state, shift, {
    colors: COLORS, activeColors: 5, refillRerolls: 1, boosters: { swipeStart },
  });
  if (!result.accepted) return { accepted: false, reason: result.reason };

  const outcome = result.state.score >= BOOSTER_SANDBOX_GOAL ? { status: 'won' } as const
    : legalMoves(result.state.board).length ? { status: 'playing' } as const
      : { status: 'retry', reason: 'no-legal-shifts' } as const;
  return { accepted: true, state: { ...result.state, outcome }, events: result.events };
}
