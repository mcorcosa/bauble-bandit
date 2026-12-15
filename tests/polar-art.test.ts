import { lockPose } from '../src/presentation/lockFeedback';
import { readFileSync } from 'node:fs';
import './pixi-filter-context';
import { brandFixture } from './brand-fixture';
import { Application, CanvasTextMetrics, ColorMatrixFilter, Container, Graphics, NineSliceSprite, Sprite, Text, Texture, TextureSource, type FederatedPointerEvent, type Ticker } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPolarArt, PolarArt, POLAR_IDS, PENGUIN_TEXTURES, type PolarManifest } from '../src/presentation/PolarArt';
import { PixiBoard, TILE_POOL_SIZE } from '../src/presentation/PixiBoard';
import { PixiShell } from '../src/presentation/PixiShell';
import { PlaySession, type PlayFrame } from '../src/application/PlaySession';
import { DEFAULT_COLORS, type ResolutionEvent } from '../src/domain';

const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
// CPU scene construction has no browser canvas; raster checks are browser-owned.
beforeEach(() => { vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
  width: String(text).length * Number(style.fontSize) * .6, height: Number(style.fontSize) * 1.2,
} as ReturnType<typeof CanvasTextMetrics.measureText>)); });
afterEach(() => { vi.mocked(CanvasTextMetrics.measureText).mockRestore(); });
function fixture(skin: 'penguins' | 'bubbles' = 'penguins') {
  const textures = Object.fromEntries(manifest.assets.map(spec => [spec.id, new Texture({ source: new TextureSource({ width: spec.width, height: spec.height }) })]));
  const art = new PolarArt(manifest, textures, skin);
  const stage = new Container(), ticker = { add: vi.fn(), remove: vi.fn() };
  const app = { stage, ticker, screen: { width: 780, height: 1360 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  return { art, textures, stage, ticker, app };
}
function descendants(parent: Container): Container[] { return parent.children.flatMap(child => [child, ...descendants(child)]); }

describe('good-v1 runtime contract', () => {
  it.each(['penguins', 'bubbles'] as const)('%s lock keeps60px bodies with skin-specific saturation through application and final state', skin => {
    const f=fixture(skin), parent=new Container(), before=new PlaySession().state.board;
    const id=before.cells[0]!, original=before.pieces[id], replacement={...original,locked:true};
    const after={...before,pieces:{...before.pieces,[id]:replacement}};
    const event:ResolutionEvent={type:'lock',cascade:1,cells:[],movements:[],removed:[original],added:[replacement],scoreDelta:0};
    let frame:PlayFrame={board:before,transition:{event,after,progress:0}};
    const session = new PlaySession();
    vi.spyOn(session, 'frame', 'get').mockImplementation(() => frame);
    const board=new PixiBoard(f.app,parent,session,()=>{},f.art);
    const pool=parent.children[0].children.find(c=>c.label==='tile-pool')!, slot=pool.children[0];
    const shadow=slot.children[0] as Sprite,body=slot.children[1] as Sprite,ice=slot.children.find(child=>child.label==='lock_overlay_ice') as Sprite;
    expect(slot.children.map(c=>c.label)).toEqual(['tile_shadow_soft','piece_red','potential-match-wing','potential-match-wing','potential-match-frame','lock_overlay_ice','lock-edge-flash','lock-fleck','lock-fleck','lock-fleck','lock-fleck','piece-star']);
    const layers=[...slot.children], tick=f.ticker.add.mock.calls[0][0] as (t:Ticker)=>void;
    for(const progress of [0,.15,.25,.35,.55,.7,.9,1,.25,1]) {
      frame={board:before,transition:{event,after,progress}};tick({deltaMS:16} as Ticker);
      expect([body.width,body.height,body.x,body.y,shadow.width,shadow.height]).toEqual([60,60,0,0,60,60]);
      const pose=lockPose(progress,false,skin==='bubbles');
      expect(ice.alpha).toBe(pose.alpha);expect(ice.width).toBeCloseTo(64*pose.scale);
      expect(slot.children.find(child=>child.label==='lock-edge-flash')!.visible).toBe(skin!=='bubbles'&&(pose.flash>0||progress===1));
      if(progress<1)expect(slot.children.find(child=>child.label==='lock-edge-flash')!.alpha).toBe(pose.flash);
      expect(slot.children.filter(child=>child.label==='lock-fleck').every(c=>c.visible)).toBe(skin!=='bubbles'&&pose.flecks>0);
      expect(slot.children.at(-1)!.label).toBe('piece-star');
      expect([ice.x,ice.y,ice.anchor.x,ice.anchor.y]).toEqual([0,0,.5,.5]);
      expect(slot.children).toEqual(layers);
      if(progress===0) expect(body.filters??[]).toHaveLength(0);
      if(skin==='bubbles') expect(body.filters??[]).toHaveLength(0);
    }
    const finalFilter=body.filters?.[0] as ColorMatrixFilter | undefined;
    if(skin==='penguins') { expect(finalFilter!.matrix[0]).toBeCloseTo(.98);expect(finalFilter!.matrix[1]).toBeCloseTo(.01); }
    else expect(finalFilter).toBeUndefined();
    frame={board:after};tick({deltaMS:16} as Ticker);expect(body.filters?.[0]).toBe(finalFilter);
    // Clearing a locked identity scales/fades the whole pool slot without new layers.
    const clear:ResolutionEvent={type:'clear',cascade:1,cells:[],movements:[],removed:[replacement],added:[],scoreDelta:0};
    const empty={...after,cells:after.cells.map(cell=>cell===id?null:cell),pieces:Object.fromEntries(Object.entries(after.pieces).filter(([key])=>key!==id))};
    frame={board:after,transition:{event:clear,after:empty,progress:.5}};tick({deltaMS:16} as Ticker);
    expect(slot.alpha).toBe(1);expect(slot.scale.x).toBe(1);expect(body.width).toBe(60);
    frame={board:empty};tick({deltaMS:16} as Ticker);expect(pool.children.some(c=>c.visible&&c.label===id)).toBe(false);
    board.destroy();
  });
  it('loads the 21 runtime textures once including grey, excludes removed well, rejects wrong sizes and propagates failures for retry', async () => {
    const f = fixture();
    const loader = vi.fn(async (url: string): Promise<unknown> => url.endsWith('manifest.json') ? manifest
      : f.textures[manifest.assets.find(spec => url.split('/').at(-1) === spec.file)!.id]);
    const art = await loadPolarArt(loader);
    expect(loader).toHaveBeenCalledTimes(22);
    expect(loader.mock.calls.some(([url]) => url.endsWith('board_glass_ice.png'))).toBe(true);
    expect(loader.mock.calls.every(([url]) => url.includes('assets/good-v1/'))).toBe(true);
    expect(loader.mock.calls.some(([url]) => url.includes('piece_grey'))).toBe(true);
    expect(loader.mock.calls.some(([url]) => url.includes('board_well'))).toBe(false);
    for (const color of DEFAULT_COLORS) expect(art.penguin(color)).toBe(f.textures[PENGUIN_TEXTURES[color]]);
    const broken = vi.fn(async (url: string) => url.endsWith('manifest.json') ? manifest : Texture.EMPTY);
    await expect(loadPolarArt(broken)).rejects.toThrow('size mismatch');
    await expect(loadPolarArt(async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  });
  it('uses delivered 2× PNG dimensions and source-pixel caps at half-size, including every UI texture', () => {
    const f = fixture(); expect(POLAR_IDS).toHaveLength(21);
    for (const spec of manifest.assets) {
      const png = readFileSync(`docs/artifacts/legacy-public-assets-2026-11-09/original-png-wav/${spec.file.replace('.avif', '.png')}`);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([spec.width, spec.height]);
      if (spec.nineSlice) {
        const sprite = f.art.slice(spec.id, 320, 100);
        expect(sprite).toBeInstanceOf(NineSliceSprite);
        expect([sprite.leftWidth, sprite.topHeight, sprite.rightWidth, sprite.bottomHeight])
          .toEqual([spec.nineSlice.left, spec.nineSlice.top, spec.nineSlice.right, spec.nineSlice.bottom]);
        expect(sprite.scale.x).toBe(0.5); expect(sprite.width * sprite.scale.x).toBe(320);
        expect(sprite.height * sprite.scale.y).toBe(100);
      }
    }
    expect(f.art.spec('panel_frosted_9s').nineSlice).toEqual({ left: 48, top: 48, right: 48, bottom: 48 });
    expect(f.art.spec('piece_cyan').anchor).toEqual([0.5, 0.5]);
    expect(() => f.art.penguin('missing')).toThrow('No penguin');
  });
  it('keeps a stable bounded pool with shadow/body/lock layers and 360px input/mask geometry', () => {
    const f = fixture(), parent = new Container(), game = new PlaySession().state;
    const session = new PlaySession({ ...game, board: { ...game.board, pieces: { ...game.board.pieces, p0: { ...game.board.pieces.p0, locked: true } } } });
    const board = new PixiBoard(f.app, parent, session, () => {}, f.art), root = parent.children[0];
    expect([root.x, root.y]).toEqual([15, 235]);
    expect(root.hitArea).toMatchObject({ width: 360, height: 360 });
    expect(root.children.some(c => c.label === 'board_well_polar')).toBe(false);
    const frame = root.children.find(c => c.label === 'board_frame_ice') as Sprite;
    expect([frame.width, frame.height, frame.x, frame.y]).toEqual([390, 390, 180, 180]);
    const pool = root.children.find(c => c.label === 'tile-pool')!;
    const glass = root.children.find(c => c.label === 'board_glass_ice') as Sprite;
    expect([glass.width,glass.height,glass.x,glass.y]).toEqual([390,390,180,180]);
    expect(glass.zIndex).toBeLessThan(pool.zIndex);
    expect(root.children.indexOf(glass)).toBeLessThan(root.children.indexOf(pool));
    expect(glass.eventMode).toBe('none'); expect(glass.filters ?? []).toHaveLength(0);
    expect(root.sortableChildren).toBe(true);
    expect(frame.zIndex).toBeGreaterThan(pool.zIndex);
    expect(root.children.indexOf(frame)).toBeGreaterThan(root.children.indexOf(pool));
    const mask = root.children.find(c => c.label === 'board-clip') as Graphics;
    expect([mask.getLocalBounds().width, mask.getLocalBounds().height]).toEqual([360, 360]);
    expect(pool.mask).toBe(mask);
    expect(pool.children).toHaveLength(TILE_POOL_SIZE);
    const slots = [...pool.children], layers = slots.flatMap(slot => slot.children);
    const first = slots[0];
    expect(first.label).toBe('p0'); expect([first.x, first.y]).toEqual([30, 30]);
    expect(slots[1].x-first.x).toBe(60);
    expect(first.children.map(layer => layer.label)).toEqual(['tile_shadow_soft','piece_red','potential-match-wing','potential-match-wing','potential-match-frame','lock_overlay_ice','lock-edge-flash','lock-fleck','lock-fleck','lock-fleck','lock-fleck','piece-star']);
    expect((first.children[0] as Sprite).texture).toBe(f.textures.tile_shadow_soft);
    expect((first.children[1] as Sprite).texture).toBe(f.art.penguin(game.board.pieces.p0.color));
    expect((first.children.find(child=>child.label==='lock_overlay_ice')! as Sprite).texture).toBe(f.textures.lock_overlay_ice);
    expect(first.children.find(child=>child.label==='lock_overlay_ice')!.visible).toBe(true);
    const shadow=first.children[0] as Sprite,body=first.children[1] as Sprite,lock=first.children.find(child=>child.label==='lock_overlay_ice') as Sprite;
    expect(first.children.indexOf(lock)).toBeGreaterThan(first.children.indexOf(body));
    expect([lock.width, lock.height, lock.anchor.x, lock.anchor.y]).toEqual([64, 64, 0.5, 0.5]);
    for (const layer of [shadow, body]) {
      expect(layer.width).toBeCloseTo(60); expect(layer.height).toBeCloseTo(60);
      expect(layer.y).toBe(0);
    }
    expect(body.filters?.[0]).toBeInstanceOf(ColorMatrixFilter);
    const filter=body.filters![0] as ColorMatrixFilter;
    expect(filter.matrix[0]).toBeCloseTo(.98); expect(filter.matrix[1]).toBeCloseTo(.01);
    const reused=body.filters![0];
    const unlockedBody = slots[1].children[1] as Sprite;
    expect([unlockedBody.width, unlockedBody.height, unlockedBody.y]).toEqual([60, 60, 0]);
    const tick = f.ticker.add.mock.calls[0][0] as (ticker: Ticker) => void;
    session.begin(1, 0.5, 1.5); session.move(1, 1.1, 1.5); tick({ deltaMS: 16 } as Ticker);
    expect(pool.children.filter(c => c.visible)).toHaveLength(42);
    for (let i = 0; i < 200; i++) tick({ deltaMS: 16 } as Ticker);
    const lockedBody=pool.children.find(c=>c.visible&&c.label==='p0')!.children[1] as Sprite;
    expect(lockedBody.filters![0]).toBe(reused);
    expect(pool.children).toEqual(slots); expect(pool.children.flatMap(slot => slot.children)).toEqual(layers);
    board.destroy(); expect(parent.children).toHaveLength(0); expect(f.ticker.remove).toHaveBeenCalledWith(tick);
    expect(f.textures.lock_overlay_ice.destroyed).toBe(false);
  });
  it('skins every screen and overlay in Pixi, retains crisp text and puts flat fill under the hollow panel', () => {
    const f = fixture(), shell = new PixiShell(f.app, f.art), content = f.stage.children[0];
    const screens = [() => shell.error('Offline', () => {}), () => shell.consent(() => {}),
      () => shell.menu(() => {}, () => {}), () => shell.paused(() => {})];
    for (const screen of screens) {
      screen();
      expect(content.children[0].label).toBe('bg_polar_night_portrait');
      const fill = content.children.findIndex(c => c.label === 'dialog-fill');
      const frame = content.children.findIndex(c => c.label === 'panel_frosted_9s');
      expect(content.children[fill]).toBeInstanceOf(Graphics); expect(frame).toBeGreaterThan(fill);
      for (const text of descendants(content).filter(c => c instanceof Text) as Text[]) expect(text.resolution).toBe(2);
    }
    const session = new PlaySession({ ...new PlaySession().state, gameOver: true });
    session.update(4150);
    shell.board(session, () => {}, () => {}, () => {}, () => {});
    expect((descendants(content).find(c => c instanceof Text && c.text === 'Drag a row or column. Connect 3+.') as Text).y).toBe(164);
    expect(descendants(content).find(c => c.label === 'gameplay-notice')?.y).toBe(190);
    const restart=descendants(content).find(c=>c.label==='control:Restart same seed')!;
    expect(restart.y).toBe(620);
    expect(restart.hitArea?.contains(319,53)).toBe(true);
    expect(descendants(content).some(c => c.label === 'score_panel_frosted_9s')).toBe(true);
    expect(descendants(content).some(c => c.label === 'toast_frosted_9s')).toBe(true);
    expect(descendants(content).filter(c => c.label === 'button_ice_square')).toHaveLength(1);
    expect(descendants(content).filter(c => c.label === 'button_home')).toHaveLength(1);
    expect(descendants(content).some(c => c.label === 'icon:restart')).toBe(true);
    const overlay = content.children.at(-1)!;
    expect(overlay.hitArea?.contains(30, 300)).toBe(true);
    expect(overlay.children.some(c => c.label === 'panel_frosted_9s')).toBe(true);
    shell.destroy(); expect(f.ticker.remove).toHaveBeenCalledOnce();
  });
  it('shows in-canvas preload failure/retry and starts no overlapping asset attempts', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'penguins', setItem: vi.fn() });
    try {
    const f = fixture(), shell = new PixiShell(f.app);
    const loader = vi.fn<() => Promise<PolarArt>>().mockRejectedValueOnce(new Error('Art offline')).mockResolvedValue(f.art);
    const ready = shell.preload(loader, async () => brandFixture(), async () => Texture.EMPTY), content = f.stage.children[0];
    await vi.waitFor(() => expect(descendants(content).some(c => c instanceof Text && c.text === 'Art offline')).toBe(true));
    const retry = descendants(content).find(c => c.label === 'control:Retry')!;
    retry.emit('pointertap', {} as FederatedPointerEvent); retry.emit('pointertap', {} as FederatedPointerEvent);
    await ready; expect(loader).toHaveBeenCalledTimes(2);
    shell.loading('Ready'); expect(content.children[0].label).toBe('loading-screen'); shell.destroy();
    } finally { vi.unstubAllGlobals(); }
  });
});

it('uses immediate vivid ice and only a static edgefade under system reduced motion, then resets effects on reuse',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  try {
    const f=fixture(),parent=new Container(),before=new PlaySession().state.board,id=before.cells[0]!;
    const after={...before,pieces:{...before.pieces,[id]:{...before.pieces[id],locked:true}}};
    const event={type:'lock'} as ResolutionEvent;
    let frame:PlayFrame={board:before,transition:{event,after,progress:0}};
    const session = new PlaySession();
    vi.spyOn(session, 'frame', 'get').mockImplementation(() => frame);
    const board=new PixiBoard(f.app,parent,session,()=>{},f.art),pool=parent.children[0].children.find(c=>c.label==='tile-pool')!,slot=pool.children[0];
    const body=slot.children[1] as Sprite,ice=slot.children.find(child=>child.label==='lock_overlay_ice') as Sprite;
    expect(ice.width).toBe(64);expect(ice.alpha).toBe(1);expect(body.width).toBe(60);
    expect((body.filters![0] as ColorMatrixFilter).matrix[0]).toBeCloseTo(.98);
    expect(slot.children.filter(child=>child.label==='lock-fleck').every(c=>!c.visible)).toBe(true);
    const flash=slot.children.find(child=>child.label==='lock-edge-flash')!;expect(flash.visible).toBe(true);expect(flash.scale.x).toBe(1);
    const tick=f.ticker.add.mock.calls[0][0] as (ticker:Ticker)=>void;
    frame={board:before};tick({deltaMS:16} as Ticker);
    expect(ice.visible).toBe(false);expect(flash.visible).toBe(false);expect(body.filters??[]).toHaveLength(0);
    board.destroy();expect(flash.destroyed).toBe(true);
  } finally {vi.unstubAllGlobals();}
});
