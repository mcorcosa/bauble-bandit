import { CampaignSaveError } from '../application/CampaignProgress';

/** SDK 8 campaign surface. Legacy ads, social and analytics are outside this adapter. */
export interface FacebookCampaignSDK {
  getLocale?(): string;
  initializeAsync(): Promise<void>;
  startGameAsync(): Promise<void>;
  setLoadingProgress(percent: number): void;
  getSupportedAPIs?(): string[];
  onPause(callback: () => void): void;
  onResume?(callback: () => void): void;
  player: {
    getID?(): string | null;
    getDataAsync?(keys: string[]): Promise<Record<string, unknown>>;
    setDataAsync?(data: Record<string, unknown>): Promise<void>;
    flushDataAsync?(): Promise<void>;
  };
}

export class FacebookStartupTimeout extends Error {}
export class FacebookSDKDownloadError extends Error {}

function withFacebookDeadline<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new FacebookStartupTimeout(message)), ms);
    void promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export class FacebookCampaignHost {
  private initialization?: Promise<FacebookCampaignSDK>;
  private start?: Promise<void>;
  private progress = -1;

  constructor(private readonly sdk: () => Promise<FacebookCampaignSDK>, private readonly timeoutMs = 10_000) {}

  initialize(): Promise<FacebookCampaignSDK> {
    if (!this.initialization) {
      this.initialization = this.sdk().then(async api => {
        await api.initializeAsync();
        return api;
      }).catch(error => { this.initialization = undefined; throw error; });
    }
    return withFacebookDeadline(this.initialization, this.timeoutMs, 'Facebook took too long to initialize. Try again.');
  }

  report(api: FacebookCampaignSDK, percent: number): void {
    if (percent <= this.progress) return;
    api.setLoadingProgress(percent);
    this.progress = percent;
  }

  ready(api: FacebookCampaignSDK): Promise<void> {
    if (!this.start) {
      this.start = Promise.resolve().then(() => api.startGameAsync())
        .catch(error => { this.start = undefined; throw error; });
    }
    return withFacebookDeadline(this.start, this.timeoutMs, 'Facebook took too long to open the game. Try again.');
  }
}

function playerId(api: FacebookCampaignSDK): string {
  const id = api.player?.getID?.();
  if (typeof id !== 'string' || !id.trim() || id.trim() !== id) {
    throw new CampaignSaveError('unavailable', 'Facebook could not verify your player. Try again to open your campaign.');
  }
  return id;
}

export function facebookCampaignScope(api: FacebookCampaignSDK, appScope: string) {
  const player = playerId(api);
  const key = `xmas-bandit:facebook:${encodeURIComponent(appScope)}:${encodeURIComponent(player)}`;
  return {
    key,
    verify: () => {
      if (playerId(api) !== player) {
        throw new CampaignSaveError('unavailable', 'Your Facebook player changed. Reopen the game to continue.');
      }
    },
  };
}

/** Reloading retries the official script declared in the Facebook entry. */
export function facebookSDKLoader(page: Document, getSDK: () => FacebookCampaignSDK | undefined, timeoutMs = 8_000) {
  return (): Promise<FacebookCampaignSDK> => {
    const current = getSDK();
    if (current) return Promise.resolve(current);
    return new Promise((resolve, reject) => {
      const script = page.querySelector<HTMLScriptElement>('#facebook-sdk');
      if (!script) { reject(new FacebookSDKDownloadError('Facebook SDK script is missing. Retry to reload.')); return; }
      const finish = (error?: Error) => {
        clearTimeout(timer);
        script.removeEventListener('load', loaded);
        script.removeEventListener('error', failed);
        const api = getSDK();
        if (api) resolve(api);
        else reject(error ?? new FacebookSDKDownloadError('Facebook SDK did not become available. Retry to reload.'));
      };
      const loaded = () => finish();
      const failed = () => finish(new FacebookSDKDownloadError('Facebook SDK download failed. Retry to reload.'));
      const timer = setTimeout(() => finish(new FacebookSDKDownloadError('Facebook SDK download timed out. Retry to reload.')), timeoutMs);
      script.addEventListener('load', loaded);
      script.addEventListener('error', failed);
    });
  };
}
