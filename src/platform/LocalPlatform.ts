import { decodePreferences, SAVE_KEY, type Platform, type Preferences } from './Platform';
import { LocalPersonalRecords } from './PersonalRecords';

export class LocalPlatform implements Platform {
  readonly records: LocalPersonalRecords;
  readonly freeHintWhenUnavailable = true;
  /** Standalone never silently simulates unsolicited interstitial exposure/benefits. */
  async interstitial(): Promise<import('./FullscreenAds').AdOutcome> { return { status: 'unavailable', attempted: false }; }
  /** Local playtesting simulates completion; this is not evidence of an actual ad. */
  async rewardedHint(): Promise<'completed'> { return 'completed'; }
  async rewardedContinue(): Promise<'completed'> { return 'completed'; }
  constructor(private readonly storage: Storage, _lifecycle?: Document) {
    this.records = new LocalPersonalRecords(storage);
  }
  async initialize(): Promise<void> {}
  async start(): Promise<void> {}
  async load(): Promise<Preferences> {
    const raw = this.storage.getItem(SAVE_KEY);
    return decodePreferences(raw === null ? undefined : JSON.parse(raw));
  }
  async save(preferences: Preferences): Promise<void> {
    this.storage.setItem(SAVE_KEY, JSON.stringify(decodePreferences(preferences)));
  }
  async flush(): Promise<void> { await this.records.flush(); }
  // Browser visibility is presentation housekeeping, not a platform interruption.
  onPause(_callback: () => void): () => void { return () => {}; }
  setAnalyticsConsent(_consent: boolean): void {}
  track(_name: string): void { /* Local development sends no analytics. */ }
}

