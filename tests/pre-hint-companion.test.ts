import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Container, Text, Texture, TextureSource } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { createGame, collectStars, legalMoves, attemptShift } from '../src/domain';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { WarmMorningHud, WARM_HINT_BLUE } from '../src/presentation/WarmMorningHud';
import { GameSound } from '../src/presentation/GameSound';

afterEach(() => vi.unstubAllGlobals());
function descendants(parent: Container): Container[] { return parent.children.flatMap(c => [c, ...descendants(c)]); }
function fixture() {
  const manifest = JSON.parse(readFileSync('public/assets/good-v1/manifest.json', 'utf8')) as PolarManifest;
  const art = new PolarArt(manifest, Object.fromEntries(manifest.assets.map(s => [s.id, new Texture({ source: new TextureSource({ width: s.width, height: s.height }) })])), 'soft-penguins');
  const game = createGame(1), session = new PlaySession({ ...game, score: 12480, director: collectStars(game.director, 15) });
  const sound = new GameSound(), menu = vi.fn(), hud = new WarmMorningHud(session, art, sound, menu);
  return { hud, session, sound, menu, art };
}
const bubbleOf = (hud: WarmMorningHud) => descendants(hud.root).find(c => c.label === 'companion-feedback') as Text;
function attention(f: ReturnType<typeof fixture>) {
  for (let i=0;i<3;i++) { f.session.update(5000); f.session.interact(); }
  f.hud.update(); expect(f.session.hintAttention).toBe(true);
}
it.each([false,true])('paints exact blue prompt with bounded session-clock motion; reduced=%s', reduced => {
  vi.stubGlobal('matchMedia', () => ({matches: reduced}));
  const f=fixture(); attention(f); const b=bubbleOf(f.hud), count=descendants(f.hud.root).length, style=b.style;
  expect(b.text).toBe('Press for a hint!'); expect(b.style.fill).toBe(WARM_HINT_BLUE); expect(WARM_HINT_BLUE).toBe(0x397bd3);
  expect(b.style.fontWeight).toBe('600'); expect(b.scale.x).toBeCloseTo(reduced?1:1.06); const y=b.y;
  f.session.update(600); f.hud.update(); expect(b.scale.x).toBeCloseTo(1); expect(b.y-y).toBeCloseTo(reduced?0:2);
  for(let i=0;i<60;i++){f.session.update(10);f.hud.update();expect(b.scale.x).toBeGreaterThanOrEqual(1);expect(b.scale.x).toBeLessThanOrEqual(1.06);}
  expect(b.rotation).toBe(0); expect(b.alpha).toBe(1); expect(b.style).toBe(style); expect(descendants(f.hud.root)).toHaveLength(count);
  const writes=vi.spyOn(b,'text','set');for(let i=0;i<10;i++){f.hud.update();}expect(writes).not.toHaveBeenCalled();writes.mockRestore();
  const pose=[b.scale.x,b.y]; f.hud.destroy(); const rebuilt=new WarmMorningHud(f.session,f.art,f.sound,f.menu);
  expect(bubbleOf(rebuilt).text).toBe('Press for a hint!'); expect([bubbleOf(rebuilt).scale.x,bubbleOf(rebuilt).y]).toEqual(pose);
  f.session.pause();rebuilt.update();expect(bubbleOf(rebuilt).text).not.toBe('Press for a hint!');expect(bubbleOf(rebuilt).scale.x).toBe(1);expect(bubbleOf(rebuilt).style.fill).toBe(0x604e47);
  rebuilt.destroy();const paused=new WarmMorningHud(f.session,f.art,f.sound,f.menu);expect(bubbleOf(paused).text).not.toBe('Press for a hint!');
  f.session.update(5000);f.session.resume();paused.update();expect([bubbleOf(paused).scale.x,bubbleOf(paused).y]).toEqual(pose);
  paused.destroy(); const fresh=new WarmMorningHud(new PlaySession(1),f.art,f.sound,f.menu);expect(bubbleOf(fresh).text).toBe("Let's play!");expect(bubbleOf(fresh).style.fill).toBe(0x604e47);fresh.destroy();f.sound.destroy();
});
it('resets on accepted move or actual clue without leaking prompt into dialogue', async () => {
  const f=fixture();attention(f);const b=bubbleOf(f.hud);
  const move=legalMoves(f.session.state.board)[0]; const x=move.axis==='row'?.5:move.index+.5,y=move.axis==='row'?move.index+.5:.5;f.session.begin(2,x,y);f.session.move(2,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));f.session.end(2);f.hud.update();expect(b.text).not.toBe('Press for a hint!');expect(b.scale.x).toBe(1);expect(b.style.fill).not.toBe(WARM_HINT_BLUE);
  f.hud.destroy();f.sound.destroy();
  const next=fixture();attention(next);await next.session.requestHint();next.hud.update();expect(next.session.frame.hint).toBeDefined();expect(bubbleOf(next.hud).text).toBe('No ad available.\nHere\u2019s a hint!');expect(bubbleOf(next.hud).style.fill).toBe(0x604e47);expect(bubbleOf(next.hud).scale.x).toBe(1);
  next.session.update(2000);next.hud.update();expect(bubbleOf(next.hud).text).not.toBe('Press for a hint!');next.hud.destroy();next.sound.destroy();
});
it('keeps transaction, noteworthy and critical holds, celebration and terminal above attention', () => {
  const f=fixture();attention(f);const b=bubbleOf(f.hud), game=createGame(1);
  const event=attemptShift(game,legalMoves(game.board)[0]).events.find(e=>e.type==='clear')!;
  f.hud.clear(game.board,{...event,cascade:2});f.hud.update();expect(b.text).toBe('2\u00d7 Combo!');expect(b.scale.x).toBe(1);
  f.session.update(4999);f.session.interact();f.hud.update();expect(b.text).toBe('2\u00d7 Combo!');
  f.session.update(1);f.hud.update();expect(b.text).toBe('Press for a hint!');
  const notice=vi.spyOn(f.session,'feedback','get').mockReturnValue([{kind:'blocked',text:'Frozen'}]);f.hud.update();expect(b.text).toBe('Ice blocks that line!');expect(b.style.fill).toBe(0x604e47);
  notice.mockReturnValue([]);f.session.update(4999);f.session.interact();f.hud.update();expect(b.text).toBe('Ice blocks that line!');f.session.update(1);f.hud.update();expect(b.text).toBe('Press for a hint!');
  notice.mockReturnValue([{kind:'lock',text:'Locked'}]);f.hud.update();expect(b.text).toBe('A frosty surprise!');
  vi.spyOn(f.session,'hintMessage','get').mockReturnValue('Watch ad\u2026');f.hud.update();expect(b.text).toBe('Watch ad\u2026');expect(b.style.fill).toBe(0x604e47);expect(b.style.fontWeight).toBe('500');
  const board=f.session.state.board,removed=(board.cells.slice(0,3) as string[]).map(id=>({...board.pieces[id],starred:true}));f.session.progression.event(board,{type:'clear',removed} as unknown as import('../src/domain').ResolutionEvent);f.session.progression.advance(1000);f.hud.update();expect(b.text).toBe('Amazing!');expect(b.style.fontSize).toBe(24);expect(b.scale.x).toBe(1);
  f.hud.destroy();f.sound.destroy();
  const terminal=fixture();attention(terminal);vi.spyOn(terminal.session,'gameOverReady','get').mockReturnValue(true);terminal.hud.update();const end=bubbleOf(terminal.hud);expect(end.text).not.toBe('Press for a hint!');expect(end.style.fill).toBe(0x604e47);expect(end.scale.x).toBe(1);terminal.hud.destroy();terminal.sound.destroy();
});
