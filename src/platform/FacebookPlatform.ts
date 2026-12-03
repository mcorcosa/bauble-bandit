import { FacebookRemoveInterstitials, type FacebookPayments } from './FacebookRemoveInterstitials';
import { AD_HISTORY_KEY, type AdOutcome, type FullscreenAdService, type RewardedPlacement } from './FullscreenAds';
import { decodePreferences, SAVE_KEY, type Platform, type Preferences, type RewardedHintResult } from './Platform';
import { FacebookPersonalRecords } from './FacebookPersonalRecords';
import { FacebookLeaderboards, type FacebookLeaderboard } from './Leaderboards';

function browserStorage(): Storage | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

export interface RewardedVideo { loadAsync(): Promise<void>; showAsync(): Promise<void> }
interface RewardedSlot {
  readonly placementId: string;
  ad?: RewardedVideo;
  preparing?: Promise<void>;
  loadEpoch: number;
  retryAt: number;
}
/** Narrow owned SDK surface, including optional rewarded hint videos. */
export interface FacebookSDK {
  payments?: FacebookPayments;
  getLeaderboardAsync?(name: string): Promise<FacebookLeaderboard>;
  getInterstitialAdAsync?(placementID: string): Promise<RewardedVideo>;
  getRewardedVideoAsync?(placementID: string): Promise<RewardedVideo>;
  initializeAsync(): Promise<void>;
  startGameAsync(): Promise<void>;
  setLoadingProgress(progress: number): void;
  getSupportedAPIs?(): string[];
  onPause(callback: () => void): void;
  logEvent(name: string): unknown;
  player: {
    getID?(): string | null;
    getDataAsync(keys: string[]): Promise<Record<string, unknown>>;
    setDataAsync(data: Record<string, unknown>): Promise<void>;
    flushDataAsync(): Promise<void>;
  };
}
export class FacebookPlatform implements Platform {
  readonly records: FacebookPersonalRecords;
  readonly fullscreenAds: FullscreenAdService;
  readonly removeInterstitials: FacebookRemoveInterstitials;
  readonly freeHintWhenUnavailable = false;
  readonly leaderboards: FacebookLeaderboards;
  private supported = new Set<string>();
  private consent = false;
  private initialized?: Promise<void>;
  private started?: Promise<void>;
  private readonly pauses = new Set<() => void>();
  private writes: Promise<void> = Promise.resolve();
  private historyWrites: Promise<void> = Promise.resolve();
  private historyFailed = false;
  private readonly rewardedSlots: Record<RewardedPlacement, RewardedSlot>;
  private showing = false;
  private interstitialAd?: RewardedVideo;
  private interstitialPreparing?: Promise<void>;
  private interstitialLoadEpoch = 0;
  private interstitialRetryAt = 0;
  constructor(
    private readonly getSDK: () => FacebookSDK | undefined,
    private readonly awaitSDK: () => Promise<void> = async () => {},
    hintPlacement = '',
    recordsStorage: Storage | undefined = browserStorage(),
    private readonly interstitialPlacement = '',
    continuePlacement = '',
  ) {
    this.rewardedSlots = {
      hint: { placementId: hintPlacement.trim(), loadEpoch: 0, retryAt: 0 },
      continue: { placementId: continuePlacement.trim(), loadEpoch: 0, retryAt: 0 },
    };
    this.removeInterstitials = new FacebookRemoveInterstitials(() => this.api.payments, () => !this.showing, () => {
      if (this.canShowInterstitial) void this.preloadInterstitial();
      else { this.interstitialAd = undefined; this.interstitialLoadEpoch++; }
    });
    const cacheKey = () => {
      const id = this.api.player.getID?.();
      if (!id || !recordsStorage) throw Error('Ad history cache unavailable');
      return AD_HISTORY_KEY + '.cache.' + id;
    };
    this.fullscreenAds = {
      history: {
        load: async () => { this.require('player.getDataAsync'); return (await this.api.player.getDataAsync([AD_HISTORY_KEY]))[AD_HISTORY_KEY]; },
        save: value => this.saveAdHistory(value),
        readCache: () => { const raw = recordsStorage!.getItem(cacheKey()); return raw === null ? undefined : JSON.parse(raw); },
        writeCache: value => { recordsStorage!.setItem(cacheKey(), JSON.stringify(value)); },
      },
      interstitialReady: () => { if (!this.canShowInterstitial) return false; if (!this.interstitialAd) void this.preloadInterstitial(); return !!this.interstitialAd; },
      interstitial: (current, attempting) => this.interstitial(current, attempting),
      rewarded: (current, attempting, placement = 'hint') => this.rewardedOutcome(placement, current, attempting),
    };
    this.records = new FacebookPersonalRecords(() => ({
      getID: () => this.api.player.getID?.() ?? null,
      getDataAsync: keys => { this.require('player.getDataAsync'); return this.api.player.getDataAsync(keys); },
      setDataAsync: data => {
        this.require('player.setDataAsync');
        const write = this.writes.catch(() => {}).then(() => this.api.player.setDataAsync(data));
        this.writes = write;
        return write;
      },
      flushDataAsync: () => { this.require('player.flushDataAsync'); return this.api.player.flushDataAsync(); },
    }), recordsStorage);
    this.leaderboards = new FacebookLeaderboards(async name => {
      this.require('getLeaderboardAsync');
      if (!this.api.getLeaderboardAsync) throw new Error('Facebook leaderboards are unavailable.');
      return this.api.getLeaderboardAsync(name);
    });
  }
  private saveAdHistory(value: unknown): Promise<void> {
    const pending = this.historyWrites.then(async () => {
      if (this.historyFailed) throw Error('Optional ad history disabled');
      this.require('player.setDataAsync'); this.require('player.flushDataAsync');
      await this.api.player.setDataAsync({ [AD_HISTORY_KEY]: value });
      await this.api.player.flushDataAsync();
    });
    let timer: ReturnType<typeof setTimeout>;
    const bounded = Promise.race([pending, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(Error('Optional ad history timeout')), 5000);
    })]).finally(() => clearTimeout(timer));
    this.historyWrites = bounded.catch(() => { this.historyFailed = true; });
    return bounded;
  }
  private get canShowInterstitial(): boolean { return this.removeInterstitials.allowsInterstitial; }
  private get api(): FacebookSDK {
    const api = this.getSDK();
    if (!api) throw new Error('Facebook SDK is unavailable. Check your connection and retry.');
    return api;
  }
  initialize(): Promise<void> {
    return this.initialized ??= this.initializeSDK().catch(error => { this.initialized = undefined; throw error; });
  }
  private async initializeSDK(): Promise<void> {
    await this.awaitSDK();
    await this.api.initializeAsync();
    this.supported = new Set((this.api.getSupportedAPIs?.() ?? []).map(name => name.replace(/^FBInstant\./, '')));
    this.api.onPause(() => { for (const callback of this.pauses) callback(); });
    this.api.setLoadingProgress(100);
  }
  start(): Promise<void> {
    return this.started ??= this.api.startGameAsync().then(() => {
      void this.preloadRewarded(this.rewardedSlots.hint);
      void this.preloadInterstitial();
    }).catch(error => { this.started = undefined; throw error; });
  }
  private preloadRewarded(slot: RewardedSlot): Promise<void> {
    if (slot.preparing) return slot.preparing;
    const api = this.getSDK();
    if (slot.ad || Date.now() < slot.retryAt || !slot.placementId || !this.supports('getRewardedVideoAsync') || !api?.getRewardedVideoAsync) return Promise.resolve();
    const epoch = ++slot.loadEpoch;
    let timer: ReturnType<typeof setTimeout>;
    const operation = (async () => {
      const ad = await api.getRewardedVideoAsync!(slot.placementId);
      if (epoch !== slot.loadEpoch) return;
      await ad.loadAsync();
      if (epoch === slot.loadEpoch) slot.ad = ad;
    })();
    slot.preparing = Promise.race([operation, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(Error('Rewarded preparation timeout')), 5000);
    })]).catch(() => {
      if (epoch === slot.loadEpoch) slot.loadEpoch++;
      slot.retryAt = Date.now() + 30_000;
    }).finally(() => { clearTimeout(timer); slot.preparing = undefined; });
    return slot.preparing;
  }
  private async rewardedOutcome(placement: RewardedPlacement, current: () => boolean = () => true, attempting: () => void = () => {}): Promise<AdOutcome> {
    if (this.showing || this.removeInterstitials.checkoutActive) return { status: 'failed', attempted: false };
    this.showing = true;
    const slot = this.rewardedSlots[placement];
    let attempted = false;
    try {
      await this.preloadRewarded(slot);
      const ad = slot.ad;
      if (!ad) return { status: 'unavailable', attempted: false };
      if (!current()) return { status: 'failed', attempted: false };
      slot.ad = undefined; attempted = true;
      attempting();
      await ad.showAsync();
      return { status: 'completed', attempted };
    } catch (error) {
      return { status: this.adFailure(error, attempted), attempted };
    } finally {
      this.showing = false;
      if (attempted) void this.preloadRewarded(slot);
    }
  }
  /** Preparation never owns input and never shows; timed-out late results are discarded. */
  private preloadInterstitial(): Promise<void> {
    const api = this.getSDK();
    if (!this.canShowInterstitial || this.removeInterstitials.checkoutActive) return Promise.resolve();
    if (this.interstitialPreparing) return this.interstitialPreparing;
    if (this.interstitialAd || Date.now() < this.interstitialRetryAt || !this.interstitialPlacement.trim()
      || !this.supports('getInterstitialAdAsync') || !api?.getInterstitialAdAsync) return Promise.resolve();
    const epoch = ++this.interstitialLoadEpoch;
    let timer: ReturnType<typeof setTimeout>;
    const operation = (async () => {
      const ad = await api.getInterstitialAdAsync!(this.interstitialPlacement);
      if (epoch !== this.interstitialLoadEpoch || !this.canShowInterstitial) return;
      await ad.loadAsync();
      if (epoch === this.interstitialLoadEpoch && this.canShowInterstitial) this.interstitialAd = ad;
    })();
    this.interstitialPreparing = Promise.race([operation, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(Error('Interstitial preparation timeout')), 5000);
    })]).catch(() => {
      if (epoch === this.interstitialLoadEpoch) this.interstitialLoadEpoch++;
      this.interstitialRetryAt = Date.now() + 30_000;
    }).finally(() => { clearTimeout(timer); this.interstitialPreparing = undefined; });
    return this.interstitialPreparing;
  }
  async interstitial(current: () => boolean = () => true, attempting: () => void = () => {}): Promise<AdOutcome> {
    if (this.showing || this.removeInterstitials.checkoutActive) return { status: 'failed', attempted: false };
    if (!this.canShowInterstitial) return { status: 'unavailable', attempted: false };
    const ad = this.interstitialAd;
    if (!ad) { void this.preloadInterstitial(); return { status: 'unavailable', attempted: false }; }
    if (!current()) return { status: 'failed', attempted: false };
    this.showing = true; this.interstitialAd = undefined;
    let attempted = false;
    try {
      attempted = true;
      attempting();
      await ad.showAsync();
      // SDK confirms successful display/return, not watched-to-completion.
      return { status: 'shown', attempted };
    } catch (error) { return { status: this.adFailure(error, attempted), attempted }; }
    finally { this.showing = false; void this.preloadInterstitial(); }
  }
  private adFailure(error: unknown, attempted: boolean): 'cancelled' | 'unavailable' | 'failed' {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    if (code === 'USER_INPUT' || code === 'ADS_USER_CANCELLED') return 'cancelled';
    if (code === 'ADS_NO_FILL' || code === 'ADS_NOT_LOADED') return 'unavailable';
    return attempted ? 'failed' : 'unavailable';
  }
  async rewardedHint(): Promise<RewardedHintResult> {
    const result = await this.rewardedOutcome('hint');
    return result.status === 'shown' ? 'failed' : result.status;
  }
  async rewardedContinue(): Promise<RewardedHintResult> {
    const result = await this.rewardedOutcome('continue');
    return result.status === 'shown' ? 'failed' : result.status;
  }
  supports(name: string): boolean {
    // Some clients omit capability metadata. Attempt the narrow SDK call in that case;
    // real SDK failures still propagate to application recovery (or optional telemetry handling).
    return this.supported.size === 0 || this.supported.has(name.replace(/^FBInstant\./, ''));
  }
  private require(name: string): void {
    if (!this.supports(name)) throw new Error(`Required Facebook API unavailable: ${name}`);
  }
  async load(): Promise<Preferences> {
    this.require('player.getDataAsync');
    return decodePreferences((await this.api.player.getDataAsync([SAVE_KEY]))[SAVE_KEY]);
  }
  save(preferences: Preferences): Promise<void> {
    const snapshot = decodePreferences(preferences);
    this.require('player.setDataAsync');
    const write = this.writes.catch(() => {}).then(() => this.api.player.setDataAsync({ [SAVE_KEY]: snapshot }));
    this.writes = write;
    return write;
  }
  async flush(): Promise<void> {
    this.require('player.flushDataAsync');
    await this.records.flush();
    await this.writes;
    await this.api.player.flushDataAsync();
  }
  onPause(callback: () => void): () => void {
    this.pauses.add(callback);
    return () => { this.pauses.delete(callback); };
  }
  setAnalyticsConsent(consent: boolean): void { this.consent = consent; }
  track(name: string): void {
    if (this.consent && this.supports('logEvent')) {
      try { this.api.logEvent(name); } catch { /* Optional telemetry cannot block play. */ }
    }
  }
}
