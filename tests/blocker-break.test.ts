import { readFileSync } from 'node:fs';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import './pixi-filter-context';
import { Application, CanvasTextMetrics, Container, Graphics, Sprite, Texture, TextureSource, type Ticker } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { attemptShift, collectStars, createGame, legalMoves, type Board, type ResolutionEvent } from '../src/domain';
import { PlaySession, eventDuration, eventAnticipationMs } from '../src/application/PlaySession';
import { BlockerBreakPlayback } from '../src/application/BlockerBreakPlayback';
import { BlockerBreakFx, SHELL_PARTITIONS } from '../src/presentation/BlockerBreakFx';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { projectTiles } from '../src/presentation/playProjection';
vi.spyOn(CanvasTextMetrics,'measureText').mockReturnValue({width:100,height:30} as ReturnType<typeof CanvasTextMetrics.measureText>);
afterEach(()=>vi.unstubAllGlobals());
function fixture(count=1,gray=false) {
  const initial={...createGame(72),score:5000};
  if(gray)initial.director=collectStars(initial.director,18);
  for(const move of legalMoves(initial.board)) {
    const clear=attemptShift(initial,move).events.find(event=>event.type==='clear')!;
    const ids=clear.removed.map(piece=>piece.id).filter(id=>{
      const cell=initial.board.cells.indexOf(id);return (move.axis==='row'?Math.floor(cell/6):cell%6)!==move.index;
    }).slice(0,count);
    if(ids.length<count)continue;
    const pieces={...initial.board.pieces};ids.forEach((id,index)=>{pieces[id]={...pieces[id],locked:true,starred:index===0};});
    if(gray){const group=clear.score!.groups.find(group=>group.ids.includes(ids[0]))!;for(const id of group.ids)pieces[id]={...pieces[id],color:'gray'};}
    const state={...initial,board:{...initial.board,pieces}},result=attemptShift(state,move);
    if(result.accepted)return {state,move,result,ids};
  }
  throw new Error('Missing valid locked crossing-match fixture');
}
function drag(s:PlaySession,move:ReturnType<typeof legalMoves>[number]) {
  const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
  s.begin(1,x,y);s.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));s.end(1);
}
it('holds bodies/shells through260ms stress and starts clear/score/popup/star exactly at rupture, including multiple locks',()=>{
  const f=fixture(2),s=new PlaySession(f.state),clear=vi.fn();s.observePlayback({advance:()=>{},clear});drag(s,f.move);
  s.update(130);expect(s.frame.transition?.anticipation).toBe(true);expect(s.scoreDisplay.displayed).toBe(5000);expect(clear).not.toHaveBeenCalled();
  expect(s.blockerBreaks.bursts.filter(b=>b.active)).toHaveLength(2);s.update(259);
  for(const id of f.ids){const tile=projectTiles(s.frame).find(t=>t.id===id)!;expect([tile.alpha,tile.scale,tile.lockAlpha]).toEqual([1,1,1]);expect(s.blockerBreaks.forId(id)!.age).toBe(259);}
  expect(s.progression.flights.some(f=>f.active)).toBe(false);expect(s.scoreDisplay.displayed).toBe(5000);
  s.update(1);expect(s.frame.transition?.anticipation).toBeUndefined();expect(s.frame.transition?.progress).toBe(0);expect(clear).toHaveBeenCalledTimes(1);
  expect(s.scoreDisplay.displayed).toBeGreaterThan(5000);expect(s.progression.flights.filter(f=>f.active)).toHaveLength(1);
  s.update(180);expect(projectTiles(s.frame).find(t=>t.id===f.ids[0])).toMatchObject({alpha:1,scale:1});s.update(180);expect(s.frame.transition?.event.type).toBe('gravity');expect(f.ids.every(id=>!projectTiles(s.frame).some(t=>t.id===id))).toBe(true);
  expect(s.blockerBreaks.bursts.filter(b=>b.active)).toHaveLength(2);s.update(540);expect(s.blockerBreaks.bursts.some(b=>b.active)).toBe(false);
  s.update(10000);expect(s.scoreDisplay.displayed).toBe(f.result.state.score);expect(s.state).toEqual(f.result.state);
});
it('preserves ordinary190ms clears and accounts for lead-in/residual overshoot without repeating awards',()=>{
  const initial=createGame(72),move=legalMoves(initial.board)[0],ordinary=new PlaySession(initial);drag(ordinary,move);ordinary.update(130);
  expect(ordinary.frame.transition?.anticipation).toBeUndefined();expect(ordinary.blockerBreaks.bursts.some(b=>b.active)).toBe(false);expect(eventDuration(ordinary.frame.transition!.event)).toBe(190);
  const f=fixture(),a=new PlaySession(f.state),b=new PlaySession(f.state);drag(a,f.move);drag(b,f.move);
  const replay=130+f.result.events.slice(1).reduce((sum,event)=>sum+eventAnticipationMs(event)+eventDuration(event),0);
  a.update(replay+432);b.update(130);b.update(260);b.update(replay-390);b.update(432);
  expect(a.frame).toEqual(b.frame);expect(a.scoreDisplay.displayed).toBe(b.scoreDisplay.displayed);expect(a.scoreDisplay.revision).toBe(b.scoreDisplay.revision);expect(a.state).toEqual(f.result.state);
});
it('freezes stress/rupture/tail descriptors on Pause and clears on dispose',()=>{
  for(const age of [40,300,700,1100]) {
    const f=fixture(),s=new PlaySession(f.state);drag(s,f.move);s.update(130+age);const burst=s.blockerBreaks.forId(f.ids[0])!,before={...burst};
    s.pause();s.update(5000);expect(burst).toEqual(before);s.resume();s.update(1);expect(burst.age).toBe(age+1);s.destroy();expect(s.blockerBreaks.bursts.some(b=>b.active)).toBe(false);
  }
});
it.each([false,true])('bounds eight bursts, adapts density and uses shared geometry; reduced=%s',reduced=>{
  const game=createGame(72),ids=game.board.cells.slice(0,8) as string[],event={type:'clear',removed:ids.map(id=>({...game.board.pieces[id],locked:true}))} as unknown as ResolutionEvent;
  const model=new BlockerBreakPlayback(),fx=new BlockerBreakFx(model,false,reduced),views=fx.front.children.filter(c=>c.label==='ice-break-burst'),nodes=views.flatMap(v=>v.children);
  model.start(game.board,event);fx.update();expect(fx.front.visible).toBe(false);expect(model.bursts.filter(b=>b.active)).toHaveLength(8);model.advance(260);fx.update();
  const particles=views.flatMap(v=>v.children.filter(c=>c.label==='ice-hero'||c.label==='ice-sliver'||c.label==='ice-frost')).filter(c=>c.visible);
  expect(particles).toHaveLength(reduced?48:104);
  expect((views[0].children[0].children[2] as Graphics).context).toBe((views[1].children[0].children[2] as Graphics).context);
  model.advance(350);fx.update();expect(fx.front.children.filter(c=>c.label==='ice-break-burst')).toEqual(views);expect(views.flatMap(v=>v.children)).toEqual(nodes);
  model.advance(550);fx.update();expect(views.every(v=>!v.visible)).toBe(true);expect(fx.front.visible).toBe(false);const context=fx.cracks;fx.destroy();expect(context.destroyed).toBe(true);
});
it('keeps edge rupture above the frame/below awards, with readable hero plates through200ms',()=>{
  const game=createGame(72),id=game.board.cells[5]!,model=new BlockerBreakPlayback();
  model.start(game.board,{type:'clear',removed:[{...game.board.pieces[id],locked:true}]} as unknown as ResolutionEvent);
  const fx=new BlockerBreakFx(model);model.advance(460);fx.update();
  expect(fx.front.zIndex).toBeGreaterThan(2);expect(fx.front.zIndex).toBeLessThan(3);
  const heroes=fx.front.children[1].children.filter(c=>c.label==='ice-hero');
  expect(heroes).toHaveLength(6);
  expect(heroes.every(hero=>hero.children[0].alpha===.9)).toBe(true);
  for(const hero of heroes){const x=fx.front.children[1].x+hero.x,y=fx.front.children[1].y+hero.y;expect(x).toBeGreaterThanOrEqual(14);expect(x).toBeLessThanOrEqual(346);expect(y).toBeGreaterThanOrEqual(10);}
  for(const hero of heroes){expect(hero.visible).toBe(true);expect(hero.alpha).toBeGreaterThanOrEqual(.85);expect(hero.width).toBeGreaterThanOrEqual(20);}
  fx.destroy();
});
it.each(['penguins','bubbles','soft-penguins'] as const)('%s keeps gray/star/ice attached during stress, reconstructs bursts and separates padlock identity',skin=>{
  const game=createGame(72),id=game.board.cells[14]!,board:Board={...game.board,pieces:{...game.board.pieces,[id]:{...game.board.pieces[id],color:'gray',locked:true,starred:true}}};
  const model=new BlockerBreakPlayback(),event={type:'clear',removed:[board.pieces[id]]} as unknown as ResolutionEvent;model.start(board,event);
  const fx=new BlockerBreakFx(model,skin==='bubbles',false);model.advance(300);fx.update();
  const view=fx.front.children[1],labels=view.children.map(child=>child.label);
  expect(labels.filter(label=>label==='padlock-shackle')).toHaveLength(skin==='bubbles'?2:0);expect(labels.includes('ice-hero')).toBe(skin!=='bubbles');
  const f=fixture(1,true),session=new PlaySession(f.state),parent=new Container(),ticker={add:vi.fn(),remove:vi.fn()},app={ticker} as unknown as Application;
  const manifest=JSON.parse(readFileSync('public/assets/good-v1/manifest.json','utf8')) as PolarManifest;
  const art=new PolarArt(manifest,Object.fromEntries(manifest.assets.map(spec=>[spec.id,new Texture({source:new TextureSource({width:spec.width,height:spec.height})})])),skin);
  const rendered=new PixiBoard(app,parent,session,()=>{},art);drag(session,f.move);const tick=ticker.add.mock.calls[0][0] as (ticker:Ticker)=>void;tick({deltaMS:330} as Ticker);
  const pool=parent.children[0].children.find(child=>child.label==='tile-pool')!,tile=pool.children.find(child=>child.label===f.ids[0])!;
  expect((tile.children.find(child=>child.label==='piece_red') as Sprite).texture).toBe(art.penguin('gray'));expect(tile.children.find(child=>child.label==='lock_overlay_ice')!.visible).toBe(true);
  expect(tile.scale.x).toBe(1);expect(tile.children.find(child=>child.label==='piece-star')!.visible).toBe(true);
  const frames=pool.children.slice();tick({deltaMS:220} as Ticker);expect(pool.children).toEqual(frames);
  session.pause();const age=session.blockerBreaks.forId(f.ids[0])!.age;rendered.destroy();const next=new PixiBoard(app,parent,session,()=>{},art);expect(session.blockerBreaks.forId(f.ids[0])!.age).toBe(age);next.destroy();fx.destroy();
});
it('uses static crack/release flash and fade, without flying fragments or body shrink, under reduced motion',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));const f=fixture(),s=new PlaySession(f.state);drag(s,f.move);s.update(130+300);
  expect(projectTiles(s.frame,true).find(tile=>tile.id===f.ids[0])).toMatchObject({scale:1,rotation:0});
  const fx=new BlockerBreakFx(s.blockerBreaks,false,true);fx.update();expect(fx.front.children[1].children.filter(child=>child.label==='ice-sliver'||child.label==='ice-frost').every(child=>!child.visible)).toBe(true);fx.destroy();
});

it('partitions preserve the complete64px source registration at the rupture and use the same topology for cracks',()=>{
  expect(SHELL_PARTITIONS).toHaveLength(6);
  let area=0;for(const p of SHELL_PARTITIONS){for(let i=0;i<p.length;i+=2){const n=(i+2)%p.length;area+=p[i]*p[n+1]-p[n]*p[i+1];}}expect(area/2).toBe(4096);
  const game=createGame(72),id=game.board.cells[14]!,model=new BlockerBreakPlayback(),fx=new BlockerBreakFx(model);
  model.start(game.board,{type:'clear',removed:[{...game.board.pieces[id],locked:true}]} as unknown as ResolutionEvent);model.advance(260);fx.update();
  const plates=fx.front.children[1].children.filter(c=>c.label==='ice-hero');
  for(const plate of plates){expect(plate.position.x).toBe(plate.pivot.x);expect(plate.position.y).toBe(plate.pivot.y);expect(plate.rotation).toBe(0);expect(plate.alpha).toBe(1);expect(plate.children[0].alpha).toBe(0);}
  expect(fx.crackStages).toHaveLength(3);fx.destroy();
});
