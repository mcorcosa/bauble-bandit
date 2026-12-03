import type { PurchaseView } from '../platform/RemoveInterstitials';
import { FullscreenAds } from './FullscreenAds';
import { attachLevelTiming } from './LevelTiming';
import { PUBLIC_TITLE } from '../branding';
import type { Platform, Preferences } from '../platform/Platform';
import { PlaySession } from './PlaySession';
import type { EndGameServices } from './EndGame';
import { TEMPORARY_UI, type UiFeatures } from './features';
import { newGameSeed } from './newGameSeed';
import { configuredLeaderboardName } from '../platform/LeaderboardConfig';

declare const __FACEBOOK__: boolean;

export type PauseMode = 'menu' | 'pause';

export interface Shell {
  loading(message: string): void;
  error(message: string, retry: () => void): void;
  consent(choose: (allowed: boolean) => void): void;
  menu(play: () => void, privacy: () => void): void;
  board(session: PlaySession, back: () => void, restart: () => void, openPause: (mode?: PauseMode) => void, replaySameSeed?: () => void, leaderboardData?: { records?: import('../platform/PersonalRecords').PersonalRecordsStore; leaderboards?: import('../platform/Leaderboards').Leaderboards; name?: string }): void;
  destroy?(): void;
  fullscreenAd?(busy: boolean): void;
  adRecovery?(returnToGame?: () => void): void;
  paused(resume: () => void, newGame?: () => void, privacy?: () => void, leaderboard?: () => void, mode?: PauseMode, purchase?: () => void): void;
  removeInterstitials?(view: PurchaseView, back: () => void, action?: () => void): void;
  leaderboard?(session: PlaySession, back: () => void, data: { records?: import('../platform/PersonalRecords').PersonalRecordsStore; leaderboards?: import('../platform/Leaderboards').Leaderboards; name?: string }): void;
}

/** A stalled SDK/storage call must not leave the canvas on loading forever. */
async function deadline<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('The platform did not respond. Check your connection and retry.')), 15_000);
    })]);
  } finally { clearTimeout(timer); }
}

/** All player-choice waits occur after platform startup removes its loader. */
export class Boot {
  private readonly leaderboardName = configuredLeaderboardName(typeof __FACEBOOK__ !== 'undefined' && __FACEBOOK__);
  private readonly ads: FullscreenAds;
  private disposed = false;
  private inactive = false;
  private purchaseOpen = false;
  private purchaseGeneration = 0;
  private busy = false;
  private session?: PlaySession;
  private onboardingAvailable = true;
  private sessionSeed?: number;
  private pauseRequested?: PauseMode;
  private privacyOpen = false;
  private consentReturn: 'startup' | 'menu' | 'pause' = 'startup';
  private current: () => void = () => {};
  private preferences: Preferences = { version: 1, analyticsConsent: null };
  private readonly unsubscribe: () => void;
  constructor(private readonly platform: Platform, private readonly shell: Shell, private readonly features: UiFeatures = TEMPORARY_UI, private readonly seedSource: () => number = newGameSeed, private readonly endGame?: EndGameServices) {
    this.ads = new FullscreenAds(platform.fullscreenAds, busy => { this.session?.setFullscreenPending(busy); this.shell.fullscreenAd?.(busy); }, undefined, undefined, returning => { if (!this.disposed) this.shell.adRecovery?.(returning); });
    this.unsubscribe = platform.onPause(() => {
      // Browser lifecycle owns ticker suspension and foreground return.
      if (this.platform.removeInterstitials?.checkoutActive || this.ads.busy || this.session?.hintPending || this.session?.continuePending) return;
      this.ads.interrupt();
      this.session?.cancel();
      void platform.flush().catch(() => { /* Explicit save still reports failure and can retry. */ });
    });
  }
  async run(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.shell.loading(`Preparing ${PUBLIC_TITLE}…`);
    try {
      await deadline(this.platform.initialize());
      await deadline(this.platform.start());
      this.ads.initialize();
      void this.platform.removeInterstitials?.refresh();
      this.preferences = await deadline(this.platform.load());
      this.platform.setAnalyticsConsent(this.preferences.analyticsConsent === true);
      if (this.features.privacy && this.preferences.analyticsConsent === null) {
        this.consentReturn = 'startup'; this.current = () => this.askConsent();
      } else if (this.features.directStart) this.replaceSession();
      else this.current = () => this.menu();
    } catch (error) {
      this.current = () => this.shell.error(this.message(error), () => { void this.run(); });
    } finally {
      this.busy = false;
      this.showCurrent();
    }
  }
  private showCurrent(): void {
    if (this.pauseRequested && !this.privacyOpen) {
      const resume = () => { if (this.platform.removeInterstitials?.checkoutActive) return; this.pauseRequested = undefined; this.session?.resume(); this.current(); };
      if (this.pauseRequested === 'pause') {
        this.shell.paused(resume, undefined, undefined, undefined, 'pause');
        return;
      }
      const menuArgs: Parameters<Shell['paused']> = [resume, this.session ? () => {
        this.restart();
      } : undefined, this.features.privacy && this.session ? () => {
        this.consentReturn = 'pause'; this.privacyOpen = true; this.current = () => this.askConsent(); this.showCurrent();
      } : undefined, this.session && this.shell.leaderboard ? () => {
        this.shell.leaderboard!(this.session!, () => this.showCurrent(), { records: this.platform.records, leaderboards: this.platform.leaderboards, name: this.leaderboardName });
      } : undefined];
      if (this.session && this.platform.removeInterstitials && this.shell.removeInterstitials) menuArgs.push('menu', () => this.openPurchase());
      this.shell.paused(...menuArgs);
    } else this.current();
  }
  private menu(): void {
    this.shell.menu(() => {
      this.restart();
    }, () => { if (this.features.privacy) { this.consentReturn = 'menu'; this.current = () => this.askConsent(); this.showCurrent(); } });
  }
  private replaceSession(seed = this.seedSource()): void {
    this.session?.destroy(); this.sessionSeed = seed;
    const valid = () => this.session === session && session.adCurrent && !this.disposed;
    const session = this.session = new PlaySession(seed, () => this.ads.rewarded(valid, () => this.platform.rewardedHint()), { onboardingHint: this.onboardingAvailable,
      freeHintWhenUnavailable: (this.platform.freeHintWhenUnavailable ?? !this.platform.fullscreenAds),
      gameplay: playing => this.ads.gameplay(playing),
      levelComplete: (session, level) => this.levelAd(session, level),
      endGame: { rewardedContinue: () => this.ads.rewarded(valid,
        () => this.endGame?.rewardedContinue() ?? this.platform.rewardedContinue?.() ?? Promise.resolve('unavailable'), 'continue') } }); this.onboardingAvailable = false; this.current = () => this.play();
    attachLevelTiming(this.session);
    if (this.pauseRequested) this.session.pause();
  }
  private play(): void {
    this.shell.board(this.session!, () => {
      if (this.ads.busy) return;
      this.ads.checkpoint(); this.pauseRequested = undefined; this.session?.destroy(); this.session = undefined;
      this.current = () => this.menu(); this.showCurrent();
    }, () => {
      this.restart();
    }, (mode = 'menu') => {
      this.ads.interrupt(); this.pauseRequested = mode; this.session?.pause(); this.showCurrent();
    }, () => {
      this.restart(this.sessionSeed!);
    }, { records: this.platform.records, leaderboards: this.platform.leaderboards, name: this.leaderboardName });
  }
  background(inactive: boolean): void {
    const returning = this.inactive && !inactive;
    this.inactive = inactive; this.ads.background(inactive);
    if (returning && !this.disposed && !this.platform.removeInterstitials?.checkoutActive) {
      void this.platform.removeInterstitials?.refresh().then(() => { if (this.purchaseOpen && !this.disposed) this.drawPurchase(); });
    }
  }
  private openPurchase(): void {
    if (this.ads.busy || this.disposed || this.pauseRequested !== 'menu') return;
    this.purchaseOpen = true;
    const generation = ++this.purchaseGeneration;
    const refresh = this.platform.removeInterstitials?.refresh();
    this.drawPurchase();
    void refresh?.then(() => { if (this.purchaseOpen && generation === this.purchaseGeneration && !this.disposed) this.drawPurchase(); });
  }
  private drawPurchase(): void {
    const purchase = this.platform.removeInterstitials;
    if (!purchase || !this.purchaseOpen || this.disposed) return;
    const session = this.session, generation = this.purchaseGeneration;
    const live = () => this.purchaseOpen && generation === this.purchaseGeneration && this.session === session && !this.disposed;
    const current = () => live() && !this.inactive && !this.ads.busy;
    const back = () => { if (!live()) return; this.purchaseOpen = false; this.purchaseGeneration++; this.showCurrent(); };
    const action = () => {
      if (!current()) return;
      const operation = purchase.view.state === 'available' ? purchase.buy(current) : purchase.refresh();
      this.drawPurchase();
      void operation.then(() => { if (this.purchaseOpen && this.session === session && !this.disposed) this.drawPurchase(); });
    };
    this.shell.removeInterstitials?.(purchase.view, back, action);
  }
  private levelAd(session: PlaySession, level: number): void {
    if (session !== this.session || session.locked || this.pauseRequested || this.disposed) return;
    void this.ads.interstitial(level, () => session === this.session && session.adCurrent && !session.state.gameOver && !this.pauseRequested && !this.disposed);
  }
  private restart(seed?: number): void {
    if (this.ads.busy || this.platform.removeInterstitials?.checkoutActive || this.disposed) return;
    const old = this.session;
    this.pauseRequested = undefined;
    if (!old || old.state.director.level < 3 || !this.ads.eligible) {
      this.ads.checkpoint(); this.replaceSession(seed); this.showCurrent(); return;
    }
    void this.ads.interstitial(old.state.director.level, () => old === this.session && !this.pauseRequested && !this.disposed).then(() => {
      if (old !== this.session || this.disposed || this.pauseRequested) return;
      this.replaceSession(seed); this.showCurrent();
    });
  }
  private askConsent(): void {
    if (!this.features.privacy) { this.current = () => this.menu(); this.showCurrent(); return; }
    this.shell.consent(allowed => { void this.saveConsent(allowed); });
  }
  private async saveConsent(allowed: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    // A revocation takes effect immediately, even if persistence fails.
    this.platform.setAnalyticsConsent(false);
    this.shell.loading('Saving your choice…');
    const next: Preferences = { version: 1, analyticsConsent: allowed };
    try {
      await deadline(this.platform.save(next));
      await deadline(this.platform.flush());
      this.preferences = next;
      this.platform.setAnalyticsConsent(allowed);
      this.platform.track('rowshift_ready');
      this.privacyOpen = false;
      if (this.consentReturn === 'pause') this.current = () => this.play();
      else if (this.consentReturn === 'startup' && this.features.directStart) this.replaceSession();
      else this.current = () => this.menu();
    } catch (error) {
      this.current = () => this.shell.error(this.message(error), () => { this.current = () => this.askConsent(); this.showCurrent(); });
    } finally {
      this.busy = false;
      this.showCurrent();
    }
  }
  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'Startup failed. Please retry.';
  }
  destroy(): void { this.disposed = true; this.ads.interrupt(); this.unsubscribe(); this.session?.destroy(); this.shell.destroy?.(); }
}
