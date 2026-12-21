import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Container, Graphics, Text, Texture, TextureSource, type FederatedPointerEvent, type Sprite } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { LEVEL_UP_MS } from '../src/application/ProgressionPlayback';
import { createGame, collectStars, legalMoves, attemptShift } from '../src/domain';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { WarmMorningHud, WARM_CONTROLS } from '../src/presentation/WarmMorningHud';
import { GameSound } from '../src/presentation/GameSound';
import { GAME_LAYOUT } from '../src/presentation/layout';

afterEach(() => vi.unstubAllGlobals());
function descendants(parent: Container): Container[] { return parent.children.flatMap(c => [c, ...descendants(c)]); }
function fixture() {
  const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
  const art = new PolarArt(manifest, Object.fromEntries(manifest.assets.map(s => [s.id, new Texture({ source: new TextureSource({ width: s.width, height: s.height }) })])), 'soft-penguins');
  const game = createGame(1), session = new PlaySession({ ...game, score: 12480, director: collectStars(game.director, 15) });
  const sound = new GameSound(), menu = vi.fn(), hud = new WarmMorningHud(session, art, sound, menu);
  return { hud, session, sound, menu, art };
}

it('shows the literal AD and play badge only for paid manual Hint without changing its hit area', () => {
  const f = fixture(); const nodes = descendants(f.hud.root);
  const badge = nodes.find(c => c.label === 'hint-ad-badge')!;
  const control = badge.parent!;
  const area = control.hitArea;
  Object.assign(f.session.state.director, { level: 2 }); f.hud.update(); expect(badge.visible).toBe(false);
  Object.assign(f.session.state.director, { level: 3 }); f.hud.update(); expect(badge.visible).toBe(true);
  expect(descendants(badge).some(c => c instanceof Text && c.text === 'AD')).toBe(true);
  expect(descendants(badge).some(c => c.label === 'hint-ad-play')).toBe(true);
  expect(badge.position.x).toBeGreaterThan(23); expect(badge.position.y).toBeGreaterThan(23);
  f.session.grantReentryHelp(); f.hud.update(); expect(badge.visible).toBe(false);
  expect(control.label).toBe('control:Hint'); expect(control.hitArea).toBe(area);
  f.hud.destroy(); f.sound.destroy();
});
it('shows authoritative score/progression and working menu/sound controls without the old gameplay copy', () => {
  const f = fixture(), nodes = descendants(f.hud.root);
  const text = (label: string) => (nodes.find(c => c.label === label) as Text).text;
  const title = nodes.find(c => c.label === 'public-title') as Text;
  expect(title.text).toBe('Bye Bye Baubles'); expect([title.x, title.y]).toEqual([195,20]);
  expect(title.style.fontSize).toBe(22); expect(title.style.letterSpacing).toBe(0);
  expect(text('primary-score')).toBe('12,480'); expect(nodes.some(c=>c.label==='score-multiplier')).toBe(false);
  expect(nodes.some(c => c instanceof Text && /Slide to match|Drag a row|Restart|Pause/.test(c.text))).toBe(false);
  const companion = nodes.find(c => c.label === 'companion') as Sprite;
  expect([companion.x,companion.y,companion.width,companion.height]).toEqual([54,113,124,124]);
  expect(f.hud.root.children.filter(c=>c instanceof Graphics).some(c=>{
    const b=c.getLocalBounds();return b.minX<=54&&b.maxX>=54&&b.minY<=176&&b.maxY>=176;
  })).toBe(false);
  nodes.find(c => c.label === 'control:Menu')!.emit('pointertap', {} as FederatedPointerEvent); expect(f.menu).toHaveBeenCalledOnce();
  const before = JSON.stringify(f.session.state);
  nodes.find(c => c.label?.startsWith('control:Sound:'))!.emit('pointertap', {} as FederatedPointerEvent);
  expect(f.sound.enabled).toBe(false); expect(JSON.stringify(f.session.state)).toBe(before);
  for (const b of Object.values(WARM_CONTROLS)) {
    expect(b.width).toBeGreaterThanOrEqual(44); expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.y + b.height).toBeLessThan(GAME_LAYOUT.frame.y);
  }
  f.hud.destroy(); f.sound.destroy();
});
it('reacts to a real clear event using the session clock and freezes during Pause', () => {
  const f = fixture(), game = createGame(1);
  const event = attemptShift(game, legalMoves(game.board)[0]).events.find(e => e.type === 'clear')!;
  const companion = descendants(f.hud.root).find(c => c.label === 'companion') as Sprite;
  const bubble = descendants(f.hud.root).find(c => c.label === 'companion-feedback') as Text;
  f.hud.clear(game.board, { ...event, cascade: 2 }); f.hud.update(); expect(bubble.text).toBe('2× Combo!');
  f.session.update(200); const pose = [companion.y, companion.rotation];
  f.session.pause(); f.session.update(5000); expect([companion.y, companion.rotation]).toEqual(pose);
  f.session.resume(); f.session.update(200); expect([companion.y, companion.rotation]).not.toEqual(pose);
  f.session.update(5000); expect(bubble.text).toBe('');
  f.session.update(15000); expect(bubble.text).toBe('You\u2019ve got this!');
  f.hud.destroy(); expect(() => f.session.update(100)).not.toThrow(); f.sound.destroy();
});
it('keeps reduced-motion companion poses still while retaining feedback', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const f = fixture(), companion = descendants(f.hud.root).find(c => c.label === 'companion') as Sprite;
  const pose = [companion.y, companion.rotation]; f.session.update(400);
  expect([companion.y, companion.rotation]).toEqual(pose); f.hud.destroy(); f.sound.destroy();
});
it('emphasizes immediate no-ad fallback with friendly companion feedback and the fixed Hint caption', async () => {
  const f = fixture(), control = descendants(f.hud.root).find(c => c.label?.startsWith('control:Hint'))!;
  const halo = descendants(f.hud.root).find(c => c.label === 'hint-control-halo')!;
  const bubble = descendants(f.hud.root).find(c => c.label === 'companion-feedback') as Text;
  const count = descendants(f.hud.root).length;
  expect(halo.visible).toBe(false); expect(control.label).toBe('control:Hint: Watch ad');
  expect((descendants(f.hud.root).find(c => c.label === 'hint-control-caption') as Text).text).toBe('Hint');
  control.emit('pointertap', {} as FederatedPointerEvent); await Promise.resolve(); f.hud.update();
  expect(bubble.text).toBe('No ad available.\nHere’s a hint!'); expect(f.session.frame.hint).toBeDefined();
  expect(halo.visible).toBe(true); expect(control.scale.x).toBeGreaterThan(1);
  const alpha = halo.alpha; f.session.update(180); f.hud.update(); expect(halo.alpha).not.toBe(alpha);
  expect(descendants(f.hud.root)).toHaveLength(count);
  f.session.pause(); f.hud.update(); expect(halo.visible).toBe(false); f.hud.destroy(); f.sound.destroy();
});
it('keeps an emphasized help control static in reduced motion', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const f = fixture(), control = descendants(f.hud.root).find(c => c.label?.startsWith('control:Hint'))!;
  const halo = descendants(f.hud.root).find(c => c.label === 'hint-control-halo')!;
  f.session.update(14000); f.hud.update(); const pose = [halo.alpha, control.scale.x];
  expect(halo.visible).toBe(true); f.session.update(350); f.hud.update(); expect([halo.alpha, control.scale.x]).toEqual(pose);
  f.hud.destroy(); f.sound.destroy();
});
it('ramps cached Hint attention through interactions and preserves it across a HUD rebuild until a hint appears', async () => {
  const f = fixture();
  for (let i = 0; i < 3; i++) { f.session.update(5000); f.session.interact(); }
  f.hud.update(); const nodes = descendants(f.hud.root), halo = nodes.find(c => c.label === 'hint-control-halo')!;
  expect(f.session.hintAttention).toBe(true); expect(f.session.hintUrgency).toBe(0); expect(halo.visible).toBe(true);
  const initialAlpha = halo.alpha, count = nodes.length;
  f.session.update(2500); f.session.interact(); f.hud.update(); expect(f.session.hintUrgency).toBe(.5); expect(halo.alpha).toBeGreaterThan(initialAlpha);
  expect(descendants(f.hud.root)).toHaveLength(count);
  f.hud.destroy(); const rebuilt = new WarmMorningHud(f.session, f.art, f.sound, f.menu); expect(f.session.hintUrgency).toBe(.5);
  expect(descendants(rebuilt.root).find(c => c.label === 'hint-control-halo')!.visible).toBe(true);
  await f.session.requestHint(); rebuilt.update(); expect(f.session.hintAttention).toBe(false); expect(f.session.frame.hint).toBeDefined();
  expect(descendants(rebuilt.root).find(c => c.label === 'hint-control-halo')!.visible).toBe(true);
  f.session.interact(); f.session.update(1000); rebuilt.update(); expect(descendants(rebuilt.root).find(c => c.label === 'hint-control-halo')!.visible).toBe(false);
  rebuilt.destroy(); f.sound.destroy();
});
it('strengthens reduced-motion pre-hint color/outline without scale or alpha pulsing', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true })); const f = fixture();
  const halo = descendants(f.hud.root).find(c => c.label === 'hint-control-halo')!, control = descendants(f.hud.root).find(c => c.label?.startsWith('control:Hint'))!;
  for (let i = 0; i < 3; i++) { f.session.update(5000); f.session.interact(); } f.hud.update();
  expect(halo.alpha).toBe(.18); expect(control.scale.x).toBe(1); const tint = halo.tint;
  f.session.update(5000); f.session.interact(); f.hud.update(); expect(halo.alpha).toBe(1); expect(halo.tint).not.toBe(tint); expect(control.scale.x).toBe(1);
  const pose = [halo.alpha, halo.tint, control.scale.x]; f.session.update(350); f.hud.update(); expect([halo.alpha, halo.tint, control.scale.x]).toEqual(pose);
  f.hud.destroy(); f.sound.destroy();
});
it('creates audio only after a gesture, honors mute immediately, remembers it and closes the context', async () => {
  const values = new Map<string,string>(); vi.stubGlobal('localStorage', { getItem: (key:string) => values.get(key), setItem: (key:string,value:string) => values.set(key,value) });
  const start = vi.fn(), close = vi.fn(async () => {}), gain = { value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
  const created = vi.fn();
  class FakeAudio {
    constructor() { created(); }
    state = 'running'; currentTime = 1; destination = {};
    createGain() { return { gain: { ...gain }, connect: vi.fn(), disconnect: vi.fn() }; }
    createBufferSource() { return { buffer:null, connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn() }; }
    decodeAudioData() { return Promise.resolve({duration:.2}); }
    close = close;
  }
  vi.stubGlobal('AudioContext', FakeAudio);
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(8)})));
  const game=createGame(1), event=attemptShift(game,legalMoves(game.board)[0]).events.find(e=>e.type==='clear')!;
  const sound = new GameSound(); sound.clear(event); expect(created).not.toHaveBeenCalled();
  sound.unlock(); sound.clear(event); await vi.waitFor(()=>expect(start).toHaveBeenCalled());
  expect(created).toHaveBeenCalledOnce();const calls=start.mock.calls.length;
  sound.toggle(); sound.clear(event); expect(start).toHaveBeenCalledTimes(calls);
  expect(new GameSound().enabled).toBe(false); sound.destroy(); expect(close).toHaveBeenCalledOnce();
});
it('prioritizes a colorful supporting cheer over match chatter without duplicating board level text',()=>{
  const f=fixture(),p=f.session.progression,board=f.session.state.board;
  const removed=(board.cells.slice(0,3) as string[]).map(id=>({...board.pieces[id],starred:true}));
  p.event(board,{type:'clear',removed} as unknown as import('../src/domain').ResolutionEvent);
  p.advance(1000);f.hud.update();
  const bubble=descendants(f.hud.root).find(c=>c.label==='companion-feedback') as Text;
  expect(bubble.text).toBe('Amazing!');expect(bubble.style.fontSize).toBe(24);
  const event=attemptShift(createGame(1),legalMoves(createGame(1).board)[0]).events.find(e=>e.type==='clear')!;
  f.hud.clear(board,event);expect(bubble.text).toBe('Amazing!');
  f.hud.destroy();f.sound.destroy();
});

it.each([false,true])('reconstructs the emphatic companion hop/glints from celebration time, reduced=%s',reduced=>{
  vi.stubGlobal('matchMedia',()=>({matches:reduced}));
  const f=fixture(),nodes=descendants(f.hud.root),companion=nodes.find(c=>c.label==='companion') as Sprite;
  const base=[companion.scale.x,companion.scale.y];
  f.session.progression.levelUp={fromLevel:4,level:5,newColor:true,elapsed:115*LEVEL_UP_MS/1400};f.hud.update();
  const glints=nodes.filter(c=>c.label==='companion-level-glint');expect(glints).toHaveLength(10);expect(glints.every(c=>c.visible)).toBe(true);
  const pose=[companion.x,companion.y,companion.rotation,companion.scale.x,companion.scale.y];
  if(reduced){expect(companion.y).toBe(113);expect(companion.rotation).toBe(0);expect([companion.scale.x,companion.scale.y]).toEqual(base);}
  else{expect(companion.y).toBeLessThan(94);expect(Math.abs(companion.rotation)).toBeGreaterThan(.02);expect(companion.scale.x/base[0]).toBeLessThan(1);expect(companion.scale.y/base[1]).toBeGreaterThan(1.05);}
  expect(nodes.filter(c=>c instanceof Text).some(c=>/new color/i.test((c as Text).text))).toBe(false);
  f.session.pause();f.session.update(1000);f.hud.update();expect([companion.x,companion.y,companion.rotation,companion.scale.x,companion.scale.y]).toEqual(pose);
  const glintPose=glints.map(c=>[c.x,c.y,c.rotation,c.alpha,c.scale.x]);f.hud.destroy();
  const rebuilt=new WarmMorningHud(f.session,f.art,f.sound,f.menu),next=descendants(rebuilt.root),body=next.find(c=>c.label==='companion') as Sprite;
  expect([body.x,body.y,body.rotation,body.scale.x,body.scale.y]).toEqual(pose);
  expect(next.filter(c=>c.label==='companion-level-glint').map(c=>[c.x,c.y,c.rotation,c.alpha,c.scale.x])).toEqual(glintPose);
  f.session.resume();f.session.update(100);rebuilt.update();expect(descendants(rebuilt.root)).toEqual(next);
  if(reduced)expect([body.x,body.y,body.rotation,body.scale.x,body.scale.y]).toEqual(pose);
  rebuilt.destroy();f.session.destroy();f.sound.destroy();
});
it('keeps a single settled reply across paused HUD rebuilds without neutral expiry chatter', () => {
  const f=fixture(),game=createGame(1),event=attemptShift(game,legalMoves(game.board)[0]).events.find(e=>e.type==='clear')!;
  const feedback=(hud:WarmMorningHud)=>descendants(hud.root).find(c=>c.label==='companion-feedback') as Text;
  f.hud.clear(game.board,{...event,cascade:1,scoreDelta:300,score:undefined});f.hud.update();expect(feedback(f.hud).text).toBe('Nice match!');
  f.session.update(300);f.session.pause();f.hud.destroy();const rebuilt=new WarmMorningHud(f.session,f.art,f.sound,f.menu);
  f.session.update(10000);rebuilt.update();expect(feedback(rebuilt).text).toBe('Nice match!');
  f.session.resume();f.session.update(4700);expect(feedback(rebuilt).text).toBe('');expect(feedback(rebuilt).visible).toBe(false);
  rebuilt.destroy();f.sound.destroy();
});
it('holds explicit hint feedback over match and idle messages', async () => {
  const f = fixture(), game = createGame(1);
  await f.session.requestHint(); f.hud.update();
  const bubble = descendants(f.hud.root).find(c => c.label === 'companion-feedback') as Text;
  const message = bubble.text;
  f.hud.clear(game.board, attemptShift(game, legalMoves(game.board)[0]).events.find(e => e.type === 'clear')!);
  f.hud.advance(500); f.hud.update(); expect(bubble.text).toBe(message);
  f.hud.destroy(); f.sound.destroy();
});
it('holds a noteworthy reply through rapid clears without rotating or extending it', () => {
  const f = fixture(), game = createGame(1);
  const base = attemptShift(game, legalMoves(game.board)[0]).events.find(e => e.type === 'clear')!;
  const iceBreak = { ...base, removed: base.removed.map(p => ({ ...p, locked: true })) };
  const bubble = descendants(f.hud.root).find(c => c.label === 'companion-feedback') as Text;
  f.hud.clear(game.board, iceBreak); f.hud.update(); const message = bubble.text;
  f.session.update(2500);
  f.hud.clear(game.board, iceBreak);
  f.hud.clear(game.board, { ...base, cascade: 3 });
  expect(bubble.text).toBe(message);
  f.session.update(2499); f.hud.update(); expect(bubble.text).toBe(message);
  f.session.update(1);
  f.hud.clear(game.board, iceBreak); f.hud.update(); expect(bubble.text).toBe('');
  f.hud.destroy(); f.sound.destroy();
});
it('keeps blocked-line feedback above matches and level support above transactional copy', () => {
  const f = fixture(), board = f.session.state.board;
  vi.spyOn(f.session, 'feedback', 'get').mockReturnValue([{ kind: 'blocked', text: 'Frozen' }] as unknown as typeof f.session.feedback);
  f.hud.update();
  const bubble = descendants(f.hud.root).find(c => c.label === 'companion-feedback') as Text;
  expect(bubble.text).toBe('Ice blocks that line!');
  f.hud.clear(board, attemptShift(createGame(1), legalMoves(createGame(1).board)[0]).events.find(e => e.type === 'clear')!);
  expect(bubble.text).toBe('Ice blocks that line!');
  vi.spyOn(f.session, 'hintMessage', 'get').mockReturnValue('Watch ad…');
  f.hud.update(); expect(bubble.text).toBe('Watch ad…');
  const removed = (board.cells.slice(0, 3) as string[]).map(id => ({ ...board.pieces[id], starred: true }));
  f.session.progression.event(board, { type: 'clear', removed } as unknown as import('../src/domain').ResolutionEvent);
  f.session.progression.advance(1000); f.hud.update(); expect(bubble.text).toBe('Amazing!');
  f.hud.destroy(); f.sound.destroy();
});
it.each([false, true])('reports max wave depth/group count, emphasis, hold and reset; reduced=%s', reduced => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const f = fixture(), game = createGame(1);
  const base = attemptShift(game, legalMoves(game.board)[0]).events.find(e => e.type === 'clear')!;
  const bubble = descendants(f.hud.root).find(c => c.label === 'companion-feedback') as Text;
  f.hud.clear(game.board, { ...base, cascade: 2, score: undefined });
  f.hud.clear(game.board, { ...base, cascade: 2, score: { ...base.score!, groups: Array(4).fill(base.score!.groups[0]) } });
  f.hud.clear(game.board, { ...base, cascade: 5, score: { ...base.score!, groups: base.score!.groups.slice(0, 2) } }); f.hud.update();
  expect(bubble.text).toBe('5\u00d7 Combo!'); expect(bubble.style.fontWeight).toBe('700');
  f.hud.clear(game.board, { ...base, cascade: 1, score: undefined }); expect(bubble.text).toBe('5\u00d7 Combo!');
  f.session.update(2500); f.hud.update(); expect(bubble.text).toBe('5× Combo!');
  f.session.pause(); f.hud.destroy(); const next = new WarmMorningHud(f.session, f.art, f.sound, f.menu);
  const rebuilt = descendants(next.root).find(c => c.label === 'companion-feedback') as Text;
  expect(rebuilt.text).toBe('5× Combo!'); expect(rebuilt.style.fontSize).toBe(26);
  f.session.update(10000); next.update(); expect(rebuilt.text).toBe('5× Combo!');
  f.session.resume(); f.session.update(3701); next.update(); expect(rebuilt.text).toBe(''); expect(rebuilt.style.fontSize).toBe(16); expect(rebuilt.rotation).toBe(0); expect(rebuilt.style.fontWeight).toBe('500');
  next.destroy(); f.sound.destroy();
});
it('centers measured one/two-line, ice, hint and level text in the same balloon body', () => {
  const f = fixture(), game = createGame(1), bubble = descendants(f.hud.root).find(c => c.label === 'companion-feedback') as Text;
  const center = [bubble.x, bubble.y];
  expect([bubble.anchor.x, bubble.anchor.y]).toEqual([.5, .5]);
  const base = attemptShift(game, legalMoves(game.board)[0]).events.find(e => e.type === 'clear')!;
  f.hud.clear(game.board, { ...base, removed: base.removed.map(p => ({ ...p, locked: true })) }); f.hud.update();
  expect(bubble.text).toContain('ICE BREAK!\n'); expect([bubble.x, bubble.y]).toEqual(center);
  vi.spyOn(f.session, 'hintMessage', 'get').mockReturnValue('No ad available.\nHere’s a hint!'); f.hud.update();
  expect([bubble.x, bubble.y]).toEqual(center); expect(bubble.style.lineHeight).toBe(18);
  const board = game.board, removed = (board.cells.slice(0, 3) as string[]).map(id => ({ ...board.pieces[id], starred: true }));
  f.session.progression.event(board, { type: 'clear', removed } as unknown as import('../src/domain').ResolutionEvent);
  f.session.progression.advance(1000); f.hud.update(); expect([bubble.x, bubble.y]).toEqual(center); expect(bubble.style.fontSize).toBe(24);
  f.hud.destroy(); f.sound.destroy();
});
