import './pixi-filter-context';
import { brandFixture } from './brand-fixture';
import { readFileSync } from 'node:fs';
import { Application, Container, Sprite, Text, Texture, TextureSource, type FederatedPointerEvent } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { PixiShell } from '../src/presentation/PixiShell';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { PlaySession } from '../src/application/PlaySession';
import { readSkin, rememberSkin, SKIN_KEY } from '../src/presentation/skinPreference';

// Retained controls remain testable when the centralized temporary flags are restored.
vi.mock('../src/application/features', () => ({ TEMPORARY_UI: { directStart: false, skinSelection: true, privacy: true } }));

afterEach(() => vi.unstubAllGlobals());
const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
function fixture() {
  const textures = () => Object.fromEntries(manifest.assets.map(spec =>
    [spec.id, new Texture({ source: new TextureSource({ width: spec.width, height: spec.height }) })]));
  const penguins = new PolarArt(manifest, textures());
  const bubbles = new PolarArt(manifest, textures(), 'bubbles', true), factory = vi.fn(() => bubbles);
  const soft = new PolarArt(manifest, textures(), 'soft-penguins', true), softFactory = vi.fn(async () => soft);
  const bandit = new PolarArt(manifest, textures(), 'bauble-bandit', true), banditFactory = vi.fn(async () => bandit);
  const stage = new Container(), ticker = { add: vi.fn(), remove: vi.fn() };
  const app = { stage, ticker, screen: { width: 390, height: 680 }, renderer: { resolution: 1, on: vi.fn(), off: vi.fn() } } as unknown as Application;
  return { penguins, bubbles, factory, soft, softFactory, bandit, banditFactory, app, stage, ticker };
}
function all(parent: Container): Container[] { return parent.children.flatMap(child => [child, ...all(child)]); }
async function tap(stage: Container, label: string) {
  const control = all(stage).find(child => child.label === `control:${label}`);
  expect(control, label).toBeDefined(); control!.emit('pointertap', {} as FederatedPointerEvent);
  await vi.waitFor(() => expect(all(stage).some(c => c instanceof Text && c.text === 'Loading skin…')).toBe(false));
}

it('defaults to Soft Penguins for missing/invalid/denied storage and honors every valid preference', () => {
  for (const saved of [null, '', 'obsolete']) expect(readSkin(() => ({ getItem: () => saved, setItem: vi.fn() }))).toBe('soft-penguins');
  expect(readSkin(() => undefined)).toBe('soft-penguins');
  expect(readSkin(() => { throw new Error('denied'); })).toBe('soft-penguins');
  for (const saved of ['penguins', 'bubbles', 'soft-penguins', 'bauble-bandit'] as const)
    expect(readSkin(() => ({ getItem: () => saved, setItem: vi.fn() }))).toBe(saved);
  expect(() => rememberSkin('bubbles', () => { throw new Error('denied'); })).not.toThrow();
});

it('cycles the Pixi skins, caches each set and preserves original textures', async () => {
  const storage = { getItem: vi.fn(() => null), setItem: vi.fn() }; vi.stubGlobal('localStorage', storage);
  const f = fixture(), shell = new PixiShell(f.app, f.penguins, f.factory, f.softFactory, undefined, undefined, undefined, f.banditFactory);
  const play = vi.fn(), privacy = vi.fn(); shell.menu(play, privacy);
  for (let i = 0; i < 3; i++) {
    await tap(f.stage, 'Skin: Penguins');
    expect((all(f.stage).find(c => c.label === 'bg_polar_night_portrait') as Sprite).texture).toBe(f.bubbles.texture('bg_polar_night_portrait'));
    await tap(f.stage, 'Skin: Bubbles');
    expect(all(f.stage).some(c => c.label === 'warm-morning-background')).toBe(true);
    const text = all(f.stage).filter((c): c is Text => c instanceof Text);
    expect(text.every(t => t.style.fill === 0x604e47 || t.style.fill === 0x806c61)).toBe(true);
    await tap(f.stage, 'Skin: Soft Penguins');
    expect(all(f.stage).some(c => c.label === 'control:Skin: Bye Bye Baubles')).toBe(true);
    await tap(f.stage, 'Skin: Bye Bye Baubles');
    expect((all(f.stage).find(c => c.label === 'bg_polar_night_portrait') as Sprite).texture).toBe(f.penguins.texture('bg_polar_night_portrait'));
  }
  expect(f.factory).toHaveBeenCalledOnce(); expect(f.softFactory).toHaveBeenCalledOnce(); expect(f.banditFactory).toHaveBeenCalledOnce(); expect(play).not.toHaveBeenCalled(); expect(privacy).not.toHaveBeenCalled();
  expect(storage.setItem).toHaveBeenLastCalledWith(SKIN_KEY, 'penguins');
  shell.destroy();
  expect(f.bubbles.penguin('red').destroyed).toBe(true); expect(f.penguins.penguin('red').destroyed).toBe(false);
  expect(f.soft.penguin('red').destroyed).toBe(true);
  expect(f.bandit.penguin('red').destroyed).toBe(true);
});

it('changes to Soft Penguins while paused without changing puzzle state or restarting', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  const f = fixture(), shell = new PixiShell(f.app, f.penguins, f.factory, f.softFactory), session = new PlaySession();
  const before = JSON.stringify(session.state), back = vi.fn(), restart = vi.fn();
  const show = () => shell.board(session, back, restart, () => {});
  show(); session.pause(); shell.paused(() => { session.resume(); show(); });
  await tap(f.stage, 'Skin: Penguins'); await tap(f.stage, 'Skin: Bubbles'); await tap(f.stage, 'Resume');
  expect(JSON.stringify(session.state)).toBe(before); expect(back).not.toHaveBeenCalled(); expect(restart).not.toHaveBeenCalled();
  const pool = all(f.stage).find(c => c.label === 'tile-pool')!;
  const id = session.state.board.cells[0]!;
  expect((pool.children[0].children[1] as Sprite).texture).toBe(f.soft.penguin(session.state.board.pieces[id].color));
  const labels = all(f.stage).filter((c): c is Text => c instanceof Text);
  expect(all(f.stage).some(c => c.label === 'control:Menu')).toBe(true);
  expect(labels.some(t => /Slide to match|Connect 3|Restart same seed/.test(t.text))).toBe(false);
  expect(all(f.stage).some(c => c.label?.startsWith('control:Sound:'))).toBe(true);
  expect(labels.filter(t => t.parent?.parent?.label !== 'match-scores' && t.parent?.parent?.label !== 'level-up-celebration' && t.parent?.label !== 'terminal-headline' && t.parent?.label !== 'primary-score-digits').every(t => !t.style.stroke)).toBe(true);
  expect(pool.children).toHaveLength(42);
  shell.destroy(); expect(f.ticker.add.mock.calls.length).toBe(f.ticker.remove.mock.calls.length);
});

it.each(['penguins', 'bubbles', 'soft-penguins', null, 'obsolete', 'denied'] as const)('loads saved/fallback choice %s after preload and across later screens', async saved => {
  const skin = saved === 'penguins' || saved === 'bubbles' ? saved : 'soft-penguins';
  vi.stubGlobal('localStorage', { getItem: () => { if (saved === 'denied') throw new Error('denied'); return saved; }, setItem: vi.fn() });
  const f = fixture(), shell = new PixiShell(f.app, undefined, f.factory, f.softFactory);
  await shell.preload(async () => f.penguins, async () => brandFixture(), async () => Texture.EMPTY);
  shell.menu(() => {}, () => {}); shell.consent(() => {});
  if (skin === 'bubbles') expect((all(f.stage).find(c => c.label === 'bg_polar_night_portrait') as Sprite).texture).toBe(f.bubbles.texture('bg_polar_night_portrait'));
  else if (skin === 'penguins') expect((all(f.stage).find(c => c.label === 'bg_polar_night_portrait') as Sprite).texture).toBe(f.penguins.texture('bg_polar_night_portrait'));
  else expect(all(f.stage).some(c => c.label === 'warm-morning-background')).toBe(true);
  if (skin === 'penguins') { expect(f.factory).not.toHaveBeenCalled(); expect(f.softFactory).not.toHaveBeenCalled(); }
  else expect(skin === 'bubbles' ? f.factory : f.softFactory).toHaveBeenCalledOnce();
  shell.destroy();
});

it('recovers a failed optional skin load in Pixi without persisting the failed choice', async () => {
  const storage = { getItem: () => null, setItem: vi.fn() }; vi.stubGlobal('localStorage', storage);
  const f = fixture(); f.softFactory.mockRejectedValueOnce(new Error('Artwork unavailable'));
  const shell = new PixiShell(f.app, f.penguins, f.factory, f.softFactory);
  shell.menu(() => {}, () => {});
  await tap(f.stage, 'Skin: Penguins'); await tap(f.stage, 'Skin: Bubbles');
  expect(all(f.stage).some(c => c instanceof Text && c.text === 'Artwork unavailable')).toBe(true);
  expect(storage.setItem).toHaveBeenLastCalledWith(SKIN_KEY, 'bubbles');
  await tap(f.stage, 'Retry'); await tap(f.stage, 'Skin: Bubbles');
  expect(storage.setItem).toHaveBeenLastCalledWith(SKIN_KEY, 'soft-penguins'); shell.destroy();
});

it('releases a late optional skin after the shell is destroyed', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  const f = fixture(); let finish!: (art: PolarArt) => void;
  f.softFactory.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const shell = new PixiShell(f.app, f.penguins, f.factory, f.softFactory);
  shell.menu(() => {}, () => {}); await tap(f.stage, 'Skin: Penguins');
  const control = all(f.stage).find(c => c.label === 'control:Skin: Bubbles')!;
  control.emit('pointertap', {} as FederatedPointerEvent);
  expect(f.stage.children[0].interactiveChildren).toBe(false);
  shell.destroy(); finish(f.soft);
  await vi.waitFor(() => expect(f.soft.penguin('red').destroyed).toBe(true));
});
it('preserves the score pool through same-skin Pause/Resume and destroys it on skin replacement/menu', async () => {
  const f=fixture(), shell=new PixiShell(f.app,f.penguins,f.factory,f.softFactory),session=new PlaySession();
  const show=()=>shell.board(session,()=>{},()=>{},()=>{});
  show();
  const scores=all(f.stage).find(c=>c.label==='match-scores')!;
  scores.children[0].visible=true;scores.children[0].alpha=.63;
  session.pause();shell.paused(()=>{session.resume();show();});
  session.update(5000);
  expect(scores.destroyed).toBe(false);expect(scores.children[0].alpha).toBe(.63);
  await tap(f.stage,'Resume');
  expect(all(f.stage).find(c=>c.label==='match-scores')).toBe(scores);
  expect(scores.children[0].alpha).toBe(.63);
  session.pause();shell.paused(()=>{session.resume();show();});await tap(f.stage,'Skin: Penguins');
  expect(scores.destroyed).toBe(true);
  await tap(f.stage,'Resume');
  const replacement=all(f.stage).find(c=>c.label==='match-scores')!;
  expect(replacement).not.toBe(scores);
  shell.menu(()=>{},()=>{});expect(replacement.destroyed).toBe(true);shell.destroy();
});

it('backgrounds the existing view without advancing playback or undoing manual pause', () => {
  const f = fixture();
  const stop = vi.fn(), start = vi.fn(); Object.assign(f.ticker, { stop, start });
  const shell = new PixiShell(f.app, f.penguins, f.factory, f.softFactory), session = new PlaySession();
  shell.board(session, vi.fn(), vi.fn(), vi.fn());
  const board = all(f.stage).find(child => child.label === 'board-input');
  const state = session.state;
  session.begin(1, .5, .5); session.move(1, 1.5, .5);
  shell.background(true); shell.background(true);
  expect(stop).toHaveBeenCalledOnce(); expect(session.frame.preview).toBeUndefined();
  shell.background(false); expect(start).toHaveBeenCalledOnce();
  expect(session.state).toBe(state); expect(session.locked).toBe(false);
  expect(all(f.stage).find(child => child.label === 'board-input')).toBe(board);
  session.pause(); shell.paused(vi.fn()); shell.background(true); shell.background(false);
  expect(session.locked).toBe(true); expect(all(f.stage).some(child => child instanceof Text && child.text === 'Resume')).toBe(true);
  shell.destroy(); session.destroy();
});
