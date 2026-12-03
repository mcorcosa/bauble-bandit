import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Application, CanvasTextMetrics, Container, Graphics, Text, Texture, TextureSource } from 'pixi.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PlaySession, eventDuration } from '../src/application/PlaySession';
import { LEVEL_UP_MS } from '../src/application/ProgressionPlayback';
import { attemptShift, collectStars, createGame, legalMoves } from '../src/domain';
import { LevelUpCelebration } from '../src/presentation/LevelUpCelebration';
import { LEVEL_COLORS } from '../src/presentation/ProgressionHud';
import { shade } from '../src/presentation/softShading';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { PixiShell } from '../src/presentation/PixiShell';

const all=(root:Container):Container[]=>root.children.flatMap(child=>[child,...all(child)]);
beforeEach(()=>{vi.spyOn(CanvasTextMetrics,'measureText').mockImplementation((text,style)=>({width:String(text).length*Number(style.fontSize)*.6+4,height:Number(style.fontSize)*1.2+4} as ReturnType<typeof CanvasTextMetrics.measureText>));});
afterEach(()=>{vi.mocked(CanvasTextMetrics.measureText).mockRestore();vi.unstubAllGlobals();});
function levelSession() {
  const game=createGame(1),move=legalMoves(game.board)[0];
  const clear=attemptShift(game,move).events.find(event=>event.type==='clear')!;
  const id=clear.removed[0].id;
  const state={...game,director:{...game.director,stars:2},board:{...game.board,pieces:{...game.board.pieces,[id]:{...game.board.pieces[id],starred:true}}}};
  const session=new PlaySession(state),result=attemptShift(state,move);
  const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
  session.begin(1,x,y);session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(1);
  return {session,result,replay:130+result.events.slice(1).reduce((sum,event)=>sum+eventDuration(event),0)};
}

it('reveals level-up only after replay settles, gates reading for 1800ms and preserves authority through pause',()=>{
  expect(LEVEL_UP_MS).toBe(1800);
  const {session,result,replay}=levelSession(),voice=vi.fn();let unsubscribe=session.observePlayback({advance:()=>{},clear:()=>{},levelUp:voice});
  expect(session.state.director.level).toBe(2);expect(session.progression.level).toBe(1);expect(session.frame.levelUp).toBeUndefined();
  session.update(replay-1);expect(session.frame.levelUp).toBeUndefined();expect(voice).not.toHaveBeenCalled();
  session.update(1);
  for(let i=0;i<1000&&!session.frame.levelUp;i++)session.update(1);
  const frame=session.frame.levelUp!;
  expect(voice).toHaveBeenCalledOnce();expect(voice.mock.calls[0][0]).toBe(frame);
  expect(frame).toMatchObject({fromLevel:1,level:2,elapsed:0});expect(session.frame.board).toEqual(result.state.board);
  expect(session.frame.transition).toBeUndefined();expect(session.frame.preview).toBeUndefined();
  expect(session.begin(2,.5,.5)).toBe(false);
  session.update(400);session.pause();session.update(10000);expect(frame.elapsed).toBe(400);
  unsubscribe();unsubscribe=session.observePlayback({advance:()=>{},clear:()=>{},levelUp:voice});
  session.resume();session.update(LEVEL_UP_MS-401);expect(session.locked).toBe(true);
  session.update(1);expect(session.frame.levelUp).toBeUndefined();expect(session.locked).toBe(false);
  expect(voice).toHaveBeenCalledOnce();unsubscribe();expect(session.state).toEqual(result.state);expect(session.begin(2,.5,.5)).toBe(true);session.destroy();
});

it('large updates consume the level-up gate without blocking or changing cascade results',()=>{
  const {session,result,replay}=levelSession();session.update(replay+10000);
  expect(session.state).toEqual(result.state);expect(session.frame.board).toEqual(result.state.board);
  expect(session.frame.levelUp).toBeUndefined();expect(session.locked).toBe(false);session.destroy();
});

it.each([false,true])('reconstructs readable exact level presentation with bounded pooled stars, reduced=%s',reduced=>{
  const view=new LevelUpCelebration(reduced),nodes=all(view.root),pool=nodes.filter(c=>c.label==='level-up-star');
  expect(pool).toHaveLength(64);
  const frame={fromLevel:2,level:3,newColor:true,elapsed:450};view.update(frame);
  const text=(label:string)=>(nodes.find(c=>c.label===label) as Text);
  expect(text('level-up-title').text).toBe('Level 3');expect(text('level-up-factor').text).toBe('×1.3 Score');
  expect(nodes.some(c=>c.label==='level-up-number'||c.label==='level-up-score-label')).toBe(false);
  expect(nodes.filter(c=>c instanceof Text).some(c=>/→|LEVEL UP|MAX LEVEL|^SCORE/.test((c as Text).text))).toBe(false);
  expect(text('level-up-title').y).toBeLessThan(text('level-up-factor').y);
  expect(text('level-up-title').style.fontSize).toBeGreaterThan(text('level-up-factor').style.fontSize);
  expect(nodes.some(c=>c.label==='level-up-color')).toBe(false);
  expect(nodes.filter(c=>c instanceof Text).some(c=>/new color/i.test((c as Text).text))).toBe(false);
  // Only transparent narrow rays/rings/particles sit behind text: no board-sized paint/card.
  expect(view.root.children.map(c=>c.label)).toEqual(expect.arrayContaining(['level-up-light-rays','level-up-light-pulse','level-up-floating-text']));
  expect(view.root.children.every(c=>!!c.label)).toBe(true);
  expect(view.root.children.filter(c=>c instanceof Graphics).every(c=>c.getLocalBounds().width<100)).toBe(true);
  expect(nodes.find(c=>c.label==='level-up-floating-text')!.children.every(c=>c instanceof Text)).toBe(true);
  expect(view.root.visible).toBe(true);
  for(const star of pool){expect(star.x).toBeGreaterThanOrEqual(12);expect(star.x).toBeLessThanOrEqual(348);expect(star.y).toBeGreaterThanOrEqual(12);expect(star.y).toBeLessThanOrEqual(348);}
  const rebuilt=new LevelUpCelebration(reduced);rebuilt.update(frame);
  expect(all(rebuilt.root).filter(c=>c.label==='level-up-star').map(c=>[c.x,c.y,c.rotation,c.scale.x])).toEqual(pool.map(c=>[c.x,c.y,c.rotation,c.scale.x]));
  const pose=pool.map(c=>[c.x,c.y,c.rotation,c.scale.x]);frame.elapsed=900;view.update(frame);
  expect(all(view.root)).toEqual(nodes);if(reduced)expect(pool.map(c=>[c.x,c.y,c.rotation,c.scale.x])).toEqual(pose);
  view.update({fromLevel:9,level:10,newColor:false,elapsed:500});
  expect(text('level-up-title').text).toBe('Level 10');expect(text('level-up-factor').text).toBe('×3 Score');
  expect(text('level-up-title').width).toBeLessThanOrEqual(304.01);
  const color=text('level-up-title').style.fill;
  view.update({fromLevel:999,level:1000,newColor:false,elapsed:500});
  expect(text('level-up-title').text).toBe('Level 1000');expect(text('level-up-factor').text).toBe('\u00d73 Score');
  expect(text('level-up-title').style.fill).toBe(color);expect(text('level-up-title').width).toBeLessThanOrEqual(304.01);
  view.update(undefined);expect(view.root.visible).toBe(false);view.root.destroy({children:true});rebuilt.root.destroy({children:true});
});

it('does not create a startup celebration for restored levels',()=>{
  const game=createGame(1),session=new PlaySession({...game,director:collectStars(game.director,48)});
  session.update(3000);expect(session.frame.levelUp).toBeUndefined();expect(session.progression.levelUpPending).toBe(false);session.destroy();
});

it.each([false,true])('uses the badge palette for every achieved level with contrasting coordinated outlines, reduced=%s',reduced=>{
  const view=new LevelUpCelebration(reduced),nodes=all(view.root),text=(label:string)=>nodes.find(c=>c.label===label) as Text;
  const title=text('level-up-title'),rim=text('level-up-title-rim'),factor=text('level-up-factor'),factorRim=text('level-up-factor-rim');
  for(let level=1;level<=10;level++){
    view.update({fromLevel:Math.max(1,level-1),level,newColor:false,elapsed:600});
    expect(title.style.fill).toBe(LEVEL_COLORS[level-1]);expect(rim.style.fill).toBe(LEVEL_COLORS[level-1]);
    expect(title.style.stroke).toMatchObject({color:shade(LEVEL_COLORS[level-1],-.55),width:3});
    expect(rim.style.stroke).toMatchObject({color:0xfff5d6,width:7});
    expect(factor.style.stroke).toMatchObject({color:shade(0xffe36b,-.55),width:2});
    expect(factorRim.style.stroke).toMatchObject({color:0xfff5d6,width:4.8});
    expect(title.width).toBeLessThanOrEqual(304.01);expect(title.style.fontSize).toBeGreaterThan(factor.style.fontSize);
    expect(all(view.root)).toEqual(nodes);
  }
  view.root.destroy({children:true});
});

it('keeps reduced-motion celebration readable for the same gate and serializes a terminal exit after it',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  const game=createGame(1),session=new PlaySession({...game,gameOver:true});
  session.progression.levelUp={fromLevel:9,level:10,newColor:false,elapsed:0};
  session.update(400);expect(session.frame.levelUp?.elapsed).toBe(400);expect(session.frame.terminal).toBeUndefined();
  session.update(LEVEL_UP_MS-400);expect(session.frame.levelUp).toBeUndefined();expect(session.frame.terminal?.elapsed).toBe(0);
  session.update(75);expect(session.frame.terminal?.elapsed).toBe(75);session.destroy();
});

it.each(['penguins','bubbles','soft-penguins'] as const)('attaches a board-local celebration below dialogs and reconstructs it after pause in %s',skin=>{
  const {session,replay}=levelSession();session.update(replay);for(let i=0;i<1000&&!session.frame.levelUp;i++)session.update(1);session.update(300);
  const manifest=JSON.parse(readFileSync('public/assets/good-v1/manifest.json','utf8')) as PolarManifest;
  const textures=Object.fromEntries(manifest.assets.map(spec=>[spec.id,new Texture({source:new TextureSource({width:spec.width,height:spec.height})})]));
  const art=new PolarArt(manifest,textures,skin),stage=new Container(),ticker={add:vi.fn(),remove:vi.fn()};
  const app={stage,ticker,screen:{width:390,height:680},renderer:{resolution:1,on:vi.fn(),off:vi.fn()}} as unknown as Application;
  const shell=new PixiShell(app,art),show=()=>shell.board(session,()=>{},()=>{},()=>{});show();
  const root=all(stage).find(c=>c.label==='level-up-celebration')!;
  expect(root.visible).toBe(true);expect(root.parent!.label).toBe('board-input');
  expect(all(stage).find(c=>c.label==='terminal-headline')!.visible).toBe(false);
  const factor=all(root).find(c=>c.label==='level-up-factor') as Text;expect(factor.text).toBe('×1.15 Score');
  expect((all(root).find(c=>c.label==='level-up-title') as Text).text).toBe('Level 2');
  session.pause();shell.paused(()=>{});expect(root.destroyed).toBe(true);session.update(10000);
  session.resume();show();const rebuilt=all(stage).find(c=>c.label==='level-up-celebration')!;
  expect(rebuilt.visible).toBe(true);expect(rebuilt.alpha).toBe(root.alpha);expect(session.frame.levelUp?.elapsed).toBe(300);
  shell.destroy();session.destroy();expect(rebuilt.destroyed).toBe(true);
});
