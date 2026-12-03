import { colorsForLevel, starsRequired, type Board, type DirectorState, type ResolutionEvent } from '../domain';
export const STAR_FLIGHT_MS = 500;
export const STAR_FLIGHT_POOL = 6; // Two existing stars + one refill star, with room for a following wave.
export const LEVEL_UP_MS = 1800;
export interface LevelUpFrame { readonly fromLevel: number; readonly level: number; readonly newColor: boolean; elapsed: number }
export interface StarFlight { active: boolean; age: number; duration: number; x: number; y: number; order: number }
/** Session-owned visual progression; accepted-move final state never drives this clock early. */
export class ProgressionPlayback {
  level: number;
  stars: number;
  activeColors: number;
  revision = 0;
  celebration = 0;
  celebrationSerial = 0;
  newColor = false;
  levelUp?: LevelUpFrame;
  get busy(): boolean { return this.threshold > 0 || this.arrivals > 0 || this.flights.some(flight => flight.active); }
  get levelUpPending(): boolean { return !!this.levelUp && this.levelUp.elapsed < LEVEL_UP_MS; }
  get levelUpVisible(): boolean { return this.levelUpPending && !this.busy; }
  landing = 0;
  threshold = 0;
  fillFrom = 0;
  fillAge = 180;
  readonly flights: StarFlight[] = Array.from({ length: STAR_FLIGHT_POOL }, () =>
    ({ active: false, age: 0, duration: STAR_FLIGHT_MS, x: 0, y: 0, order: 0 }));
  private sequence = 0;
  private pending?: DirectorState;
  private arrivals = 0;
  private landingWait = 0;
  private announced?: LevelUpFrame;
  private clock = 0;
  constructor(private readonly initial: DirectorState,
    private readonly reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    private readonly achievement: (frame: LevelUpFrame) => void = () => {},
    private readonly collected: (current: () => boolean) => void = () => {}) {
    this.level = initial.level; this.stars = initial.stars; this.activeColors = initial.activeColors;
  }
  get required(): number { return starsRequired(this.level); }
  get fraction(): number { return Math.min(1, this.stars / this.required); }
  get fill(): number { return this.fillFrom + (this.fraction - this.fillFrom) * Math.min(1, this.fillAge / 180); }
  private changed(beforeLevel: number, beforeColors: number, beforeFill: number): void {
    this.revision++; this.landing = 350; this.fillAge = this.reduced ? 180 : 0;
    this.fillFrom = beforeLevel === this.level ? beforeFill : 0;
    if (this.level > beforeLevel) {
      this.celebration = 2000; this.celebrationSerial++; this.newColor = this.activeColors > beforeColors;
      // Coalesce promotions during one replay; retain the exact first multiplier before it.
      const previous = this.levelUpPending ? this.levelUp : undefined;
      this.levelUp = { fromLevel: previous?.fromLevel ?? beforeLevel, level: this.level,
        newColor: !!previous?.newColor || this.newColor, elapsed: 0 };
    }
  }
  private promote(): void {
    const level = this.level, colors = this.activeColors;
    this.stars -= starsRequired(this.level)!; this.level++; this.activeColors = colorsForLevel(this.level);
    this.changed(level, colors, 1); this.threshold = 0;
  }
  private land(): void {
    const level = this.level, colors = this.activeColors, fill = this.fill;
    if (this.initial.maxColors === 9) this.stars++;
    this.changed(level, colors, fill);
    const until = this.clock + 350;
    this.collected(() => this.clock < until);
    if (this.stars >= starsRequired(this.level)!) {
      if (this.reduced) this.promote();
      else { this.threshold = 150; this.fillFrom = 1; this.fillAge = 180; }
    }
  }
  event(board: Board, event: ResolutionEvent): void {
    if (event.type === 'clear') {
      let index = 0;
      for (const piece of event.removed) if (piece.starred) {
        if (this.reduced) { this.land(); continue; }
        const flight = this.flights.find(item => !item.active);
        if (!flight) throw new Error('Star presentation pool exceeded');
        const cell = board.cells.indexOf(piece.id);
        flight.active = true; flight.age = 0; flight.duration = STAR_FLIGHT_MS + Math.min(index++, 2) * 25;
        flight.x = 15 + (cell % 6 + .5) * 60 + 18;
        flight.y = 235 + (Math.floor(cell / 6) + .5) * 60 - 18;
        flight.order = this.sequence++;
      }
    } else if (event.type === 'director' && event.directorAfter) {
      this.pending = event.directorAfter; this.reconcile();
    }
  }
  private reconcile(): void {
    if (!this.pending || this.flights.some(flight => flight.active) || this.threshold > 0 || this.arrivals > 0) return;
    const target = this.pending; this.pending = undefined;
    const level = this.level, colors = this.activeColors, fill = this.fill;
    if (this.level !== target.level || this.stars !== target.stars || this.activeColors !== target.activeColors) {
      this.level = target.level; this.stars = target.stars; this.activeColors = target.activeColors;
      this.changed(level, colors, fill);
    }
  }
  private age(milliseconds: number, settled: boolean): void {
    this.clock += milliseconds;
    if (settled && !this.busy && this.levelUpPending) this.levelUp!.elapsed = Math.min(LEVEL_UP_MS, this.levelUp!.elapsed + milliseconds);
    this.celebration = Math.max(0, this.celebration - milliseconds);
    this.landing = Math.max(0, this.landing - milliseconds);
    this.fillAge = Math.min(180, this.fillAge + milliseconds);
    this.threshold = Math.max(0, this.threshold - milliseconds);
    this.landingWait = Math.max(0, this.landingWait - milliseconds);
    for (const flight of this.flights) if (flight.active) flight.age += milliseconds;
  }
  /** Returns time available for a terminal hold, excluding pending arrivals/level-up reading. */
  advance(milliseconds: number, settled = false): number {
    this.announce(settled);
    let remaining = milliseconds;
    let ready = 0;
    while (remaining > 0) {
      let step = remaining;
      for (const flight of this.flights) if (flight.active) step = Math.min(step, Math.max(0, flight.duration - flight.age));
      if (this.threshold > 0) step = Math.min(step, this.threshold);
      if (this.arrivals > 0 && this.landingWait > 0) step = Math.min(step, this.landingWait);
      if (settled && !this.busy && this.levelUpPending) step = Math.min(step, LEVEL_UP_MS - this.levelUp!.elapsed);
      const finishingThreshold = this.threshold > 0 && step >= this.threshold;
      if (settled && !this.busy && !this.levelUpPending) ready += step;
      this.age(step, settled); remaining -= step;
      // Pool order is stable within a clear; equal arrivals land in that same order.
      for (const flight of this.flights) if (flight.active && flight.age >= flight.duration) {
        flight.active = false; this.arrivals++;
      }
      if (finishingThreshold) this.promote();
      if (this.arrivals > 0 && this.threshold === 0 && this.landingWait === 0) {
        this.arrivals--; this.land(); this.landingWait = 80;
      }
      this.reconcile();
      this.announce(settled);
    }
    return ready;
  }
  private announce(settled: boolean): void {
    if (!settled || !this.levelUpVisible || this.levelUp === this.announced) return;
    this.announced = this.levelUp; this.achievement(this.levelUp!);
  }
}
