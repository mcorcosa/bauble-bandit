import './pixi-filter-context';
import { expect, it, vi } from 'vitest';
import { CanvasTextMetrics, Container, type Application, type Ticker } from 'pixi.js';
import { companionBreath, companionJoy } from '../src/presentation/CompanionMotion';
import { BoardImpactPlayback, BOARD_IMPACT_MS } from '../src/application/BoardImpactPlayback';
import { PlaySession, eventDuration, eventAnticipationMs } from '../src/application/PlaySession';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { attemptShift, calculateScore, createGame, legalMoves, type ResolutionEvent } from '../src/domain';

function clear(sizes=[3], cascade=1): ResolutionEvent {
  const board=createGame(1).board;let start=0;
  const groups=sizes.map(size=>({ids:board.cells.slice(start,start+=size) as string[],locksCleared:0}));
  const score=calculateScore(groups,cascade);
  return {type:'clear',cascade,score,removed:groups.flatMap(group=>group.ids.map(id=>board.pieces[id])),added:[],cells:[],movements:[],scoreDelta:score.delta};
}
const neutral={x:0,y:0,scaleX:1,scaleY:1,rotation:0};

it('breathes with a longer exhale, a quiet rest and soft velocity at the cycle boundary',()=>{
  expect(companionBreath(0)).toBe(0);expect(companionBreath(1500)).toBe(1);
  expect(companionBreath(4000)).toBe(0);expect(companionBreath(4600)).toBe(0);
  expect(companionBreath(4601)).toBeLessThan(.00001);
  expect(companionBreath(7350)).toBe(companionBreath(2750));
  expect(companionBreath(2300)).toBeGreaterThan(companionBreath(700));
});

it('anticipates a jump, stretches on takeoff, squashes on landing, then returns exactly to neutral',()=>{
  expect(companionJoy(75).y).toBeGreaterThan(0);expect(companionJoy(75).scaleY).toBeLessThan(1);
  expect(companionJoy(175).y).toBeLessThan(-20);expect(companionJoy(175).scaleX).toBeLessThan(1);expect(companionJoy(175).scaleY).toBeGreaterThan(1);
  expect(companionJoy(440).scaleX).toBeGreaterThan(1);expect(companionJoy(440).scaleY).toBeLessThan(1);
  expect(companionJoy(900)).toEqual(companionJoy(0));expect(companionJoy(2000)).toEqual(companionJoy(0));
});

it('recoils for 3x combos or groups of five or more, but not smaller clears or ice alone',()=>{
  const p=new BoardImpactPlayback();
  for(const event of [clear(),clear([3,3]),clear([3],2),clear([4])]) {
    p.reset();p.clear(event);p.advance(55);expect(p.pose()).toEqual(neutral);
  }
  const base=clear(),ice={...base,removed:base.removed.map(piece=>({...piece,locked:true}))};
  p.reset();p.clear(ice);p.advance(55);expect(p.pose()).toEqual(neutral);
  for(const size of [5,12]) {p.reset();p.clear(clear([size]));p.advance(55);expect(p.pose().scaleX).toBeGreaterThan(1);}
  p.clear(clear([3,3,3]));p.advance(55);const small=p.pose();expect(small.scaleX).toBeGreaterThan(1);
  p.clear(clear([3],5));p.advance(55);expect(p.pose().scaleX).toBeGreaterThan(small.scaleX);
  expect(p.pose(true)).toEqual(neutral);p.advance(BOARD_IMPACT_MS);expect(p.pose()).toEqual(neutral);
  p.clear(clear([3],3));p.advance(80);expect(p.pose()).not.toEqual(neutral);p.reset();expect(p.pose()).toEqual(neutral);
});

it('keeps recoil on the session clock through pause and board reconstruction, then restores exact input geometry',()=>{
  const measure=vi.spyOn(CanvasTextMetrics,'measureText').mockReturnValue({width:100,height:30} as ReturnType<typeof CanvasTextMetrics.measureText>);
  let fixture: {game: ReturnType<typeof createGame>; move: ReturnType<typeof legalMoves>[number]; lead: number} | undefined;
  outer: for(let seed=1;seed<=8;seed++) {
    const game=createGame(seed);
    for(const move of legalMoves(game.board)) {
      const result=attemptShift(game,move);if(!result.accepted)continue;let lead=130;
      for(const event of result.events.slice(1)) {
        if(event.type==='clear'&&((Math.max(event.cascade,event.score?.groups.length??0)>=3||event.score!.groups.some(group=>group.ids.length>=5)))) {fixture={game,move,lead:lead+eventAnticipationMs(event)};break outer;}
        lead+=eventDuration(event)+eventAnticipationMs(event);
      }
    }
  }
  expect(fixture).toBeDefined();const {game,move,lead}=fixture!,session=new PlaySession(game);
  const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
  session.begin(1,x,y);session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(1);session.update(lead+55);
  const ticker={add:vi.fn(),remove:vi.fn()},app={ticker} as unknown as Application,parent=new Container();
  const board=new PixiBoard(app,parent,session),root=parent.children[0],before=[root.x,root.y,root.rotation,root.scale.x,root.scale.y];
  expect(root.scale.x).toBeGreaterThan(1);const age=session.boardImpact.age;session.pause();session.update(5000);expect(session.boardImpact.age).toBe(age);
  board.destroy();const rebuilt=new PixiBoard(app,parent,session);expect([parent.children[0].x,parent.children[0].y,parent.children[0].rotation,parent.children[0].scale.x,parent.children[0].scale.y]).toEqual(before);
  session.resume();session.update(10000);const tick=ticker.add.mock.calls.at(-1)![0] as (t:Ticker)=>void;tick({deltaMS:0} as Ticker);
  expect([parent.children[0].x,parent.children[0].y,parent.children[0].rotation,parent.children[0].scale.x,parent.children[0].scale.y]).toEqual([15,235,0,1,1]);
  rebuilt.destroy();session.destroy();measure.mockRestore();
});
