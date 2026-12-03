import type { FullscreenAdService, RewardedPlacement } from '../platform/FullscreenAds';
import type { RewardedHintResult } from '../platform/Platform';
import { AdVisit } from './AdVisit';
/** One application-owned clock and transaction fence across runs and all ad formats. */
export class FullscreenAds {
  private readonly visit?: AdVisit;
  private previousTick?: number;
  private inactive = false;
  private epoch = 0;
  private pending = false;
  private cancelWait?: () => void;
  constructor(private readonly service?: FullscreenAdService, private readonly busyChanged: (busy: boolean) => void = () => {},
    private readonly monotonic = () => performance.now(), now = Date.now,
    private readonly recovery: (returnToGame?: () => void) => void = () => {}) {
    if (service) this.visit = new AdVisit(service.history, now);
  }
  initialize(): void { void this.visit?.initialize(); }
  get busy(): boolean { return this.pending; }
  get eligible(): boolean { return !this.pending && !this.inactive && !!this.visit?.eligible; }
  gameplay(playing: boolean): void {
    const now = this.monotonic();
    if (playing && !this.pending && !this.inactive) {
      if (this.previousTick !== undefined) this.visit?.credit(Math.max(0, now - this.previousTick));
      this.previousTick = now;
    } else this.previousTick = undefined;
  }
  interrupt(): void { this.epoch++; this.cancelWait?.(); this.previousTick = undefined; this.visit?.checkpoint(); }
  background(inactive: boolean): void { this.inactive = inactive; this.previousTick = undefined; this.visit?.checkpoint(); }
  checkpoint(): void { this.previousTick = undefined; this.visit?.checkpoint(); }
  async interstitial(level: number, valid: () => boolean): Promise<boolean> {
    if (level < 3 || !this.eligible || !this.service || !valid() || this.service.interstitialReady?.() === false) return false;
    return (await this.transaction((current, attempting) => this.service!.interstitial(current, attempting), valid)) === 'shown';
  }
  async rewarded(valid: () => boolean, fallback: () => Promise<RewardedHintResult>, placement: RewardedPlacement = 'hint'): Promise<RewardedHintResult> {
    if (!this.service) {
      if (this.pending || this.inactive || !valid()) return 'failed';
      return this.transaction(async current => ({ status: current() ? await fallback() : 'failed', attempted: false }), valid) as Promise<RewardedHintResult>;
    }
    const result = await this.transaction((current, attempting) => this.service!.rewarded(current, attempting, placement), valid);
    return result === 'shown' ? 'failed' : result;
  }
  private async transaction(operation: (current: () => boolean, attempting: () => void) => ReturnType<FullscreenAdService['interstitial']>, valid: () => boolean): Promise<'shown' | RewardedHintResult> {
    if (this.pending || this.inactive || !valid()) return 'failed';
    this.pending = true; this.previousTick = undefined;
    const epoch = this.epoch;
    let attempted = false;
    let expired = false;
    const current = () => !expired && epoch === this.epoch && !this.inactive && valid();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancel!: () => void;
    const abandoned = new Promise<import('../platform/FullscreenAds').AdOutcome>(resolve => {
      cancel = () => { expired = true; resolve({ status: 'failed', attempted }); };
      this.cancelWait = cancel;
    });
    const settledLate = () => {
      // Foreground credit earned while an uncertain surface was quarantined
      // cannot shorten the gap measured from its eventual SDK return.
      if (expired && attempted) { this.previousTick = undefined; this.visit?.exposure(); }
    };
    this.busyChanged(true);
    try {
      const result = await Promise.race([operation(current, () => {
        attempted = true; this.visit?.exposure();
        timer = setTimeout(() => {
          expired = true;
          // A deadline cannot prove that the host surface has closed. Explicit
          // foreground return releases gameplay; the adapter still owns show.
          this.recovery(() => { if (!this.inactive && epoch === this.epoch) cancel(); });
        }, 45_000);
      }).then(result => { settledLate(); return expired ? abandoned : result; },
        () => { settledLate(); return expired ? abandoned : { status: 'failed' as const, attempted }; }), abandoned]);
      if (result.attempted) this.visit?.exposure();
      return epoch === this.epoch && valid() && (attempted || result.attempted || !this.inactive) ? result.status : 'failed';
    } catch { return 'failed'; }
    finally { clearTimeout(timer); this.cancelWait = undefined; this.recovery(); this.pending = false; this.previousTick = undefined; this.busyChanged(false); }
  }
}
