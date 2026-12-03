import { expect, it } from 'vitest';
import { calculateScore } from '../src/domain/scoring';
import { attemptShift, createGame, legalMoves, type ResolutionEvent } from '../src/domain';
import { ScorePlayback, scoreAwards } from '../src/application/ScorePlayback';
import { PlaySession } from '../src/application/PlaySession';
function round(groups: number, before: number, cascade = 1): ResolutionEvent {
  const scored = calculateScore(Array.from({length:groups},(_,index)=>({ids:[0,1,2].map(i=>'g'+index+'-'+i),locksCleared:index===0?1:0})),cascade);
  const delta = Math.round(scored.delta * 1.15);
  return {type:'clear',score:{...scored,delta,levelMultiplier:1.15,levelBonus:delta-scored.delta},scoreDelta:delta,scoreTotal:before+delta} as ResolutionEvent;
}
it('adds each exact connected-group award at100ms intervals and checkpoints only after the final group',()=>{
  const event=round(3,100),awards=scoreAwards(event),p=new ScorePlayback(100);
  p.clear(event);expect(p.displayed).toBe(100+awards[0]);expect(p.revision).toBe(1);
  p.advance(99);expect(p.displayed).toBe(100+awards[0]);p.advance(1);expect(p.displayed).toBe(100+awards[0]+awards[1]);
  p.advance(100);expect(p.displayed).toBe(event.scoreTotal);expect(p.revision).toBe(3);expect(p.pendingGroups).toBe(0);
  p.clear(event);expect(p.revision).toBe(3);
});
it('adapts twelve-group waves to550ms with no cascade backlog and preserves FIFO under overlapping metadata',()=>{
  const p=new ScorePlayback(0);let total=0;
  for(let wave=0;wave<20;wave++) {
    const event=round(12,total,wave%3+1);p.clear(event);expect(p.pendingGroups).toBe(11);
    p.advance(549);expect(p.pendingGroups).toBe(1);p.advance(1);expect(p.pendingGroups).toBe(0);expect(p.displayed).toBe(event.scoreTotal);
    total=event.scoreTotal!;p.advance(100);
  }
  const a=round(3,0),b=round(2,a.scoreTotal!),overlap=new ScorePlayback(0);overlap.clear(a);overlap.advance(50);overlap.clear(b);
  overlap.advance(149);expect(overlap.displayed).toBe(scoreAwards(a).slice(0,2).reduce((a,b)=>a+b,0));
  overlap.advance(1);expect(overlap.displayed).toBe(a.scoreTotal);overlap.advance(200);expect(overlap.displayed).toBe(b.scoreTotal);expect(overlap.revision).toBe(5);
});
it('is partition-independent under overshoot and retains discrete readable reduced-motion updates without punch',()=>{
  const event=round(4,123),one=new ScorePlayback(123),split=new ScorePlayback(123),reduced=new ScorePlayback(123,true);
  for(const p of [one,split,reduced])p.clear(event);
  one.advance(340);for(const ms of [30,70,150,90])split.advance(ms);
  expect([one.displayed,one.revision,one.pulse]).toEqual([split.displayed,split.revision,split.pulse]);
  expect(reduced.displayed).toBe(123+scoreAwards(event)[0]);expect(reduced.pulse).toBe(0);reduced.advance(300);expect(reduced.displayed).toBe(event.scoreTotal);expect(reduced.revision).toBe(4);expect(reduced.pulse).toBe(0);
});
it('never reads the accepted move final total early and freezes pending group totals/punch on Pause',()=>{
  let fixture: {game:ReturnType<typeof createGame>;move:ReturnType<typeof legalMoves>[number]}|undefined;
  for(let seed=1;seed<=12&&!fixture;seed++) {
    const game={...createGame(seed),score:12345};
    const move=legalMoves(game.board).find(move=>(attemptShift(game,move).events.find(e=>e.type==='clear')?.score?.groups.length??0)>1);
    if(move)fixture={game,move};
  }
  expect(fixture).toBeDefined();const {game,move}=fixture!,s=new PlaySession(game);
  const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
  s.begin(1,x,y);s.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));s.end(1);
  expect(s.scoreDisplay.displayed).toBe(game.score);expect(s.state.score).toBeGreaterThan(game.score);
  s.update(130);const prefix=s.scoreDisplay.displayed,pulse=s.scoreDisplay.pulse,revision=s.scoreDisplay.revision;
  expect(prefix).toBeLessThan(s.state.score);s.pause();s.update(5000);expect([s.scoreDisplay.displayed,s.scoreDisplay.pulse,s.scoreDisplay.revision]).toEqual([prefix,pulse,revision]);
  s.resume();s.update(100000);expect(s.scoreDisplay.displayed).toBe(s.state.score);expect(s.scoreDisplay.pendingGroups).toBe(0);
});
