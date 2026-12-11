import { BlockerBreakPlayback, eventAnticipationMs } from './BlockerBreakPlayback';
import { recoverContinuedRun, RunStatistics, type EndGameServices, type RunResult } from './EndGame';
import { BoardImpactPlayback } from './BoardImpactPlayback';
import type { BoosterStrikeFrame, StrikeBeat, StrikeHit } from './BoosterStrikePlayback';
export { eventAnticipationMs } from './BlockerBreakPlayback';
import { hintWait, IdleHintPlayback, type IdleHintFrame } from './IdleHintPlayback';
import type { RewardedHintResult } from '../platform/Platform';
import { ScorePlayback } from './ScorePlayback';
import { BLOCKED_LINE_MS, FROZEN_BUBBLE_MS, type BlockedLineReaction } from './BlockedLinePlayback';
import { END_GAME_POPUP_MS } from './TerminalPlayback';
import { ProgressionPlayback, type LevelUpFrame } from './ProgressionPlayback';
import { attemptShift, createGame, findMatches, shiftBoard, isLineLocked, SIZE, starsRequired, type Board, type GameState, type ResolutionEvent, type Shift } from '../domain';

export interface PlaySessionOptions { readonly onboardingHint?: boolean; readonly endGame?: EndGameServices; readonly freeHintWhenUnavailable?: boolean;
  readonly gameplay?: (playing: boolean) => void; readonly levelComplete?: (session: PlaySession, level: number) => void }

export const NEW_GAME_SEED = 0x524f5753;
export const LOCK_APPLICATION_MS = 400;
export const GAME_OVER_HOLD_MS = END_GAME_POPUP_MS;
export const STAR_COLLECTION_PULSE_MS = 450;
export const FEEDBACK_MS = 1200;
const THRESHOLD = 0.14; // Board-cell units, independent of screen density.
export interface DragPreview { readonly shift: Shift; readonly offset: number }
export interface PlayFeedback { readonly kind: 'score' | 'blocked' | 'color' | 'level' | 'lock' | 'star'; readonly text: string }
export function eventFeedback(event: ResolutionEvent): PlayFeedback[] {
  if (event.type === 'clear') return [{ kind: 'score', text: `+${event.scoreDelta}` }];
  if (event.type === 'lock') return [{ kind: 'lock', text: 'A piece is locked' }];
  if (event.type === 'director') {
    const before = event.directorBefore!, after = event.directorAfter!;
    if (after.level > before.level) return [{ kind: 'level', text: `Level ${after.level}!${after.activeColors > before.activeColors ? ' New color!' : ''}` }];
    if (after.activeColors > before.activeColors) return [{ kind: 'color', text: 'New color!' }];
    if ((event.starsCollected ?? 0) > 0) return [{ kind: 'star', text: `Star collected! ${after.stars}/${starsRequired(after.level)}` }];
  }
  return [];
}
export function eventDuration(event: ResolutionEvent): number {
  if (event.type === 'clear') {
    const largest = Math.max(3, ...(event.score?.groups.map(group => group.ids.length) ?? []));
    const celebration = largest >= 5 ? 460 : largest === 4 ? 300 : 190;
    return Math.max(celebration, event.removed.some(piece => piece.locked) ? 360 : 0, event.boosterBlasts?.length ? 460 : 0);
  }
  return event.type === 'director' || event.type === 'game-over' ? 0 : event.type === 'lock' ? LOCK_APPLICATION_MS : 230;
}
export interface PlayFrame {
  readonly board: Board;
  readonly hint?: IdleHintFrame;
  readonly potentialMatches?: readonly string[];
  readonly blocked?: Readonly<BlockedLineReaction>;
  readonly terminal?: { readonly elapsed: number };
  readonly levelUp?: Readonly<LevelUpFrame>;
  readonly preview?: DragPreview;
  readonly boosterStrike?: BoosterStrikeFrame;
  readonly strikeFractures?: BoosterStrikeFrame;
  readonly transition?: { readonly event: ResolutionEvent; readonly after: Board; readonly progress: number;
    readonly anticipation?: boolean; readonly boosterStrikeImpact?: true; readonly earlyRemoved?: ReadonlySet<string> };
}
export interface PlaybackObserver { advance(milliseconds: number): void; clear(board: Board, event: ResolutionEvent): void;
  strikeBeat?(beat: StrikeBeat, current: () => boolean): void;
  strikeHits?(board: Board, event: ResolutionEvent, hits: readonly StrikeHit[]): void;
  lock?(board: Board, event: ResolutionEvent): void; levelUp?(frame: LevelUpFrame): void; blocked?(reaction: BlockedLineReaction, current: () => boolean): void; starCollect?(current: () => boolean): void }
interface Step { anticipation?: boolean; before: Board; after: Board; event?: ResolutionEvent; shift?: Shift; from?: number; to?: number; duration: number }
interface Gesture { pointer: number; x: number; y: number; row: number; column: number; axis?: Shift['axis']; offset: number; matchOffset?: number; matches?: readonly string[] }

/** Applies one atomic domain diff. Display objects never feed state back into the engine. */
export function applyEvent(board: Board, event: ResolutionEvent): Board {
  const cells = [...board.cells], pieces = { ...board.pieces };
  for (const change of event.cells) cells[change.cell.row * SIZE + change.cell.column] = change.after;
  for (const removed of event.removed) delete pieces[removed.id];
  for (const added of event.added) pieces[added.id] = added;
  return { cells, pieces };
}

/** Application-owned deterministic session and visual playback clock; no renderer/timers/SDK. */
export class PlaySession {
  private readonly statistics: RunStatistics;
  private readonly endGameServices?: EndGameServices;
  private continued = false;
  private continueBusy = false;
  private continueRewardEarned = false;
  private continueText = '';
  get continuePending(): boolean { return this.continueBusy; }
  get continueAvailable(): boolean { return this.gameOverReady && !this.continued && !!this.endGameServices; }
  get continueMessage(): string { return this.continueBusy ? 'Watching ad…' : this.continueText; }
  get runId(): string { return this.statistics.runId; }
  get results(): RunResult | undefined { return this.gameOverReady ? this.statistics.result(this.stateValue, this.continued) : undefined; }
  async requestContinue(): Promise<boolean> {
    if (!this.continueAvailable || this.continueBusy || this.paused) return false;
    this.continueBusy = true;
    const state = this.stateValue;
    try {
      if (!this.continueRewardEarned) {
        const reward = await this.endGameServices!.rewardedContinue();
        if (this.disposed || this.stateValue !== state) return false;
        if (reward !== 'completed') {
          this.continueText = reward === 'unavailable' ? 'No ad available. Try again.' : reward === 'cancelled' ? 'Ad cancelled.' : 'Ad interrupted. Try again.';
          return false;
        }
        this.continueRewardEarned = true;
      }
      // A completed reward survives pause or a failed shuffle, without another ad.
      if (this.paused) { this.continueText = 'Continue ready. Tap to resume.'; return false; }
      const recovered = recoverContinuedRun(state);
      this.stateValue = recovered; this.visual = recovered.board;
      this.continued = true; this.gameOverElapsed = 0; this.elapsed = 0;
      this.blocked = undefined; this.notices = []; this.continueText = '';
      this.blockerBreaks.reset(); this.boardImpact.reset(); this.idleHint.interact();
      return true;
    } catch {
      if (!this.disposed) this.continueText = this.continueRewardEarned ? 'Recovery failed. Tap Continue to retry.' : 'Ad interrupted. Try again.';
      return false;
    } finally { this.continueBusy = false; }
  }
  private adBusy = false;
  private adEpoch = 0;
  private benefitMoves = 0;
  private pendingAchievement?: number;
  get fullscreenPending(): boolean { return this.adBusy; }
  get reentryMovesRemaining(): number { return this.benefitMoves; }
  get adCurrent(): boolean { return !this.disposed && !this.paused; }
  setFullscreenPending(busy: boolean): void { this.adBusy = busy; if (busy) this.cancel(); }
  grantReentryHelp(): void {
    if (!this.adCurrent || this.stateValue.gameOver) return;
    this.benefitMoves = Math.max(this.benefitMoves, 5);
    this.stateValue = { ...this.stateValue, director: { ...this.stateValue.director,
      graceMovesRemaining: Math.max(this.stateValue.director.graceMovesRemaining, 2) } };
  }
  private activeElapsed = 0;
  get activeMilliseconds(): number { return this.activeElapsed; }
  readonly blockerBreaks = new BlockerBreakPlayback();
  readonly boardImpact = new BoardImpactPlayback();
  readonly scoreDisplay: ScorePlayback;
  readonly progression: ProgressionPlayback;
  private readonly idleHint: IdleHintPlayback;
  private hintBusy = false;
  private helpRemaining = 0;
  private helpText = '';
  get hintPending(): boolean { return this.hintBusy; }
  get hintAttention(): boolean { return !this.locked && !this.blocked && this.idleHint.attention; }
  get hintUrgency(): number { return this.hintAttention ? this.idleHint.urgency : 0; }
  get hintMessage(): string { return this.hintBusy ? 'Watch ad…' : this.helpRemaining > 0 ? this.helpText : ''; }
  /** Try an ad first; absent inventory grants free help, while cancellation/ambiguous failure do not. */
  async requestHint(): Promise<void> {
    if (this.locked || this.gesture || this.blocked) return;
    if (this.benefitMoves > 0 || this.stateValue.director.level <= 2) { this.idleHint.show(this.visual); return; }
    const board = this.visual, epoch = this.adEpoch;
    this.cancel(); this.hintBusy = true;
    let result: RewardedHintResult = 'failed';
    try { result = await this.rewardHint(); } catch { /* Unknown errors cannot establish absent inventory. */ }
    finally { this.hintBusy = false; }
    if (this.disposed || this.paused || this.visual !== board || this.adEpoch !== epoch) return;
    this.helpText = result === 'completed' ? 'Here’s a hint!' : result === 'unavailable' ? (this.options.freeHintWhenUnavailable !== false ? 'No ad available.\nHere’s a hint!' : 'No ad available. Try again.') : result === 'cancelled' ? 'Cancelled' : 'Ad interrupted.\nTry again.';
    this.helpRemaining = 1800;
    if (result === 'completed' || (result === 'unavailable' && this.options.freeHintWhenUnavailable !== false)) this.idleHint.show(board);
  }
  /** Any pointer action, including HUD controls, dismisses the idle demonstration. */
  interact(): void { this.idleHint.interact(); }
  private stateValue: GameState;
  private visual: Board;
  private gesture?: Gesture;
  private steps: Step[] = [];
  private elapsed = 0;
  private gameOverElapsed = 0;
  private paused = false;
  private disposed = false;
  private blocked?: BlockedLineReaction;
  private blockedAudioEpoch = 0;
  private readonly observers = new Set<PlaybackObserver>();
  observePlayback(observer: PlaybackObserver): () => void { this.observers.add(observer); return () => { this.observers.delete(observer); }; }
  private notices: (PlayFeedback & { remaining: number })[] = [];
  constructor(seed: number | GameState = NEW_GAME_SEED, private readonly rewardHint: () => Promise<RewardedHintResult> = async () => 'unavailable', private readonly options: PlaySessionOptions = {}) {
    this.stateValue = typeof seed === 'number' ? createGame(seed) : seed;
    this.statistics = new RunStatistics(this.stateValue); this.endGameServices = options.endGame;
    this.visual = this.stateValue.board;
    this.idleHint = new IdleHintPlayback(hintWait(this.stateValue.director.level, this.stateValue.director.acceptedMoves, options.onboardingHint));
    this.progression = new ProgressionPlayback(this.stateValue.director, undefined, frame => { this.pendingAchievement = frame.level; for (const observer of this.observers) observer.levelUp?.(frame); }, current => { const epoch = this.blockedAudioEpoch; for (const observer of this.observers) observer.starCollect?.(() => !this.paused && !this.disposed && epoch === this.blockedAudioEpoch && current()); });
    this.scoreDisplay = new ScorePlayback(this.stateValue.score);
  }
  get state(): GameState { return this.stateValue; }
  get locked(): boolean { return this.paused || this.hintBusy || this.adBusy || this.continueBusy || this.disposed || this.steps.length > 0 || this.progression.levelUpPending || (this.blocked?.elapsed ?? BLOCKED_LINE_MS) < BLOCKED_LINE_MS || this.stateValue.gameOver; }
  get gameOverReady(): boolean { return !this.disposed && this.stateValue.gameOver && this.steps.length === 0 && this.gameOverElapsed >= GAME_OVER_HOLD_MS; }
  get feedback(): readonly PlayFeedback[] { return this.notices; }
  /** Development-only control hook: enter the normal terminal presentation without changing scoring. */
  debugEndGame(): void {
    if (this.disposed || this.stateValue.gameOver) return;
    this.cancel();
    this.steps = [];
    this.blocked = undefined;
    this.gameOverElapsed = 0;
    this.stateValue = { ...this.stateValue, gameOver: true };
    this.visual = this.stateValue.board;
  }
  /** Bounded presentation pulse, independent of input/replay durations. */
  get collectionPulse(): number {
    const remaining = this.notices.find(item => item.kind === 'star')?.remaining ?? 0;
    return Math.max(0, (remaining - (FEEDBACK_MS - STAR_COLLECTION_PULSE_MS)) / STAR_COLLECTION_PULSE_MS);
  }
  get frame(): PlayFrame {
    const step = this.steps[0];
    if (step) {
      const progress = step.duration === 0 ? 1 : Math.min(1, this.elapsed / step.duration);
      if (step.shift) return { board: step.before, preview: { shift: step.shift, offset: step.from! + (step.to! - step.from!) * progress } };
      return { board: step.before, transition: { event: step.event!, after: step.after, progress, ...(step.anticipation ? {anticipation:true} : {}) } };
    }
    const g = this.gesture;
    if (this.progression.levelUpVisible && !this.disposed) return { board: this.visual, levelUp: this.progression.levelUp };
    const hint = !this.locked && !g ? this.idleHint.frame : undefined;
    if (hint) return { board: this.visual, hint };
    return { board: this.visual, ...(this.blocked ? { blocked: { ...this.blocked } } : {}), ...(this.stateValue.gameOver && !this.disposed ? { terminal: { elapsed: this.gameOverElapsed } } : {}), ...(g?.axis ? { potentialMatches: g.matches, preview: { shift: this.shift(g, 1), offset: g.offset } } : {}) };
  }
  begin(pointer: number, x: number, y: number): boolean {
    this.interact();
    if (this.locked || this.gesture || x < 0 || y < 0 || x >= SIZE || y >= SIZE) return false;
    this.blocked = undefined;
    this.gesture = { pointer, x, y, row: Math.floor(y), column: Math.floor(x), offset: 0 };
    return true;
  }
  move(pointer: number, x: number, y: number): void {
    const g = this.gesture;
    if (!g || g.pointer !== pointer || this.locked) return;
    const dx = x - g.x, dy = y - g.y;
    if (!g.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= THRESHOLD) {
      g.axis = Math.abs(dx) >= Math.abs(dy) ? 'row' : 'column';
      if (isLineLocked(this.stateValue.board, this.shift(g, 1))) {
        this.gesture = undefined;
        this.resist(g, g.axis === 'row' ? dx : dy);
        return;
      }
    }
    if (g.axis) {
      g.offset = Math.max(-SIZE, Math.min(SIZE, g.axis === 'row' ? dx : dy));
      // Near-aligned held positions qualify, never a future release snap.
      const nearest = Math.round(g.offset);
      const offset = Math.abs(g.offset - nearest) <= .14 && nearest % SIZE !== 0 ? nearest : 0;
      if (g.matchOffset !== offset) {
        g.matchOffset = offset;
        g.matches = offset ? findMatches(shiftBoard(this.visual, this.shift(g, offset))) : undefined;
      }
    }
  }
  end(pointer: number): void {
    const g = this.gesture;
    if (!g || g.pointer !== pointer || this.locked) return;
    this.gesture = undefined;
    if (!g.axis) return;
    const offset = Math.sign(g.offset || 1) * Math.max(1, Math.round(Math.abs(g.offset)));
    const shift = this.shift(g, offset);
    // Compute completely before changing authority; a domain error leaves state untouched.
    // Merge with normal grace for this move; keep the domain's bounded 0–2 schema.
    const input = this.benefitMoves > 0 ? { ...this.stateValue, director: { ...this.stateValue.director,
      graceMovesRemaining: Math.max(this.stateValue.director.graceMovesRemaining, 1) } } : this.stateValue;
    const result = attemptShift(input, shift);
    if (!result.accepted && result.reason !== 'no-match') {
      if (result.reason === 'locked') this.resist(g, g.offset);
      return;
    }
    const before = this.stateValue.board;
    const shifted = applyEvent(before, result.events[0]);
    this.steps = [{ before, after: shifted, shift, from: g.offset, to: offset, duration: 130 }];
    if (result.accepted) {
      let board = shifted;
      for (const event of result.events.slice(1)) {
        const after = applyEvent(board, event);
        const anticipation = eventAnticipationMs(event);
        if (anticipation) this.steps.push({ before: board, after: board, event, duration: anticipation, anticipation: true });
        this.steps.push({ before: board, after, event, duration: eventDuration(event) });
        board = after;
      }
      this.benefitMoves = Math.max(0, this.benefitMoves - 1);
      this.statistics.accepted(result.state, result.events);
      this.stateValue = result.state;
      this.idleHint.acceptedMove(hintWait(result.state.director.level, result.state.director.acceptedMoves));
    } else {
      this.steps.push({ before, after: before, shift, from: offset, to: 0, duration: 200 });
    }
    this.elapsed = 0;
  }
  private resist(gesture: Gesture, delta: number): void {
    const axis = gesture.axis!, index = axis === 'row' ? gesture.row : gesture.column;
    const lockIds: string[] = [];
    let nearestId = '', distance = Infinity;
    for (let cell = 0; cell < SIZE * SIZE; cell++) {
      if ((axis === 'row' ? Math.floor(cell / SIZE) : cell % SIZE) !== index) continue;
      const id = this.stateValue.board.cells[cell];
      if (!id || !this.stateValue.board.pieces[id].locked) continue;
      lockIds.push(id);
      const nextDistance = Math.abs((axis === 'row' ? cell % SIZE + .5 : Math.floor(cell / SIZE) + .5) - (axis === 'row' ? gesture.x : gesture.y));
      if (nextDistance < distance) { distance = nextDistance; nearestId = id; }
    }
    this.blocked = { axis, index, direction: Math.sign(delta) || 1, elapsed: 0, lockIds, nearestId };
    const reaction = this.blocked, epoch = ++this.blockedAudioEpoch;
    const current = () => !this.disposed && !this.paused && epoch === this.blockedAudioEpoch && this.blocked === reaction && reaction.elapsed < BLOCKED_LINE_MS;
    for (const observer of this.observers) observer.blocked?.(reaction, current);
  }
  private shift(g: Gesture, offset: number): Shift { return { axis: g.axis!, index: g.axis === 'row' ? g.row : g.column, offset }; }
  cancel(pointer?: number): void { this.interact(); if (pointer === undefined || this.gesture?.pointer === pointer) this.gesture = undefined; }
  pause(): void { this.cancel(); this.paused = true; this.adEpoch++; this.options.gameplay?.(false); this.blockedAudioEpoch++; }
  resume(): void { if (!this.disposed) this.paused = false; }
  private notify(feedback: PlayFeedback): void {
    this.notices = this.notices.filter(item => item.kind !== feedback.kind);
    this.notices.push({ ...feedback, remaining: FEEDBACK_MS });
  }
  update(milliseconds: number): void {
    this.options.gameplay?.(!this.paused && !this.hintBusy && !this.adBusy && !this.continueBusy && !this.disposed && !this.stateValue.gameOver);
    if (this.paused || this.hintBusy || this.adBusy || this.continueBusy || this.disposed || !Number.isFinite(milliseconds) || milliseconds <= 0) return;
    this.activeElapsed += milliseconds;
    this.helpRemaining = Math.max(0, this.helpRemaining - milliseconds);
    if (!this.locked && !this.blocked) this.idleHint.advanceAttention(milliseconds, this.visual);
    if (!this.locked && !this.gesture && !this.blocked) this.idleHint.advance(milliseconds, this.visual);
    else this.idleHint.interact();
    if (this.blocked) {
      this.blocked.elapsed += milliseconds;
      if (this.blocked.elapsed >= FROZEN_BUBBLE_MS) this.blocked = undefined;
    }
    this.notices = this.notices.map(item => ({ ...item, remaining: item.remaining - milliseconds })).filter(item => item.remaining > 0);
    let remaining = milliseconds;
    this.elapsed += milliseconds;
    while (this.steps.length && this.elapsed >= this.steps[0].duration) {
      const consumed = Math.max(0, this.steps[0].duration - (this.elapsed - remaining));
      this.blockerBreaks.advance(consumed);
      this.boardImpact.advance(consumed);
      this.progression.advance(consumed);
      this.scoreDisplay.advance(consumed);
      for (const observer of this.observers) observer.advance(consumed);
      remaining -= consumed;
      const step = this.steps.shift()!;
      this.elapsed -= step.duration;
      this.visual = step.after;
      const next = this.steps[0];
      if (next?.anticipation) this.blockerBreaks.start(next.before, next.event!);
      if (next?.event && !next.anticipation) this.progression.event(next.before, next.event);
      if (next?.event?.type === 'clear' && !next.anticipation) this.scoreDisplay.clear(next.event);
      if (next?.event?.type === 'clear' && !next.anticipation) this.boardImpact.clear(next.event);
      if (next?.event?.type === 'clear' && !next.anticipation) for (const observer of this.observers) observer.clear(next.before, next.event);
      if (next?.event?.type === 'lock' && !next.anticipation) for (const observer of this.observers) observer.lock?.(next.before, next.event);
      if (next?.event && !next.anticipation) for (const feedback of eventFeedback(next.event)) this.notify(feedback);
    }
    this.blockerBreaks.advance(remaining);
    this.boardImpact.advance(remaining);
    const terminalTime = this.progression.advance(remaining, this.steps.length === 0);
    this.scoreDisplay.advance(remaining);
    for (const observer of this.observers) observer.advance(remaining);
    if (!this.steps.length) {
      // Only the unspent replay time belongs to the settled-board hold.
      if (this.stateValue.gameOver) this.gameOverElapsed = Math.min(GAME_OVER_HOLD_MS, this.gameOverElapsed + terminalTime);
      this.elapsed = 0;
      this.visual = this.stateValue.board;
      if (this.pendingAchievement !== undefined && !this.progression.levelUpPending) {
        const level = this.pendingAchievement; this.pendingAchievement = undefined;
        if (!this.stateValue.gameOver) this.options.levelComplete?.(this, level);
      }
    }
  }
  destroy(): void { this.adEpoch++; this.options.gameplay?.(false); this.blockerBreaks.reset(); this.boardImpact.reset(); this.cancel(); this.steps = []; this.blocked = undefined; this.notices = []; this.disposed = true; this.observers.clear(); }
}
