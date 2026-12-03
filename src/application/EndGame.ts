import { reshuffle, type GameState, type ResolutionEvent } from '../domain';

/** Supplied by platform composition; hint's no-ad fallback must never grant Continue. */
export interface EndGameServices {
  rewardedContinue(): Promise<'completed' | 'cancelled' | 'unavailable' | 'failed'>;
}
export interface RunResult {
  readonly runId: string;
  readonly score: number;
  readonly maxLevel: number;
  readonly maxCombo: number;
  readonly continued: boolean;
}
let nextRun = 0;
export class RunStatistics {
  readonly runId = `run-${Date.now().toString(36)}-${++nextRun}`;
  private maxCombo = 0;
  private maxLevel: number;
  constructor(state: GameState) { this.maxLevel = state.director.level; }
  accepted(state: GameState, events: readonly ResolutionEvent[]): void {
    this.maxLevel = Math.max(this.maxLevel, state.director.level);
    for (const event of events) if (event.type === 'clear') {
      this.maxCombo = Math.max(this.maxCombo, event.cascade, event.score?.groups.length ?? 1);
    }
  }
  result(state: GameState, continued: boolean): RunResult {
    return { runId: this.runId, score: state.score, maxLevel: this.maxLevel, maxCombo: this.maxCombo, continued };
  }
}

/** Reuses the bounded deterministic shuffle; recovery itself awards nothing. */
export function recoverContinuedRun(state: GameState): GameState {
  const pieces = Object.fromEntries(Object.entries(state.board.pieces).map(([id, piece]) => [id, { ...piece, locked: false }]));
  return reshuffle({ ...state, board: { ...state.board, pieces } }).state;
}
