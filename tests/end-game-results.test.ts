import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Application, CanvasTextMetrics, Container, Graphics, Rectangle, Text, Sprite, Texture, TextureSource, type Ticker, type FederatedPointerEvent } from 'pixi.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RunStatistics, recoverContinuedRun, type EndGameServices } from '../src/application/EndGame';
import { PlaySession, GAME_OVER_HOLD_MS } from '../src/application/PlaySession';
import { createGame, attemptShift, legalMoves, findMatches, type GameState } from '../src/domain';
import { PixiShell } from '../src/presentation/PixiShell';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { LocalPersonalRecords } from '../src/platform/PersonalRecords';
import { COMPANION_DANCE_MS } from '../src/presentation/CompanionMotion';

beforeEach(() => { vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({ width: String(text).length * Number(style.fontSize) * .6, height: Number(style.fontSize) * 1.2 } as ReturnType<typeof CanvasTextMetrics.measureText>)); });
afterEach(() => { vi.mocked(CanvasTextMetrics.measureText).mockRestore(); vi.unstubAllGlobals(); });

function ended(services?: EndGameServices) {
  const state = { ...createGame(72), score: 12345, gameOver: true };
  const session = new PlaySession(state, undefined, { endGame: services });
  session.update(GAME_OVER_HOLD_MS);
  return session;
}
it('reports settled score, uncapped level and whole-run combo, using depth or simultaneous groups', () => {
  let state = createGame(72);
  const stats = new RunStatistics(state);
  let maximum = 0;
  for (let i = 0; i < 5 && !state.gameOver; i++) {
    const move = attemptShift(state, legalMoves(state.board)[0]);
    if (!move.accepted) throw new Error('Expected legal move');
    maximum = Math.max(maximum, ...move.events.filter(e => e.type === 'clear').map(e => Math.max(e.cascade, e.score!.groups.length)));
    stats.accepted(move.state, move.events); state = move.state;
  }
  const high = { ...state, director: { ...state.director, level: 53 } };
  stats.accepted(high, []);
  const first = stats.result(high, false), continued = stats.result(high, true);
  expect(first).toMatchObject({ score: state.score, maxCombo: maximum, maxLevel: 53, continued: false });
  expect(continued.runId).toBe(first.runId);
  const session = new PlaySession({ ...high, gameOver: true });
  expect(session.results).toBeUndefined(); session.update(GAME_OVER_HOLD_MS - 1);
  expect(session.results).toBeUndefined(); session.update(1);
  expect(session.results).toMatchObject({ score: state.score, maxLevel: 53, maxCombo: 0 });
});
it('removes ice and shuffles to a stable legal board while preserving score, stars, level and identities', () => {
  const state = ended().state;
  const pieces = Object.fromEntries(Object.entries(state.board.pieces).map(([id, p], i) => [id, { ...p, locked: true, starred: i === 0 }]));
  const frozen: GameState = { ...state, board: { ...state.board, pieces } };
  const recovered = recoverContinuedRun(frozen);
  expect(recovered.score).toBe(frozen.score); expect(recovered.director).toBe(frozen.director);
  expect(recovered.nextId).toBe(frozen.nextId); expect(recovered.colors).toBe(frozen.colors);
  expect(recovered.gameOver).toBe(false); expect(findMatches(recovered.board)).toHaveLength(0);
  expect(legalMoves(recovered.board).length).toBeGreaterThan(0);
  for (const [id, p] of Object.entries(pieces)) expect(recovered.board.pieces[id]).toEqual({ ...p, locked: false });
  expect(Object.values(frozen.board.pieces).every(p => p.locked)).toBe(true);
});
it.each(['unavailable', 'cancelled', 'failed'] as const)('%s grants nothing and retains eligibility', async result => {
  const reward = vi.fn(async () => result), session = ended({ rewardedContinue: reward }), before = session.state;
  expect(await session.requestContinue()).toBe(false); expect(session.state).toBe(before);
  expect(session.continueAvailable).toBe(true); expect(session.results?.continued).toBe(false);
});
it('serializes duplicate requests, grants once, and preserves the run across recovery', async () => {
  let finish!: (r: 'completed') => void;
  const reward = vi.fn(() => new Promise<'completed'>(resolve => { finish = resolve; }));
  const session = ended({ rewardedContinue: reward }), runId = session.results!.runId;
  const request = session.requestContinue(); expect(session.continuePending).toBe(true);
  expect(await session.requestContinue()).toBe(false); expect(reward).toHaveBeenCalledOnce();
  finish('completed'); expect(await request).toBe(true);
  expect(session.state.gameOver).toBe(false); expect(session.results).toBeUndefined();
  expect(session.continueAvailable).toBe(false); expect(await session.requestContinue()).toBe(false);
  expect(session.begin(1, .5, .5)).toBe(true); session.cancel();
  expect(runId).toBeTruthy();
});
it('ignores late completion after destruction and retains an earned reward across manual pause', async () => {
  for (const dispose of [false, true]) {
    let finish!: (r: 'completed') => void;
    const reward = vi.fn(() => new Promise<'completed'>(resolve => { finish = resolve; }));
    const session = ended({ rewardedContinue: reward }), before = session.state;
    const request = session.requestContinue(); if (dispose) session.destroy(); else session.pause();
    finish('completed'); expect(await request).toBe(false); expect(session.state).toBe(before);
    if (!dispose) { session.resume(); expect(await session.requestContinue()).toBe(true); expect(reward).toHaveBeenCalledOnce(); }
  }
});
it('handles rejection without consuming Continue and keeps absent services unavailable', async () => {
  const session = ended({ rewardedContinue: async () => { throw new Error('offline'); } });
  expect(await session.requestContinue()).toBe(false); expect(session.continueAvailable).toBe(true);
  expect(session.continueMessage).toContain('interrupted');
  expect(ended().continueAvailable).toBe(false); expect(await ended().requestContinue()).toBe(false);
});
function all(root: Container): Container[] { return root.children.flatMap(c => [c, ...all(c)]); }
it('presents results in Pixi only after the existing timeline and wires Restart and Continue', async () => {
  const stage = new Container(), ticker = { add: vi.fn(), remove: vi.fn() };
  const app = { stage, ticker, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  const shell = new PixiShell(app), restart = vi.fn();
  const session = new PlaySession({ ...createGame(72), score: 12345, gameOver: true }, undefined, { endGame: { rewardedContinue: async () => 'completed' } });
  shell.board(session, vi.fn(), restart, vi.fn());
  const tick = ticker.add.mock.calls[0][0] as (t: Ticker) => void;
  tick({ deltaMS: GAME_OVER_HOLD_MS - 1 } as Ticker);
  expect(all(stage).some(c => c.label === 'end-game-results')).toBe(false);
  tick({ deltaMS: 1 } as Ticker);
  const overlay = all(stage).find(c => c.label === 'end-game-results')!;
  expect(all(overlay).filter(c => c instanceof Text).map(c => (c as Text).text)).toContain('Score 12345');
  all(overlay).find(c => c.label === 'control:Restart')!.emit('pointertap', {} as FederatedPointerEvent);
  expect(restart).toHaveBeenCalledOnce();
  all(overlay).find(c => c.label === 'control:Continue · Watch ad')!.emit('pointertap', {} as FederatedPointerEvent);
  await vi.waitFor(() => expect(session.state.gameOver).toBe(false));
  tick({ deltaMS: 1 } as Ticker); expect(overlay.destroyed).toBe(true);
  shell.destroy(); session.destroy();
});
it('exposes a development top control that enters the normal losing flow', () => {
  const stage = new Container(), ticker = { add: vi.fn(), remove: vi.fn() };
  const app = { stage, ticker, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  const shell = new PixiShell(app), session = new PlaySession(createGame(72));
  shell.board(session, vi.fn(), vi.fn(), vi.fn());
  const control = all(stage).find(c => c.label === 'control:End game (test)');
  expect(control).toBeTruthy();
  control!.emit('pointertap', {} as FederatedPointerEvent);
  expect(session.state.gameOver).toBe(true);
  shell.destroy(); session.destroy();
});
function warmArt() {
  const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
  manifest.assets.push({ id: 'companion_warm', file: 'companion.png', width: 256, height: 256, anchor: [.5, .5] });
  const textures = Object.fromEntries(manifest.assets.map(s => [s.id, new Texture({ source: new TextureSource({ width: s.width, height: s.height }) })]));
  return { art: new PolarArt(manifest, textures, 'soft-penguins'), textures };
}
it('centers a visible play triangle beside Continue in Warm Morning without shrinking the hit area', async () => {
  const app = { stage: new Container(), ticker: { add: vi.fn(), remove: vi.fn() }, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  const rewardedContinue = vi.fn(async () => 'completed' as const);
  const session = ended({ rewardedContinue });
  const shell = new PixiShell(app, warmArt().art);
  const overlay = shell['endGame'](session, vi.fn());
  const button = overlay.getChildByLabel('control:Continue · Watch ad')!;
  const glyph = button.getChildByLabel('icon:play') as Graphics;
  const label = button.children.find(child => child instanceof Text)!;
  expect(glyph).toBeInstanceOf(Graphics);
  expect(glyph.visible).toBe(true);
  expect(glyph.eventMode).toBe('none');
  expect([glyph.width, glyph.height, glyph.y]).toEqual([12, 16, 21]);
  expect(glyph.x + glyph.width).toBeLessThan(label.x - label.width / 2);
  expect(glyph.x).toBeGreaterThan(0);
  expect(glyph.x + label.x + label.width / 2).toBeCloseTo(300);
  expect(button.hitArea).toEqual(new Rectangle(0, 0, 300, 42));
  button.emit('pointertap', {} as FederatedPointerEvent);
  await vi.waitFor(() => expect(session.state.gameOver).toBe(false));
  expect(rewardedContinue).toHaveBeenCalledOnce();
  shell.destroy(); session.destroy();
});
it.each([
  [false, 3650, 3, 4, 'New Best Level!'],
  [true, 3650, 3, 4, 'New Best Level!'],
  [false, 4000, 3, 4, 'New Best Score!'],
  [false, 3650, 1, 4, 'New Best Combo!'],
  [false, 3675, 1, 1, 'Nice run!\nReady for another?'],
] as const)('places scores left and celebrates the highest priority best, reduced=%s score=%s level=%s combo=%s', async (reduced, score, maxLevel, maxCombo, expectedMessage) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const { art, textures } = warmArt();
  const app = { stage: new Container(), ticker: { add: vi.fn(), remove: vi.fn() }, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  const stored = new Map<string, string>();
  const records = new LocalPersonalRecords({ getItem: key => stored.get(key) ?? null, setItem: (key, value) => { stored.set(key, value); } } as Storage);
  for (const [index, score] of [1675, 1575, 300, 3675, 3650].entries()) await records.recordRun({ runId: `old-${index}`, score, maxLevel: 1, maxCombo: 1, updatedAt: index });
  const session = ended();
  vi.spyOn(session, 'results', 'get').mockReturnValue({ runId: 'current', score, maxLevel, maxCombo, continued: false });
  const shell = new PixiShell(app, art);
  shell['leaderboardData'] = { records };
  const overlay = shell['endGame'](session, vi.fn());
  const personal = overlay.getChildByLabel('leaderboard-personal')!;
  await vi.waitFor(() => expect(personal.children).toHaveLength(6));
  const rows = personal.children as Text[];
  const scores = [3675, 3650, 1675, 1575, 300, score].sort((a, b) => b - a);
  expect(rows.map(row => row.text)).toEqual(scores.map((value, index) => `${index + 1}.  ${value.toLocaleString()}`));
  expect(rows.map(row => [row.x, row.y, row.anchor.x])).toEqual(rows.map((_, index) => [8, index * 20, 0]));
  expect(personal.x).toBe(48); expect(personal.pivot.x).toBe(0);
  expect(rows.every(row => row.x + row.width <= 150)).toBe(true);
  const highlighted = rows.filter(row => row.label === 'leaderboard-current-score');
  expect(highlighted).toHaveLength(1); expect(highlighted[0]).toBe(rows[scores.lastIndexOf(score)]);
  const regular = rows.find(row => row !== highlighted[0])!;
  expect(highlighted[0].style.fill).not.toEqual(regular.style.fill);
  for (const [kind, improved] of [['level', maxLevel > 1], ['combo', maxCombo > 1]] as const) {
    const value = overlay.getChildByLabel(`result-${kind}-value`, true) as Text;
    expect(value.style.fill).toEqual(improved ? highlighted[0].style.fill : regular.style.fill);
  }
  const companion = overlay.getChildByLabel('results-companion')!;
  expect(companion.x).toBe(275); expect(companion.y).toBe(414);
  expect((companion.getChildByLabel('results-companion-message') as Text).text).toBe(expectedMessage);
  const dancer = companion.getChildByLabel('companion_warm') as Sprite;
  expect(dancer.texture).toBe(textures.companion_warm); expect(dancer.width).toBe(96); expect(dancer.height).toBe(96);
  session.update(175); shell['updateEndGame'](overlay, session);
  expect(dancer.y < 16).toBe(!reduced && expectedMessage.startsWith('New Best'));
  const pose = [dancer.x, dancer.y, dancer.scale.x, dancer.scale.y, dancer.rotation];
  session.pause(); session.update(1000); shell['updateEndGame'](overlay, session);
  expect([dancer.x, dancer.y, dancer.scale.x, dancer.scale.y, dancer.rotation]).toEqual(pose);
  session.resume(); session.update(COMPANION_DANCE_MS - 175); shell['updateEndGame'](overlay, session);
  expect(dancer.y).toBe(16); expect(dancer.rotation).toBe(0);
  expect(rows.every(row => !/New Best|THIS RUN|🐧/.test(row.text))).toBe(true);
  const friends = overlay.getChildByLabel('leaderboard-friends')!;
  expect(friends.visible).toBe(false);
  overlay.getChildByLabel('control:Friends')!.emit('pointertap', {} as FederatedPointerEvent);
  expect(personal.visible).toBe(false); expect(friends.visible).toBe(true);
  shell.destroy(); session.destroy();
});
