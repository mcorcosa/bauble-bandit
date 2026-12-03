import { expect, it } from 'vitest';
import { createGame, collectStars, type Board, type ResolutionEvent } from '../src/domain';
import { LEVEL_UP_MS, ProgressionPlayback } from '../src/application/ProgressionPlayback';
function fixture(stars=2,count=2,level=1) {
  const game=createGame(72),director={...game.director,level,stars,activeColors:level>=5?9:level>=4?8:level>=3?7:6} as typeof game.director;
  const ids=game.board.cells.slice(0,count) as string[];
  const board:Board={...game.board,pieces:{...game.board.pieces,...Object.fromEntries(ids.map(id=>[id,{...game.board.pieces[id],starred:true}]))}};
  const clear={type:'clear',removed:ids.map(id=>board.pieces[id])} as unknown as ResolutionEvent;
  const after=collectStars(director,count),metadata={type:'director',directorAfter:after} as ResolutionEvent;
  return {director,board,clear,after,metadata};
}
it('holds the old full threshold before promoting, carries queued arrivals and reconciles final metadata after overshoot',()=>{
  const f=fixture(),p=new ProgressionPlayback(f.director,false);
  p.event(f.board,f.clear);p.event(f.board,f.metadata);
  expect([p.level,p.stars]).toEqual([1,2]);p.advance(499);expect(p.stars).toBe(2);
  p.advance(1);expect([p.level,p.stars,p.fill,p.threshold]).toEqual([1,3,1,150]);
  p.advance(149);expect([p.level,p.stars]).toEqual([1,3]);p.advance(1);
  expect([p.level,p.stars]).toEqual([2,1]);expect(p.celebration).toBeGreaterThan(0);
  expect(p.flights.every(flight=>!flight.active)).toBe(true);
  const combined=new ProgressionPlayback(f.director,false);combined.event(f.board,f.clear);combined.event(f.board,f.metadata);combined.advance(1000);
  p.advance(350);expect([p.level,p.stars,p.celebration,p.fill]).toEqual([combined.level,combined.stars,combined.celebration,combined.fill]);
  expect([p.level,p.stars,p.activeColors]).toEqual([f.after.level,f.after.stars,f.after.activeColors]);
});
it('handles multiple thresholds and endless carry with a next-level denominator',()=>{
  for(const f of [fixture(2,6),fixture(5,3,9),fixture(2,2,10)]) {
    const p=new ProgressionPlayback(f.director,false),pool=p.flights.slice();p.event(f.board,f.clear);p.event(f.board,f.metadata);p.advance(10000);
    expect([p.level,p.stars,p.activeColors]).toEqual([f.after.level,f.after.stars,f.after.activeColors]);expect(p.flights).toEqual(pool);
    if(p.level===10){expect(p.required).toBe(7);expect(p.fill).toBeCloseTo(p.stars/7);}
  }
});
it('uses immediate static progress under reduced motion',()=>{
  const f=fixture(),p=new ProgressionPlayback(f.director,true);p.event(f.board,f.clear);p.event(f.board,f.metadata);
  expect([p.level,p.stars]).toEqual([f.after.level,f.after.stars]);expect(p.flights.some(f=>f.active)).toBe(false);expect(p.threshold).toBe(0);
});

it('queues one readable settled-board celebration across replayed thresholds and consumes overshoot exactly',()=>{
  const f=fixture(2,6),p=new ProgressionPlayback(f.director,false);
  p.event(f.board,f.clear);p.event(f.board,f.metadata);p.advance(10000);
  expect(p.levelUp).toEqual({fromLevel:1,level:f.after.level,newColor:true,elapsed:0});
  expect(p.levelUpVisible).toBe(true);expect(p.advance(LEVEL_UP_MS-1,true)).toBe(0);
  expect(p.levelUpPending).toBe(true);expect(p.advance(51,true)).toBe(50);
  expect(p.levelUpPending).toBe(false);expect(p.levelUpVisible).toBe(false);
});

it.each([false,true])('records the exact L10 transition and waits for another earned threshold, reduced=%s',reduced=>{
  const f=fixture(5,1,9),p=new ProgressionPlayback(f.director,reduced);
  p.event(f.board,f.clear);p.event(f.board,f.metadata);p.advance(10000);
  expect(p.levelUp).toMatchObject({fromLevel:9,level:10,elapsed:0});
  p.advance(LEVEL_UP_MS,true);expect(p.levelUpPending).toBe(false);
  const max=fixture(2,1,10);p.event(max.board,max.clear);p.event(max.board,max.metadata);p.advance(10000,true);
  expect(p.levelUpPending).toBe(false);
});


it.each([false,true])('replays post10 threshold and carry before one settled achievement, reduced=%s',reduced=>{
  const f=fixture(6,2,10),voice=()=>{calls++;};let calls=0;
  const p=new ProgressionPlayback(f.director,reduced,voice);
  p.event(f.board,f.clear);p.event(f.board,f.metadata);p.advance(2000,false);
  expect([p.level,p.stars,p.required,p.activeColors]).toEqual([11,1,8,9]);
  expect(p.levelUp).toMatchObject({fromLevel:10,level:11,newColor:false,elapsed:0});expect(calls).toBe(0);
  p.advance(1,true);expect(calls).toBe(1);p.advance(5000,true);expect(calls).toBe(1);
});
