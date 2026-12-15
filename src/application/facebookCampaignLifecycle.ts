import type { FacebookCampaignSDK } from '../platform/FacebookCampaignHost';

/** SDK suspension is independent of page lifecycle, player Menu and save recovery. */
export function bindFacebookCampaignLifecycle(page: Document, host: Window,
  background: (inactive: boolean, returnAvailable: boolean) => void) {
  let hostPaused = false;
  let pageGone = false;
  let wasHidden = page.hidden;
  let inactive = false;
  let canReturn = false;
  let nativeResume = false;
  let topLevelReturn = false;
  const update = () => {
    const next = hostPaused || pageGone || page.hidden;
    const returnAvailable = hostPaused && !nativeResume && !pageGone && !page.hidden;
    if (inactive === next && canReturn === returnAvailable) return;
    inactive = next;
    canReturn = returnAvailable;
    background(next, returnAvailable);
  };
  const resume = () => { hostPaused = false; topLevelReturn = false; update(); };
  const visibility = () => {
    const returned = wasHidden && !page.hidden;
    wasHidden = page.hidden;
    if (returned) resume();
    else update();
  };
  page.addEventListener('visibilitychange', visibility);
  host.addEventListener('pagehide', () => { pageGone = true; update(); });
  host.addEventListener('pageshow', () => {
    const returned = pageGone;
    pageGone = false;
    if (returned) resume();
    else update();
  });
  host.addEventListener('blur', () => { if (host.parent === host) topLevelReturn = true; });
  host.addEventListener('focus', () => { if (topLevelReturn && !page.hidden) resume(); });
  update();
  return {
    get inactive() { return inactive; },
    resumeFromGame() { if (canReturn) resume(); },
    connect(api: FacebookCampaignSDK) {
      const supported = api.getSupportedAPIs?.() ?? [];
      nativeResume = typeof api.onResume === 'function' &&
        (supported.includes('onResume') || supported.includes('FBInstant.onResume'));
      if (nativeResume) api.onResume!(resume);
      api.onPause(() => { hostPaused = true; update(); });
    },
  };
}
