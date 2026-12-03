/** Application preferences only. Puzzle state belongs to the engine/application integration. */
export interface Preferences {
  version: 1;
  analyticsConsent: boolean | null;
}
export const SAVE_KEY = 'rowshift.preferences';
export function decodePreferences(value: unknown): Preferences {
  if (value === undefined || value === null) return { version: 1, analyticsConsent: null };
  if (typeof value !== 'object' || !('version' in value) || value.version !== 1
    || !('analyticsConsent' in value) || ![true, false, null].includes(value.analyticsConsent as null)) {
    throw new Error('Unsupported or damaged preferences. Existing data was preserved.');
  }
  return { version: 1, analyticsConsent: value.analyticsConsent as boolean | null };
}
/** Unavailable means no watchable ad; failed preserves ambiguous show/operational failures without granting. */
export type RewardedHintResult = 'completed' | 'cancelled' | 'unavailable' | 'failed';
export interface Platform {
  readonly removeInterstitials?: import('./RemoveInterstitials').RemoveInterstitialsPurchase;
  readonly fullscreenAds?: import('./FullscreenAds').FullscreenAdService;
  readonly freeHintWhenUnavailable?: boolean;
  /** Optional for existing application fixtures; concrete adapters expose records. */
  readonly records?: import('./PersonalRecords').PersonalRecordsStore;
  /** Absent in standalone mode: no fabricated social scores or ranks. */
  readonly leaderboards?: import('./Leaderboards').Leaderboards;
  readonly rewardedContinue?: () => Promise<RewardedHintResult>;
  rewardedHint(): Promise<RewardedHintResult>;
  initialize(): Promise<void>;
  start(): Promise<void>;
  load(): Promise<Preferences>;
  save(preferences: Preferences): Promise<void>;
  flush(): Promise<void>;
  onPause(callback: () => void): () => void;
  setAnalyticsConsent(consent: boolean): void;
  track(name: string): void;
}
