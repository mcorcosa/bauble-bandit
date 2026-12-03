import { describe, expect, it, vi } from 'vitest';
import { FacebookPlatform, type FacebookSDK } from '../src/platform/FacebookPlatform';
import { LocalPlatform } from '../src/platform/LocalPlatform';
import { decodeRecords, RECORDS_KEY, recordsForRun, type RunSummary } from '../src/platform/PersonalRecords';

function storage() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); } } as Storage & { data: Map<string, string> };
}
const run = (changes: Partial<RunSummary> = {}): RunSummary => ({ runId: 'one', score: 100, maxLevel: 12, maxCombo: 3, updatedAt: 1, ...changes });
function fixture() {
  const data: Record<string, unknown> = {};
  const player = {
    getID: vi.fn(() => 'alice'),
    getDataAsync: vi.fn(async () => ({ ...data })),
    setDataAsync: vi.fn(async (values: Record<string, unknown>) => { Object.assign(data, values); }),
    flushDataAsync: vi.fn(async () => {}),
  };
  const api: FacebookSDK = {
    player, initializeAsync: vi.fn(async () => {}), startGameAsync: vi.fn(async () => {}),
    setLoadingProgress: vi.fn(), onPause: vi.fn(), logEvent: vi.fn(),
  };
  const local = storage();
  return { data, player, api, local, platform: new FacebookPlatform(() => api, undefined, '', local) };
}
describe('personal records', () => {
  it('round trips standalone records without touching preferences, merging same-run extensions and stale retries', async () => {
    const local = storage();
    const platform = new LocalPlatform(local);
    await platform.save({ version: 1, analyticsConsent: false });
    await Promise.all([platform.records.recordRun(run()), platform.records.recordRun(run({ score: 200, maxCombo: 5, updatedAt: 2 }))]);
    await platform.records.recordRun(run({ score: 50, maxLevel: 2, updatedAt: 0 }));
    const result = await new LocalPlatform(local).records.load();
    expect(result.records).toEqual({ version: 1, bestScore: 200, highestLevel: 12, maxCombo: 5,
      recentRuns: [run({ score: 200, maxCombo: 5, updatedAt: 2 })] });
    expect(await platform.load()).toEqual({ version: 1, analyticsConsent: false });
  });
  it('bounds recent summaries while retaining all-time maxima', async () => {
    const platform = new LocalPlatform(storage());
    await platform.records.recordRun(run({ score: 9999 }));
    for (let i = 2; i <= 12; i++) await platform.records.recordRun(run({ runId: `${i}`, updatedAt: i }));
    const { records } = await platform.records.load();
    expect(records.recentRuns).toHaveLength(10);
    expect(records.recentRuns[0].runId).toBe('12');
    expect(records.bestScore).toBe(9999);
  });
  it.each([JSON.stringify({ version: 2 }), '{'])('preserves unsupported or malformed local records %s', async raw => {
    const local = storage(); local.setItem(RECORDS_KEY, raw);
    await expect(new LocalPlatform(local).records.recordRun(run())).rejects.toThrow();
    expect(local.getItem(RECORDS_KEY)).toBe(raw);
  });
  it.each([run({ maxLevel: 0 }), run({ score: NaN }), run({ maxCombo: -1 }), run({ updatedAt: Number.MAX_SAFE_INTEGER + 1 }), run({ runId: '' })])('refuses invalid summaries', async value => {
    const local = storage();
    expect(() => new LocalPlatform(local).records.recordRun(value)).toThrow();
    expect(local.data.size).toBe(0);
  });
  it('rejects inconsistent aggregates and duplicate IDs', () => {
    const records = recordsForRun(run());
    expect(() => decodeRecords({ ...records, bestScore: 0 })).toThrow();
    expect(() => decodeRecords({ ...records, recentRuns: [run(), run()] })).toThrow();
  });
  it('merges Facebook and cached maxima, serializes writes, and flushes through the existing lifecycle', async () => {
    const { platform, data, player } = fixture();
    data[RECORDS_KEY] = recordsForRun(run({ score: 300 }));
    await Promise.all([platform.records.recordRun(run({ runId: 'two', maxLevel: 25 })), platform.records.recordRun(run({ runId: 'three', maxCombo: 9 }))]);
    await platform.flush();
    const { records, source } = await platform.records.load();
    expect(source).toBe('facebook');
    expect([records.bestScore, records.highestLevel, records.maxCombo]).toEqual([300, 25, 9]);
    expect(records.recentRuns).toHaveLength(3);
    expect(player.flushDataAsync).toHaveBeenCalled();
    expect(Object.keys(data)).toEqual([RECORDS_KEY]);
  });
  it('uses an isolated local fallback on cloud read failure, then retries synchronization', async () => {
    const { platform, player, data } = fixture();
    player.getDataAsync.mockRejectedValueOnce(new Error('offline'));
    expect((await platform.records.recordRun(run())).source).toBe('local');
    expect(player.setDataAsync).not.toHaveBeenCalled();
    data[RECORDS_KEY] = recordsForRun(run({ runId: 'remote', score: 400 }));
    await platform.records.flush();
    const records = decodeRecords(data[RECORDS_KEY]);
    expect(records.bestScore).toBe(400);
    expect(records.recentRuns).toHaveLength(2);
  });
  it('retains a failed write in local storage across adapter recreation', async () => {
    const { platform, player, api, local } = fixture();
    player.setDataAsync.mockRejectedValueOnce(new Error('offline'));
    expect((await platform.records.recordRun(run())).source).toBe('local');
    const recreated = new FacebookPlatform(() => api, undefined, '', local);
    expect((await recreated.records.load()).records.bestScore).toBe(100);
    await recreated.records.recordRun(run({ score: 200 }));
    player.flushDataAsync.mockRejectedValueOnce(new Error('flush failed'));
    await expect(recreated.records.flush()).rejects.toThrow('flush failed');
    await recreated.records.flush();
  });
  it('never overwrites corrupt cloud data or imports another Facebook player or standalone records', async () => {
    const { platform, data, player, local } = fixture();
    await new LocalPlatform(local).records.recordRun(run({ score: 999 }));
    await platform.records.recordRun(run());
    player.getID.mockReturnValue('bob');
    delete data[RECORDS_KEY];
    expect((await platform.records.load()).records.bestScore).toBe(0);
    data[RECORDS_KEY] = { version: 2 };
    player.setDataAsync.mockClear();
    await expect(platform.records.recordRun(run())).rejects.toThrow();
    expect(player.setDataAsync).not.toHaveBeenCalled();
  });
  it('continues using cloud when localStorage is denied and preserves corrupt cache bytes', async () => {
    const { api, local, platform } = fixture();
    const key = `${RECORDS_KEY}.facebook.alice`;
    local.setItem(key, '{');
    await platform.records.load(); await platform.records.recordRun(run());
    expect(local.getItem(key)).toBe('{');
    const denied = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } } as unknown as Storage;
    expect((await new FacebookPlatform(() => api, undefined, '', denied).records.recordRun(run())).source).toBe('facebook');
  });
});
