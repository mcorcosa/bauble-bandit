import { afterEach, expect, it, vi } from 'vitest';
import { FullscreenAds } from '../src/application/FullscreenAds';
import { FacebookPlatform, type FacebookSDK, type RewardedVideo } from '../src/platform/FacebookPlatform';
import type { AdOutcome, FullscreenAdService } from '../src/platform/FullscreenAds';
import { PlaySession } from '../src/application/PlaySession';
import { createGame } from '../src/domain';

afterEach(() => vi.useRealTimers());
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (reason: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
async function drain() { for (let n = 0; n < 20; n++) await Promise.resolve(); }
function fixture() {
  const ad: RewardedVideo = { loadAsync: vi.fn(async () => {}), showAsync: vi.fn(async () => {}) };
  const sdk = { initializeAsync: async () => {}, startGameAsync: async () => {}, onPause: () => {}, setLoadingProgress: () => {},
    payments: { onReady: (ready: () => void) => ready(), getPurchasesAsync: async () => [] },
    getRewardedVideoAsync: vi.fn(async () => ad), getInterstitialAdAsync: vi.fn(async () => ad) } as unknown as FacebookSDK;
  return { ad, sdk, platform: new FacebookPlatform(() => sdk, undefined, 'hint', undefined, 'ordinary', 'continue') };
}

it.each(['get', 'load'] as const)('bounds rewarded %s and discards late preparation through backoff/retry', async stage => {
  vi.useFakeTimers(); const f = fixture(), wait = deferred<any>();
  if (stage === 'get') vi.mocked(f.sdk.getRewardedVideoAsync!).mockImplementationOnce(() => wait.promise);
  else vi.mocked(f.ad.loadAsync).mockImplementationOnce(() => wait.promise);
  const pending = f.platform.rewardedHint(); await drain();
  await vi.advanceTimersByTimeAsync(5000); expect(await pending).toBe('unavailable');
  expect(await f.platform.rewardedHint()).toBe('unavailable');
  const fresh = { loadAsync: vi.fn(async () => {}), showAsync: vi.fn(async () => {}) };
  vi.mocked(f.sdk.getRewardedVideoAsync!).mockResolvedValue(fresh);
  await vi.advanceTimersByTimeAsync(30000);
  expect(await f.platform.rewardedHint()).toBe('completed');
  wait.resolve(stage === 'get' ? f.ad : undefined); await drain();
  expect(f.ad.showAsync).not.toHaveBeenCalled(); expect(fresh.showAsync).toHaveBeenCalledOnce();
  if (stage === 'get') expect(f.ad.loadAsync).not.toHaveBeenCalled();
});

it.each(['rewarded', 'interstitial'] as const)('requires foreground explicit return for a stalled %s and quarantines the original show', async format => {
  vi.useFakeTimers(); vi.setSystemTime(1000); const f = fixture(), show = deferred<void>();
  vi.mocked(f.ad.showAsync).mockReturnValueOnce(show.promise);
  await f.platform.start(); await f.platform.removeInterstitials.refresh(); await drain();
  const service: FullscreenAdService = { ...f.platform.fullscreenAds, history: {
    load: async () => ({ version: 1, visitId: 'test', firstVisit: false, exposed: false, creditMs: 0, lastSeen: 1000 }),
    save: async () => {}, readCache: () => undefined, writeCache: () => {},
  } };
  let returning: (() => void) | undefined; const busy = vi.fn();
  const ads = new FullscreenAds(service, busy, () => 0, () => 1000, callback => { returning = callback; });
  ads.initialize(); await drain(); expect(ads.eligible).toBe(true);
  const pending = format === 'rewarded' ? ads.rewarded(() => true, async () => 'failed') : ads.interstitial(3, () => true);
  await drain(); await vi.advanceTimersByTimeAsync(45000);
  expect(returning).toBeTypeOf('function'); expect(ads.busy).toBe(true);
  ads.background(true); returning!(); await drain(); expect(ads.busy).toBe(true);
  ads.background(false); expect(ads.busy).toBe(true); returning!();
  expect(await pending).toBe(format === 'rewarded' ? 'failed' : false);
  expect(ads.busy).toBe(false); expect(busy.mock.calls.map(c => c[0])).toEqual([true, false]);
  expect(await f.platform.rewardedContinue()).toBe('failed'); expect(f.ad.showAsync).toHaveBeenCalledOnce();
  show.resolve(); await drain(); // Settlement releases the SDK lock, never the abandoned grant.
  expect(await f.platform.rewardedContinue()).toBe('completed'); expect(f.ad.showAsync).toHaveBeenCalledTimes(2);
});

it.each(['resolve', 'reject'] as const)('grants nothing if the expired SDK show later %s before player return', async settlement => {
  vi.useFakeTimers(); const outcome = deferred<AdOutcome>(); let returning: (() => void) | undefined;
  const service = { rewarded: (_current: unknown, attempting: () => void) => { attempting(); return outcome.promise; } } as unknown as FullscreenAdService;
  const ads = new FullscreenAds(service, () => {}, undefined, undefined, callback => { returning = callback; });
  const pending = ads.rewarded(() => true, async () => 'failed');
  await vi.advanceTimersByTimeAsync(45000);
  ads.background(true);
  if (settlement === 'resolve') outcome.resolve({ status: 'completed', attempted: true }); else outcome.reject(Error('late'));
  await drain(); returning!(); expect(ads.busy).toBe(true);
  ads.background(false); expect(ads.busy).toBe(true);
  returning!(); expect(await pending).toBe('failed');
});

it('teardown/manual interruption releases application wait and fences a late SDK reward', async () => {
  vi.useFakeTimers(); const outcome = deferred<AdOutcome>(), recovery = vi.fn();
  const service = { rewarded: (_current: unknown, attempting: () => void) => { attempting(); return outcome.promise; } } as unknown as FullscreenAdService;
  const ads = new FullscreenAds(service, () => {}, undefined, undefined, recovery);
  const pending = ads.rewarded(() => true, async () => 'failed'); ads.interrupt();
  expect(await pending).toBe('failed'); outcome.resolve({ status: 'completed', attempted: true });
  await vi.advanceTimersByTimeAsync(45000); expect(recovery.mock.calls).toEqual([[]]); expect(ads.busy).toBe(false);
});

it('restarts the exposure gap at late SDK settlement without changing the recovered UI', async () => {
  vi.useFakeTimers(); let mono = 0; const outcome = deferred<AdOutcome>(); let returning: (() => void) | undefined;
  const recovery = vi.fn((callback?: () => void) => { returning = callback; });
  const service = { rewarded: (_current: unknown, attempting: () => void) => { attempting(); return outcome.promise; }, history: {
    load: async () => ({ version: 1, visitId: 'test', firstVisit: false, exposed: false, creditMs: 0, lastSeen: 1000 }),
    save: async () => {}, readCache: () => undefined, writeCache: () => {},
  } } as unknown as FullscreenAdService;
  const ads = new FullscreenAds(service, () => {}, () => mono, () => 1000, recovery); ads.initialize(); await drain();
  const pending = ads.rewarded(() => true, async () => 'failed'); await vi.advanceTimersByTimeAsync(45000);
  returning!(); expect(await pending).toBe('failed');
  ads.gameplay(true); mono += 180000; ads.gameplay(true); expect(ads.eligible).toBe(true);
  const updates = recovery.mock.calls.length;
  outcome.resolve({ status: 'completed', attempted: true }); await drain();
  expect(ads.eligible).toBe(false); expect(recovery).toHaveBeenCalledTimes(updates);
  ads.gameplay(true); mono += 179999; ads.gameplay(true); expect(ads.eligible).toBe(false);
  mono++; ads.gameplay(true); expect(ads.eligible).toBe(true);
});

it.each(['Hint', 'Continue'] as const)('recovers a stalled %s on the same run without granting a late reward', async action => {
  vi.useFakeTimers(); const outcome = deferred<AdOutcome>(); let returning: (() => void) | undefined;
  const service = { rewarded: (_current: unknown, attempting: () => void) => { attempting(); return outcome.promise; } } as unknown as FullscreenAdService;
  let session!: PlaySession;
  const ads = new FullscreenAds(service, busy => session.setFullscreenPending(busy), undefined, undefined, callback => { returning = callback; });
  const base = createGame(72), reward = () => ads.rewarded(() => session.adCurrent, async () => 'failed');
  session = new PlaySession({ ...base, gameOver: action === 'Continue', director: { ...base.director, level: 3 } }, reward, { freeHintWhenUnavailable: false, endGame: { rewardedContinue: reward } });
  session.update(5000); const state = session.state, run = session.runId;
  const pending = action === 'Hint' ? session.requestHint() : session.requestContinue();
  await vi.advanceTimersByTimeAsync(45000); expect(session.fullscreenPending).toBe(true);
  session.update(99999); expect(session.state).toBe(state); returning!(); await pending;
  expect(session.fullscreenPending).toBe(false); expect(session.state).toBe(state); expect(session.runId).toBe(run);
  outcome.resolve({ status: 'completed', attempted: true }); await drain();
  expect(session.state).toBe(state); expect(session.frame.hint).toBeUndefined();
  if (action === 'Continue') expect(session.continueAvailable).toBe(true);
  session.destroy();
});

it('retains already earned re-entry help through an abandoned later ad', async () => {
  vi.useFakeTimers(); const outcome = deferred<AdOutcome>(); let returning: (() => void) | undefined;
  const session = new PlaySession(createGame(72)); session.grantReentryHelp();
  const state = session.state;
  const service = { rewarded: (_current: unknown, attempting: () => void) => { attempting(); return outcome.promise; } } as unknown as FullscreenAdService;
  const ads = new FullscreenAds(service, busy => session.setFullscreenPending(busy), undefined, undefined, callback => { returning = callback; });
  const pending = ads.rewarded(() => session.adCurrent, async () => 'failed');
  await vi.advanceTimersByTimeAsync(45000); returning!(); expect(await pending).toBe('failed');
  expect(session.state).toBe(state); expect(session.reentryMovesRemaining).toBe(5);
  outcome.resolve({ status: 'completed', attempted: true }); await drain();
  expect(session.reentryMovesRemaining).toBe(5); session.destroy();
});
