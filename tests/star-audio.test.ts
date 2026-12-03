import { afterEach, expect, it, vi } from 'vitest';
import { attemptShift, createGame, legalMoves } from '../src/domain';
import { PlaySession, eventAnticipationMs, eventDuration } from '../src/application/PlaySession';
afterEach(()=>vi.unstubAllGlobals());
function fixture(count=1,threshold=false){const base=createGame(1),move=legalMoves(base.board)[0],clear=attemptShift(base,move).events.find(e=>e.type==='clear')!,pieces={...base.board.pieces};for(const piece of clear.removed.slice(0,count))pieces[piece.id]={...pieces[piece.id],starred:true};const state={...base,board:{...base.board,pieces},director:{...base.director,stars:threshold?2:0}};return {session:new PlaySession(state),move};}
function drag(s:PlaySession,move:ReturnType<typeof legalMoves>[number]){const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;s.begin(1,x,y);s.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));s.end(1);}
it('collects at visible500ms arrival, not final domain state, without pause/rebuilt-observer replay',()=>{
 const {session:s,move}=fixture(),collect=vi.fn();let off=s.observePlayback({advance:()=>{},clear:()=>{},starCollect:collect});drag(s,move);expect(s.state.director.stars).toBeGreaterThan(0);expect(collect).not.toHaveBeenCalled();s.update(130);s.update(499);expect(collect).not.toHaveBeenCalled();s.update(1);expect(collect).toHaveBeenCalledOnce();const current=collect.mock.calls[0][0];expect(current()).toBe(true);s.pause();s.resume();expect(current()).toBe(false);off();off=s.observePlayback({advance:()=>{},clear:()=>{},starCollect:collect});s.update(200);expect(collect).toHaveBeenCalledOnce();off();s.destroy();
});
it.each([false,true])('each queued star lands once across threshold scheduling, reduced=%s',reduced=>{
 vi.stubGlobal('matchMedia',()=>({matches:reduced}));const {session:s,move}=fixture(2,true),collect=vi.fn(),level=vi.fn();s.observePlayback({advance:()=>{},clear:()=>{},starCollect:collect,levelUp:level});drag(s,move);s.update(130);
 if(reduced)expect(collect).toHaveBeenCalledTimes(2);else{s.update(499);expect(collect).not.toHaveBeenCalled();s.update(1);expect(collect).toHaveBeenCalledOnce();s.update(149);expect(collect).toHaveBeenCalledOnce();s.update(1);expect(collect).toHaveBeenCalledTimes(2);}
 s.update(10000);expect(collect).toHaveBeenCalledTimes(2);expect(level).toHaveBeenCalledOnce();s.destroy();
});
it('keeps new starred refill onset and completion silent',()=>{
 const base=createGame(72),state={...base,director:{...base.director,starCharge:1000}},move=legalMoves(state.board)[0],result=attemptShift(state,move),index=result.events.findIndex(e=>e.type==='refill'&&e.added.some(p=>p.starred));expect(index).toBeGreaterThan(0);
 const finish=130+result.events.slice(1,index+1).reduce((n,e)=>n+eventAnticipationMs(e)+eventDuration(e),0),s=new PlaySession(state),collect=vi.fn();const off=s.observePlayback({advance:()=>{},clear:()=>{},starCollect:collect});drag(s,move);expect(collect).not.toHaveBeenCalled();s.update(finish-1);expect(collect).not.toHaveBeenCalled();expect(s.frame.transition?.event.type).toBe('refill');s.update(1);expect(collect).not.toHaveBeenCalled();s.pause();s.resume();s.update(1);expect(collect).not.toHaveBeenCalled();off();s.destroy();
});
it('does not announce existing/restored stars or ordinary star movement',()=>{
 const base=createGame(1),move=legalMoves(base.board)[0],clear=attemptShift(base,move).events.find(e=>e.type==='clear')!,id=base.board.cells.find(id=>id&&!clear.removed.some(p=>p.id===id))!,state={...base,board:{...base.board,pieces:{...base.board.pieces,[id]:{...base.board.pieces[id],starred:true}}}},s=new PlaySession(state),collect=vi.fn();s.observePlayback({advance:()=>{},clear:()=>{},starCollect:collect});expect(collect).not.toHaveBeenCalled();s.begin(1,.5,.5);s.move(1,1,.5);expect(collect).not.toHaveBeenCalled();s.cancel();s.destroy();
});
