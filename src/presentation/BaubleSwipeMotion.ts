const MILLISECONDS_PER_CELL = 145;
const MAX_CATCH_UP_MS = 160;

/** Present fast swipes at a readable speed while leaving the raw gesture with playback. */
export class BaubleSwipeMotion {
  offset = 0;
  private target = 0;
  private remainingMs = 0;

  get catchingUp(): boolean { return this.remainingMs > 0; }

  reset(): void {
    this.offset = this.target = this.remainingMs = 0;
  }

  follow(target: number): void {
    if (target === this.target) return;
    this.target = target;
    this.remainingMs = Math.min(MAX_CATCH_UP_MS, Math.abs(target - this.offset) * MILLISECONDS_PER_CELL);
  }

  advance(deltaMs: number): void {
    if (!this.catchingUp || deltaMs <= 0) return;
    if (deltaMs >= this.remainingMs) {
      this.offset = this.target;
      this.remainingMs = 0;
    } else {
      this.offset += (this.target - this.offset) * deltaMs / this.remainingMs;
      this.remainingMs -= deltaMs;
    }
  }
}
