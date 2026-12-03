import { findMatches, shiftBoard, SIZE, type Board, type CampaignAttempt, type CampaignShiftResult, type ResolutionEvent, type Shift } from '../domain';
import { BlockerBreakPlayback } from './BlockerBreakPlayback';
import { BoardImpactPlayback } from './BoardImpactPlayback';
import { applyEvent, eventDuration, type PlayFrame, type PlaybackObserver } from './PlaySession';

interface Drag {
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  axis?: Shift['axis'];
  offset: number;
  matchOffset?: number;
  matches?: readonly string[];
}

interface ReplayStep {
  readonly board: Board;
  readonly after: Board;
  readonly duration: number;
  readonly event?: ResolutionEvent;
  readonly slide?: { readonly shift: Shift; readonly from: number; readonly to: number };
}

const DRAG_THRESHOLD = .14; // Board-cell units, independent of screen density.
const SETTLE_SLIDE_MS = 130;

function dragShift(drag: Drag, axis: Shift['axis'], offset: number): Shift {
  return { axis, index: Math.floor(axis === 'row' ? drag.y : drag.x), offset };
}

/** The live board reads attempt state only after committed event playback settles. */
export class CampaignPlayback {
  readonly blockerBreaks = new BlockerBreakPlayback();
  readonly boardImpact = new BoardImpactPlayback();
  private readonly observers = new Set<PlaybackObserver>();
  private drag?: Drag;
  private steps: ReplayStep[] = [];
  private elapsed = 0;
  private settled: CampaignAttempt;
  private committed?: CampaignAttempt;

  constructor(
    attempt: CampaignAttempt,
    private readonly canInput: () => boolean,
    private readonly submit: (shift: Shift, dragOffset: number) => void,
    private readonly reducedMotion = false,
  ) {
    this.settled = attempt;
  }

  get state(): CampaignAttempt { return this.settled; }
  get replaying(): boolean { return this.steps.length > 0; }
  get dragging(): boolean { return this.drag !== undefined; }
  private get locked(): boolean {
    return this.replaying || this.settled.outcome.status !== 'playing' || !this.canInput();
  }

  get frame(): PlayFrame {
    const step = this.steps[0];
    if (step) {
      const progress = this.elapsed / step.duration;
      if (step.slide) {
        const { shift, from, to } = step.slide;
        return { board: step.board, preview: { shift, offset: from + (to - from) * progress } };
      }
      return { board: step.board, transition: { event: step.event!, after: step.after, progress } };
    }
    const { board, level, movesRemaining, outcome } = this.settled;
    const drag = this.drag;
    if (drag?.axis) {
      return { board, potentialMatches: drag.matches, preview: { shift: dragShift(drag, drag.axis, 1), offset: drag.offset } };
    }

    // Authored opening matches. The existing board renders these as static cues.
    if (!drag && !this.locked && outcome.status === 'playing') {
      if (level === 1 && movesRemaining === 4) {
        return { board, hint: { shift: { axis: 'row', index: 2, offset: 1 }, piece: board.cells[13]!, source: 13, destination: 14, elapsed: 0 } };
      }
      if (level === 2 && movesRemaining === 7) {
        return { board, hint: { shift: { axis: 'column', index: 2, offset: 1 }, piece: board.cells[2]!, source: 2, destination: 8, elapsed: 0 } };
      }
    }
    return { board };
  }

  observePlayback(observer: PlaybackObserver): () => void {
    this.observers.add(observer);
    return () => { this.observers.delete(observer); };
  }

  interact(): void { /* Opening cues follow the saved board and disappear during dragging. */ }

  begin(pointer: number, x: number, y: number): boolean {
    if (this.locked || this.drag || x < 0 || y < 0 || x >= SIZE || y >= SIZE) return false;
    this.drag = { pointer, x, y, offset: 0 };
    return true;
  }

  move(pointer: number, x: number, y: number): void {
    const drag = this.drag;
    if (!drag || drag.pointer !== pointer || this.locked) return;
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= DRAG_THRESHOLD) {
      drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'row' : 'column';
    }
    if (!drag.axis) return;
    drag.offset = Math.max(-SIZE, Math.min(SIZE, drag.axis === 'row' ? dx : dy));
    const nearest = Math.round(drag.offset);
    const offset = Math.abs(drag.offset - nearest) <= DRAG_THRESHOLD && nearest % SIZE !== 0 ? nearest : 0;
    if (drag.matchOffset !== offset) {
      drag.matchOffset = offset;
      drag.matches = offset ? findMatches(shiftBoard(this.settled.board, dragShift(drag, drag.axis, offset))) : undefined;
    }
  }

  end(pointer: number): void {
    const drag = this.drag;
    if (!drag || drag.pointer !== pointer) return;
    this.drag = undefined;
    if (this.locked || !drag.axis) return;
    const offset = Math.sign(drag.offset || 1) * Math.max(1, Math.round(Math.abs(drag.offset)));
    this.submit(dragShift(drag, drag.axis, offset), drag.offset);
  }

  cancel(pointer?: number): void {
    if (pointer === undefined || pointer === this.drag?.pointer) this.drag = undefined;
  }

  reject(shift: Shift, from: number): void {
    if (this.reducedMotion) return;
    const board = this.settled.board;
    this.steps = [{ board, after: board, duration: 200, slide: { shift, from, to: 0 } }];
  }

  replay(move: CampaignShiftResult & { accepted: true }, shift: Shift): void {
    let board = this.settled.board;
    this.steps = move.events.map(event => {
      const after = applyEvent(board, event);
      const step: ReplayStep = event.type === 'shift'
        ? { board, after, duration: SETTLE_SLIDE_MS, slide: { shift, from: 0, to: shift.offset } }
        : { board, after, event, duration: eventDuration(event) };
      board = after;
      return step;
    });
    this.committed = move.state;
  }

  update(milliseconds: number): void {
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return;
    let remaining = milliseconds;
    while (this.steps.length && remaining >= this.steps[0].duration - this.elapsed) {
      const consumed = this.steps[0].duration - this.elapsed;
      this.advanceEffects(consumed);
      remaining -= consumed;
      this.elapsed = 0;
      this.steps.shift();
      const next = this.steps[0];
      if (next?.event?.type === 'clear') {
        this.boardImpact.clear(next.event);
        for (const observer of this.observers) observer.clear(next.board, next.event);
      }
    }
    if (this.steps.length) {
      this.elapsed += remaining;
    } else if (this.committed) {
      this.settled = this.committed;
      this.committed = undefined;
    }
    this.advanceEffects(remaining);
  }

  private advanceEffects(milliseconds: number): void {
    this.boardImpact.advance(milliseconds);
    for (const observer of this.observers) observer.advance(milliseconds);
  }
}
