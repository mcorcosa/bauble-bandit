import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Application, Container, Texture, TextureSource, type FederatedPointerEvent } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { PixiShell } from '../src/presentation/PixiShell';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { PlaySession } from '../src/application/PlaySession';
import { SKIN_KEY, type SkinId } from '../src/presentation/skinPreference';

afterEach(() => vi.unstubAllGlobals());
function all(parent: Container): Container[] { return parent.children.flatMap(c => [c, ...all(c)]); }
it.each(['penguins', 'bubbles', 'soft-penguins'] as const)('enables privacy and hides skin in %s while retaining only working pause-menu routes', (skin: SkinId) => {
  const storage = { getItem: (key: string) => key === SKIN_KEY ? skin : null, setItem: vi.fn() }; vi.stubGlobal('localStorage', storage);
  const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
  const art = new PolarArt(manifest, Object.fromEntries(manifest.assets.map(s => [s.id, new Texture({ source: new TextureSource({ width: s.width, height: s.height }) })])), skin);
  const stage = new Container(), app = { stage, ticker: { add: vi.fn(), remove: vi.fn() }, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  const shell = new PixiShell(app, art), play = vi.fn(), privacy = vi.fn(), choose = vi.fn();
  shell.menu(play, privacy);
  const controls = () => all(stage).filter(c => c.label?.startsWith('control:'));
  expect(controls().map(c => c.label)).toEqual(['control:New game', 'control:Privacy choice']);
  shell.consent(choose); expect(controls().map(c => c.label)).toEqual(['control:Allow analytics', 'control:Continue without analytics']);
  for (const control of controls()) control.emit('pointertap', {} as FederatedPointerEvent);
  expect(choose.mock.calls).toEqual([[true], [false]]);
  const back = vi.fn(), resume = vi.fn(), fresh = vi.fn();
  shell.board(new PlaySession(), back, () => {}, () => {}); shell.paused(resume, fresh, privacy);
  expect(controls().map(c => c.label)).toEqual(['control:Resume', 'control:New Game', 'control:Privacy']);
  for (const control of controls()) control.emit('pointertap', {} as FederatedPointerEvent);
  expect(resume).toHaveBeenCalledOnce(); expect(fresh).toHaveBeenCalledOnce(); expect(back).not.toHaveBeenCalled();
  expect(privacy).toHaveBeenCalledOnce(); expect(storage.setItem).not.toHaveBeenCalled(); expect(storage.getItem(SKIN_KEY)).toBe(skin); shell.destroy();
});
