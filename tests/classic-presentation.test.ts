import { Application, CanvasTextMetrics, Container, Text, type FederatedPointerEvent, type Ticker } from 'pixi.js';
import './pixi-filter-context';
import { describe, expect, it, vi } from 'vitest';
import { GAME_OVER_HOLD_MS, PlaySession, applyEvent, eventAnticipationMs, eventDuration, eventFeedback } from '../src/application/PlaySession';
import { attemptShift, createGame as createCurrentGame, legalMoves, type Board, type GameState, type Shift } from '../src/domain';
import { gameplayHud, projectTiles } from '../src/presentation/playProjection';
import { PixiShell } from '../src/presentation/PixiShell';

// Historical stage fixtures use the explicit eight-color control; star Classic has dedicated tests.
const createGame: typeof createCurrentGame = (seed, colors, options) => createCurrentGame(seed, colors, { maxColors: 8, ...options });

function drag(s: PlaySession, move: Shift) {
  const x = move.axis === 'column' ? move.index + 0.5 : 0.5;
  const y = move.axis === 'row' ? move.index + 0.5 : 0.5;
  s.begin(1, x, y); s.move(1, x + (move.axis === 'row' ? move.offset : 0), y + (move.axis === 'column' ? move.offset : 0)); s.end(1);
}
function lock(board: Board, ids: string[]): Board {
  return { ...board, pieces: Object.fromEntries(Object.values(board.pieces).map(piece => [piece.id, { ...piece, locked: ids.includes(piece.id) }])) };
}
function mature(game: GameState): GameState {
  return { ...game, director: { ...game.director, activeColors: 8, difficultyStage: 9, lockCap: 8,
    pressure: 10000, lockTarget: 5, movesUntilStage: null, graceMovesRemaining: 0 } };
}
function placementMove(eligible: boolean) {
  for (let seed = 1; seed <= 100; seed++) {
    const game = mature(createGame(seed));
    for (const move of legalMoves(game.board)) {
      const result = attemptShift(game, move);
      if (result.accepted && result.lockEligible === eligible && (!eligible || result.events.some(event => event.type === 'lock'))) return { game, move, result };
    }
  }
  throw new Error('Missing lock-eligibility fixture');
}
function terminalMove() {
  for (let seed = 1; seed <= 100; seed++) {
    const initial = mature(createGame(seed));
    const game = { ...initial, board: lock(initial.board, ['p7', 'p14', 'p21', 'p28', 'p35']), director: { ...initial.director, pressure: 0 } };
    for (const move of legalMoves(game.board)) {
      const result = attemptShift(game, move);
      if (result.state.gameOver && result.events.filter(event => event.type === 'clear').length > 1) return { game, move, result };
    }
  }
  throw new Error('Missing terminal fixture');
}

describe('Classic gameplay projection', () => {
  it('keeps the displayed score at move-start until replay while feedback retains exact awarded values', () => {
    const s = new PlaySession({ ...createGame(1), score: 12345 });
    expect(gameplayHud(s).score).toBe('Score 12345');
    const before = s.state, move = legalMoves(before.board)[0], result = attemptShift(before, move);
    drag(s, move);
    expect(gameplayHud(s).score).toBe(`Score ${before.score}`);
    s.update(130);
    expect(gameplayHud(s).scoreFeedback).toBe(`+${result.events[1].scoreDelta}`);
    const clear = result.events[1];
    expect(eventFeedback({ ...clear, cascade: 2, scoreDelta: 777, score: { ...clear.score!, cascadeMultiplier: 1.5 } }))
      .toEqual([{ kind: 'score', text: '+777' }]);
    s.update(100000); s.update(1200); expect(gameplayHud(s).scoreFeedback).toBe('');
    expect(gameplayHud(s).score).toBe(`Score ${result.state.score}`);
  });
  it.each(['row', 'column'] as const)('rejects a locked %s before any preview, with brief feedback and unchanged authority', axis => {
    const game = createGame(2), s = new PlaySession({ ...game, board: lock(game.board, ['p7']) }), before = s.state;
    s.begin(1, 1.5, 1.5); s.move(1, axis === 'row' ? 2.5 : 1.5, axis === 'column' ? 2.5 : 1.5);
    expect(s.frame.preview).toBeUndefined(); expect(s.frame.blocked!.lockIds).toContain('p7');
    s.end(1); expect(s.state).toBe(before); expect(s.locked).toBe(true); s.update(320); expect(s.locked).toBe(false);
    s.update(1200); expect(gameplayHud(s).notice).toBe('');
  });
  it('replays a same-ID lock once in place, fades its shackle in and retains it by identity during gravity', () => {
    const { game, result } = placementMove(true);
    expect(result.events.filter(e => e.type === 'clear')).toHaveLength(1);
    expect(result.events.find(e => e.type === 'clear')!.score!.groups.map(g => g.ids.length)).toEqual([3]);
    const event = result.events.find(e => e.type === 'lock')!;
    expect(event).toBeDefined();
    let before = game.board;
    for (const e of result.events) { if (e === event) break; before = applyEvent(before, e); }
    const after = applyEvent(before, event), id = event.added[0].id;
    expect(event.removed[0].id).toBe(id); expect(after.cells).toEqual(before.cells);
    const tiles = projectTiles({ board: before, transition: { event, after, progress: 0.5 } });
    expect(tiles).toHaveLength(36);
    expect(tiles.filter(t => t.id === id)).toHaveLength(1);
    const locked = tiles.find(t => t.id === id)!;
    expect(locked.locked).toBe(true); expect(locked.lockAlpha).toBe(0.5);
    expect(locked.y).toBe(Math.floor(after.cells.indexOf(id) / 6));
    // Identity projection follows the domain destination rather than storing a cell-owned lock.
    const from = after.cells.indexOf(id), destination = (from + 6) % 36, cells = [...after.cells];
    [cells[from], cells[destination]] = [cells[destination], cells[from]];
    const moved = projectTiles({ board: after, transition: { event: { ...event, type: 'gravity', added: [], removed: [] }, after: { ...after, cells }, progress: 1 } });
    expect(moved.find(t => t.id === id)).toMatchObject({ locked: true, x: destination % 6, y: Math.floor(destination / 6) });
  });
  it('finishes clear/refill/lock before zero-delay director metadata and keeps the input lock throughout animation', () => {
    const { game, move, result } = placementMove(true), s = new PlaySession(game);
    drag(s, move); s.update(130);
    let board = applyEvent(game.board, result.events[0]);
    for (const event of result.events.slice(1)) {
      if (!eventDuration(event)) { board = applyEvent(board, event); continue; }
      if(eventAnticipationMs(event))s.update(eventAnticipationMs(event));
      expect(s.locked).toBe(true); expect(s.begin(2, 0.5, 0.5)).toBe(false);
      expect(s.frame.transition?.event).toEqual(event); expect(s.frame.board).toEqual(board);
      board = applyEvent(board, event);
      if (event.type==='lock') {
        expect(eventDuration(event)).toBe(400);
        s.update(399); expect(s.locked).toBe(true);expect(s.begin(2,.5,.5)).toBe(false);
        expect(s.frame.transition?.progress).toBeCloseTo(399/400);
        s.pause(); const frozen=s.frame; s.update(1000); expect(s.frame).toEqual(frozen); s.resume();
        s.update(1);
      } else s.update(eventDuration(event));
    }
    expect(s.frame.board).toEqual(result.state.board); expect(s.locked).toBe(result.state.gameOver);
    expect(s.locked).toBe(false); expect(s.begin(2,.5,.5)).toBe(true); s.cancel(2);
    expect(s.feedback.some(n => n.kind === 'lock')).toBe(true);
    expect(s.frame.transition).toBeUndefined();
  });
  it('keeps skillful-move score feedback without falsely announcing a postponed lock', () => {
    const { game, move, result } = placementMove(false), s = new PlaySession(game);
    expect(result.events.some(event => event.type === 'lock')).toBe(false);
    drag(s, move); s.update(100000);
    expect(s.state).toEqual(result.state);
    expect(s.feedback.some(feedback => feedback.kind === 'lock')).toBe(false);
    expect(s.feedback.some(feedback => feedback.kind === 'score')).toBe(true);
    expect(s.state.director.lockTarget).toBe(game.director.lockTarget);
  });
  it('announces a new color from director metadata, without exposing pressure or locking for a notification', () => {
    const initial = createGame(3), game = { ...initial, director: { ...initial.director, movesUntilStage: 1 } };
    const s = new PlaySession(game); drag(s, legalMoves(game.board)[0]); s.update(100000);
    expect(gameplayHud(s).notice).toBe('New color!'); expect(s.state.director.activeColors).toBe(7);
    expect(s.locked).toBe(false); s.pause(); s.update(1500); expect(gameplayHud(s).notice).toBe('New color!');
    s.resume(); s.update(1200); expect(gameplayHud(s).notice).toBe('');
  });
  it('finishes the full cascade then runs the terminal exit for exactly4150ms, freezing both clocks on pause', () => {
    const { game, move, result } = terminalMove(), s = new PlaySession(game); drag(s, move);
    const replayMs = 130 + result.events.slice(1).reduce((sum, event) => sum + eventAnticipationMs(event) + eventDuration(event), 0);
    expect(s.state.gameOver).toBe(true); expect(s.gameOverReady).toBe(false); expect(s.locked).toBe(true);
    s.pause(); s.update(100000); expect(s.gameOverReady).toBe(false); s.resume();
    s.update(replayMs - 1); expect(s.frame.transition).toBeDefined(); expect(s.gameOverReady).toBe(false);
    s.update(1); expect(s.frame.transition).toBeUndefined(); expect(s.frame.board).toEqual(result.state.board);
    expect(s.gameOverReady).toBe(false); expect(s.begin(1, 1, 1)).toBe(false);
    s.update(GAME_OVER_HOLD_MS - 1); expect(s.gameOverReady).toBe(false);
    s.pause(); s.update(100000); expect(s.gameOverReady).toBe(false); s.resume(); s.update(1);
    expect(s.gameOverReady).toBe(true); expect(s.begin(1, 1, 1)).toBe(false);
    const state = s.state; s.end(1); expect(s.state).toBe(state); expect(s.frame.board).toEqual(state.board);
    s.destroy(); expect(s.gameOverReady).toBe(false); expect(s.feedback).toEqual([]);
    expect(new PlaySession().state.score).toBe(0);
  });
  it('applies only replay overshoot to the terminal hold, independently of update partitioning', () => {
    const { game, move, result } = terminalMove();
    const replayMs = 130 + result.events.slice(1).reduce((sum, event) => sum + eventDuration(event), 0);
    const combined = new PlaySession(game), split = new PlaySession(game);
    drag(combined, move); drag(split, move);
    combined.update(replayMs + GAME_OVER_HOLD_MS - 1); split.update(replayMs); split.update(GAME_OVER_HOLD_MS - 1);
    for (const s of [combined, split]) {
      expect(s.frame.board).toEqual(result.state.board); expect(s.gameOverReady).toBe(false);
      expect(s.begin(2, 1, 1)).toBe(false); s.update(1); expect(s.gameOverReady).toBe(true);
    }
  });
  it('renders a single Pixi terminal overlay with final score, blocks the background, and tears it down on navigation', () => {
    // CPU scene test: supply deterministic text metrics; actual font/raster proof is browser-owned.
    const metrics=vi.spyOn(CanvasTextMetrics,'measureText').mockReturnValue({width:90,height:30} as ReturnType<typeof CanvasTextMetrics.measureText>);
    const callbacks = new Set<(ticker: Ticker) => void>();
    const stage = new Container();
    const app = { stage, screen: { width: 390, height: 680 }, renderer: { on: vi.fn(), off: vi.fn() },
      ticker: { add: (fn: (ticker: Ticker) => void) => callbacks.add(fn), remove: (fn: (ticker: Ticker) => void) => callbacks.delete(fn) } } as unknown as Application;
    const shell = new PixiShell(app), { game, move } = terminalMove(), session = new PlaySession(game);
    const menu = vi.fn(), restart = vi.fn(); shell.board(session, menu, restart, vi.fn());
    const content = stage.children[0] as Container;
    const allText = (parent: Container): string[] => parent.children.flatMap(c => !c.visible ? [] : c instanceof Text ? [c.text] : c instanceof Container ? allText(c) : []);
    expect(allText(content)).toContain(game.score.toLocaleString('en-US'));
    drag(session, move); expect(allText(content)).not.toContain('No moves left');
    const replayMs = 130 + attemptShift(game, move).events.slice(1).reduce((sum, event) => sum + eventDuration(event), 0);
    for (const tick of callbacks) tick({ deltaMS: replayMs + GAME_OVER_HOLD_MS - 1 } as Ticker);
    expect(allText(content)).not.toContain('No moves left');
    for (const tick of callbacks) tick({ deltaMS: 1 } as Ticker);
    expect(allText(content).filter(t => t === 'No moves left')).toHaveLength(1);
    expect(allText(content)).toContain(`Final score: ${session.state.score}`);
    expect(allText(content)).toContain(session.state.score.toLocaleString('en-US'));
    const overlay = content.children.at(-1) as Container;
    expect(overlay.eventMode).toBe('static'); expect(overlay.hitArea?.contains(30, 300)).toBe(true);
    const newGame = overlay.children.find(c => c instanceof Container && allText(c).includes('New Game'))!;
    newGame.emit('pointertap', {} as FederatedPointerEvent); expect(restart).toHaveBeenCalledOnce();
    const menuButton = overlay.children.find(c => c instanceof Container && allText(c).includes('Menu'))!;
    menuButton.emit('pointertap', {} as FederatedPointerEvent); expect(menu).toHaveBeenCalledOnce();
    shell.paused(() => {}); expect(callbacks.size).toBe(0); expect(overlay.destroyed).toBe(true);
    shell.board(session, menu, restart, vi.fn()); expect(allText(content).filter(t => t === 'No moves left')).toHaveLength(1);
    shell.menu(() => {}, () => {}); expect(callbacks.size).toBe(0); expect(allText(content)).not.toContain('No moves left');
    shell.destroy(); metrics.mockRestore(); expect(app.renderer.off).toHaveBeenCalledOnce();
  });
});
