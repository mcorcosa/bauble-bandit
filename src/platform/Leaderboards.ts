export interface LeaderboardEntry {
  playerId: string | null;
  playerName: string;
  score: number;
  rank: number;
  timestamp: number;
  extraData: string | null;
}
/** Ranks are SDK-returned ranks; connected entries are not re-ranked as friend positions. */
export interface Leaderboards {
  entries(name: string, scope: 'all' | 'connected', count?: number, offset?: number): Promise<LeaderboardEntry[]>;
  playerEntry(name: string): Promise<LeaderboardEntry | null>;
  submitScore(name: string, score: number, runId: string): Promise<LeaderboardEntry>;
}
export interface FacebookLeaderboardEntry {
  getPlayer(): { getID(): string | null; getName(): string };
  getScore(): number;
  getRank(): number;
  getTimestamp(): number;
  getExtraData(): string | null;
}
export interface FacebookLeaderboard {
  getEntriesAsync(count: number, offset: number): Promise<FacebookLeaderboardEntry[]>;
  getConnectedPlayerEntriesAsync(count: number, offset: number): Promise<FacebookLeaderboardEntry[]>;
  getPlayerEntryAsync(): Promise<FacebookLeaderboardEntry | null>;
  setScoreAsync(score: number, extraData: string): Promise<FacebookLeaderboardEntry>;
}
function entry(value: FacebookLeaderboardEntry): LeaderboardEntry {
  const player = value.getPlayer();
  return { playerId: player.getID(), playerName: player.getName(), score: value.getScore(), rank: value.getRank(),
    timestamp: value.getTimestamp(), extraData: value.getExtraData() };
}
export class FacebookLeaderboards implements Leaderboards {
  constructor(private readonly get: (name: string) => Promise<FacebookLeaderboard>) {}
  private board(name: string): Promise<FacebookLeaderboard> {
    if (!name.trim()) throw new Error('A configured Facebook leaderboard name is required.');
    return this.get(name);
  }
  async entries(name: string, scope: 'all' | 'connected', count = 10, offset = 0): Promise<LeaderboardEntry[]> {
    if (!Number.isSafeInteger(count) || count < 1 || count > 100 || !Number.isSafeInteger(offset) || offset < 0) {
      throw new Error('Invalid leaderboard page.');
    }
    const board = await this.board(name);
    return (await (scope === 'connected' ? board.getConnectedPlayerEntriesAsync(count, offset) : board.getEntriesAsync(count, offset))).map(entry);
  }
  async playerEntry(name: string): Promise<LeaderboardEntry | null> {
    const result = await (await this.board(name)).getPlayerEntryAsync();
    return result ? entry(result) : null;
  }
  async submitScore(name: string, score: number, runId: string): Promise<LeaderboardEntry> {
    if (!Number.isSafeInteger(score) || score < 0 || !runId.trim() || runId.length > 128) throw new Error('Invalid leaderboard score or run identity.');
    // Configure the dashboard leaderboard for highest-score ordering. Metadata belongs to the retained score.
    return entry(await (await this.board(name)).setScoreAsync(score, JSON.stringify({ version: 1, runId })));
  }
}
