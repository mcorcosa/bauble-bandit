import { type Application, Assets, Container, Sprite, Texture, TextureSource, type Ticker } from 'pixi.js';
import './pixi-filter-context';
import { expect, it, vi } from 'vitest';
import { loadBoosterOverlays } from '../scripts/booster-sandbox';
import bombImage from '../scripts/assets/booster-sandbox/bauble-bomb.png';
import crossburstImage from '../scripts/assets/booster-sandbox/crossburst.png';
import colorSweepImage from '../scripts/assets/booster-sandbox/color-sweep.png';
import { BoosterSandboxPlayback } from '../src/application/BoosterSandboxPlayback';
import { SIZE } from '../src/domain';
import { BOARD_CELL } from '../src/presentation/layout';
import { MatchScores } from '../src/presentation/MatchScores';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { PENGUIN_TEXTURES, PolarArt } from '../src/presentation/PolarArt';

function texture(width: number, height = width): Texture {
  return new Texture({ source: new TextureSource({ width, height }) });
}

it.each([['bomb', bombImage], ['crossburst', crossburstImage], ['color-sweep', colorSweepImage]] as const)(
  'renders the approved %s texture on the match anchor, settled tile and clipped swipe copies', async (kind, image) => {
    const images = [bombImage, crossburstImage, colorSweepImage];
    const loaded = Object.fromEntries(images.map(url => [url, texture(192)]));
    const load = vi.spyOn(Assets, 'load').mockResolvedValue(loaded);
    const overlays = await loadBoosterOverlays();
    expect(load).toHaveBeenCalledWith(images);
    load.mockRestore();
    const colorLayers = [...Object.values(PENGUIN_TEXTURES), 'tile_shadow_soft', 'lock_overlay_ice'];
    const assets = colorLayers.map(id => ({ id, file: '', width: 128, height: 128, anchor: [.5, .5] as [number, number] }));
    const art = new PolarArt({ version: 1, nominalDensity: 2, assets },
      Object.fromEntries(colorLayers.map(id => [id, texture(128)])), 'bauble-bandit');
    const scores = new MatchScores('bauble-bandit');
    vi.spyOn(scores, 'clear').mockImplementation(() => {});
    const ticker = { add: vi.fn(), remove: vi.fn() };
    const app = { ticker } as unknown as Application;
    const parent = new Container();
    const playback = new BoosterSandboxPlayback(false, () => {});
    const view = new PixiBoard(app, parent, playback, undefined, art, scores, undefined, overlays);
    const root = parent.children[0];
    const pool = root.getChildByLabel('tile-pool')!;
    const tick = ticker.add.mock.calls[0][0] as (ticker: Ticker) => void;
    const center = (i: number) => [i % SIZE + .5, Math.floor(i / SIZE) + .5] as const;
    expect(playback.suggest(kind)).toBeDefined();
    const hint = playback.frame.hint!;
    expect(playback.begin(1, ...center(hint.source))).toBe(true);
    playback.move(1, ...center(hint.destination));
    playback.end(1);
    tick({ deltaMS: 1 } as Ticker);
    const event = playback.frame.transition!.event;
    expect(event.type).toBe('clear');
    const earned = event.added.find(piece => piece.booster === kind)!;
    const anchor = event.cells.find(cell => cell.after === earned.id)!.cell;
    const tiles = () => pool.children.filter(tile => tile.visible && tile.label === earned.id);
    const check = (tile: Container) => {
      const body = tile.getChildByLabel('piece_red');
      const overlay = tile.getChildByLabel('booster-overlay');
      if (!(body instanceof Sprite) || !(overlay instanceof Sprite)) throw new Error('Expected the body and booster overlay sprites');
      expect(body.texture).toBe(art.penguin(earned.color));
      expect(overlay.texture).toBe(loaded[image]);
      expect(overlay.visible).toBe(true);
      expect([overlay.width, overlay.height]).toEqual([BOARD_CELL, BOARD_CELL]);
      expect([overlay.x, overlay.y, overlay.anchor.x, overlay.anchor.y]).toEqual([0, 0, .5, .5]);
      expect(tile.children.indexOf(overlay)).toBe(tile.children.indexOf(body) + 1);
    };
    const forming = tiles()[0];
    expect([forming.x, forming.y]).toEqual([(anchor.column + .5) * BOARD_CELL, (anchor.row + .5) * BOARD_CELL]);
    check(forming);
    tick({ deltaMS: 60_000 } as Ticker);
    expect(tiles()).toHaveLength(1);
    check(tiles()[0]);
    const position = playback.state.board.cells.indexOf(earned.id);
    const [x, y] = center(position);
    expect(playback.begin(2, x, y)).toBe(true);
    playback.move(2, x + .5, y);
    tick({ deltaMS: 1 } as Ticker);
    expect(tiles()).toHaveLength(2);
    expect(Math.abs(tiles()[0].x - tiles()[1].x)).toBe(SIZE * BOARD_CELL);
    expect(pool.mask).toBe(root.getChildByLabel('board-clip'));
    for (const tile of tiles()) check(tile);
    view.destroy();
    expect(loaded[image].destroyed).toBe(false);
  },
);
