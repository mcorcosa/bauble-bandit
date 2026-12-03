import { expect, it, vi } from 'vitest';
import { Boot, type Shell } from '../src/application/Boot';
import type { PlaySession } from '../src/application/PlaySession';
import { FacebookPlatform, type FacebookSDK } from '../src/platform/FacebookPlatform';
import { FacebookRemoveInterstitials } from '../src/platform/FacebookRemoveInterstitials';
import type { Platform } from '../src/platform/Platform';
import { REMOVE_INTERSTITIALS, type PurchaseView } from '../src/platform/RemoveInterstitials';

const product = { productID: REMOVE_INTERSTITIALS, price: '2,99 €' };
const purchase = { productID: REMOVE_INTERSTITIALS, purchaseToken: 'fixture', isConsumed: false };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { resolve, promise };
}
function fixture() {
  const payments = {
    onReady: (ready: () => void) => ready(),
    getCatalogAsync: vi.fn(async () => [product]),
    getPurchasesAsync: vi.fn<() => Promise<unknown>>(async () => []),
    purchaseAsync: vi.fn(async () => purchase),
  };
  const model = new FacebookRemoveInterstitials(() => payments, () => true, () => {});
  return { payments, model };
}
it('waits for SDK readiness and shows the localized exact-SKU catalog price', async () => {
  const f = fixture();
  const ready = deferred<void>();
  f.payments.onReady = callback => { void ready.promise.then(callback); };
  const restore = f.model.refresh();
  expect(f.model.allowsInterstitial).toBe(false);
  expect(f.payments.getPurchasesAsync).not.toHaveBeenCalled();
  ready.resolve(); await restore;
  expect(f.model.view).toMatchObject({ state: 'available', price: '2,99 €' });
  expect(f.model.allowsInterstitial).toBe(true);
});
it('holds interstitials and duplicate checkout while the purchase propagates to the list', async () => {
  const f = fixture();
  await f.model.refresh();
  await Promise.all([f.model.buy(() => true), f.model.buy(() => true)]);
  expect(f.payments.purchaseAsync).toHaveBeenCalledExactlyOnceWith({ productID: REMOVE_INTERSTITIALS });
  expect(f.model.view.state).toBe('pending');
  await f.model.refresh();
  await f.model.buy(() => true);
  expect(f.model.allowsInterstitial).toBe(false);
  expect(f.payments.purchaseAsync).toHaveBeenCalledOnce();
  f.payments.getPurchasesAsync.mockResolvedValue([purchase]);
  await f.model.refresh();
  expect(f.model.view.state).toBe('owned');
});
it('reconciles explicit cancellation and holds an ambiguous SDK rejection', async () => {
  const f = fixture(); await f.model.refresh();
  f.payments.purchaseAsync.mockRejectedValueOnce({ code: 'PAYMENTS_USER_CANCELLED' });
  await f.model.buy(() => true);
  expect(f.model.view).toMatchObject({ state: 'available', message: 'Purchase canceled.' });
  f.payments.purchaseAsync.mockRejectedValueOnce({ code: 'NETWORK_FAILURE' });
  await f.model.buy(() => true);
  expect(f.model.view.state).toBe('pending');
  expect(f.model.allowsInterstitial).toBe(false);
});
it.each([null, {}, [null], [{ productID: REMOVE_INTERSTITIALS }], [{ ...purchase, isConsumed: true }]])(
  'holds ads and checkout on malformed purchase data %j', async value => {
    const f = fixture();
    await f.model.refresh();
    f.payments.getPurchasesAsync.mockResolvedValue(value);
    await f.model.refresh();
    expect(f.model.allowsInterstitial).toBe(false);
    expect(f.model.view.state).toBe('unavailable');
  });
it('holds ads on unsupported and stalled ownership reads', async () => {
  const unsupported = new FacebookRemoveInterstitials(() => undefined, () => true, () => {});
  await unsupported.refresh();
  expect(unsupported.allowsInterstitial).toBe(false);
  const f = fixture();
  f.payments.getPurchasesAsync.mockReturnValue(new Promise(() => {}));
  vi.useFakeTimers();
  try {
    const restore = f.model.refresh();
    await vi.advanceTimersByTimeAsync(8001);
    await restore;
    expect(f.model.allowsInterstitial).toBe(false);
    expect(f.model.view.state).toBe('unavailable');
  } finally { vi.useRealTimers(); }
});
it('preserves ownership on transient failure and accepts later authoritative absence', async () => {
  const f = fixture();
  f.payments.getPurchasesAsync.mockResolvedValueOnce([purchase]).mockRejectedValueOnce(Error('offline'));
  await f.model.refresh(); await f.model.refresh();
  expect(f.model.view.state).toBe('owned');
  expect(f.model.allowsInterstitial).toBe(false);
  await f.model.refresh();
  expect(f.model.allowsInterstitial).toBe(true);
});
it('requires the catalog for checkout independently of a trustworthy absence', async () => {
  const f = fixture(); f.payments.getCatalogAsync.mockResolvedValue([]);
  await f.model.refresh(); await f.model.buy(() => true);
  expect(f.model.allowsInterstitial).toBe(true);
  expect(f.payments.purchaseAsync).not.toHaveBeenCalled();
});
it('fences late interstitial load after restore and keeps rewarded ads available', async () => {
  const f = fixture(), loading = deferred<void>();
  const ad = { loadAsync: vi.fn(() => loading.promise), showAsync: vi.fn(async () => {}) };
  const hint = { loadAsync: async () => {}, showAsync: vi.fn(async () => {}) };
  const continuation = { loadAsync: async () => {}, showAsync: vi.fn(async () => {}) };
  const getInterstitialAdAsync = vi.fn(async () => ad);
  const getRewardedVideoAsync = vi.fn(async (placement: string) => {
    if (placement === 'hint') return hint;
    if (placement === 'continue') return continuation;
    throw Error('Unexpected placement');
  });
  const api = { payments: f.payments, startGameAsync: async () => {}, getInterstitialAdAsync,
    getRewardedVideoAsync } as unknown as FacebookSDK;
  const platform = new FacebookPlatform(() => api, undefined, 'hint', undefined, 'interstitial', 'continue');
  await platform.start(); expect(getInterstitialAdAsync).not.toHaveBeenCalled();
  await platform.removeInterstitials.refresh();
  await vi.waitFor(() => expect(ad.loadAsync).toHaveBeenCalledOnce());
  f.payments.getPurchasesAsync.mockResolvedValue([purchase]);
  await platform.removeInterstitials.refresh();
  loading.resolve(); await Promise.resolve();
  expect(platform.fullscreenAds.interstitialReady!()).toBe(false);
  expect(await platform.interstitial()).toEqual({ status: 'unavailable', attempted: false });
  expect(ad.showAsync).not.toHaveBeenCalled();
  expect(await platform.rewardedHint()).toBe('completed');
  expect(hint.showAsync).toHaveBeenCalledOnce();
  expect(continuation.showAsync).not.toHaveBeenCalled();
  expect(await platform.rewardedContinue()).toBe('completed');
  expect(continuation.showAsync).toHaveBeenCalledOnce();
  expect(hint.showAsync).toHaveBeenCalledOnce();
  expect(getRewardedVideoAsync).toHaveBeenCalledWith('hint');
  expect(getRewardedVideoAsync).toHaveBeenCalledWith('continue');
  const withoutContinue = new FacebookPlatform(() => api, undefined, 'hint');
  expect(await withoutContinue.rewardedContinue()).toBe('unavailable');
  expect(hint.showAsync).toHaveBeenCalledOnce();
});
it('preserves the Menu leaderboard and fences a checkout from a closed and reopened view', async () => {
  const f = fixture();
  let session!: PlaySession, menu!: (mode?: 'menu' | 'pause') => void, open!: () => void, back!: () => void, act!: () => void;
  let view!: PurchaseView;
  const paused = vi.fn<Shell['paused']>((_resume, _new, _privacy, leaderboard, mode, action) => {
    if (mode === 'menu') { expect(leaderboard).toBeTypeOf('function'); open = action!; }
  });
  const platform: Platform = { removeInterstitials: f.model, initialize: async () => {}, start: async () => {},
    load: async () => ({ version: 1, analyticsConsent: false }), save: async () => {}, flush: async () => {},
    rewardedHint: async () => 'unavailable', onPause: () => () => {}, setAnalyticsConsent: () => {}, track: () => {} };
  const shell: Shell = { paused, board(active, _back, _restart, pause) { session = active; menu = pause; },
    loading() {}, error() {}, consent() {}, menu() {}, leaderboard() {},
    removeInterstitials(next, leave, action) { view = next; back = leave; act = action!; } };
  const boot = new Boot(platform, shell); await boot.run();
  menu('pause'); expect(paused.mock.lastCall?.[5]).toBeUndefined();
  menu('menu'); open(); await vi.waitFor(() => expect(view.state).toBe('available'));
  const check = deferred<unknown>();
  f.payments.getPurchasesAsync.mockReturnValueOnce(check.promise);
  const old = session;
  act(); back(); open(); check.resolve([]);
  await vi.waitFor(() => expect(view.state).toBe('available'));
  expect(f.payments.purchaseAsync).not.toHaveBeenCalled(); expect(session).toBe(old);
  boot.destroy();
});

it('keeps the interstitial hold uninterrupted during the pre-checkout list query', async () => {
  const f = fixture(), changes: boolean[] = [];
  const checkout = deferred<unknown>();
  const model = new FacebookRemoveInterstitials(() => f.payments, () => true, () => changes.push(model.allowsInterstitial));
  f.payments.purchaseAsync.mockImplementationOnce(async () => { await checkout.promise; return purchase; });
  await model.refresh();
  const buying = model.buy(() => true);
  await vi.waitFor(() => expect(f.payments.purchaseAsync).toHaveBeenCalledOnce());
  expect(changes).toEqual([true, false]);
  checkout.resolve(undefined);
  await buying;
  expect(model.view.state).toBe('pending');
  expect(changes).toEqual([true, false]);
});
