import './pixi-filter-context';
import { expect, it, vi } from 'vitest';
import { CanvasTextMetrics, Container, type Application, type Ticker } from 'pixi.js';
import { tilePopPose } from '../src/presentation/TilePopMotion';
import { projectTiles } from '../src/presentation/playProjection';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { PlaySession, eventDuration } from '../src/application/PlaySession';
import { attemptShift, createGame, legalMoves } from '../src/domain';

it('gathers weight before takeoff, stretches upward, rounds out, then disappears cleanly',()=>{
  const rest=tilePopPose(0,3),squat=tilePopPose(.2,3),launch=tilePopPose(.42,3),round=tilePopPose(.56,3),gone=tilePopPose(1,3);
  expect(rest).toMatchObject({scale:1,stretchX:1,stretchY:1,alpha:1,rotation:0,y:0});
  expect(squat.stretchX).toBeGreaterThan(1);expect(squat.stretchY).toBeLessThan(1);expect(squat.alpha).toBe(1);
  expect(launch.stretchY).toBeGreaterThan(launch.stretchX);expect(launch.y).toBeLessThan(0);expect(launch.alpha).toBe(1);
  expect(round.stretchX).toBeGreaterThan(round.stretchY);expect(gone.alpha).toBe(0);expect(gone.scale).toBeLessThan(.2);
  expect(tilePopPose(.42,4).scale).toBeGreaterThan(launch.scale);expect(tilePopPose(.42,5).scale).toBeGreaterThan(tilePopPose(.42,4).scale);
  expect(tilePopPose(.42,3,-1).rotation).toBe(-launch.rotation);
});

it('leaves settled and untouched tiles still and makes drag stretch reversible',()=>{
  const board=createGame(72).board;
  expect(projectTiles({board}).every(tile=>tile.scale===1&&tile.stretchX===1&&tile.stretchY===1&&tile.rotation===0)).toBe(true);
  const held=projectTiles({board,preview:{shift:{axis:'row',index:1,offset:1},offset:.5}});
  for(const tile of held.filter(tile=>tile.y===1)){expect(tile.stretchX).toBeGreaterThan(1);expect(tile.stretchX*tile.stretchY).toBeCloseTo(1);}
  expect(held.filter(tile=>tile.y!==1).every(tile=>tile.stretchX===1&&tile.stretchY===1)).toBe(true);
  expect(projectTiles({board}).every(tile=>tile.stretchX===1&&tile.stretchY===1)).toBe(true);
  expect(projectTiles({board,preview:{shift:{axis:'row',index:1,offset:1},offset:.5}},true).every(tile=>tile.stretchX===1&&tile.stretchY===1)).toBe(true);
});

it('renders independent width/height poses, keeps authority unchanged and resets pooled slots after playback',()=>{
  const measure=vi.spyOn(CanvasTextMetrics,'measureText').mockReturnValue({width:100,height:30} as ReturnType<typeof CanvasTextMetrics.measureText>);
  const game=createGame(72),move=legalMoves(game.board)[0],result=attemptShift(game,move),clear=result.events.find(event=>event.type==='clear')!;
  const session=new PlaySession(game),x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
  session.begin(1,x,y);session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(1);
  session.update(130+eventDuration(clear)*.2);
  const ticker={add:vi.fn(),remove:vi.fn()},parent=new Container(),board=new PixiBoard({ticker} as unknown as Application,parent,session);
  const pool=parent.children[0].children.find(child=>child.label==='tile-pool')!,slot=pool.children.find(child=>child.label===clear.removed[0].id)!;
  expect(slot.scale.x).toBeGreaterThan(slot.scale.y);expect(session.state).toEqual(result.state);
  const pose=[slot.scale.x,slot.scale.y],nodes=[...pool.children];session.pause();session.update(5000);
  const tick=ticker.add.mock.calls[0][0] as (t:Ticker)=>void;tick({deltaMS:0} as Ticker);expect([slot.scale.x,slot.scale.y]).toEqual(pose);
  session.resume();session.update(10000);tick({deltaMS:0} as Ticker);
  expect(pool.children).toEqual(nodes);expect(pool.children.filter(child=>child.visible).every(child=>child.scale.x===1&&child.scale.y===1)).toBe(true);
  board.destroy();session.destroy();measure.mockRestore();
});
