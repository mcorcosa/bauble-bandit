import { expect, it, vi } from 'vitest';
import { FacebookLeaderboards, type FacebookLeaderboardEntry } from '../src/platform/Leaderboards';
import { FacebookPlatform, type FacebookSDK } from '../src/platform/FacebookPlatform';
import { configuredLeaderboardName, FACEBOOK_LEADERBOARD_NAME } from '../src/platform/LeaderboardConfig';

it('configures the exact contextual board only for Facebook builds', () => {
  expect(configuredLeaderboardName(true)).toBe(FACEBOOK_LEADERBOARD_NAME);
  expect(configuredLeaderboardName(true)).toBe('Penguin Pop Party High Scores');
  expect(configuredLeaderboardName(false)).toBeUndefined();
});

const result: FacebookLeaderboardEntry = {
  getPlayer: () => ({ getID: () => 'alice', getName: () => 'Alice' }),
  getScore: () => 100, getRank: () => 42, getTimestamp: () => 123,
  getExtraData: () => '{"version":1,"runId":"run"}',
};
function fixture() {
  const board = {
    getEntriesAsync: vi.fn(async () => [result]), getConnectedPlayerEntriesAsync: vi.fn(async () => [result]),
    getPlayerEntryAsync: vi.fn(async (): Promise<FacebookLeaderboardEntry | null> => result),
    setScoreAsync: vi.fn(async () => result),
  };
  const get = vi.fn(async () => board);
  return { board, get, adapter: new FacebookLeaderboards(get) };
}
it('maps global/connected pages and retains SDK identity, ranks and metadata', async () => {
  const { adapter, get, board } = fixture();
  expect(await adapter.entries('configured', 'connected', 10, 20)).toEqual([{
    playerId: 'alice', playerName: 'Alice', score: 100, rank: 42, timestamp: 123,
    extraData: '{"version":1,"runId":"run"}',
  }]);
  expect(get).toHaveBeenCalledWith('configured');
  expect(board.getConnectedPlayerEntriesAsync).toHaveBeenCalledWith(10, 20);
  await adapter.entries('configured', 'all');
  expect(board.getEntriesAsync).toHaveBeenCalledWith(10, 0);
  expect((await adapter.playerEntry('configured'))?.rank).toBe(42);
  board.getPlayerEntryAsync.mockResolvedValueOnce(null);
  expect(await adapter.playerEntry('configured')).toBeNull();
});
it('submits integer scores with run identity and returns the SDK-retained score', async () => {
  const { adapter, board } = fixture();
  expect((await adapter.submitScore('configured', 50, 'new-run')).score).toBe(100);
  expect(board.setScoreAsync).toHaveBeenCalledWith(50, '{"version":1,"runId":"new-run"}');
});
it('surfaces SDK failures without fabricated entries', async () => {
  const { adapter, board } = fixture();
  board.getConnectedPlayerEntriesAsync.mockRejectedValueOnce(new Error('offline'));
  await expect(adapter.entries('configured', 'connected')).rejects.toThrow('offline');
  board.setScoreAsync.mockRejectedValueOnce(new Error('rejected'));
  await expect(adapter.submitScore('configured', 100, 'run')).rejects.toThrow('rejected');
});
it('rejects invalid pages and scores before accessing the SDK', async () => {
  const { adapter, get } = fixture();
  await expect(adapter.entries('configured', 'all', 0)).rejects.toThrow();
  await expect(adapter.entries('configured', 'all', 10, -1)).rejects.toThrow();
  await expect(adapter.submitScore('configured', 1.5, 'run')).rejects.toThrow();
  await expect(adapter.submitScore('configured', 1, '')).rejects.toThrow();
  await expect(adapter.playerEntry('')).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});
it('reports missing Facebook leaderboard capability explicitly', async () => {
  const platform = new FacebookPlatform(() => ({ getSupportedAPIs: () => ['player.getDataAsync'],
    initializeAsync: async () => {}, onPause: () => {}, setLoadingProgress: () => {} } as unknown as FacebookSDK));
  await platform.initialize();
  await expect(platform.leaderboards.entries('configured', 'all')).rejects.toThrow('Required Facebook API unavailable');
});
