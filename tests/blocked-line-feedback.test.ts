import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Application, Container, Sprite, Texture, TextureSource, type Ticker } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { BLOCKED_LINE_MS, blockedLinePose } from '../src/application/BlockedLinePlayback';
import { createGame } from '../src/domain';
import { projectTiles } from '../src/presentation/playProjection';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
afterEach(()=>vi.unstubAllGlobals());
function sessionWithLocks(cells=[6,10]) {
  const game=createGame(72),pieces={...game.board.pieces};
  for(const cell of cells){const id=game.board.cells[cell]!;pieces[id]={...pieces[id],locked:true};}
  return new PlaySession({...game,board:{...game.board,pieces}});
}
it.each(['row','column'] as const)('%s resistance rejects the drag with unchanged authority, anchors every lock and nudges only other line pieces9px',axis=>{
  const cells=axis==='row'?[6,10]:[2,26],s=sessionWithLocks(cells),state=s.state;
  const x=axis==='row'?4.5:2.5,y=axis==='row'?1.5:3.5;
  s.begin(1,x,y);s.move(1,x+(axis==='row'?-.2:0),y+(axis==='column'?-.2:0));s.end(1);
  expect(s.state).toBe(state);expect(s.frame.preview).toBeUndefined();expect(s.frame.blocked!.lockIds).toEqual(cells.map(cell=>state.board.cells[cell]));
  expect(s.frame.blocked!.nearestId).toBe(state.board.cells[cells[1]]);expect(s.locked).toBe(true);expect(s.begin(2,3.5,3.5)).toBe(false);
  s.update(80);const tiles=projectTiles(s.frame);
  for(const cell of cells){const tile=tiles.find(tile=>tile.id===state.board.cells[cell])!;expect([tile.x,tile.y,tile.blockedAge]).toEqual([cell%6,Math.floor(cell/6),80]);}
  const moving=axis==='row'?7:8,tile=tiles.find(tile=>tile.id===state.board.cells[moving])!;
  expect(axis==='row'?tile.x:tile.y).toBeCloseTo((axis==='row'?moving%6:Math.floor(moving/6))-.15);
  const unaffected=tiles.find(tile=>tile.id===state.board.cells[35])!;expect([unaffected.x,unaffected.y]).toEqual([5,5]);
  s.update(BLOCKED_LINE_MS-81);expect(s.locked).toBe(true);s.update(1);expect(s.locked).toBe(false);
  expect(projectTiles(s.frame).find(tile=>tile.id===state.board.cells[moving])![axis==='row'?'x':'y']).toBe(axis==='row'?moving%6:Math.floor(moving/6));
  expect(s.state).toBe(state);expect(s.begin(2,.5,5.5)).toBe(true);expect(s.frame.blocked).toBeUndefined();s.cancel();
});
it('uses stable nearest-lock ties, freezes clocks on Pause, expires/retriggers one reaction and keeps reduced motion static',()=>{
  const s=sessionWithLocks([6,10]),state=s.state;
  const trigger=()=>{s.begin(1,2.5,1.5);s.move(1,2.8,1.5);};trigger();expect(s.frame.blocked!.nearestId).toBe(state.board.cells[6]);
  s.update(80);const frame=s.frame;s.pause();s.update(5000);expect(s.frame).toEqual(frame);s.resume();
  expect(projectTiles(s.frame,true).every(tile=>tile.x===state.board.cells.indexOf(tile.id)%6)).toBe(true);
  expect(blockedLinePose(80,true)).toMatchObject({offset:0,flakes:0});
  s.update(820);expect(s.frame.blocked).toBeUndefined();expect(s.locked).toBe(false);trigger();expect(s.frame.blocked!.elapsed).toBe(0);
  s.destroy();s.resume();s.update(5000);expect(s.frame.blocked).toBeUndefined();
});
it.each(['penguins','bubbles','soft-penguins'] as const)('%s reuses one clamped speech bubble and pooled colored marker/flakes across multiple locks, reset and view rebuilding',skin=>{
  const manifest=JSON.parse(readFileSync('public/assets/good-v1/manifest.json','utf8')) as PolarManifest;
  const art=new PolarArt(manifest,Object.fromEntries(manifest.assets.map(spec=>[spec.id,new Texture({source:new TextureSource({width:spec.width,height:spec.height})})])),skin);
  const s=sessionWithLocks([0,4]),parent=new Container(),ticker={add:vi.fn(),remove:vi.fn()},app={ticker} as unknown as Application;
  const board=new PixiBoard(app,parent,s,()=>{},art),root=parent.children[0],pool=root.children.find(c=>c.label==='tile-pool')!,bubble=root.children.find(c=>c.label==='frozen-speech')!;
  const slots=pool.children.slice(),layers=slots.flatMap(slot=>slot.children),bubbleChildren=bubble.children.slice(),tick=ticker.add.mock.calls[0][0] as (ticker:Ticker)=>void;
  s.begin(1,.5,.5);s.move(1,.8,.5);tick({deltaMS:80} as Ticker);
  expect(bubble.visible).toBe(true);expect([bubble.x,bubble.y]).toEqual([61,84]);expect(root.children.filter(child=>child.label==='frozen-speech')).toHaveLength(1);
  for(const index of [0,4]) {const slot=pool.children[index];expect((slot.children[1] as Sprite).width).toBe(60);expect(slot.children.find(child=>child.label==='lock-edge-flash')!.visible).toBe(true);expect((slot.children.find(child=>child.label==='lock-edge-flash')! as Sprite).tint).toBe(0x2bc8f4);expect(slot.children.filter(child=>child.label==='lock-fleck').every(child=>child.visible)).toBe(true);}
  tick({deltaMS:240} as Ticker);for(const index of [0,4]){expect(pool.children[index].children.find(child=>child.label==='lock-edge-flash')!.visible).toBe(skin!=='bubbles');expect(pool.children[index].children.filter(child=>child.label==='lock-fleck').every(child=>!child.visible)).toBe(true);}
  expect(pool.children).toEqual(slots);expect(pool.children.flatMap(slot=>slot.children)).toEqual(layers);expect(bubble.children).toEqual(bubbleChildren);
  s.pause();board.destroy();expect(bubble.destroyed).toBe(true);const next=new PixiBoard(app,parent,s,()=>{},art),resumed=parent.children[0].children.find(child=>child.label==='frozen-speech')!;
  expect(resumed.visible).toBe(true);s.resume();const nextTick=ticker.add.mock.calls.at(-1)![0] as (ticker:Ticker)=>void;nextTick({deltaMS:580} as Ticker);expect(resumed.visible).toBe(false);next.destroy();
});
it('honors system reduced motion in the real pooled view with anchored pieces, no flakes and a static clamped bubble',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  const s=sessionWithLocks([0]);s.begin(1,.5,.5);s.move(1,.8,.5);s.update(80);
  const parent=new Container(),ticker={add:vi.fn(),remove:vi.fn()},board=new PixiBoard({ticker} as unknown as Application,parent,s);
  const root=parent.children[0],pool=root.children.find(c=>c.label==='tile-pool')!,slot=pool.children[0],bubble=root.children.find(c=>c.label==='frozen-speech')!;
  expect(pool.children[1].x).toBe(90);expect(slot.x).toBe(30);expect(slot.children.filter(child=>child.label==='lock-fleck').every(child=>!child.visible)).toBe(true);
  expect(slot.children.find(child=>child.label==='lock-edge-flash')!.scale.x).toBe(1.04);expect([bubble.x,bubble.y]).toEqual([61,84]);
  board.destroy();expect(bubble.destroyed).toBe(true);
});
