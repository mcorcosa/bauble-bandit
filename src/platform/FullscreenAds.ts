/** Exposure is separate from reward: an attempted show can be ambiguous on rejection. */
export interface AdOutcome {
  status: 'shown' | 'completed' | 'cancelled' | 'unavailable' | 'failed';
  attempted: boolean;
}
export const AD_HISTORY_KEY = 'rowshift.ad-history.v1';
export type RewardedPlacement = 'hint' | 'continue';
export interface AdHistoryStore {
  load(): Promise<unknown>;
  save(value: unknown): Promise<void>;
  readCache(): unknown;
  writeCache(value: unknown): void;
}
export interface FullscreenAdService {
  readonly history: AdHistoryStore;
  interstitialReady?(): boolean;
  interstitial(current: () => boolean, attempting?: () => void): Promise<AdOutcome>;
  rewarded(current: () => boolean, attempting?: () => void, placement?: RewardedPlacement): Promise<AdOutcome>;
}
