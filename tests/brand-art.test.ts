import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Application, Container, DOMAdapter, Sprite, Text, Texture, TextureSource, type FederatedPointerEvent } from 'pixi.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BRAND_IMAGES, loadBrandArt } from '../src/presentation/BrandArt';
import { PlaySession } from '../src/application/PlaySession';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { PixiShell } from '../src/presentation/PixiShell';
import { brandFixture } from './brand-fixture';
import { PUBLIC_TITLE } from '../src/branding';
const all=(parent:Container):Container[]=>parent.children.flatMap(c=>[c,...all(c)]);
beforeEach(() => { vi.spyOn(DOMAdapter.get(), 'createCanvas').mockReturnValue({ getContext: () => null } as unknown as HTMLCanvasElement); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('loads both approved WebP logos with alpha and matching source dimensions',async()=>{
  const urls:string[]=[];
  const brand=await loadBrandArt(async url=>{
    urls.push(url);
    const webp=readFileSync('public/'+url.replace(/^\//,''));
    expect(webp.toString('ascii',8,16)).toBe('WEBPVP8X');
    expect(webp[20] & 0x10).toBe(0x10);
    return new Texture({source:new TextureSource({width:1+webp.readUIntLE(24,3),height:1+webp.readUIntLE(27,3)})});
  });
  expect(urls).toHaveLength(2);
  for(const variant of ['square','horizontal'] as const){
    const texture=brand.textures[variant];expect(texture.width).toBe(BRAND_IMAGES[variant].frame.width);
    expect(texture.height).toBe(BRAND_IMAGES[variant].frame.height);
  }
  const logo=brand.logo('horizontal',195,35,260,42),bounds=logo.getBounds();
  expect(logo.accessibleHint).toBe('X-Mas Bandit');
  expect(logo.accessible).toBe(true);
  expect(logo.accessiblePointerEvents).toBe('none');
  expect(bounds.minX).toBeGreaterThan(53);expect(bounds.maxX).toBeLessThan(329);
  expect(bounds.minY).toBeGreaterThanOrEqual(14);expect(bounds.maxY).toBeLessThanOrEqual(56);
  expect(logo.width/logo.height).toBeCloseTo(BRAND_IMAGES.horizontal.frame.width / BRAND_IMAGES.horizontal.frame.height);
  const source=logo.texture.source;logo.destroy();brand.destroy();
  expect(brand.textures.horizontal.destroyed).toBe(true);expect(source.destroyed).toBe(false);
});

it.each(['penguins','bubbles','soft-penguins'] as const)('uses the selected logos through %s gameplay/menu/resume without moving the board or destroying shared views',skin=>{
  const manifest=JSON.parse(readFileSync('public/assets/good-v1/manifest.json','utf8')) as PolarManifest;
  const art=new PolarArt(manifest,Object.fromEntries(manifest.assets.map(s=>[s.id,new Texture({source:new TextureSource({width:s.width,height:s.height})})])),skin);
  const stage=new Container(),app={stage,ticker:{add:vi.fn(),remove:vi.fn()},screen:{width:390,height:680},renderer:{resolution:1,on:vi.fn(),off:vi.fn()}} as unknown as Application;
  const brand=brandFixture(),shell=new PixiShell(app,art,undefined,undefined,undefined,brand),session=new PlaySession();
  const board=()=>shell.board(session,()=>{},()=>{},()=>{});board();
  let nodes=all(stage),logo=nodes.find(c=>c.label==='public-logo:horizontal') as Sprite;
  expect(logo).toBeDefined();expect(logo.texture).toBe(brand.textures.horizontal);
  expect(nodes.some(c=>c instanceof Text&&c.text===PUBLIC_TITLE)).toBe(false);
  const input=nodes.find(c=>c.label==='board-input')!;expect([input.x,input.y]).toEqual([15,skin==='soft-penguins'?280:235]);
  expect(input.hitArea?.contains(359,359)).toBe(true);
  shell.paused(()=>{});expect(all(stage).some(c=>c.label==='public-logo:horizontal')).toBe(true);
  expect(brand.textures.horizontal.destroyed).toBe(false);board();
  nodes=all(stage);expect(nodes.filter(c=>c.label==='public-logo:horizontal')).toHaveLength(1);
  shell.destroy();session.destroy();expect(brand.textures.square.destroyed).toBe(true);
});

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function loadingFixture() {
  const add = vi.fn<(tick: () => void) => void>(), remove = vi.fn(), stage = new Container();
  const app = { stage, ticker: { add, remove }, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  const art = new PolarArt({ version: 1, nominalDensity: 2, assets: [] }, {});
  const softFactory = vi.fn(async () => art);
  const shell = new PixiShell(app, undefined, undefined, softFactory);
  const find = (label: string) => all(stage).find(node => node.label === label);
  return { shell, add, remove, stage, find, art, softFactory };
}
const texture = (width: number, height = width) => new Texture({ source: new TextureSource({ width, height }) });

it('ships one compact WebP at the native loading layout size', () => {
  const artwork = readFileSync('public/assets/warm-morning-v1/loading.webp');
  expect(artwork.toString('ascii', 8, 16)).toBe('WEBPVP8 ');
  expect(artwork.subarray(23, 26)).toEqual(Buffer.from([0x9d, 0x01, 0x2a]));
  expect([artwork.readUInt16LE(26) & 0x3fff, artwork.readUInt16LE(28) & 0x3fff]).toEqual([390, 680]);
  expect(artwork.length).toBeLessThan(32 * 1024);
});

it('reveals the entire baked loading artwork in one sprite while board preload is pending', async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'penguins' });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const f = loadingFixture(), board = deferred<PolarArt>(), artwork = deferred<Texture>();
  const brand = brandFixture(), loadBrand = vi.fn(async () => brand), loadArtwork = vi.fn(() => artwork.promise);
  const loadBoard = vi.fn(() => board.promise);
  const ready = f.shell.preload(loadBoard, loadBrand, loadArtwork);
  const root = f.find('loading-screen')!;
  expect(loadArtwork).toHaveBeenCalledOnce();
  expect(loadBoard).toHaveBeenCalledOnce();
  expect(loadBrand).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(root.children.map(child => child.label)).toEqual([
    'loading-backdrop', 'loading-status', 'loading-dot:0', 'loading-dot:1', 'loading-dot:2',
  ]);
  const status = f.find('loading-status') as Text;
  const dot = f.find('loading-dot:0')!;
  expect([status.text, status.x, status.y, dot.x, dot.y]).toEqual(['Loading artwork…', 195, 493, 171, 535]);
  const splash = texture(390, 680);
  artwork.resolve(splash);
  await Promise.resolve();
  const sprite = f.find('loading-artwork') as Sprite;
  expect(f.find('loading-screen')).toBe(root);
  expect(f.find('loading-status')).toBe(status);
  expect(root.children.map(child => child.label)).toEqual([
    'loading-artwork', 'loading-status', 'loading-dot:0', 'loading-dot:1', 'loading-dot:2',
  ]);
  expect([sprite.x, sprite.y, sprite.width, sprite.height]).toEqual([0, 0, 390, 680]);
  expect(sprite.texture).toBe(splash);
  expect(f.add).toHaveBeenCalledOnce();
  clock.mockReturnValue(420);
  const tick = f.add.mock.calls[0][0];
  tick();
  expect(dot.scale.x).not.toBe(1);
  expect(sprite.y).toBe(0);
  board.resolve(f.art);
  await ready;
  f.shell.loading(`Preparing ${PUBLIC_TITLE}…`);
  expect((f.find('loading-artwork') as Sprite).texture).toBe(splash);
  expect(f.remove).toHaveBeenCalledExactlyOnceWith(tick);
  tick();
  expect(f.find('loading-dot:0')?.scale.x).toBe(1);
  f.shell.destroy();
  expect(f.remove).toHaveBeenCalledTimes(2);
  expect(splash.destroyed).toBe(false);
});

it('keeps reduced-motion loading static and ignores a late baked image after retry and teardown', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const f = loadingFixture(), failedBoard = deferred<PolarArt>(), retryBoard = deferred<PolarArt>();
  const oldArtwork = deferred<Texture>(), retryArtwork = deferred<Texture>();
  const loadBoard = vi.fn<() => Promise<PolarArt>>().mockReturnValueOnce(failedBoard.promise).mockReturnValue(retryBoard.promise);
  const loadArtwork = vi.fn<() => Promise<Texture>>().mockReturnValueOnce(oldArtwork.promise).mockReturnValue(retryArtwork.promise);
  void f.shell.preload(loadBoard, async () => brandFixture(), loadArtwork);
  failedBoard.reject(new Error('Artwork offline'));
  await vi.waitFor(() => expect(f.find('control:Retry')).toBeDefined());
  f.find('control:Retry')!.emit('pointertap', {} as FederatedPointerEvent);
  expect(f.find('loading-screen')).toBeDefined();
  const stale = texture(390, 680), pending = texture(390, 680);
  oldArtwork.resolve(stale);
  await Promise.resolve();
  expect(f.find('loading-backdrop')).toBeDefined();
  expect(f.find('loading-artwork')).toBeUndefined();
  expect(f.find('loading-dot:0')?.scale.x).toBe(1);
  expect(f.add).not.toHaveBeenCalled();
  f.shell.destroy();
  retryArtwork.resolve(pending);
  retryBoard.resolve(f.art);
  await Promise.resolve();
  expect(f.stage.children).toHaveLength(0);
  expect(f.remove).not.toHaveBeenCalled();
  expect(stale.destroyed || pending.destroyed).toBe(false);
});
