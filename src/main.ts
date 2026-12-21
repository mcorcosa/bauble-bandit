import { bindBrowserLifecycle } from './application/browserLifecycle';
import { PUBLIC_TITLE } from './branding';
import { AccessibilitySystem, accessibilityTarget, Application, Assets, Container, extensions } from 'pixi.js';
import { CampaignBoot } from './application/CampaignBoot';
import { prepareFacebookCampaign } from './application/FacebookCampaignEntry';
import type { CampaignSaveObserver } from './application/CampaignSession';
import { IndexedDbCampaignStore } from './platform/CampaignSave';
import { PixiShell } from './presentation/PixiShell';
import { BANDIT_PAPER } from './presentation/BaubleBanditLayout';
import { BAKED_CAMPAIGN_MATERIALS, loadBaubleBanditArt } from './presentation/BaubleBanditArt';
import type { FacebookCampaignSDK } from './platform/FacebookCampaignHost';
import { LocalPlatform } from './platform/LocalPlatform';
import { watchCrazyGamesViewport } from './platform/CrazyGamesViewport';
import { gameLocale, personalLanguageStorage } from './localization/GameLocale';
import { preloadLocaleFont } from './presentation/LocaleText';

declare const __FACEBOOK__: boolean;
declare const __CRAZYGAMES__: boolean;
declare global { interface Window { FBInstant?: FacebookCampaignSDK } }

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) throw new Error('Missing canvas host');
  if (!__FACEBOOK__) gameLocale.usePreferenceStorage(personalLanguageStorage(window));
  if (!__FACEBOOK__ && !__CRAZYGAMES__) await preloadLocaleFont(gameLocale.language);
  if (__CRAZYGAMES__) document.documentElement.classList.add('crazygames-viewport');
  const facebook = __FACEBOOK__ ? prepareFacebookCampaign(document, window, () => window.FBInstant,
    import.meta.env.VITE_FB_APP_ID?.trim() || 'x-mas-bandit') : undefined;
  if (__FACEBOOK__) Assets.setPreferences({ preferWorkers: false });
  else {
    extensions.add(AccessibilitySystem);
    extensions.mixin(Container, accessibilityTarget);
  }
  const app = new Application();
  await app.init({ canvas, resizeTo: window, background: BANDIT_PAPER, antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2) });
  const loadCampaign = async () =>
    (await import('./presentation/BakedCampaignBoard')).loadBakedCampaignBoard();
  const loadCampaignArt = () => loadBaubleBanditArt(BAKED_CAMPAIGN_MATERIALS);
  const shell = new PixiShell(app, undefined, undefined, undefined, undefined, undefined, 'bauble-bandit',
    loadCampaignArt, facebook?.preferenceStorage, loadCampaign);
  if (facebook) {
    await facebook.run(shell, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    return;
  }
  if (__CRAZYGAMES__) {
    const stopViewport = watchCrazyGamesViewport(document.documentElement, document.body, window,
      insets => shell.setViewportInsets(insets));
    app.stage.once('destroyed', stopViewport);
    const { runCrazyGamesCampaign } = await import('./platform/CrazyGamesEntry');
    await runCrazyGamesCampaign(shell, document, window, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    return;
  }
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

}

// Renderer creation failure cannot be displayed by Pixi. No DOM/popup fallback is permitted.
void main().catch(error => console.error(`${PUBLIC_TITLE} renderer could not start`, error));

