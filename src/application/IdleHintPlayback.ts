import { findMatches, legalMoves, shiftBoard, SIZE, type Board, type Shift } from '../domain';

export const IDLE_HINT_WAIT_MS = 5000;
export const FIRST_IDLE_HINT_WAIT_MS = 750;
export const LEVEL_HINT_WAIT_MS = [5000, 7000, 10000, 14000, 19000, 25000, 32000, 40000, 50000, 60000] as const;
export function hintWait(level: number, acceptedMoves: number, onboarding = false): number {
  return onboarding && level === 1 && acceptedMoves === 0 ? FIRST_IDLE_HINT_WAIT_MS : LEVEL_HINT_WAIT_MS[Math.max(0, Math.min(9, level - 1))];
}
export const IDLE_HINT_DURATION_MS = 2000;
export const HINT_ATTENTION_START_MS = 15000;
export const HINT_ATTENTION_MIN_RAMP_MS = 5000;
export interface IdleHintMove {
  readonly shift: Shift; readonly piece: string; readonly source: number; readonly destination: number;
}
export interface IdleHintFrame extends IdleHintMove { readonly elapsed: number; readonly boardOnly?: boolean }
/** Choose an actual matched mover and a direct source-to-destination path, never a wrapped screen arrow. */
export function idleHintCandidates(board: Board): IdleHintMove[] {
  return legalMoves(board).map(original => {
    const offset = original.offset > SIZE / 2 ? original.offset - SIZE : original.offset;
    const shifted = shiftBoard(board, original), matches = findMatches(shifted);
    const row = original.axis === 'row';
    const movers = matches.flatMap(piece => {
      const source = board.cells.indexOf(piece);
      if ((row ? Math.floor(source / SIZE) : source % SIZE) !== original.index) return [];
      const destination = shifted.cells.indexOf(piece);
      const distance = row ? destination % SIZE - source % SIZE : Math.floor(destination / SIZE) - Math.floor(source / SIZE);
      const r = Math.floor(destination / SIZE), c = destination % SIZE;
      // Prefer a landing adjoining a stationary same-color target, when available.
      const neighbors = row ? [r > 0 ? destination - SIZE : -1, r < SIZE - 1 ? destination + SIZE : -1]
        : [c > 0 ? destination - 1 : -1, c < SIZE - 1 ? destination + 1 : -1];
      const target = neighbors.some(cell => cell >= 0 && shifted.cells[cell] && board.pieces[shifted.cells[cell]!].color === board.pieces[piece].color);
      return [{ piece, source, destination, distance, direct: distance === offset, target }];
    }).sort((a, b) => Number(b.direct) - Number(a.direct) || Number(b.target) - Number(a.target) || a.source - b.source);
    const mover = movers[0];
    if (!mover) throw new Error('Legal hint has no matched moving piece');
    // Equivalent circular offset gives an exact unwrapped path even if the only key mover crossed an edge.
    return { shift: { ...original, offset: mover.distance }, piece: mover.piece, source: mover.source, destination: mover.destination };
  }).sort((a, b) => Math.abs(a.shift.offset) - Math.abs(b.shift.offset)
    || (a.shift.axis === b.shift.axis ? 0 : a.shift.axis === 'row' ? -1 : 1)
    || a.shift.index - b.shift.index || a.shift.offset - b.shift.offset);
}
/** Presentation-only clock/cached candidates. Never attempts a move or consumes gameplay RNG. */
export class IdleHintPlayback {
  private idle = 0;
  private wait: number;
  private noMatch = 0;
  private attentionBoard?: Board;
  private hintShown = false;
  constructor(private initialWait = IDLE_HINT_WAIT_MS) { this.wait = initialWait; }
  acceptedMove(wait = IDLE_HINT_WAIT_MS): void {
    this.initialWait = wait; this.noMatch = 0; this.hintShown = false; this.attentionBoard = undefined; this.interact();
  }
  private syncAttention(board: Board): void {
    if (this.attentionBoard !== board) { this.attentionBoard = board; this.noMatch = 0; this.hintShown = false; }
  }
  /** Independent of auto-idle resets: pointer activity/rejected drags do not erase struggle time. */
  advanceAttention(milliseconds: number, board: Board): void {
    this.syncAttention(board);
    if (!this.hintShown) this.noMatch = Math.min(HINT_ATTENTION_START_MS + Math.max(HINT_ATTENTION_MIN_RAMP_MS, this.initialWait - HINT_ATTENTION_START_MS), this.noMatch + milliseconds);
  }
  get attention(): boolean { return !this.hintShown && this.noMatch >= HINT_ATTENTION_START_MS; }
  get urgency(): number {
    return this.attention ? Math.min(1, (this.noMatch - HINT_ATTENTION_START_MS) / Math.max(HINT_ATTENTION_MIN_RAMP_MS, this.initialWait - HINT_ATTENTION_START_MS)) : 0;
  }
  private board?: Board;
  private selected?: IdleHintMove;
  private active?: IdleHintMove & { elapsed: number };
  interact(): void { this.idle = 0; this.wait = this.initialWait; this.active = undefined; }
  show(board: Board): void {
    this.syncAttention(board);
    if (this.board !== board) { this.board = board; this.selected = idleHintCandidates(board)[0]; }
    this.idle = 0;
    if (this.selected) { this.hintShown = true; this.active = { ...this.selected, elapsed: 0 }; }
  }
  advance(milliseconds: number, board: Board): void {
    if (this.active) {
      this.active.elapsed += milliseconds;
      if (this.active.elapsed >= IDLE_HINT_DURATION_MS) {
        this.active = undefined; this.idle = 0; this.wait = Math.max(6000, this.initialWait);
      }
      return;
    }
    this.idle += milliseconds;
    if (this.idle < this.wait) return;
    this.show(board);
  }
  get frame(): IdleHintFrame | undefined { return this.active; }
}
