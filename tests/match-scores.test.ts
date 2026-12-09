import { CanvasTextMetrics, Text } from 'pixi.js';
import { describe,it,expect,vi } from 'vitest';
import { PlaySession, applyEvent } from '../src/application/PlaySession';
import { attemptShift, legalMoves, type ResolutionEvent } from '../src/domain';
import { MatchScores, scoreAwards,scoreEmphasis } from '../src/presentation/MatchScores';
const event=(groups:{base:number;locksCleared:number;ids:string[]}[],delta:number):ResolutionEvent=>({type:'clear',scoreDelta:delta,score:{groups,simultaneousMultiplier:1.25,cascadeMultiplier:1.5,levelMultiplier:1.15}} as unknown as ResolutionEvent);
describe('match score feedback',()=>{
 it('attributes final rounded awards by weight with stable remainder ties, including locks and fractional levels',()=>{
   const e=event([{base:300,locksCleared:1,ids:['a']},{base:650,locksCleared:0,ids:['b']}],2480);
   const awards=scoreAwards(e);expect(awards.reduce((a,b)=>a+b,0)).toBe(2480);expect(awards).toEqual([1078,1402]);
   expect(scoreAwards(event([{base:300,locksCleared:0,ids:['a']},{base:300,locksCleared:0,ids:['b']}],751))).toEqual([376,375]);
   expect(scoreAwards(event([{base:300,locksCleared:2,ids:['a']}],793))).toEqual([793]);
 });
 it('scales emphasis smoothly',()=>{
   expect(scoreEmphasis(300)).toBe(0);expect(scoreEmphasis(1000)).toBeGreaterThan(0);expect(scoreEmphasis(3000)).toBe(1);
 });
 it('delivers each clear once with its pre-clear board across overshoot, freezes pause and detaches',()=>{
   const s=new PlaySession(),move=legalMoves(s.state.board)[0],result=attemptShift(s.state,move),clear=vi.fn(),advance=vi.fn();
   const stop=s.observePlayback({clear,advance});
   const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
   s.begin(1,x,y);s.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));s.end(1);
   s.update(129);expect(clear).not.toHaveBeenCalled();s.pause();s.update(1000);expect(advance).toHaveBeenCalledTimes(1);s.resume();s.update(10000);
   let board=applyEvent(new PlaySession().state.board,result.events[0]);
   const expected: unknown[]=[];for(const e of result.events.slice(1)){if(e.type==='clear')expected.push([board,e]);board=applyEvent(board,e);}
   expect(clear.mock.calls).toEqual(expected);expect(advance.mock.calls.flat().reduce((a,b)=>a+b,0)).toBe(10129);
   s.update(1);expect(clear).toHaveBeenCalledTimes(expected.length);stop();advance.mockClear();s.update(1);expect(advance).not.toHaveBeenCalled();
 });
});

it('uses two aligned playful score Text layers with cream and same-hue edging per pooled slot and expires normal feedback at450ms',()=>{
  const scores=new MatchScores('bubbles',false);
  expect(scores.root.children).toHaveLength(24);
  const slot=scores.root.children[0];
  expect(slot.children).toHaveLength(8);
  const text=slot.children[7] as Text;
  expect(text.style.fontFamily).toContain('Rowshift Fredoka');expect(text.style.stroke).toMatchObject({color:0xfff3d1,width:1.2});
  slot.visible=true;scores.advance(449);expect(slot.visible).toBe(true);scores.advance(1);expect(slot.visible).toBe(false);
  scores.destroy();
});

it('gives large awards stronger spring and accents, keeps peak bounds inside edges and suppresses motion when reduced',()=>{
  const metrics=vi.spyOn(CanvasTextMetrics,'measureText').mockImplementation((text,style)=>({width:String(text).length*Number(style.fontSize)*.55,height:Number(style.fontSize)} as ReturnType<typeof CanvasTextMetrics.measureText>));
  try {
    const board=new PlaySession().state.board, ids=board.cells.slice(0,3) as string[];
    const round=(points:number)=>event([{ids,base:300,locksCleared:0}],points);
    const medium=new MatchScores('soft-penguins',false);medium.clear(board,round(1500));
    const rays=medium.root.children[0].children.slice(0,4);
    expect(rays.every(ray=>ray.visible)).toBe(true);expect(rays[1].x).toBeGreaterThan(0);expect(rays[3].x).toBeLessThan(0);expect(rays[0].y).toBeLessThan(0);expect(rays[2].y).toBeGreaterThan(0);
    const small=new MatchScores('soft-penguins',false),large=new MatchScores('soft-penguins',false),reduced=new MatchScores('soft-penguins',true);
    small.clear(board,round(300));large.clear(board,round(3000));reduced.clear(board,round(3000));
    const a=small.root.children[0],b=large.root.children[0],r=reduced.root.children[0];
    expect((a.children[7] as Text).style.fontSize).toBe(24);expect(Number((b.children[7] as Text).style.fontSize)).toBeGreaterThanOrEqual(44);
    expect(a.children.slice(0,6).every(c=>!c.visible)).toBe(true);expect(b.children.slice(0,6).filter(c=>c.visible)).toHaveLength(6);
    expect(r.children.slice(0,6).every(c=>!c.visible)).toBe(true);expect(r.scale.x).toBe(1);expect(r.rotation).toBe(0);
    const startY=r.y;
    small.advance(70);large.advance(70);reduced.advance(70);
    expect(b.scale.y).toBeCloseTo(1.4);expect(b.scale.x).toBeCloseTo(1.3);expect(a.scale.y).toBeCloseTo(1.08);
    expect(Math.abs(b.rotation)).toBeLessThanOrEqual(5*Math.PI/180);
    expect(large.labels()).toEqual([expect.objectContaining({ text: '+3000', scaleX: b.scale.x, scaleY: b.scale.y, rotation: b.rotation })]);
    large.root.renderable = false;
    expect(large.labels()[0]).toMatchObject({ text: '+3000', alpha: 1 });
    const bounds=b.getBounds();expect(bounds.minX).toBeGreaterThanOrEqual(0);expect(bounds.maxX).toBeLessThanOrEqual(360);expect(bounds.minY).toBeGreaterThanOrEqual(0);expect(bounds.maxY).toBeLessThanOrEqual(360);
    large.advance(150);expect(b.children.slice(0,6).every(c=>!c.visible)).toBe(true);expect(b.rotation).toBe(0);
    reduced.advance(150);expect(r.y).toBe(startY);expect(r.scale.x).toBe(1);
    large.advance(380);expect(b.visible).toBe(false);
    expect(large.labels()).toHaveLength(0);
    small.destroy();medium.destroy();large.destroy();reduced.destroy();
  } finally {metrics.mockRestore();}
});
