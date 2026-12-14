import { findMatches, isLineLocked, shiftBoard, SIZE, type Board, type CampaignAttempt, type CampaignShiftResult, type ResolutionEvent, type Shift } from '../domain';
import { selectCampaignHint } from './CampaignHint';
import type { IdleHintMove } from './IdleHintPlayback';
import { BlockerBreakPlayback, eventAnticipationMs } from './BlockerBreakPlayback';
import { FROZEN_BUBBLE_MS, type BlockedLineReaction } from './BlockedLinePlayback';
import { BoardImpactPlayback } from './BoardImpactPlayback';
import { planBoosterStrike, type BoosterStrike, type BoosterStrikeFrame, type StrikeHit } from './BoosterStrikePlayback';
import { applyEvent, eventDuration, type PlayFrame, type PlaybackObserver } from './PlaySession';

interface Drag {
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  axis?: Shift['axis'];
  blocked?: boolean;
  offset: number;
  matchOffset?: number;
  matches?: readonly string[];
}

interface ReleasedSwipe {
  readonly shift: Shift;
  readonly offset: number;
  readonly matches?: readonly string[];
}

interface ReplayStep {
  readonly board: Board;
  readonly after: Board;
  readonly duration: number;
  readonly event?: ResolutionEvent;
  readonly anticipation?: boolean;
  readonly strike?: BoosterStrike;
  readonly strikeOffset?: number;
  readonly strikeFractures?: BoosterStrikeFrame;
  readonly strikeImpact?: true;
  readonly earlyRemoved?: ReadonlySet<string>;
  readonly slide?: {
    readonly shift: Shift;
    readonly from: number;
    readonly to: number;
    readonly matches?: readonly string[];
  };
}

const DRAG_THRESHOLD = .14; // Board-cell units, independent of screen density.
const SETTLE_SLIDE_MS = 130;
export const OUT_OF_MOVES_HOLD_MS = 580;

type BoardAttempt = Pick<CampaignAttempt, 'board' | 'outcome'>;
type CommittedMove<Attempt> = { readonly state: Attempt; readonly events: readonly ResolutionEvent[] };
type BoardCue = Pick<IdleHintMove, 'shift' | 'source' | 'destination'>;

export interface CampaignPlaybackPresentation extends PlaybackObserver {
  start(before: CampaignAttempt, committed: CampaignAttempt, events: readonly ResolutionEvent[]): void;
  readonly waitingForWin: boolean;
  readonly waitingForObjectiveArrivals?: boolean;
}

function dragShift(drag: Drag, axis: Shift['axis'], offset: number): Shift {
  return { axis, index: Math.floor(axis === 'row' ? drag.y : drag.x), offset };
}

function nearestEquivalent(target: number, from: number): number {
  return target + SIZE * Math.round((from - target) / SIZE);
}

/** The live board reads attempt state only after committed event playback settles. */
export class SlidePlayback<Attempt extends BoardAttempt> {
  readonly blockerBreaks = new BlockerBreakPlayback();
  readonly boardImpact = new BoardImpactPlayback();
  private readonly observers = new Set<PlaybackObserver>();
  private drag?: Drag;
  private released?: ReleasedSwipe;
  private blocked?: BlockedLineReaction;
  private steps: ReplayStep[] = [];
  private elapsed = 0;
  private settled: Attempt;
  private committed?: Attempt;

  constructor(
    attempt: Attempt,
    private readonly canInput: () => boolean,
    private readonly submit: (shift: Shift, swipeStart: number) => void,
    private readonly reducedMotion = false,
    private readonly openingCue?: (attempt: Attempt) => BoardCue | undefined,
  ) {
    this.settled = attempt;
  }

  get state(): Attempt { return this.settled; }
  get replaying(): boolean { return this.steps.length > 0; }
  get dragging(): boolean { return this.drag !== undefined; }
  private get locked(): boolean {
    return !!this.released || this.replaying || this.settled.outcome.status !== 'playing' || !this.canInput();
  }

  protected get settledActionable(): boolean {
    return !this.drag && !this.blocked && !this.committed && !this.locked;
  }

  protected slideProgress(progress: number): number { return progress; }
  protected boosterStrike(_board: Board, _event: ResolutionEvent, _reduced: boolean): BoosterStrike | undefined { return; }
  protected advanceSettled(_milliseconds: number): void {}

  get frame(): PlayFrame {
    const step = this.steps[0];
    if (step) {
      const progress = this.elapsed / step.duration;
      if (step.strike) return { board: step.board, boosterStrike: { strike: step.strike, age: this.elapsed + (step.strikeOffset ?? 0) } };
      if (step.anticipation) return { board: step.board };
      if (step.slide) {
        const { shift, from, to, matches } = step.slide;
        return { board: step.board, potentialMatches: matches, preview: { shift, offset: from + (to - from) * this.slideProgress(progress) } };
      }
      const fractures = step.strikeFractures;
      return { board: step.board,
        ...(fractures ? { strikeFractures: { strike: fractures.strike, age: fractures.age + this.elapsed } } : {}),
        transition: { event: step.event!, after: step.after, progress,
        ...(step.strikeImpact ? { boosterStrikeImpact: true } : {}),
        ...(step.earlyRemoved?.size ? { earlyRemoved: step.earlyRemoved } : {}) } };
    }
    const { board } = this.settled;
    const drag = this.drag;
    if (drag?.axis && !drag.blocked) {
      return { board, potentialMatches: drag.matches, preview: { shift: dragShift(drag, drag.axis, 1), offset: drag.offset } };
    }
    if (this.released) {
      const { shift, offset, matches } = this.released;
      return { board, potentialMatches: matches, preview: { shift, offset } };
    }
    if (this.blocked) return { board, blocked: this.blocked };

    const cue = !drag && !this.locked ? this.openingCue?.(this.settled) : undefined;
    if (cue) {
      const { shift, source, destination } = cue;
      return { board, hint: { shift, piece: board.cells[source]!, source, destination, elapsed: 0 } };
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
    this.blocked = undefined;
    this.drag = { pointer, x, y, offset: 0 };
    return true;
  }

  move(pointer: number, x: number, y: number): void {
    const drag = this.drag;
    if (!drag || drag.pointer !== pointer || this.locked) return;
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= DRAG_THRESHOLD) {
      drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'row' : 'column';
      drag.blocked = isLineLocked(this.settled.board, dragShift(drag, drag.axis, 1));
    }
    if (!drag.axis) return;
    drag.offset = Math.max(-SIZE, Math.min(SIZE, drag.axis === 'row' ? dx : dy));
    if (drag.blocked) return;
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
    const shift = dragShift(drag, drag.axis, offset);
    if (!drag.blocked) this.released = { shift, offset: drag.offset, matches: drag.matches };
    this.submit(shift, drag.axis === 'row' ? drag.x : drag.y);
  }

  cancel(pointer?: number): void {
    if (pointer === undefined || pointer === this.drag?.pointer) this.drag = undefined;
  }

  discardReleasedSwipe(): void {
    this.released = undefined;
  }

  reject(shift: Shift, reason: Extract<CampaignShiftResult, { accepted: false }>['reason']): void {
    const release = this.released;
    this.discardReleasedSwipe();
    if (reason === 'locked') {
      const { board } = this.settled;
      const lockIds = board.cells.filter((id, index): id is string => !!id && !!board.pieces[id].locked &&
        (shift.axis === 'row' ? Math.floor(index / SIZE) : index % SIZE) === shift.index);
      if (lockIds.length) {
        this.blocked = { axis: shift.axis, index: shift.index, lockIds, nearestId: lockIds[0], direction: Math.sign(shift.offset), elapsed: 0 };
        const reaction = this.blocked;
        for (const observer of this.observers) observer.blocked?.(reaction, () => this.blocked === reaction);
      }
      return;
    }
    if (!release || this.reducedMotion) return;
    const from = release.offset;
    const to = nearestEquivalent(0, from);
    if (from === to) return;
    const board = this.settled.board;
    this.steps = [{ board, after: board, duration: 200, slide: { shift, from, to } }];
  }

  replay(move: CommittedMove<Attempt>, shift?: Shift): void {
    const release = this.released;
    this.discardReleasedSwipe();
    const from = release?.offset ?? 0;
    const to = shift ? nearestEquivalent(shift.offset, from) : from;
    let board = this.settled.board;
    let gravityFractures: BoosterStrikeFrame | undefined;
    this.steps = move.events.flatMap(event => {
      const after = applyEvent(board, event);
      const before = board;
      board = after;
      if (event.type === 'shift') {
        return shift && !this.reducedMotion && from !== to ? [{ board: before, after, duration: SETTLE_SLIDE_MS, slide: { shift, from, to, matches: release?.matches } }] : [];
      }
      const step: ReplayStep = { board: before, after, event, duration: eventDuration(event),
        strikeFractures: event.type === 'gravity' && gravityFractures?.strike.cascade === event.cascade ? gravityFractures : undefined };
      const strike = this.boosterStrike(before, event, this.reducedMotion);
      const anticipation = this.reducedMotion ? 0 : eventAnticipationMs(event, strike?.earlyRemoved);
      if (strike) {
        const hold = Math.max(anticipation, strike.holdMs);
        const age = strike.revealMs + hold;
        const strikeFractures = !strike.reduced && strike.hits.length ? { strike, age } : undefined;
        gravityFractures = strikeFractures && { strike, age: age + step.duration };
        return [
          { board: before, after: before, event, duration: strike.revealMs, strike },
          { board: before, after: before, event, duration: hold, strike, strikeOffset: strike.revealMs, anticipation: anticipation > 0 },
          { ...step, strikeImpact: true, earlyRemoved: strike.earlyRemoved, strikeFractures },
        ];
      }
      return anticipation ? [{ board: step.board, after: step.board, event, duration: anticipation, anticipation: true }, step] : [step];
    });
    this.committed = move.state;
    this.startStep(this.steps[0]);
  }

  update(milliseconds: number): void {
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return;
    let remaining = milliseconds;
    while (this.steps.length && remaining >= this.steps[0].duration - this.elapsed) {
      const consumed = this.steps[0].duration - this.elapsed;
      this.advanceStep(this.steps[0], consumed);
      remaining -= consumed;
      this.elapsed = 0;
      this.steps.shift();
      this.startStep(this.steps[0]);
    }
    if (this.steps.length) {
      this.advanceStep(this.steps[0], remaining);
      this.elapsed += remaining;
    } else {
      if (this.committed) {
        this.settled = this.committed;
        this.committed = undefined;
      }
      const blockedTime = this.blocked ? FROZEN_BUBBLE_MS - this.blocked.elapsed : 0;
      this.advanceEffects(remaining);
      if (remaining > blockedTime && this.settledActionable) this.advanceSettled(remaining - blockedTime);
    }
  }

  private startStep(step: ReplayStep | undefined): void {
    if (step?.strike && !step.strikeOffset) {
      this.boardImpact.reset();
      this.notifyStrikeBeats(step, -1, 0);
      const initial = step.strike.hits.filter(hit => hit.atMs === 0);
      if (initial.length) this.notifyStrikeHits(step, initial);
    }
    if (step?.anticipation) {
      this.blockerBreaks.start(step.board, step.event!, step.strike?.earlyRemoved);
    } else if (!step?.strike && step?.event?.type === 'clear') {
      const bellImpact = step.strikeImpact && step.event.boosterBlasts?.some(blast => blast.kind === 'bomb');
      this.boardImpact.clear(step.event, bellImpact ? 3 : 0);
      for (const observer of this.observers) observer.clear(step.board, step.event);
    }
  }

  private advanceStep(step: ReplayStep, milliseconds: number): void {
    const from = this.elapsed + (step.strikeOffset ?? 0), to = from + milliseconds;
    if (step.strike && !step.strikeOffset) this.notifyStrikeBeats(step, from, to);
    const hits = step.strike?.hits.filter(hit => hit.atMs > from && hit.atMs <= to) ?? [];
    let cursor = from;
    for (let first = 0; first < hits.length;) {
      const atMs = hits[first].atMs;
      let end = first + 1;
      while (hits[end]?.atMs === atMs) end++;
      this.advanceEffects(atMs - cursor);
      this.notifyStrikeHits(step, hits.slice(first, end));
      cursor = atMs;
      first = end;
    }
    this.advanceEffects(to - cursor);
  }

  private notifyStrikeBeats(step: ReplayStep, from: number, to: number): void {
    for (const beat of step.strike!.beats) {
      if (beat.startMs <= from || beat.startMs > to) continue;
      const current = () => this.steps[0] === step && this.elapsed < beat.endMs;
      for (const observer of this.observers) observer.strikeBeat?.(beat, current);
    }
  }

  private notifyStrikeHits(step: ReplayStep, hits: readonly StrikeHit[]): void {
    const frozen = hits.flatMap(hit => hit.source === 'color-sweep' && hit.piece.locked ? [hit.piece] : []);
    if (frozen.length) this.blockerBreaks.impact(step.board, frozen);
    for (const observer of this.observers) observer.strikeHits?.(step.board, step.event!, hits);
  }

  private advanceEffects(milliseconds: number): void {
    if (this.blocked) {
      this.blocked.elapsed += milliseconds;
      if (this.blocked.elapsed >= FROZEN_BUBBLE_MS) this.blocked = undefined;
    }
    this.blockerBreaks.advance(milliseconds);
    this.boardImpact.advance(milliseconds);
    for (const observer of this.observers) observer.advance(milliseconds);
  }
}

export class CampaignPlayback extends SlidePlayback<CampaignAttempt> {
  private presentation?: CampaignPlaybackPresentation;
  private outOfMovesHold?: { age?: number };
  private readonly hintWait: number;
  private hint?: IdleHintMove | null;
  private readonly hintSuspensions = new Set<'booster-arrival' | 'objective-intro'>();

  constructor(attempt: CampaignAttempt, canInput: () => boolean, submit: (shift: Shift) => void, reducedMotion = false,
    private readonly onSettled?: () => void, private actionableTime = 0) {
    super(attempt, canInput, shift => submit(shift), reducedMotion);
    this.hintWait = attempt.level <= 15 ? 3000 : 5000;
  }

  get hintElapsed(): number { return this.actionableTime; }

  setHintSuspended(reason: 'booster-arrival' | 'objective-intro', suspended: boolean): void {
    if (suspended) this.hintSuspensions.add(reason);
    else this.hintSuspensions.delete(reason);
  }

  override get frame(): PlayFrame {
    const frame = super.frame;
    if (!this.hint || this.hintSuspensions.size || !this.settledActionable) return frame;
    return { ...frame, hint: { ...this.hint, elapsed: this.actionableTime - this.hintWait, boardOnly: true } };
  }

  protected override advanceSettled(milliseconds: number): void {
    if (this.hintSuspensions.size) return;
    this.actionableTime += milliseconds;
    if (this.actionableTime >= this.hintWait && this.hint === undefined) {
      this.hint = selectCampaignHint(this.state) ?? null;
    }
  }

  /** Fresh result feedback can hold the input lock after the committed board settles. */
  override get replaying(): boolean {
    return super.replaying || !!this.outOfMovesHold || (this.presentation?.waitingForWin ?? false);
  }

  get outOfMovesAge(): number | undefined { return this.outOfMovesHold?.age; }

  override update(milliseconds: number): void {
    const wasReplaying = this.replaying;
    super.update(milliseconds);
    const hold = this.outOfMovesHold;
    if (hold && !super.replaying && !this.presentation?.waitingForObjectiveArrivals
      && Number.isFinite(milliseconds) && milliseconds > 0) {
      // Start on a rendered frame so a long tail or slow frame cannot consume the cue.
      hold.age = hold.age === undefined ? 0 : hold.age + milliseconds;
      if (hold.age >= OUT_OF_MOVES_HOLD_MS) this.outOfMovesHold = undefined;
    }
    if (wasReplaying && !this.replaying) this.onSettled?.();
  }

  protected override slideProgress(progress: number): number {
    return this.presentation ? progress * progress * (3 - 2 * progress) : progress;
  }

  protected override boosterStrike(board: Board, event: ResolutionEvent, reduced: boolean): BoosterStrike | undefined {
    return planBoosterStrike(board, event, reduced);
  }

  observePresentation(presentation: CampaignPlaybackPresentation): () => void {
    this.presentation = presentation;
    const stop = this.observePlayback(presentation);
    return () => {
      stop();
      if (this.presentation === presentation) this.presentation = undefined;
    };
  }

  override replay(move: CommittedMove<CampaignAttempt>, shift?: Shift): void {
    if (move.events.some(event => event.type === 'clear')) {
      this.actionableTime = 0;
      this.hint = undefined;
    }
    const { outcome, movesRemaining } = move.state;
    if (shift && this.state.outcome.status === 'playing' && this.state.movesRemaining === 1 && movesRemaining === 0
      && outcome.status === 'retry' && outcome.reason === 'out-of-moves') this.outOfMovesHold = {};
    this.presentation?.start(this.state, move.state, move.events);
    super.replay(move, shift);
  }
}
