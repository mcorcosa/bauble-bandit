import { bindFacebookCampaignLifecycle } from './facebookCampaignLifecycle';
import { CampaignBoot, type CampaignShell } from './CampaignBoot';
import {
  FacebookCampaignHost, FacebookSDKDownloadError, FacebookStartupTimeout, facebookCampaignScope, facebookSDKLoader,
  type FacebookCampaignSDK,
} from '../platform/FacebookCampaignHost';
import { FacebookCampaignStore } from '../platform/FacebookCampaignSave';
import { applyHostLocale, scopedLanguageStorage } from '../localization/localeStartup';
import { gameLocale, personalLanguageStorage } from '../localization/GameLocale';

type FacebookShell = CampaignShell & {
  preload(load?: undefined, brand?: undefined, artwork?: undefined, timeoutMs?: number): Promise<void>;
  background(inactive: boolean, suspendInput: boolean): void;
  reloadSoundPreference(): void;
  facebookReturn(resume?: () => void): void;
};

/** Facebook composition runs the same campaign through a narrow host and account boundary. */
export function prepareFacebookCampaign(page: Document, window: Window, getSDK: () => FacebookCampaignSDK | undefined,
  appScope: string) {
  const host = new FacebookCampaignHost(facebookSDKLoader(page, getSDK));
  const initialize = host.initialize().then(api => { host.report(api, 10); return api; });
  void initialize.catch(() => { /* Display startup failure inside the canvas when it is ready. */ });
  let scope: ReturnType<typeof facebookCampaignScope> | undefined;

  return {
    preferenceStorage: () => {
      const current = scope;
      if (!current) return { getItem: () => 'off', setItem: () => {} };
      return {
        getItem: (key: string) => { current.verify(); return window.localStorage.getItem(`${current.key}:${key}`); },
        setItem: (key: string, value: string) => { current.verify(); window.localStorage.setItem(`${current.key}:${key}`, value); },
      };
    },
    async run(shell: FacebookShell, reduced: boolean) {
      let boot: CampaignBoot | undefined;
      let store: FacebookCampaignStore | undefined;
      const lifecycle = bindFacebookCampaignLifecycle(page, window, (inactive, canReturn) => {
        // A released swipe may finish submitting as the view stops. An active drag is discarded.
        shell.background(inactive, true);
        shell.facebookReturn(canReturn ? () => lifecycle.resumeFromGame() : undefined);
        if (!inactive && scope) {
          try { scope.verify(); } catch (error) {
            boot?.background(true);
            shell.error((error as Error).message, () => window.location.reload());
            return;
          }
        }
        boot?.background(inactive);
        void store?.sync();
      });
      window.addEventListener('online', () => { void store?.sync(); });
      let connected = false;
      let loaded = false;
      let busy = false;
      const run = async (sdk: Promise<FacebookCampaignSDK>) => {
        if (busy) return;
        busy = true;
        shell.loading('Connecting to Facebook…');
        try {
          const api = await sdk;
          if (!connected) { lifecycle.connect(api); connected = true; }
          host.report(api, 20);
          if (!loaded) { await shell.preload(undefined, undefined, undefined, 16_000); loaded = true; }
          host.report(api, 100);
          shell.loading('Opening Facebook game…');
          await host.ready(api);
          scope = facebookCampaignScope(api, appScope);
          const personal = personalLanguageStorage(window);
          gameLocale.usePreferenceStorage(scopedLanguageStorage(scope, () => personal));
          let locale: unknown;
          try { locale = api.getLocale?.(); } catch { /* Browser preference remains available. */ }
          await applyHostLocale('facebook', locale);
          shell.reloadSoundPreference();
          store = new FacebookCampaignStore(scope, api);
          boot = new CampaignBoot(store, shell, reduced);
          boot.background(lifecycle.inactive);
          await boot.run();
        } catch (error) {
          shell.error(error instanceof Error ? error.message : 'Facebook could not open the campaign.', () => {
            if (busy) return;
            if (error instanceof FacebookStartupTimeout || error instanceof FacebookSDKDownloadError) window.location.reload();
            else void run(host.initialize());
          });
        } finally { busy = false; }
      };
      await run(initialize);
    },
  };
}
