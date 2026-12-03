import { Boot, type Shell } from '../src/application/Boot';
import type { Platform } from '../src/platform/Platform';
import { describe, expect, it, vi } from 'vitest';
import { AdVisit, VISIT_IDLE_MS } from '../src/application/AdVisit';
import { FullscreenAds } from '../src/application/FullscreenAds';
import { PlaySession } from '../src/application/PlaySession';
import { attemptShift, createGame, legalMoves, type Shift } from '../src/domain';
import { FacebookPlatform, type FacebookSDK } from '../src/platform/FacebookPlatform';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import type { AdHistoryStore, AdOutcome, FullscreenAdService } from '../src/platform/FullscreenAds';
const noPurchases = { onReady: (ready: () => void) => ready(), getPurchasesAsync: async () => [] };
function history(firstVisit = false, exposed = false, creditMs = 0) { return { version: 1, visitId: 'fixture-visit', firstVisit, exposed, creditMs, lastSeen: 1000 }; }
function store(initial: unknown = history()) {
  let remote = initial, cache: unknown;
  const service: AdHistoryStore = { load: vi.fn(async () => remote), save: vi.fn(async value => { remote = structuredClone(value); }), readCache: () => cache, writeCache: value => { cache = structuredClone(value); } };
  return { service, remote: () => remote, cache: () => cache };
}
async function ready(ads: FullscreenAds) { ads.initialize(); await vi.waitFor(() => expect(ads.eligible).toBe(true)); }
function adService(initial: unknown = history()) {
  const data = store(initial);
  const service: FullscreenAdService = { history: data.service,
    interstitial: vi.fn(async (_current, attempting) => { attempting?.(); return { status: 'shown' as const, attempted: true }; }),
    rewarded: vi.fn(async (_current, attempting) => { attempting?.(); return { status: 'completed' as const, attempted: true }; }) };
  return { service, data };
}
function perform(session: PlaySession, shift: Shift) {
  const x = shift.axis === 'row' ? .5 : shift.index + .5, y = shift.axis === 'row' ? shift.index + .5 : .5;
  session.begin(1, x, y); session.move(1, x + (shift.axis === 'row' ? shift.offset : 0), y + (shift.axis === 'column' ? shift.offset : 0)); session.end(1);
}
describe('ad visit persistence', () => {
  it('protects the entire first visit through restarts/reloads, returning only after 30m idle', async () => {
    const data = store(null); let now = 1000;
    const first = new AdVisit(data.service, () => now, () => 'first'); await first.initialize();
    expect(first.eligible).toBe(false);
    first.credit(999999); first.checkpoint(); await Promise.resolve();
    now += 100;
    const reload = new AdVisit(data.service, () => now); await reload.initialize(); expect(reload.eligible).toBe(false);
    now += VISIT_IDLE_MS;
    const returning = new AdVisit(data.service, () => now); await returning.initialize(); expect(returning.eligible).toBe(true);
  });
  it('keeps exposure gap across reload, using same-visit local liveness without frequent cloud writes', async () => {
    const data = store(history(false, true)); let now = 1000;
    const visit = new AdVisit(data.service, () => now); await visit.initialize();
    now += 16000; visit.credit(90000);
    expect(data.service.save).toHaveBeenCalledTimes(1);
    const reload = new AdVisit(data.service, () => now); await reload.initialize();
    expect(reload.eligible).toBe(false); reload.credit(89999); expect(reload.eligible).toBe(false);
    reload.credit(1); expect(reload.eligible).toBe(true);
  });
  it.each([{ version: 2 }, { version: 1 }, 'bad'])('preserves unknown remote history %j and disables ads', async unknown => {
    const data = store(unknown); const visit = new AdVisit(data.service, () => 1000);
    await visit.initialize(); expect(visit.eligible).toBe(false); visit.credit(999999); visit.checkpoint();
    expect(data.service.save).not.toHaveBeenCalled(); expect(data.remote()).toEqual(unknown);
  });
  it('fails closed for cache read/write errors and cloud errors without throwing', async () => {
    for (const failure of ['load', 'cache', 'save'] as const) {
      const data = store();
      if (failure === 'load') data.service.load = async () => { throw Error(); };
      if (failure === 'cache') data.service.readCache = () => { throw Error(); };
      if (failure === 'save') data.service.save = async () => { throw Error(); };
      const visit = new AdVisit(data.service, () => 1000); await visit.initialize(); expect(visit.eligible).toBe(false);
    }
  });
});
describe('shared foreground exposure pacing', () => {
  it('first opportunity requires L3, counts only gameplay after return, and permits more than two ads', async () => {
    const f = adService(); let mono = 0;
    const ads = new FullscreenAds(f.service, () => {}, () => mono, () => 1000); await ready(ads);
    expect(await ads.interstitial(2, () => true)).toBe(false);
    for (let n = 0; n < 3; n++) {
      expect(await ads.interstitial(3 + n, () => true)).toBe(true);
      expect(ads.eligible).toBe(false);
      mono += 999999; ads.gameplay(false); // Results/pause/ad wall time earns nothing.
      ads.gameplay(true); mono += 179999; ads.gameplay(true); expect(ads.eligible).toBe(false);
      mono++; ads.gameplay(true); expect(ads.eligible).toBe(true);
    }
    expect(f.service.interstitial).toHaveBeenCalledTimes(3);
  });
  it('rewarded ads reset the same gap and background time does not count', async () => {
    const f = adService(); let mono = 0;
    const ads = new FullscreenAds(f.service, () => {}, () => mono, () => 1000); await ready(ads);
    expect(await ads.rewarded(() => true, async () => 'failed')).toBe('completed');
    ads.gameplay(true); mono += 90000; ads.gameplay(true); ads.background(true);
    mono += 999999; ads.gameplay(true); ads.background(false); ads.gameplay(true);
    expect(ads.eligible).toBe(false); mono += 90000; ads.gameplay(true); expect(ads.eligible).toBe(true);
  });
  it('serializes surfaces, rejects late interrupted success, and cools down ambiguous exposure', async () => {
    const f = adService(); let finish!: (value: AdOutcome) => void;
    f.service.interstitial = vi.fn((_current, attempting) => { attempting?.(); return new Promise<AdOutcome>(resolve => { finish = resolve; }); });
    const ads = new FullscreenAds(f.service, () => {}, () => 0, () => 1000); await ready(ads);
    const pending = ads.interstitial(3, () => true); expect(ads.busy).toBe(true);
    expect(await ads.rewarded(() => true, async () => 'completed')).toBe('failed');
    expect(f.service.rewarded).not.toHaveBeenCalled(); ads.interrupt(); finish({ status: 'shown', attempted: true });
    expect(await pending).toBe(false); expect(ads.eligible).toBe(false); expect(ads.busy).toBe(false);
  });
  it.each(['unavailable', 'failed', 'cancelled'] as const)('grants nothing for %s', async status => {
    const f = adService(); f.service.interstitial = async () => ({ status, attempted: false });
    const ads = new FullscreenAds(f.service, () => {}, () => 0, () => 1000); await ready(ads);
    expect(await ads.interstitial(3, () => true)).toBe(false);
  });
});
describe('session re-entry benefit', () => {
  it('fires opportunity once only after full settled achievement, not authoritative promotion/onset', () => {
    const done = vi.fn(), session = new PlaySession(undefined, undefined, { levelComplete: done });
    session.progression.event(session.state.board, { type: 'director', directorAfter: { ...session.state.director, level: 3 } } as import('../src/domain').ResolutionEvent);
    expect(done).not.toHaveBeenCalled(); session.update(1); expect(done).not.toHaveBeenCalled();
    session.update(1798); expect(done).not.toHaveBeenCalled(); session.update(1); expect(done).toHaveBeenCalledOnce();
    session.update(9999); expect(done).toHaveBeenCalledOnce();
  });
  it('five accepted moves suppress new locks and provide free manual hints without changing score/refill', async () => {
    const base = createGame(72), state = { ...base, director: { ...base.director, level: 3, difficultyStage: 2, activeColors: 7 as const, lockCap: 3, pressure: 7, lockTarget: 7 } };
    const reward = vi.fn(async () => 'completed' as const), session = new PlaySession(state, reward, { freeHintWhenUnavailable: false });
    session.grantReentryHelp(); expect(session.state.director.graceMovesRemaining).toBe(2);
    for (let i = 5; i > 0; i--) {
      expect(session.reentryMovesRemaining).toBe(i); await session.requestHint(); expect(session.frame.hint).toBeDefined(); session.cancel();
      const expected = session.state;
      const shift = legalMoves(expected.board)[0]; expect(shift).toBeDefined();
      const reference = attemptShift({ ...expected, director: { ...expected.director,
        graceMovesRemaining: Math.max(1, expected.director.graceMovesRemaining) } }, shift);
      perform(session, shift);
      expect(session.state.board).toEqual(reference.state.board); expect(session.state.score).toBe(reference.state.score);
      expect(session.state.rng).toBe(reference.state.rng); expect(session.state.director.pressure).toBe(reference.state.director.pressure);
      expect(session.state.director.acceptedMoves).toBe(6 - i);
      expect(Object.values(session.state.board.pieces).filter(p => p.locked)).toHaveLength(0);
      session.update(100000); expect(session.reentryMovesRemaining).toBe(i - 1);
    }
    expect(reward).not.toHaveBeenCalled(); expect(session.state.score).toBeGreaterThan(0);
    await session.requestHint(); expect(reward).toHaveBeenCalledOnce();
  });
  it('merges grace, preserves locks and consumes no benefit on rejected moves/hints', async () => {
    const base = createGame(1), id = base.board.cells[0]!;
    const session = new PlaySession({ ...base, board: { ...base.board, pieces: { ...base.board.pieces, [id]: { ...base.board.pieces[id], locked: true } } }, director: { ...base.director, graceMovesRemaining: 2 } });
    session.grantReentryHelp(); expect(session.state.director.graceMovesRemaining).toBe(2);
    await session.requestHint(); perform(session, { axis: 'row', index: 0, offset: 1 });
    expect(session.reentryMovesRemaining).toBe(5); expect(session.state.board.pieces[id].locked).toBe(true);
  });
  it('Facebook unavailable hints grant nothing; ordinary free hints and explicit local fallback remain', async () => {
    const base = createGame(1), state = { ...base, director: { ...base.director, level: 3 } };
    const fb = new PlaySession(state, async () => 'unavailable', { freeHintWhenUnavailable: false });
    await fb.requestHint(); expect(fb.frame.hint).toBeUndefined(); expect(fb.hintMessage).toContain('No ad available');
    fb.grantReentryHelp(); await fb.requestHint(); expect(fb.frame.hint).toBeDefined();
    const local = new PlaySession(state, async () => 'unavailable', { freeHintWhenUnavailable: true });
    await local.requestHint(); expect(local.frame.hint).toBeDefined();
  });
});
describe('Facebook ordinary interstitial SDK boundary', () => {
  async function fixture() {
    const ad = { loadAsync: vi.fn(async () => {}), showAsync: vi.fn(async () => {}) };
    const api = { payments: noPurchases, getInterstitialAdAsync: vi.fn(async () => ad), getRewardedVideoAsync: vi.fn(async () => ad), initializeAsync: async () => {}, startGameAsync: async () => {}, setLoadingProgress: () => {}, onPause: () => {}, getSupportedAPIs: () => ['getInterstitialAdAsync', 'getRewardedVideoAsync'] } as unknown as FacebookSDK;
    const platform = new FacebookPlatform(() => api, undefined, 'hint-fixture', undefined, 'interstitial-fixture');
    await platform.initialize(); await platform.start(); await platform.removeInterstitials.refresh();
    await vi.waitFor(() => expect(ad.loadAsync).toHaveBeenCalled());
    return { ad, api, platform };
  }
  it('uses distinct ordinary placement and reports shown, never rewarded completion', async () => {
    const f = await fixture(); await f.platform.initialize(); const attempt = vi.fn();
    expect(await f.platform.fullscreenAds.interstitial(() => true, attempt)).toEqual({ status: 'shown', attempted: true });
    expect(f.api.getInterstitialAdAsync).toHaveBeenCalledWith('interstitial-fixture'); expect(attempt).toHaveBeenCalledOnce();

  });
  it('does not show a late prepared ad; missing placement is unavailable; standalone does not simulate', async () => {
    const f = await fixture(); expect(await f.platform.interstitial(() => false)).toEqual({ status: 'failed', attempted: false }); expect(f.ad.showAsync).not.toHaveBeenCalled();
    expect(await new FacebookPlatform(() => f.api).interstitial()).toEqual({ status: 'unavailable', attempted: false });
    expect(await new LocalPlatform({} as Storage).interstitial()).toEqual({ status: 'unavailable', attempted: false });
  });
  it('rejects overlapping rewarded surfaces and keeps ambiguous failures distinct from preparation failure', async () => {
    const f = await fixture(); let finish!: () => void;
    f.ad.showAsync.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = f.platform.interstitial(); await vi.waitFor(() => expect(f.ad.showAsync).toHaveBeenCalledOnce());
    expect(await f.platform.rewardedHint()).toBe('failed'); finish(); await pending;
    const failed = await fixture(); failed.ad.showAsync.mockRejectedValueOnce({ code: 'NETWORK' });
    expect(await failed.platform.interstitial()).toEqual({ status: 'failed', attempted: true });
    f.ad.loadAsync.mockRejectedValue({ code: 'ADS_NO_FILL' });
    const unavailable = new FacebookPlatform(() => f.api, undefined, '', undefined, 'separate-placement');
    await unavailable.start(); await unavailable.removeInterstitials.refresh(); await Promise.resolve();
    expect(await unavailable.interstitial()).toEqual({ status: 'unavailable', attempted: false });
  });
});

it('resets an old visit gap after inactivity but preserves it on immediate reload', async () => {
  const data = store(history(false, true, 1000));
  const reload = new AdVisit(data.service, () => 2000); await reload.initialize(); expect(reload.eligible).toBe(false);
  const later = new AdVisit(data.service, () => 2000 + VISIT_IDLE_MS); await later.initialize(); expect(later.eligible).toBe(true);
});
it.each(['shown', 'completed'] as const)('preserves SDK %s across normal ad backgrounding and a result while hidden', async status => {
  const f = adService(); let finish!: (value: AdOutcome) => void;
  const operation: FullscreenAdService['interstitial'] = (_current, attempting) => { attempting?.(); return new Promise(resolve => { finish = resolve; }); };
  f.service.interstitial = operation; f.service.rewarded = operation;
  const ads = new FullscreenAds(f.service, () => {}, () => 0, () => 1000); await ready(ads);
  const request = status === 'shown' ? ads.interstitial(3, () => true) : ads.rewarded(() => true, async () => 'failed');
  ads.background(true); ads.background(false); ads.background(true);
  finish({ status, attempted: true });
  expect(await request).toBe(status === 'shown' ? true : 'completed');
  expect(ads.eligible).toBe(false); ads.background(false); expect(ads.eligible).toBe(false);
});
it('does not start an ad prepared after backgrounding, or grant one to a replaced session', async () => {
  const f = adService(); let finish!: () => void, shown = false;
  f.service.interstitial = async (current, attempting) => { await new Promise<void>(resolve => { finish = resolve; });
    if (!current()) return { status: 'failed', attempted: false }; attempting?.(); shown = true; return { status: 'shown', attempted: true }; };
  const ads = new FullscreenAds(f.service, () => {}, () => 0, () => 1000); await ready(ads);
  let live = true;
  const request = ads.interstitial(3, () => live); ads.background(true); finish(); expect(await request).toBe(false); expect(shown).toBe(false);
  ads.background(false); const second = ads.interstitial(3, () => live); live = false; finish(); expect(await second).toBe(false); expect(shown).toBe(false);
});
it('optional never-settling ad-history writes do not block preferences', async () => {
  const setData = vi.fn(async (_data: Record<string, unknown>) => {});
  setData.mockImplementationOnce(() => new Promise<void>(() => {}));
  const api = { player: { setDataAsync: setData, flushDataAsync: vi.fn(async () => {}) } } as unknown as FacebookSDK;
  const platform = new FacebookPlatform(() => api);
  vi.useFakeTimers();
  try {
    const optional = platform.fullscreenAds.history.save(history()).catch(() => {}); await Promise.resolve();
    await platform.save({ version: 1, analyticsConsent: false });
    expect(setData).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5001); await optional;
  } finally { vi.useRealTimers(); }
});

async function bootFixture(firstVisit = false) {
  const f = adService({ ...history(firstVisit), lastSeen: Date.now() });
  let active!: PlaySession, restart!: () => void, pause!: () => void;
  let reset!: () => void, resume!: () => void;
  const shell: Shell = { loading: () => {}, error: () => {}, consent: () => {}, menu: () => {},
    board(session, _back, next, suspend) { active = session; restart = next; pause = suspend; },
    paused(back, next) { resume = back; reset = next!; }, fullscreenAd: vi.fn() };
  const platform: Platform = { fullscreenAds: f.service, freeHintWhenUnavailable: false,
    initialize: async () => {}, start: async () => {}, load: async () => ({ version: 1, analyticsConsent: false }),
    save: async () => {}, flush: async () => {}, rewardedHint: async () => 'unavailable', onPause: () => () => {}, setAnalyticsConsent: () => {}, track: () => {} };
  const boot = new Boot(platform, shell); await boot.run(); await vi.waitFor(() => expect(f.data.service.save).toHaveBeenCalled());
  return { ...f, boot, shell, active: () => active, restart: () => restart(), pause: () => pause(), reset: () => reset(), resume: () => resume() };
}
it('shows after full celebration without a reward and keeps the gap across restart and first-visit protection', async () => {
  for (const first of [false, true]) {
    const f = await bootFixture(first), session = f.active();
    Object.assign(session.state.director, { level: 3 });
    session.progression.event(session.state.board, { type: 'director', directorAfter: session.state.director } as import('../src/domain').ResolutionEvent);
    session.update(1799); expect(f.service.interstitial).not.toHaveBeenCalled();
    session.update(1);
    await vi.waitFor(() => expect(session.fullscreenPending).toBe(false));
    expect(f.service.interstitial).toHaveBeenCalledTimes(first ? 0 : 1);
    expect(session.reentryMovesRemaining).toBe(0);
    session.update(999999); expect(f.service.interstitial).toHaveBeenCalledTimes(first ? 0 : 1);
    f.restart(); expect(f.active()).not.toBe(session); expect(f.service.interstitial).toHaveBeenCalledTimes(first ? 0 : 1);
    f.boot.destroy();
  }
});
it('explicit inter-game restart shows once without a reward; pause invalidates a late restart', async () => {
  for (const interrupted of [false, true]) {
    const f = await bootFixture(), old = f.active(); Object.assign(old.state.director, { level: 3 });
    let finish!: (value: AdOutcome) => void;
    f.service.interstitial = vi.fn((_current, attempt) => { attempt?.(); return new Promise<AdOutcome>(resolve => { finish = resolve; }); });
    f.restart(); f.restart(); expect(f.service.interstitial).toHaveBeenCalledTimes(1); expect(f.active()).toBe(old);
    if (interrupted) f.pause();
    finish({ status: 'shown', attempted: true });
    await vi.waitFor(() => expect(old.fullscreenPending).toBe(false));
    if (interrupted) { expect(f.active()).toBe(old); expect(old.reentryMovesRemaining).toBe(0); f.resume(); }
    else { expect(f.active()).not.toBe(old); expect(f.active().reentryMovesRemaining).toBe(0); }
    f.boot.destroy();
  }
});

it('routes a manual Hint and a terminal Continue through different rewarded placements', async () => {
  const f = await bootFixture(), session = f.active();
  Object.assign(session.state.director, { level: 3 });
  await session.requestHint();
  expect(f.service.rewarded).toHaveBeenLastCalledWith(expect.any(Function), expect.any(Function), 'hint');
  session.debugEndGame();
  session.update(5000);
  await session.requestContinue();
  expect(f.service.rewarded).toHaveBeenLastCalledWith(expect.any(Function), expect.any(Function), 'continue');
  f.boot.destroy();
});

it('never waits for preparation at an opportunity; timed-out late readiness cannot show', async () => {
  let loaded!: () => void;
  const ad = { loadAsync: vi.fn(() => new Promise<void>(resolve => { loaded = resolve; })), showAsync: vi.fn(async () => {}) };
  const api = { payments: noPurchases, getInterstitialAdAsync: vi.fn(async () => ad), startGameAsync: async () => {} } as unknown as FacebookSDK;
  const platform = new FacebookPlatform(() => api, undefined, '', undefined, 'fixture-interstitial');
  vi.useFakeTimers();
  try {
    await platform.start(); await platform.removeInterstitials.refresh(); await Promise.resolve();
    expect(await platform.interstitial()).toEqual({ status: 'unavailable', attempted: false });
    await vi.advanceTimersByTimeAsync(5001); loaded(); await Promise.resolve(); await Promise.resolve();
    expect(await platform.interstitial()).toEqual({ status: 'unavailable', attempted: false });
    expect(ad.showAsync).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
  } finally { vi.useRealTimers(); }
});
it('an ad loaded after a skipped opportunity waits for a fresh safe opportunity', async () => {
  let loaded!: () => void;
  const ad = { loadAsync: vi.fn(() => new Promise<void>(resolve => { loaded = resolve; })), showAsync: vi.fn(async () => {}) };
  const api = { payments: noPurchases, getInterstitialAdAsync: vi.fn(async () => ad), startGameAsync: async () => {} } as unknown as FacebookSDK;
  const platform = new FacebookPlatform(() => api, undefined, '', undefined, 'fixture-interstitial');
  await platform.start(); await platform.removeInterstitials.refresh(); await Promise.resolve();
  expect((await platform.interstitial()).status).toBe('unavailable'); loaded(); await Promise.resolve(); await Promise.resolve();
  expect(ad.showAsync).not.toHaveBeenCalled();
  expect((await platform.interstitial(() => false)).status).toBe('failed'); expect(ad.showAsync).not.toHaveBeenCalled();
  expect((await platform.interstitial()).status).toBe('shown');
});
it('a not-ready interstitial skips without freezing input or stopping audio', async () => {
  const f = adService(), busy = vi.fn(); f.service.interstitialReady = () => false;
  const ads = new FullscreenAds(f.service, busy, () => 0, () => 1000); await ready(ads);
  expect(await ads.interstitial(3, () => true)).toBe(false);
  expect(busy).not.toHaveBeenCalled(); expect(f.service.interstitial).not.toHaveBeenCalled();
});
it('coalesces optional history checkpoints while transport is busy', async () => {
  const data = store(); const visit = new AdVisit(data.service, () => 1000); await visit.initialize();
  let finish!: () => void;
  vi.mocked(data.service.save).mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  visit.checkpoint(); for (let i = 0; i < 100; i++) { visit.credit(1); visit.checkpoint(); }
  expect(data.service.save).toHaveBeenCalledTimes(2); finish(); await Promise.resolve(); await Promise.resolve();
  expect(data.service.save).toHaveBeenCalledTimes(3);
});
