import { createCrazyGamesPlatform, type CrazyGamesSdk } from '@playbridge/crazygames';
import { CampaignBoot, type CampaignShell } from '../application/CampaignBoot';
import { bindBrowserLifecycle } from '../application/browserLifecycle';
import { CrazyGamesCampaignStore } from './CrazyGamesCampaignStore';
import { applyHostLocale } from '../localization/localeStartup';

export const CRAZYGAMES_SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
declare global { interface Window { CrazyGames?: { SDK?: CrazyGamesSdk } } }
type Shell = CampaignShell & { preload(): Promise<void>; background(inactive: boolean, suspendInput?: boolean): void; setHostMuted(muted: boolean): void };

export class CrazyGamesSDKDownloadError extends Error {}
/** A reload retries the official script while retaining all saved bytes. */
export function crazyGamesSDKLoader(page: Document, getSdk: () => CrazyGamesSdk | undefined, timeoutMs = 10_000) {
  return async () => {
    if (getSdk()) return;
    const target = page.querySelector<HTMLScriptElement>('#crazygames-sdk');
    if (!target) throw new CrazyGamesSDKDownloadError('CrazyGames SDK script is missing. Reload to try again.');
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer); target.removeEventListener('load', loaded); target.removeEventListener('error', rejected);
        if (error) reject(error); else resolve();
      };
      const loaded = () => finish(getSdk() ? undefined : new CrazyGamesSDKDownloadError('CrazyGames SDK did not become available. Retry to reload.'));
      const rejected = () => finish(new CrazyGamesSDKDownloadError('CrazyGames SDK download failed. Retry to reload.'));
      const timer = setTimeout(() => finish(new CrazyGamesSDKDownloadError('CrazyGames SDK download timed out. Retry to reload.')), timeoutMs);
      target.addEventListener('load', loaded); target.addEventListener('error', rejected);
    });
  };
}

export async function runCrazyGamesCampaign(shell: Shell, page: Document, host: Window, reducedMotion: boolean): Promise<() => void> {
  const platform = createCrazyGamesPlatform({ storage: 'sdk-data', getSdk: () => host.CrazyGames?.SDK });
  const loadSDK = crazyGamesSDKLoader(page, () => host.CrazyGames?.SDK);
  const store = new CrazyGamesCampaignStore(platform.persistence, () => host.localStorage);
  let boot: CampaignBoot | undefined, busy = false, loaded = false, hostReady = false, inactive = page.hidden, accountChanged = false;
  // Keep sound unavailable until the initialized host setting has been applied.
  shell.setHostMuted(true);
  const unmute = platform.hostAudio.subscribe(muted => { if (hostReady && !accountChanged) shell.setHostMuted(muted); });
  const unbind = bindBrowserLifecycle(page, host, background => {
    inactive = background;
    boot?.background(background || accountChanged);
    shell.background(background, true);
  }, () => platform.persistence.flush());
  const unsession = platform.onSessionChange(() => {
    accountChanged = true; boot?.background(true); shell.setHostMuted(true);
    shell.error('Your CrazyGames account changed. Reload to open its saved campaign.', () => host.location.reload());
  });
  const start = async () => {
    if (busy) return;
    busy = true;
    shell.loading('Connecting to CrazyGames…');
    try {
      await loadSDK();
      await platform.lifecycle.initialize();
      await applyHostLocale('crazygames', platform.locale?.());
      hostReady = true;
      shell.setHostMuted(platform.hostAudio.muted);
      if (!loaded) {
        platform.lifecycle.loading({ phase: 'start' });
        try { await shell.preload(); loaded = true; }
        finally { platform.lifecycle.loading({ phase: 'finish' }); }
      }
      boot ??= new CampaignBoot(store, shell, reducedMotion, undefined, playing => platform.lifecycle.setPlaying(playing));
      boot.background(inactive || accountChanged);
      await boot.run();
    } catch (error) {
      platform.lifecycle.setPlaying(false);
      shell.error(error instanceof Error ? error.message : 'CrazyGames could not open the saved campaign.', () => {
        if (error instanceof CrazyGamesSDKDownloadError) host.location.reload();
        else void start();
      });
    } finally { busy = false; }
  };
  await start();
  return () => { unbind(); unmute(); unsession(); platform.dispose(); };
}
