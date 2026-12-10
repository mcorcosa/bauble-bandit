const MILLISECONDS_PER_CELL = 145;
const MAX_CATCH_UP_MS = 160;

/** Present fast swipes at a readable speed while leaving the raw gesture with playback. */
export class BaubleSwipeMotion {
  offset = 0;
  private from = 0;
  private target = 0;
  private duration = 0;
  private remainingMs = 0;
  constructor(private readonly eased = false) {}

  get catchingUp(): boolean { return this.remainingMs > 0; }

  reset(): void {
    this.offset = this.from = this.target = this.duration = this.remainingMs = 0;
  }

  follow(target: number): void {
    if (target === this.target) return;
    this.from = this.offset;
    this.target = target;
    this.remainingMs = this.duration = Math.min(MAX_CATCH_UP_MS, Math.abs(target - this.offset) * MILLISECONDS_PER_CELL);
  }

  advance(deltaMs: number): void {
    if (!this.catchingUp || deltaMs <= 0) return;
    if (deltaMs >= this.remainingMs) {
      this.offset = this.target;
      this.remainingMs = 0;
    } else {
      this.remainingMs -= deltaMs;
      const progress = 1 - this.remainingMs / this.duration;
      const travel = this.eased ? progress * (2 - progress) : progress;
      this.offset = this.from + (this.target - this.from) * travel;
    }
  }
}
