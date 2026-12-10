import { bindBrowserLifecycle } from './application/browserLifecycle';
import { PUBLIC_TITLE } from './branding';
import { AccessibilitySystem, accessibilityTarget, Application, Assets, Container, extensions } from 'pixi.js';
import { Boot } from './application/Boot';
import { CampaignBoot } from './application/CampaignBoot';
import type { CampaignSaveObserver } from './application/CampaignSession';
import { IndexedDbCampaignStore } from './platform/CampaignSave';
import { PixiShell } from './presentation/PixiShell';
import { BANDIT_PAPER } from './presentation/BaubleBanditLayout';
import { BAKED_CAMPAIGN_MATERIALS, loadBaubleBanditArt } from './presentation/BaubleBanditArt';
import { FacebookPlatform, type FacebookSDK } from './platform/FacebookPlatform';
import { LocalPlatform } from './platform/LocalPlatform';

declare const __FACEBOOK__: boolean;
declare global { interface Window { FBInstant?: FacebookSDK } }

function awaitFacebookSDK(): Promise<void> {
  if (window.FBInstant) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.querySelector('#facebook-sdk');
    if (!script) { reject(new Error('Facebook SDK script is missing.')); return; }
    const finish = (error?: Error) => {
      clearTimeout(timer);
      script.removeEventListener('load', loaded);
      script.removeEventListener('error', failed);
      if (error) reject(error); else resolve();
    };
    const loaded = () => finish(window.FBInstant ? undefined : new Error('Facebook SDK did not become available.'));
    const failed = () => finish(new Error('Facebook SDK download failed. Reload to try downloading again.'));
    const timer = setTimeout(() => finish(new Error('Facebook SDK download timed out. Reload to retry.')), 10_000);
    script.addEventListener('load', loaded);
    script.addEventListener('error', failed);
  });
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) throw new Error('Missing canvas host');
  if (__FACEBOOK__) Assets.setPreferences({ preferWorkers: false });
  else {
    extensions.add(AccessibilitySystem);
    extensions.mixin(Container, accessibilityTarget);
  }
  const app = new Application();
  await app.init({ canvas, resizeTo: window, background: BANDIT_PAPER, antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2) });
  const loadCampaign = __FACEBOOK__ ? undefined : async () =>
    (await import('./presentation/BakedCampaignBoard')).loadBakedCampaignBoard();
  const loadCampaignArt = __FACEBOOK__ ? undefined : () => loadBaubleBanditArt(BAKED_CAMPAIGN_MATERIALS);
  const shell = new PixiShell(app, undefined, undefined, undefined, undefined, undefined, 'bauble-bandit',
    loadCampaignArt, undefined, loadCampaign);
  await shell.preload();
  if (!__FACEBOOK__) {
    const platform = new LocalPlatform({
      getItem: key => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    } as Storage, document);
    let observePlaytest: CampaignSaveObserver | undefined;
    if (import.meta.env.DEV && ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname) &&
        new URLSearchParams(window.location.search).get('campaignPlaytest') === '1') {
      try { observePlaytest = (await import('../scripts/campaign-playtest')).enableCampaignPlaytest(window); }
      catch { /* Storage restrictions can disable optional playtest capture. */ }
    }
    const boot = new CampaignBoot(new IndexedDbCampaignStore(), shell, window.matchMedia('(prefers-reduced-motion: reduce)').matches, observePlaytest);
    bindBrowserLifecycle(document, window, inactive => { boot.background(inactive); shell.background(inactive); }, () => platform.flush());
    await boot.run();
    return;
  }

  const platform = new FacebookPlatform(
    () => window.FBInstant, awaitFacebookSDK,
    import.meta.env.VITE_FB_REWARDED_HINT_PLACEMENT_ID ?? '', undefined,
    import.meta.env.VITE_FB_INTERSTITIAL_PLACEMENT_ID ?? '',
    import.meta.env.VITE_FB_REWARDED_CONTINUE_PLACEMENT_ID ?? '',
  );
  const boot = new Boot(platform, shell);
  bindBrowserLifecycle(document, window, inactive => { boot.background(inactive); shell.background(inactive); }, () => platform.flush());
  await boot.run();
}

// Renderer creation failure cannot be displayed by Pixi. No DOM/popup fallback is permitted.
void main().catch(error => console.error(`${PUBLIC_TITLE} renderer could not start`, error));

