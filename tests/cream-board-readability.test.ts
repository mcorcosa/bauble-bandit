import './pixi-filter-context';
import { Application, Container, Texture, TextureSource, type Ticker } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { createGame } from '../src/domain';
import { BAUBLE_PERSPECTIVE } from '../src/presentation/BaubleBoardPerspective';
import { PENGUIN_TEXTURES, PolarArt } from '../src/presentation/PolarArt';
import { PixiBoard } from '../src/presentation/PixiBoard';

afterEach(() => vi.unstubAllGlobals());

test.each([false, true])('cream blocked feedback keeps authority and foreground survives view rebuilding, reduced=%s', reduced => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const game = createGame(72), id = game.board.cells[0]!;
  const session = new PlaySession({ ...game, board: { ...game.board,
    pieces: { ...game.board.pieces, [id]: { ...game.board.pieces[id], locked: true } } } });
  const initial = session.state;
  const ids = [...Object.values(PENGUIN_TEXTURES), 'tile_shadow_soft', 'lock_overlay_ice'];
  const art = new PolarArt({ version: 1, nominalDensity: 2,
    assets: ids.map(id => ({ id, file: '', width: 128, height: 128, anchor: [.5, .5] })) },
    Object.fromEntries(ids.map(id => [id, new Texture({ source: new TextureSource({ width: 128, height: 128 }) })])),
    'bauble-bandit');
  const foreground = new Container({ label: 'baked-board-foreground' });
  const score = foreground.addChild(new Container({ label: 'baked-score-labels' }));
  const separation = foreground.addChild(new Container({ label: 'baked-score-separation' }));
  const root = new Container();
  root.addChild(foreground);
  const layer = {
    root, projection: BAUBLE_PERSPECTIVE, update: () => true,
    detach: () => { root.addChild(foreground); }, destroy: () => {},
    hasReplacement: () => true, arrivalArt: () => ({ body: Texture.EMPTY, star: Texture.EMPTY, density: 1 }),
  };
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const app = { ticker, renderer: { resolution: 1 } } as unknown as Application;
  const parent = new Container();
  const outer = new Container();
  outer.addChild(parent, new Container({ label: 'collection-hud-fx' }));
  const make = () => new PixiBoard(app, parent, session, undefined, art, undefined, undefined, undefined, layer);
  const first = make(), board = parent.children[0];
  expect(foreground.parent).toBe(board);
  expect(foreground.zIndex).toBeGreaterThan(board.getChildByLabel('idle-hint-arrow')!.zIndex);
  expect(foreground.zIndex).toBeGreaterThan(board.getChildByLabel('blocker-break-front')!.zIndex);
  const scoreLayer = outer.getChildByLabel('baked-score-foreground')!;
  expect(score.parentRenderLayer).toBe(scoreLayer);
  expect(separation.parentRenderLayer).toBe(scoreLayer);
  expect(score.parent).toBe(foreground);
  session.begin(1, .5, .5); session.move(1, .8, .5);
  const tick = ticker.add.mock.calls[0][0] as (ticker: Ticker) => void;
  tick({ deltaMS: 80 } as Ticker);
  expect(board.getChildByLabel('frozen-speech')!.visible).toBe(false);
  expect(session.frame.blocked?.nearestId).toBe(id);
  expect(session.state).toBe(initial);
  first.destroy();
  expect(scoreLayer.destroyed).toBe(true);
  expect(score.parentRenderLayer).toBeNull();
  expect(foreground.destroyed).toBe(false);
  expect(foreground.parent).toBe(root);
  const second = make();
  expect(foreground.parent).toBe(parent.children[0]);
  second.destroy();
});
