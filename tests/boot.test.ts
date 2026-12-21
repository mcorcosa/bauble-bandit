import { describe, expect, it, vi } from 'vitest';
import { FullscreenAds } from '../src/application/FullscreenAds';
import { Boot, type Shell } from '../src/application/Boot';
import type { Platform, RewardedHintResult } from '../src/platform/Platform';
import type { PlaySession } from '../src/application/PlaySession';
import { TEMPORARY_UI, type UiFeatures } from '../src/application/features';
import { createGame } from '../src/domain';

function fixture(features: UiFeatures = { directStart: false, privacy: true, skinSelection: true }, seedSource: () => number = () => 0x524f5753) {
  const events: string[] = [];
  let choose!: (value: boolean) => void;
  let retry!: () => void;
  let pause!: () => void;
  let resume!: () => void;
  const platform: Platform = {
    rewardedHint: vi.fn(async () => 'unavailable' as const),
    initialize: vi.fn(async () => { events.push('init'); }),
    start: vi.fn(async () => { events.push('start'); }),
    load: vi.fn(async () => { events.push('load'); return { version: 1 as const, analyticsConsent: features.directStart ? false : null }; }),
    save: vi.fn(async () => { events.push('save'); }),
    flush: vi.fn(async () => { events.push('flush'); }),
    onPause: callback => { pause = callback; return () => {}; },
    setAnalyticsConsent: value => { events.push(`consent:${value}`); },
    track: () => { events.push('track'); },
  };
  const shell: Shell = {
    loading: () => { events.push('loading'); },
    error: (_message, callback) => { events.push('error'); retry = callback; },
    consent: callback => { events.push('choice'); choose = callback; },
    menu: () => { events.push('menu'); }, board: () => { events.push('board'); },
    paused: callback => { events.push('paused'); resume = callback; },
  };
  const boot = new Boot(platform, shell, features, seedSource);
  return { boot, shell, events, platform, choose: (value: boolean) => choose(value), retry: () => retry(), pause: () => pause(), resume: () => resume() };
}

describe('boot ordering', () => {
  it('pauses with only Resume and returns to the same board', async () => {
    const f = fixture(TEMPORARY_UI);
    const board = vi.fn<Shell['board']>();
    const paused = vi.fn<Shell['paused']>();
    f.shell.board = board; f.shell.paused = paused;
    await f.boot.run();
    const [session, , , openPause] = board.mock.calls[0];
    const state = session.state, clock = session.activeMilliseconds;
    openPause('pause');
    expect(session.locked).toBe(true);
    session.update(500);
    expect(session.activeMilliseconds).toBe(clock);
    expect(paused).toHaveBeenCalledWith(expect.any(Function), undefined, undefined, undefined, 'pause');
    f.pause();
    expect(paused).toHaveBeenCalledOnce();
    expect(session.locked).toBe(true);
    paused.mock.lastCall![0]();
    expect(board.mock.lastCall![0]).toBe(session);
    expect(session.state).toBe(state);
    expect(session.locked).toBe(false);
    f.boot.destroy();
  });
  it('introduces the public title while initializing the platform', async () => {
    const f = fixture(TEMPORARY_UI); f.shell.loading = vi.fn();
    await f.boot.run(); expect(f.shell.loading).toHaveBeenCalledWith('Preparing Bye Bye Baubles…'); f.boot.destroy();
  });
  it('draws fresh supplied seeds for first start, end-game New Game, pause New Game and menu start; replay retains its original seed', async () => {
    const seedSource = vi.fn().mockReturnValueOnce(72).mockReturnValueOnce(19).mockReturnValueOnce(98).mockReturnValueOnce(31);
    const f = fixture(TEMPORARY_UI, seedSource);
    let active!: PlaySession, fresh!: () => void, replay!: () => void, pause!: () => void, reset!: () => void, back!: () => void, play!: () => void, resume!: () => void;
    f.shell.board = (session, leave, newGame, suspend, sameSeed) => { active = session; back = leave; fresh = newGame; pause = suspend; replay = sameSeed!; };
    f.shell.paused = (continueGame, newGame) => { resume = continueGame; reset = newGame!; };
    f.shell.menu = start => { play = start; };
    await f.boot.run(); expect(active.state).toEqual(createGame(72));
    const first = active; pause(); resume(); expect(active).toBe(first); expect(seedSource).toHaveBeenCalledTimes(1);
    fresh(); expect(first.locked).toBe(true); expect(active.state).toEqual(createGame(19));
    const original = active.state; active.begin(1, .5, .5); active.move(1, 1.5, .5); active.end(1); active.update(100000);
    replay(); expect(active.state).toEqual(original); expect(seedSource).toHaveBeenCalledTimes(2);
    pause(); reset(); expect(active.state).toEqual(createGame(98));
    back(); play(); expect(active.state).toEqual(createGame(31)); expect(seedSource).toHaveBeenCalledTimes(4);
    f.boot.destroy();
  });
  it.each(['completed', 'unavailable', 'cancelled', 'failed'] as const)('preserves ad-time pause handling for %s without accidental hint grants', async result => {
    const f = fixture(TEMPORARY_UI);
    let active!: PlaySession, finish!: (result: RewardedHintResult) => void;
    f.shell.board = session => { active = session; f.events.push('board'); };
    vi.mocked(f.platform.rewardedHint).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await f.boot.run();
    // Restore a later-level presentation state without committing any gameplay in this lifecycle check.
    Object.assign(active.state.director, { level: 3 });
    const request = active.requestHint(); f.pause(); expect(f.events).not.toContain('paused');
    expect(active.locked).toBe(true); finish(result); await request; expect(!!active.frame.hint).toBe(result === 'completed' || result === 'unavailable');
    f.pause(); expect(f.events).not.toContain('paused'); expect(active.frame.hint).toBeUndefined(); f.boot.destroy();
  });
  it.each([false, true] as const)('starts directly with stored consent %s without inferring/writing consent', async consent => {
    const f = fixture(TEMPORARY_UI);
    vi.mocked(f.platform.load).mockImplementation(async () => { f.events.push('load'); return { version: 1, analyticsConsent: consent }; });
    await f.boot.run();
    expect(f.events).toEqual(['loading', 'init', 'start', 'load', `consent:${consent === true}`, 'board']);
    expect(f.platform.save).not.toHaveBeenCalled(); expect(f.events).not.toContain('track'); f.boot.destroy();
  });
  it('starts gameplay after a platform pause during startup', async () => {
    const f = fixture(TEMPORARY_UI);
    vi.mocked(f.platform.start).mockImplementationOnce(async () => { f.pause(); });
    await f.boot.run(); expect(f.events.at(-1)).toBe('board'); expect(f.events).not.toContain('paused');
    expect(f.events).not.toContain('choice'); expect(f.platform.flush).toHaveBeenCalledOnce(); f.boot.destroy();
  });
  it('routes gameplay Menu to Resume/New Game and dormant menu without trapping the pause state', async () => {
    const f = fixture(TEMPORARY_UI);
    let active!: PlaySession, back!: () => void, pause!: () => void, resume!: () => void, reset!: () => void, play!: () => void, privacy!: () => void;
    f.shell.board = (session, leave, _restart, suspend) => { active = session; back = leave; pause = suspend; };
    f.shell.menu = (start, hiddenPrivacy) => { play = start; privacy = hiddenPrivacy; };
    f.shell.paused = (continueGame, newGame) => { resume = continueGame; reset = newGame!; };
    await f.boot.run(); const first = active;
    pause(); expect(first.locked).toBe(true); resume(); expect(active).toBe(first); expect(first.locked).toBe(false);
    pause(); reset(); expect(active).not.toBe(first); expect(active.locked).toBe(false);
    const second = active; pause(); back(); expect(second.locked).toBe(true);
    expect(play).toBeTypeOf('function'); privacy(); expect(f.events).toContain('choice');
    play(); expect(active).not.toBe(second); expect(active.locked).toBe(false); f.boot.destroy();
  });
  it('retains one session across pause, replaces it on restart, and disposes on back/destroy', async () => {
    const f = fixture();
    vi.mocked(f.platform.load).mockResolvedValue({ version: 1, analyticsConsent: false });
    let play!: () => void, back!: () => void, restart!: () => void, pause!: () => void;
    let session!: PlaySession;
    f.shell.menu = callback => { play = callback; };
    f.shell.board = (active, leave, reset, suspend) => { session = active; back = leave; restart = reset; pause = suspend; };
    f.shell.destroy = vi.fn();
    await f.boot.run(); play();
    const first = session, state = session.state;
    session.begin(1, 1, 1); session.move(1, 2, 1);
    pause(); expect(first.locked).toBe(true); expect(first.frame.preview).toBeUndefined();
    f.resume(); expect(session).toBe(first); expect(session.state).toBe(state);
    restart(); expect(first.locked).toBe(true); expect(session).not.toBe(first); expect(session.state).toEqual(state);
    const second = session; back(); expect(second.locked).toBe(true);
    play(); expect(session).not.toBe(second);
    const third = session; f.boot.destroy(); expect(third.locked).toBe(true);
    expect(f.shell.destroy).toHaveBeenCalledOnce();
  });
  it('offers recovery when a platform request never settles', async () => {
    vi.useFakeTimers();
    try {
      const f = fixture();
      vi.mocked(f.platform.initialize).mockImplementationOnce(() => new Promise(() => {}));
      const running = f.boot.run();
      await vi.advanceTimersByTimeAsync(15_000);
      await running;
      expect(f.events.at(-1)).toBe('error');
      expect(f.platform.start).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it('starts the SDK before awaiting any player choice, then saves before analytics', async () => {
    const f = fixture();
    await f.boot.run();
    expect(f.events).toEqual(['loading', 'init', 'start', 'load', 'consent:false', 'choice']);
    expect(f.platform.save).not.toHaveBeenCalled();
    f.choose(true);
    await vi.waitFor(() => expect(f.events.at(-1)).toBe('menu'));
    expect(f.events.slice(6)).toEqual(['consent:false', 'loading', 'save', 'flush', 'consent:true', 'track', 'menu']);
  });
  it('shows an in-canvas retry after startup rejection and can recover', async () => {
    const f = fixture();
    vi.mocked(f.platform.start).mockRejectedValueOnce(new Error('offline'));
    await f.boot.run();
    expect(f.events.at(-1)).toBe('error');
    expect(f.platform.load).not.toHaveBeenCalled();
    f.retry();
    await vi.waitFor(() => expect(f.events.at(-1)).toBe('choice'));
  });
  it('shows first-launch consent after a platform pause during startup', async () => {
    const f = fixture();
    vi.mocked(f.platform.start).mockImplementationOnce(async () => { f.pause(); });
    await f.boot.run();
    expect(f.events.at(-1)).toBe('choice');
    expect(f.events).not.toContain('paused'); f.boot.destroy();
  });
  it('does not enable analytics when consent persistence fails', async () => {
    const f = fixture();
    await f.boot.run();
    vi.mocked(f.platform.flush).mockRejectedValueOnce(new Error('save failed'));
    f.choose(true);
    await vi.waitFor(() => expect(f.events.at(-1)).toBe('error'));
    expect(f.events).not.toContain('consent:true');
    expect(f.events).not.toContain('track');
    f.retry();
    expect(f.events.at(-1)).toBe('choice');
  });
});

it('grants 750ms onboarding only to the first session per Boot lifetime, even if it is restarted before an accepted move', async () => {
  const f = fixture(TEMPORARY_UI);
  let active!: PlaySession, restart!: () => void, suspend!: () => void, resume!: () => void, reset!: () => void, back!: () => void, play!: () => void;
  f.shell.board = (session, leave, again, pause) => { active = session; back = leave; restart = again; suspend = pause; };
  f.shell.paused = (continueGame, newGame) => { resume = continueGame; reset = newGame!; };
  f.shell.menu = begin => { play = begin; };
  await f.boot.run();
  active.update(749); expect(active.frame.hint).toBeUndefined(); active.update(1); expect(active.frame.hint).toBeDefined();
  active.begin(1, .5, .5); active.move(1, 6.5, .5); active.end(1); active.update(330);
  expect(active.state.director.acceptedMoves).toBe(0);
  active.update(749); expect(active.frame.hint).toBeUndefined(); active.update(1); expect(active.frame.hint).toBeDefined();
  suspend(); resume(); active.update(749); expect(active.frame.hint).toBeUndefined(); active.update(1); expect(active.frame.hint).toBeDefined();
  restart(); expect(active.state.director.acceptedMoves).toBe(0);
  active.update(4999); expect(active.frame.hint).toBeUndefined(); active.update(1); expect(active.frame.hint).toBeDefined();
  suspend(); reset(); active.update(4999); expect(active.frame.hint).toBeUndefined(); active.update(1); expect(active.frame.hint).toBeDefined();
  back(); play(); active.update(4999); expect(active.frame.hint).toBeUndefined(); active.update(1); expect(active.frame.hint).toBeDefined(); f.boot.destroy();
  const nextLaunch = fixture(TEMPORARY_UI); let fresh!: PlaySession;
  nextLaunch.shell.board = session => { fresh = session; };
  await nextLaunch.boot.run(); fresh.update(749); expect(fresh.frame.hint).toBeUndefined(); fresh.update(1); expect(fresh.frame.hint).toBeDefined(); nextLaunch.boot.destroy();
});


it.each([true, false])('requires a first-launch choice then directly starts after saving %s', async allowed => {
  const f = fixture(TEMPORARY_UI);
  vi.mocked(f.platform.load).mockResolvedValue({ version: 1, analyticsConsent: null });
  await f.boot.run(); expect(f.events.at(-1)).toBe('choice'); expect(f.events).not.toContain('board');
  f.choose(allowed); await vi.waitFor(() => expect(f.events.at(-1)).toBe('board'));
  expect(f.platform.save).toHaveBeenCalledWith({ version: 1, analyticsConsent: allowed });
  expect(f.events).not.toContain('menu'); f.boot.destroy();
});
it.each([true, false])('returns from pause privacy save %s to the same paused session, recovering a failed save', async allowed => {
  const f = fixture(TEMPORARY_UI); let session!: PlaySession, pause!: () => void, privacy!: () => void;
  let resume!: () => void; let boardCalls = 0;
  f.shell.board = (active, _back, _restart, suspend) => { session = active; pause = suspend; boardCalls++; };
  f.shell.paused = (continueGame, _fresh, choice) => { resume = continueGame; privacy = choice!; f.events.push('paused'); };
  await f.boot.run(); const first = session, state = session.state; const destroy = vi.spyOn(session, 'destroy');
  pause(); privacy(); expect(f.events.at(-1)).toBe('choice'); expect(session.locked).toBe(true);
  vi.mocked(f.platform.save).mockRejectedValueOnce(new Error('offline'));
  f.choose(allowed); await vi.waitFor(() => expect(f.events.at(-1)).toBe('error'));
  expect(f.events).not.toContain('consent:true'); expect(boardCalls).toBe(1); expect(destroy).not.toHaveBeenCalled();
  f.pause(); expect(f.events.slice(-2)).toEqual(['error', 'flush']); f.retry(); expect(f.events.at(-1)).toBe('choice');
  f.choose(allowed); await vi.waitFor(() => expect(f.events.at(-1)).toBe('paused'));
  expect(session).toBe(first); expect(session.state).toBe(state); expect(session.locked).toBe(true);
  expect(boardCalls).toBe(1); expect(destroy).not.toHaveBeenCalled(); resume();
  expect(session).toBe(first); expect(session.locked).toBe(false); expect(boardCalls).toBe(2); f.boot.destroy();
});

it('pause leaderboard returns to the same menu and resumes the same run without ads or writes', async () => {
  const f = fixture(TEMPORARY_UI);
  const interstitial = vi.spyOn(FullscreenAds.prototype, 'interstitial'), rewarded = vi.spyOn(FullscreenAds.prototype, 'rewarded');
  let active!: PlaySession, pause!: () => void, browse!: () => void, back!: () => void, resume!: () => void;
  const rendered: PlaySession[] = [];
  f.shell.board = (session, _leave, _restart, showPause) => { active = session; rendered.push(session); pause = showPause; };
  f.shell.paused = (continueGame, _newGame, _privacy, showLeaderboard) => { resume = continueGame; browse = showLeaderboard!; };
  f.shell.leaderboard = vi.fn((session, returnMenu) => { expect(session).toBe(active); back = returnMenu; });
  await f.boot.run();
  const original = active, state = active.state, runId = active.runId;
  active.update(500); const time = active.activeMilliseconds, frame = active.frame;
  pause(); expect(active.locked).toBe(true);
  browse(); active.update(2000); expect(active.activeMilliseconds).toBe(time);
  expect(active.state).toBe(state); expect(active.runId).toBe(runId);
  back(); resume();
  expect(active).toBe(original); expect(active.state).toBe(state); expect(active.activeMilliseconds).toBe(time);
  expect(active.frame.board).toBe(frame.board); expect(rendered).toEqual([original, original]);
  expect(f.platform.rewardedHint).not.toHaveBeenCalled(); expect(f.platform.save).not.toHaveBeenCalled();
  expect(interstitial).not.toHaveBeenCalled(); expect(rewarded).not.toHaveBeenCalled();
  f.boot.destroy(); interstitial.mockRestore(); rewarded.mockRestore();
});
