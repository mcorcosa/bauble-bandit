import './pixi-filter-context';
import { expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { hintWait, LEVEL_HINT_WAIT_MS } from '../src/application/IdleHintPlayback';
import { createGame } from '../src/domain';
import { FacebookPlatform, type FacebookSDK, type RewardedVideo } from '../src/platform/FacebookPlatform';
import type { RewardedHintResult } from '../src/platform/Platform';
import { LocalPlatform } from '../src/platform/LocalPlatform';

function game(level: number) { const state = createGame(1); return { ...state, director: { ...state.director, level } }; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
function ads(placement = 'test-placement') {
  const ad: RewardedVideo = { loadAsync: vi.fn(async () => {}), showAsync: vi.fn(async () => {}) };
  const api = { initializeAsync: async () => {}, startGameAsync: vi.fn(async () => {}), setLoadingProgress: vi.fn(), onPause: vi.fn(),
    getSupportedAPIs: () => ['getRewardedVideoAsync'], getRewardedVideoAsync: vi.fn(async () => ad) } as unknown as FacebookSDK;
  return { ad, api, platform: new FacebookPlatform(() => api, undefined, placement) };
}

it.each(LEVEL_HINT_WAIT_MS.map((wait, index) => [index + 1, wait]))('uses the level %i free idle delay %i and preserves authority', (level, wait) => {
  const state = game(level), session = new PlaySession({ ...state, director: { ...state.director, acceptedMoves: 1 } });
  session.update(wait - 1); expect(session.frame.hint).toBeUndefined();
  session.update(1); expect(session.frame.hint).toBeDefined(); const selected = { ...session.frame.hint! };
  session.update(2000); session.update(Math.max(6000, wait) - 1); expect(session.frame.hint).toBeUndefined();
  session.update(1); expect(session.frame.hint).toEqual(selected);
  expect(session.state.board).toBe(state.board);
});
it('limits the 750ms onboarding exception to an explicitly eligible level-one session before acceptance', () => {
  expect(hintWait(1, 0, true)).toBe(750); expect(hintWait(1, 0)).toBe(5000); expect(hintWait(1, 1, true)).toBe(5000); expect(hintWait(2, 0, true)).toBe(7000); expect(hintWait(1, 1)).toBe(5000); expect(hintWait(2, 0)).toBe(7000);
});
it.each([1, 2])('gives level %i manual help instantly without requesting an ad', async level => {
  const reward = vi.fn(async () => 'unavailable' as const), session = new PlaySession(game(level), reward), state = session.state;
  await session.requestHint(); expect(session.frame.hint).toBeDefined(); expect(reward).not.toHaveBeenCalled(); expect(session.state).toBe(state);
});
it.each(['cancelled', 'failed'] as const)('gives no level 3 manual hint after %s', async result => {
  const session = new PlaySession(game(3), async () => result), state = session.state;
  await session.requestHint(); expect(session.frame.hint).toBeUndefined(); expect(session.hintMessage).toBe(result === 'cancelled' ? 'Cancelled' : 'Ad interrupted.\nTry again.');
  expect(session.state).toBe(state); session.update(9999); expect(session.frame.hint).toBeUndefined(); session.update(1); expect(session.frame.hint).toBeDefined();
});
it('attempts the ad before granting immediate free fallback for unavailable inventory and keeps the same clue', async () => {
  const d = deferred<RewardedHintResult>(), reward = vi.fn(() => d.promise), session = new PlaySession(game(3), reward), state = session.state;
  const request = session.requestHint(); await session.requestHint();
  expect(reward).toHaveBeenCalledOnce(); expect(session.frame.hint).toBeUndefined(); expect(session.hintPending).toBe(true);
  d.resolve('unavailable'); await request; const selected = { ...session.frame.hint! };
  expect(session.frame.hint).toBeDefined(); expect(session.hintMessage).toBe('No ad available.\nHere’s a hint!'); expect(session.state).toBe(state);
  session.interact(); session.update(10000); expect(session.frame.hint).toEqual(selected);
});
it('freezes the session during reward, guards duplicate taps and grants only after completion', async () => {
  const d = deferred<RewardedHintResult>(), reward = vi.fn(() => d.promise), session = new PlaySession(game(3), reward), state = session.state;
  const request = session.requestHint(); await session.requestHint();
  expect(reward).toHaveBeenCalledOnce(); expect(session.hintMessage).toBe('Watch ad…'); expect(session.locked).toBe(true);
  session.update(60000); expect(session.frame.hint).toBeUndefined(); expect(session.begin(1, .5, .5)).toBe(false);
  expect(session.state).toBe(state); d.resolve('completed'); await request;
  expect(session.hintPending).toBe(false); expect(session.frame.hint).toBeDefined(); expect(session.state).toBe(state);
  const hint = { ...session.frame.hint! }; session.interact(); session.update(10000); expect(session.frame.hint).toEqual(hint);
});
it.each([['pause', 'completed'], ['destroy', 'completed'], ['pause', 'unavailable'], ['destroy', 'unavailable']] as const)('does not apply a late %s/%s grant', async (action, result) => {
  const d = deferred<RewardedHintResult>(), session = new PlaySession(game(3), () => d.promise);
  const request = session.requestHint(); session[action](); d.resolve(result); await request; expect(session.frame.hint).toBeUndefined();
});
it('does not turn ambiguous thrown reward errors into free inventory fallback', async () => {
  const session = new PlaySession(game(3), async () => { throw new Error('offline'); });
  await session.requestHint(); expect(session.hintMessage).toBe('Ad interrupted.\nTry again.'); expect(session.frame.hint).toBeUndefined();
});
it('preloads after start without blocking it, loads before showing and replenishes a consumed video', async () => {
  const f = ads(), load = deferred<void>(); vi.mocked(f.ad.loadAsync).mockReturnValueOnce(load.promise);
  await f.platform.initialize(); await f.platform.start(); expect(f.ad.loadAsync).toHaveBeenCalledOnce();
  const request = f.platform.rewardedHint(); expect(f.ad.showAsync).not.toHaveBeenCalled();
  await expect(f.platform.rewardedHint()).resolves.toBe('failed'); load.resolve();
  await expect(request).resolves.toBe('completed'); expect(f.ad.showAsync).toHaveBeenCalledOnce();
  expect(f.api.getRewardedVideoAsync).toHaveBeenCalledTimes(2);
});
it.each(['USER_INPUT', 'ADS_USER_CANCELLED', 'ADS_NO_FILL', 'ADS_NOT_LOADED', 'NETWORK_FAILURE', 'UNKNOWN'])('safely classifies show failure %s', async code => {
  const f = ads(); vi.mocked(f.ad.showAsync).mockRejectedValueOnce({ code });
  await f.platform.initialize(); await f.platform.start();
  await expect(f.platform.rewardedHint()).resolves.toBe(code === 'USER_INPUT' || code === 'ADS_USER_CANCELLED' ? 'cancelled' : code === 'ADS_NO_FILL' || code === 'ADS_NOT_LOADED' ? 'unavailable' : 'failed');
});
it('reports unsupported, unconfigured and pre-show load failure as unavailable inventory', async () => {
  const f = ads(''); await f.platform.initialize(); await f.platform.start(); await expect(f.platform.rewardedHint()).resolves.toBe('unavailable'); expect(f.api.getRewardedVideoAsync).not.toHaveBeenCalled();
  const unsupported = ads(); unsupported.api.getSupportedAPIs = () => ['player.getDataAsync'];
  await unsupported.platform.initialize(); await unsupported.platform.start(); await expect(unsupported.platform.rewardedHint()).resolves.toBe('unavailable'); expect(unsupported.api.getRewardedVideoAsync).not.toHaveBeenCalled();
  const failed = ads(); vi.mocked(failed.ad.loadAsync).mockRejectedValue(new Error('offline'));
  await failed.platform.initialize(); await failed.platform.start(); await expect(failed.platform.rewardedHint()).resolves.toBe('unavailable'); expect(failed.ad.showAsync).not.toHaveBeenCalled();
});
it.each(['missing', 'unsupported', 'no-fill', 'load-failure', 'abandoned', 'show-error'] as const)('integrates %s platform outcome with the correct session grant', async kind => {
  const f = ads(kind === 'missing' ? '' : 'test-placement');
  if (kind === 'unsupported') f.api.getSupportedAPIs = () => ['player.getDataAsync'];
  if (kind === 'no-fill') vi.mocked(f.ad.showAsync).mockRejectedValueOnce({ code: 'ADS_NO_FILL' });
  if (kind === 'load-failure') vi.mocked(f.ad.loadAsync).mockRejectedValue(new Error('offline'));
  if (kind === 'abandoned') vi.mocked(f.ad.showAsync).mockRejectedValueOnce({ code: 'USER_INPUT' });
  if (kind === 'show-error') vi.mocked(f.ad.showAsync).mockRejectedValueOnce(new Error('interrupted'));
  await f.platform.initialize(); await f.platform.start();
  const session = new PlaySession(game(3), () => f.platform.rewardedHint()); await session.requestHint();
  expect(!!session.frame.hint).toBe(!['abandoned', 'show-error'].includes(kind));
});
it('explicitly simulates completion only on the local adapter', async () => {
  await expect(new LocalPlatform({} as Storage, {} as Document).rewardedHint()).resolves.toBe('completed');
});
