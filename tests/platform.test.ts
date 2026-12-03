import { describe, expect, it, vi } from 'vitest';
import { FacebookPlatform, type FacebookSDK } from '../src/platform/FacebookPlatform';
import { decodePreferences, SAVE_KEY } from '../src/platform/Platform';
import { LocalPlatform } from '../src/platform/LocalPlatform';

function sdk(): FacebookSDK {
  return {
    initializeAsync: vi.fn(async () => {}), startGameAsync: vi.fn(async () => {}),
    setLoadingProgress: vi.fn(), getSupportedAPIs: () => ['player.getDataAsync', 'player.setDataAsync', 'player.flushDataAsync', 'logEvent'],
    onPause: vi.fn(), logEvent: vi.fn(),
    player: { getDataAsync: vi.fn(async () => ({})), setDataAsync: vi.fn(async () => {}), flushDataAsync: vi.fn(async () => {}) },
  };
}
describe('platform contract', () => {
  it('waits for the asynchronously loaded SDK without blocking renderer startup', async () => {
    const api = sdk();
    let finish!: () => void;
    const available = new Promise<void>(resolve => { finish = resolve; });
    const platform = new FacebookPlatform(() => api, () => available);
    const initializing = platform.initialize();
    expect(api.initializeAsync).not.toHaveBeenCalled();
    finish(); await initializing;
    expect(api.initializeAsync).toHaveBeenCalledOnce();
  });
  it('detects support and gates analytics on explicit consent', async () => {
    const api = sdk();
    const platform = new FacebookPlatform(() => api);
    await platform.initialize();
    platform.track('test');
    expect(api.logEvent).not.toHaveBeenCalled();
    platform.setAnalyticsConsent(true);
    platform.track('test');
    expect(api.logEvent).toHaveBeenCalledOnce();
    platform.setAnalyticsConsent(false);
    platform.track('test');
    expect(api.logEvent).toHaveBeenCalledOnce();
    expect(platform.supports('payments.purchaseAsync')).toBe(false);
  });
  it('awaits queued data writes before flushing and reuses successful lifecycle calls', async () => {
    const api = sdk();
    const platform = new FacebookPlatform(() => api);
    await platform.initialize(); await platform.initialize();
    await platform.start(); await platform.start();
    expect(api.initializeAsync).toHaveBeenCalledOnce();
    expect(api.startGameAsync).toHaveBeenCalledOnce();
    let finish!: () => void;
    vi.mocked(api.player.setDataAsync).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const save = platform.save({ version: 1, analyticsConsent: false });
    const flush = platform.flush();
    await vi.waitFor(() => expect(api.player.setDataAsync).toHaveBeenCalled());
    expect(api.player.flushDataAsync).not.toHaveBeenCalled();
    finish(); await save; await flush;
    expect(api.player.setDataAsync).toHaveBeenCalledWith({ [SAVE_KEY]: { version: 1, analyticsConsent: false } });
    expect(api.player.flushDataAsync).toHaveBeenCalledOnce();
  });
  it('fails explicitly for missing required persistence APIs', async () => {
    const api = sdk(); api.getSupportedAPIs = () => ['startGameAsync'];
    const platform = new FacebookPlatform(() => api);
    await platform.initialize();
    await expect(platform.load()).rejects.toThrow('Required Facebook API unavailable');
    platform.setAnalyticsConsent(true); platform.track('test');
    expect(api.logEvent).not.toHaveBeenCalled();
  });
  it('accepts FBInstant-prefixed capability names for persistence and analytics', async () => {
    const api = sdk();
    api.getSupportedAPIs = () => ['FBInstant.player.getDataAsync', 'FBInstant.player.setDataAsync', 'FBInstant.player.flushDataAsync', 'FBInstant.logEvent'];
    const platform = new FacebookPlatform(() => api);
    await platform.initialize();
    expect(platform.supports('player.getDataAsync')).toBe(true);
    expect(platform.supports('FBInstant.player.getDataAsync')).toBe(true);
    expect(platform.supports('player.getConnectedPlayersAsync')).toBe(false);
    await platform.load();
    await platform.save({ version: 1, analyticsConsent: true });
    await platform.flush();
    platform.track('test');
    expect(api.logEvent).not.toHaveBeenCalled();
    platform.setAnalyticsConsent(true); platform.track('test');
    expect(api.player.getDataAsync).toHaveBeenCalledWith([SAVE_KEY]);
    expect(api.player.setDataAsync).toHaveBeenCalledOnce();
    expect(api.player.flushDataAsync).toHaveBeenCalledOnce();
    expect(api.logEvent).toHaveBeenCalledOnce();
  });
  it.each(['empty', 'absent'] as const)('attempts SDK calls when the capability list is %s', async kind => {
    const api = sdk();
    if (kind === 'empty') api.getSupportedAPIs = () => [];
    else delete api.getSupportedAPIs;
    const platform = new FacebookPlatform(() => api);
    await platform.initialize();
    expect(platform.supports('player.getDataAsync')).toBe(true);
    await platform.load();
    await platform.save({ version: 1, analyticsConsent: false });
    await platform.flush();
    platform.track('test');
    expect(api.logEvent).not.toHaveBeenCalled();
    platform.setAnalyticsConsent(true); platform.track('test');
    expect(api.logEvent).toHaveBeenCalledOnce();
    expect(api.player.getDataAsync).toHaveBeenCalledOnce();
    expect(api.player.setDataAsync).toHaveBeenCalledOnce();
    expect(api.player.flushDataAsync).toHaveBeenCalledOnce();
    vi.mocked(api.player.getDataAsync).mockRejectedValueOnce(new Error('SDK unavailable'));
    await expect(platform.load()).rejects.toThrow('SDK unavailable');
  });
  it('preserves unknown and corrupt save schemas by refusing to decode them', () => {
    expect(decodePreferences(undefined)).toEqual({ version: 1, analyticsConsent: null });
    expect(() => decodePreferences({ version: 2, analyticsConsent: true })).toThrow();
    expect(() => decodePreferences({ version: 1, analyticsConsent: 'yes' })).toThrow();
  });
  it('round-trips local preferences and surfaces storage failures', async () => {
    const data = new Map<string, string>();
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } } as Storage;
    const platform = new LocalPlatform(storage, {} as Document);
    await platform.save({ version: 1, analyticsConsent: false });
    expect(await platform.load()).toEqual({ version: 1, analyticsConsent: false });
    data.set(SAVE_KEY, '{');
    await expect(platform.load()).rejects.toThrow();
  });
});
