import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { Application, CanvasTextMetrics, Container, Text, Texture, TextureSource, type FederatedPointerEvent } from 'pixi.js';
import { PixiShell } from '../src/presentation/PixiShell';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { PlaySession, GAME_OVER_HOLD_MS } from '../src/application/PlaySession';
import { createGame } from '../src/domain';
import type { PersonalRecordsStore } from '../src/platform/PersonalRecords';
import type { LeaderboardEntry, Leaderboards } from '../src/platform/Leaderboards';

beforeEach(() => { vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({ width: String(text).length * Number(style.fontSize) * .6, height: Number(style.fontSize) * 1.2 } as ReturnType<typeof CanvasTextMetrics.measureText>)); });
afterEach(() => { vi.mocked(CanvasTextMetrics.measureText).mockRestore(); });

function fixture(art?: PolarArt) {
  const stage = new Container();
  const app = { stage, ticker: { add: vi.fn(), remove: vi.fn() }, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  const shell = new PixiShell(app, art);
  return { shell, stage };
}
function click(root: Container, name: string) { root.getChildByLabel(`control:${name}`, true)!.emit('pointertap', {} as FederatedPointerEvent); }
function texts(root: Container): string[] { return root.children.flatMap(c => c instanceof Text ? [c.text] : texts(c)); }
function entry(score: number, rank: number, id: string, runId?: string): LeaderboardEntry {
  return { score, rank, playerId: id, playerName: id, timestamp: 1, extraData: runId ? JSON.stringify({ version: 1, runId }) : null };
}
function services(session: PlaySession) {
  const records: PersonalRecordsStore = {
    load: vi.fn(async () => ({ source: 'local' as const, records: { version: 1 as const, bestScore: 900, highestLevel: 3, maxCombo: 3,
      recentRuns: [{ runId: session.runId, score: 900, maxLevel: 3, maxCombo: 3, updatedAt: 3 },
        { runId: 'older', score: 100, maxLevel: 1, maxCombo: 0, updatedAt: 1 },
        { runId: 'best', score: 500, maxLevel: 2, maxCombo: 2, updatedAt: 2 }] } })),
    recordRun: vi.fn(), flush: vi.fn(),
  };
  const leaderboards: Leaderboards = { entries: vi.fn(async () => [entry(900, 1, 'me', session.runId), entry(600, 2, 'friend')]), playerEntry: vi.fn(async () => entry(900, 1, 'me', session.runId)), submitScore: vi.fn() };
  return { records, leaderboards, name: 'scores' };
}
it('browses retained scores read-only, excludes the continued run by identity and shares tabs/rows', async () => {
  const { shell, stage } = fixture();
  const session = new PlaySession({ ...createGame(72), gameOver: true }, undefined, { endGame: { rewardedContinue: async () => 'completed' } });
  session.update(GAME_OVER_HOLD_MS); const runId = session.results!.runId;
  await session.requestContinue(); expect(session.results).toBeUndefined(); expect(session.runId).toBe(runId);
  session.pause(); const state = session.state, time = session.activeMilliseconds;
  const data = services(session), back = vi.fn(); shell.leaderboard(session, back, data);
  await vi.waitFor(() => expect(texts(stage)).toContain('1.  500'));
  const personal = stage.getChildByLabel('leaderboard-personal', true)!;
  const friends = stage.getChildByLabel('leaderboard-friends', true)!;
  expect(texts(personal)).toEqual(['1.  500', '2.  100']);
  expect(texts(friends)).toEqual(['2.  600']);
  expect(personal.visible).toBe(true); expect(friends.visible).toBe(false);
  click(stage, 'Friends'); expect(personal.visible).toBe(false); expect(friends.visible).toBe(true);
  click(stage, 'Personal'); expect(personal.visible).toBe(true);
  expect(personal.children.map(c => [c.x, c.y, c.label])).toEqual([[8, 0, 'leaderboard-score'], [8, 20, 'leaderboard-score']]);
  expect(stage.getChildByLabel('results-companion', true)).toBeNull();
  session.update(1000); expect(session.state).toBe(state); expect(session.activeMilliseconds).toBe(time);
  click(stage, 'Return'); expect(back).toHaveBeenCalledOnce();
  expect(data.records.recordRun).not.toHaveBeenCalled(); expect(data.records.flush).not.toHaveBeenCalled(); expect(data.leaderboards.submitScore).not.toHaveBeenCalled();
  shell.destroy(); session.destroy();
});
it('preserves an older own platform score and SDK ranks while sorting friend rows', async () => {
  const { shell, stage } = fixture(), session = new PlaySession(72), data = services(session);
  vi.mocked(data.leaderboards.entries).mockResolvedValue([entry(100, 9, 'friend')]);
  vi.mocked(data.leaderboards.playerEntry).mockResolvedValue(entry(700, 3, 'me', 'older'));
  shell.leaderboard(session, vi.fn(), data);
  await vi.waitFor(() => expect(texts(stage.getChildByLabel('leaderboard-friends', true)!)).toEqual(['3.  700', '9.  100']));
  shell.destroy(); session.destroy();
});
it.each(['empty', 'unavailable', 'failure'] as const)('shows %s states independently', async mode => {
  const { shell, stage } = fixture(), session = new PlaySession(72), data = services(session);
  if (mode === 'empty') {
    vi.mocked(data.records.load).mockResolvedValue({ source: 'local', records: { version: 1, bestScore: 0, highestLevel: 1, maxCombo: 0, recentRuns: [] } });
    vi.mocked(data.leaderboards.entries).mockResolvedValue([]); vi.mocked(data.leaderboards.playerEntry).mockResolvedValue(null);
  } else if (mode === 'failure') {
    vi.mocked(data.records.load).mockRejectedValue(new Error('offline')); vi.mocked(data.leaderboards.entries).mockRejectedValue(new Error('offline'));
  }
  shell.leaderboard(session, vi.fn(), mode === 'unavailable' ? {} : data);
  const expected = mode === 'empty' ? ['No scores yet', 'No scores yet'] : mode === 'failure' ? ['Scores unavailable', 'Friends unavailable'] : ['Unavailable', 'Unavailable'];
  await vi.waitFor(() => expect([texts(stage.getChildByLabel('leaderboard-personal', true)!)[0], texts(stage.getChildByLabel('leaderboard-friends', true)!)[0]]).toEqual(expected));
  shell.destroy(); session.destroy();
});
it.each(['back', 'destroy', 'navigation'] as const)('ignores pending completions after %s', async mode => {
  const { shell, stage } = fixture(), session = new PlaySession(72), data = services(session);
  let finishRecords!: (v: Awaited<ReturnType<PersonalRecordsStore['load']>>) => void;
  let finishEntries!: (v: LeaderboardEntry[]) => void;
  vi.mocked(data.records.load).mockImplementation(() => new Promise(resolve => { finishRecords = resolve; }));
  vi.mocked(data.leaderboards.entries).mockImplementation(() => new Promise(resolve => { finishEntries = resolve; }));
  shell.leaderboard(session, () => shell.paused(vi.fn()), data);
  const view = stage.getChildByLabel('pause-leaderboard', true)!;
  click(stage, 'Friends');
  if (mode === 'back') click(stage, 'Return'); else if (mode === 'destroy') shell.destroy(); else shell.consent(vi.fn());
  expect(view.destroyed).toBe(true);
  finishRecords({ source: 'local', records: { version: 1, bestScore: 0, highestLevel: 1, maxCombo: 0, recentRuns: [] } }); finishEntries([]);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(data.leaderboards.playerEntry).not.toHaveBeenCalled(); expect(data.records.recordRun).not.toHaveBeenCalled(); expect(data.leaderboards.submitScore).not.toHaveBeenCalled();
  if (mode !== 'destroy') shell.destroy(); session.destroy();
});


it('shows only Resume when the Pixi Pause control is pressed', () => {
  const { shell, stage } = fixture(), session = new PlaySession(72);
  const restart = vi.fn(), other = vi.fn();
  const renderBoard = () => shell.board(session, vi.fn(), restart, pause);
  const pause = vi.fn<Parameters<PixiShell['board']>[3]>(mode => {
    session.pause();
    shell.paused(() => { session.resume(); renderBoard(); }, restart, other, other, mode);
  });
  renderBoard();
  click(stage, 'Pause');
  expect(pause).toHaveBeenCalledExactlyOnceWith('pause');
  for (const name of ['New Game', 'Privacy', 'Leaderboard']) expect(stage.getChildByLabel(`control:${name}`, true)).toBeNull();
  expect(session.locked).toBe(true);
  click(stage, 'Resume');
  expect(session.locked).toBe(false);
  expect(stage.getChildByLabel('control:Pause', true)).toBeTruthy();
  shell.destroy(); session.destroy();
});

it('offers the Pixi hamburger menu and preserves the paused replay through browse/back/resume', () => {
  const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
  const art = new PolarArt(manifest, Object.fromEntries(manifest.assets.map(s => [s.id, new Texture({ source: new TextureSource({ width: s.width, height: s.height }) })])), 'soft-penguins');
  const { shell, stage } = fixture(art), session = new PlaySession(72);
  const restart = vi.fn(), privacy = vi.fn();
  const renderBoard = () => shell.board(session, vi.fn(), restart, pause);
  const menu = () => shell.paused(() => { session.resume(); renderBoard(); }, restart, privacy, () => shell.leaderboard(session, menu, {}));
  const pause = vi.fn(() => { session.pause(); menu(); });
  renderBoard(); session.update(100);
  const before = session.frame, state = session.state, clock = session.activeMilliseconds;
  click(stage, 'Menu');
  expect(pause).toHaveBeenCalledExactlyOnceWith('menu');
  const savedScores = Reflect.get(shell, 'pausedScores');
  click(stage, 'Leaderboard'); expect(Reflect.get(shell, 'pausedScores')).toBe(savedScores); session.update(5000);
  expect(session.activeMilliseconds).toBe(clock); expect(session.frame).toEqual(before); expect(session.state).toBe(state);
  click(stage, 'Return'); expect(stage.getChildByLabel('control:New Game', true)).toBeTruthy(); expect(stage.getChildByLabel('control:Privacy', true)).toBeTruthy();
  expect(Reflect.get(shell, 'pausedScores')).toBe(savedScores);
  for (const name of ['Resume', 'New Game', 'Privacy', 'Leaderboard']) expect(stage.getChildByLabel(`control:${name}`, true)!.y + 54).toBeLessThanOrEqual(570);
  click(stage, 'Resume'); expect(Reflect.get(Reflect.get(shell, 'playView'), 'scores')).toBe(savedScores.scores); expect(session.state).toBe(state); expect(session.activeMilliseconds).toBe(clock); expect(session.frame).toEqual(before);
  expect(restart).not.toHaveBeenCalled(); expect(privacy).not.toHaveBeenCalled();
  shell.destroy(); session.destroy();
});
it('keeps the selected tab through async completion and ignores a late own-entry result after dismissal', async () => {
  const { shell, stage } = fixture(), session = new PlaySession(72), data = services(session);
  let finish!: (v: LeaderboardEntry | null) => void;
  vi.mocked(data.leaderboards.playerEntry).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  shell.leaderboard(session, () => shell.paused(vi.fn()), data); click(stage, 'Friends');
  await vi.waitFor(() => expect(data.leaderboards.playerEntry).toHaveBeenCalledOnce());
  expect(stage.getChildByLabel('leaderboard-personal', true)!.visible).toBe(false);
  expect(stage.getChildByLabel('leaderboard-friends', true)!.visible).toBe(true);
  click(stage, 'Return'); finish(entry(50, 3, 'me', 'old'));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(stage.getChildByLabel('pause-leaderboard', true)).toBeNull();
  expect(data.leaderboards.submitScore).not.toHaveBeenCalled(); shell.destroy(); session.destroy();
});
