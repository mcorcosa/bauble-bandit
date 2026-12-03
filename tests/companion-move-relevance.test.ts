import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Container, Text, Texture, TextureSource } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { createGame, attemptShift, legalMoves, type Shift } from '../src/domain';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { WarmMorningHud } from '../src/presentation/WarmMorningHud';
import { WARM_COPY, WarmCompanionCopy } from '../src/presentation/WarmCompanionCopy';
import { GameSound } from '../src/presentation/GameSound';

afterEach(() => {
  vi.unstubAllGlobals();
  // Restore only this suite's prototype spy; broad restoration would remove the Pixi canvas adapter fixture.
  if (vi.isMockFunction(WarmCompanionCopy.prototype.next)) vi.mocked(WarmCompanionCopy.prototype.next).mockRestore();
});
function descendants(parent: Container): Container[] { return parent.children.flatMap(c => [c, ...descendants(c)]); }
function fixture() {
  const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
  const art = new PolarArt(manifest, Object.fromEntries(manifest.assets.map(s => [s.id, new Texture({ source: new TextureSource({ width: s.width, height: s.height }) })])), 'soft-penguins');
  const session = new PlaySession(1);
  const sound = new GameSound(), menu = vi.fn(), hud = new WarmMorningHud(session, art, sound, menu);
  return { hud, session, sound, menu, art };
}
const bubbleOf = (hud: WarmMorningHud) => descendants(hud.root).find(c => c.label === 'companion-feedback') as Text;

function gesture(session: PlaySession, move: Shift) {
  const x = move.axis === 'row' ? .5 : move.index + .5;
  const y = move.axis === 'row' ? move.index + .5 : .5;
  session.begin(1, x, y);
  session.move(1, x + (move.axis === 'row' ? move.offset : 0), y + (move.axis === 'column' ? move.offset : 0));
  session.end(1);
}
function settle(session: PlaySession, hud?: WarmMorningHud) {
  // Bounded real replay, retaining the reply's readable hold after the last wave.
  let ticks = 0;
  while (session.locked && ticks++ < 400) { session.update(10); hud?.update(); }
  expect(session.locked).toBe(false);
}
const first: Shift = {axis:'row',index:0,offset:1}; // Seed 1: magnitudes 2,2,3,4,5.
const ordinary: Shift = {axis:'row',index:0,offset:3}; // After first: a single ordinary clear.
const smaller: Shift = {axis:'row',index:0,offset:4}; // After first: 2 simultaneous groups.


it('stays quiet throughout real cascades and shows exactly one final result, then retires silently', () => {
  const f=fixture(), b=bubbleOf(f.hud), seen:string[]=[];
  f.session.observePlayback({advance(){},clear(){seen.push(b.text);}});
  gesture(f.session,first);f.hud.update();expect(b.text).toBe('');expect(b.visible).toBe(false);
  settle(f.session,f.hud);expect(seen).toEqual(['','','','','']);expect(b.text).toBe('5\u00d7 Combo!');expect(b.visible).toBe(true);
  gesture(f.session,ordinary);f.hud.update();expect(b.text).toBe('');expect(b.visible).toBe(false);
  f.session.update(129);f.hud.update();expect(b.text).toBe('');
  settle(f.session,f.hud);expect(b.text).toBe('Nice match!');
  f.hud.destroy();f.sound.destroy();
});
it('allows a smaller later combo without intermediate count messages', () => {
  const f=fixture();gesture(f.session,first);settle(f.session,f.hud);expect(bubbleOf(f.hud).text).toBe('5\u00d7 Combo!');
  gesture(f.session,smaller);settle(f.session,f.hud);expect(bubbleOf(f.hud).text).toBe('2\u00d7 Combo!');f.hud.destroy();f.sound.destroy();
});
function choose(f: ReturnType<typeof fixture>, predicate: (events: ReturnType<typeof attemptShift>['events']) => boolean): Shift {
  const move=legalMoves(f.session.state.board).find(move=>predicate(attemptShift(f.session.state,move).events));expect(move).toBeDefined();return move!;
}
it('never displays preliminary routine prose for a move that later cascades', () => {
  const f=fixture(), draw=vi.spyOn(WarmCompanionCopy.prototype,'next'),seen:string[]=[];
  const move=choose(f,events=>{const c=events.filter(e=>e.type==='clear');return c.length>1&&c[0].score?.groups.length===1&&!c.some(e=>e.removed.some(p=>p.locked));});
  gesture(f.session,move);
  while(f.session.locked){f.session.update(10);f.hud.update();seen.push(bubbleOf(f.hud).text);}
  expect(new Set(seen.filter(Boolean)).size).toBe(1);expect(bubbleOf(f.hud).text).toContain('Combo!');
  expect(draw.mock.calls.filter(([k])=>k==='match'||k==='strong'||k==='idle')).toHaveLength(0);f.hud.destroy();f.sound.destroy();
});
it('varies ordinary replies once per real move with no neutral pool draws', () => {
  const f=fixture(),draw=vi.spyOn(WarmCompanionCopy.prototype,'next'),replies:string[]=[];
  for(let i=0;i<3;i++){
    const move=choose(f,events=>{const c=events.filter(e=>e.type==='clear');return c.length===1&&c[0].scoreDelta<800&&c[0].score?.groups.length===1&&!c[0].removed.some(p=>p.locked);});
    gesture(f.session,move);settle(f.session,f.hud);replies.push(bubbleOf(f.hud).text);expect(WARM_COPY.match).toContain(replies[i]);
  }
  expect(new Set(replies).size).toBe(3);expect(draw.mock.calls.filter(([k])=>k==='idle')).toHaveLength(0);f.hud.destroy();f.sound.destroy();
});
it('expires quietly, then encourages only after actual idle cadence', () => {
  const f=fixture();vi.spyOn(f.session,'hintAttention','get').mockReturnValue(false);
  gesture(f.session,first);settle(f.session,f.hud);f.session.update(6199);expect(bubbleOf(f.hud).text).toBe('5\u00d7 Combo!');
  f.session.update(1);expect(bubbleOf(f.hud).text).toBe('');expect(bubbleOf(f.hud).visible).toBe(false);
  f.session.update(13799);expect(bubbleOf(f.hud).text).toBe('');f.session.update(1);expect(bubbleOf(f.hud).text).toBe(WARM_COPY.idle[0]);
  f.hud.destroy();f.sound.destroy();
});
it('preserves aggregation and readable hold across paused rebuilds', () => {
  const f=fixture();gesture(f.session,first);f.session.update(200);f.hud.update();expect(bubbleOf(f.hud).text).toBe('');
  f.session.pause();f.hud.destroy();f.hud=new WarmMorningHud(f.session,f.art,f.sound,f.menu);f.session.update(10000);f.hud.update();expect(bubbleOf(f.hud).text).toBe('');
  f.session.resume();settle(f.session,f.hud);expect(bubbleOf(f.hud).text).toBe('5\u00d7 Combo!');
  f.session.update(2500);f.session.pause();f.hud.destroy();f.hud=new WarmMorningHud(f.session,f.art,f.sound,f.menu);f.session.update(10000);f.hud.update();expect(bubbleOf(f.hud).text).toBe('5\u00d7 Combo!');
  f.session.resume();f.session.update(3700);expect(bubbleOf(f.hud).text).toBe('');f.hud.destroy();f.sound.destroy();
});
it('keeps the current response for rejected/full-wrap gestures', () => {
  const f=fixture();gesture(f.session,first);settle(f.session,f.hud);const text=bubbleOf(f.hud).text;
  gesture(f.session,{axis:'row',index:0,offset:6});settle(f.session,f.hud);expect(bubbleOf(f.hud).text).toBe(text);
  const rejected=Array.from({length:30},(_,i):Shift=>({axis:'row',index:Math.floor(i/5),offset:i%5+1})).find(m=>{const r=attemptShift(f.session.state,m);return !r.accepted&&r.reason==='no-match';});
  expect(rejected).toBeDefined();gesture(f.session,rejected!);settle(f.session,f.hud);expect(bubbleOf(f.hud).text).toBe(text);f.hud.destroy();f.sound.destroy();
});
it.each(['hint','critical','terminal'])('discards settled result suppressed by %s without delayed chatter', priority => {
  const f=fixture(),draw=vi.spyOn(WarmCompanionCopy.prototype,'next');gesture(f.session,first);
  const spy=priority==='hint'?vi.spyOn(f.session,'hintMessage','get').mockReturnValue('Watch ad…')
    :priority==='critical'?vi.spyOn(f.session,'feedback','get').mockReturnValue([{kind:'blocked',text:'Frozen'}])

    :vi.spyOn(f.session,'gameOverReady','get').mockReturnValue(true);
  for(let i=0;i<400;i++){f.session.update(10);f.hud.update();}
  spy.mockRestore();f.session.update(7000);f.hud.update();expect(bubbleOf(f.hud).text).not.toContain('Combo!');
  expect(draw.mock.calls.filter(([k])=>k==='match'||k==='strong')).toHaveLength(0);f.hud.destroy();f.sound.destroy();
});
it.each([799,800])('uses first-clear strong threshold %s after settlement', scoreDelta => {
  const f=fixture(),game=createGame(1),event=attemptShift(game,first).events.find(e=>e.type==='clear')!;
  // Explicit observer fixture isolates score threshold; natural replay tested above.
  f.hud.clear(game.board,{...event,cascade:1,score:undefined,scoreDelta});expect(bubbleOf(f.hud).text).toBe("Let's play!");f.hud.update();
  expect(scoreDelta>=800?WARM_COPY.strong:WARM_COPY.match).toContain(bubbleOf(f.hud).text);f.hud.destroy();f.sound.destroy();
});
it('aggregates ice-break above final combo and ignores duplicate events after result', () => {
  const f=fixture(),game=createGame(1),event=attemptShift(game,first).events.find(e=>e.type==='clear')!;
  f.hud.clear(game.board,{...event,cascade:1,score:undefined,scoreDelta:300});
  f.hud.clear(game.board,{...event,removed:event.removed.map(p=>({...p,locked:true}))});f.hud.clear(game.board,{...event,cascade:5});f.hud.update();
  expect(bubbleOf(f.hud).text).toContain('ICE BREAK!');f.session.update(5000);expect(bubbleOf(f.hud).text).toBe('');
  f.hud.clear(game.board,event);f.hud.update();expect(bubbleOf(f.hud).text).toBe('');f.hud.destroy();f.sound.destroy();
});

it('discards a settled move result under an achievement without replaying it later', () => {
  const f=fixture(),game=createGame(1),event=attemptShift(game,first).events.find(e=>e.type==='clear')!;
  f.hud.clear(game.board,{...event,cascade:5});f.session.progression.celebration=1000;f.hud.update();
  expect(bubbleOf(f.hud).text).toBe('Amazing!');f.session.progression.celebration=0;f.session.update(7000);f.hud.update();
  expect(bubbleOf(f.hud).text).not.toContain('Combo!');f.hud.destroy();f.sound.destroy();
});
