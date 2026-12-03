import './pixi-filter-context';
import { expect, it } from 'vitest';
import { type Container } from 'pixi.js';
import { createGame, type Board, type ResolutionEvent } from '../src/domain';
import { type PlayFrame } from '../src/application/PlaySession';
import { tileFallPose } from '../src/presentation/TileFallMotion';
import { projectTiles } from '../src/presentation/playProjection';
import { BlockerBreakPlayback, BLOCKER_STRESS_MS } from '../src/application/BlockerBreakPlayback';
import { BlockerBreakFx } from '../src/presentation/BlockerBreakFx';
import { BoardImpactPlayback } from '../src/application/BoardImpactPlayback';

function refill(progress:number): PlayFrame {
  const after=createGame(72).board,ids=[0,6,12,1].map(index=>after.cells[index]!),added=ids.map(id=>after.pieces[id]),set=new Set(ids);
  const before:Board={cells:after.cells.map(id=>id&&set.has(id)?null:id),pieces:Object.fromEntries(Object.entries(after.pieces).filter(([id])=>!set.has(id)))};
  const event:ResolutionEvent={type:'refill',added,removed:[],movements:[],cells:[],cascade:1,scoreDelta:0};
  return {board:before,transition:{event,after,progress}};
}

it('accelerates into a stretch, compresses on landing and settles exactly in the target cell',()=>{
  const a=tileFallPose(.1,3),b=tileFallPose(.2,3),c=tileFallPose(.3,3);
  expect(c.y-b.y).toBeGreaterThan(b.y-a.y);expect(c.stretchY).toBeGreaterThan(c.stretchX);
  const landed=tileFallPose(.78,3);expect(landed.stretchX).toBeGreaterThan(1.1);expect(landed.stretchY).toBeLessThan(.9);
  expect(tileFallPose(1,3)).toEqual({y:0,stretchX:1,stretchY:1,alpha:1});
  expect(tileFallPose(.7,3,true)).toEqual({y:0,stretchX:1,stretchY:1,alpha:.7});
});

it('spawns a contiguous stack above each column and leaves non-falling survivors untouched',()=>{
  const frame=refill(0),tiles=projectTiles(frame),added=frame.transition!.event.added;
  expect(added.every(piece=>tiles.find(tile=>tile.id===piece.id)!.y<0)).toBe(true);
  const column=tiles.filter(tile=>added.some(piece=>piece.id===tile.id)&&tile.x===0).map(tile=>tile.y).sort((a,b)=>a-b);
  expect(column).toEqual([-3,-2,-1]);
  const final=projectTiles(refill(1));
  for(const tile of final){const index=frame.transition!.after.cells.indexOf(tile.id);expect(tile).toMatchObject({x:index%6,y:Math.floor(index/6),stretchX:1,stretchY:1,alpha:1});}
  const mid=projectTiles(refill(.78));
  for(const tile of mid.filter(tile=>!added.some(piece=>piece.id===tile.id)))expect(tile).toEqual(final.find(other=>other.id===tile.id));
  expect(mid.filter(tile=>added.some(piece=>piece.id===tile.id)).some(tile=>tile.stretchX>tile.stretchY)).toBe(true);
});

it('keeps reduced-motion arrivals at their target with a fade and no squash or flight',()=>{
  const frame=refill(.4),tiles=projectTiles(frame,true);
  for(const piece of frame.transition!.event.added){const tile=tiles.find(tile=>tile.id===piece.id)!,index=frame.transition!.after.cells.indexOf(piece.id);expect(tile).toMatchObject({y:Math.floor(index/6),stretchX:1,stretchY:1,alpha:.4});}
});

it('adds local ice energy and board recoil without growing the display pool or changing the source board',()=>{
  const board=createGame(72).board,id=board.cells[14]!,before=JSON.stringify(board);
  const event:ResolutionEvent={type:'clear',removed:[{...board.pieces[id],locked:true}],added:[],cells:[],movements:[],cascade:1,scoreDelta:0};
  const model=new BlockerBreakPlayback();model.start(board,event);model.advance(BLOCKER_STRESS_MS+100);
  const fx=new BlockerBreakFx(model),fronts=fx.front.children.filter(node=>node.label==='ice-break-burst'),nodes=fronts.flatMap(node=>node.children);
  expect(fronts[0].children.some(node=>node.label==='ice-break-streak'&&node.visible&&node.alpha>0)).toBe(true);
  expect(fx.back.children[0].children.find(node=>node.label==='ice-frost-bloom')!.visible).toBe(true);
  model.advance(150);fx.update();expect(fronts.flatMap(node=>node.children)).toEqual(nodes);expect(JSON.stringify(board)).toBe(before);
  const recoil=new BoardImpactPlayback();recoil.clear({...event,cascade:3});recoil.advance(55);expect(recoil.pose().scaleX).toBeGreaterThan(1);
  const reduced=new BlockerBreakFx(model,false,true);
  expect(reduced.front.children.flatMap((node:Container)=>node.children).filter(node=>node.label==='ice-break-streak').every(node=>!node.visible)).toBe(true);
  model.advance(2000);fx.update();expect(fx.front.visible).toBe(false);fx.destroy();reduced.destroy();
});
