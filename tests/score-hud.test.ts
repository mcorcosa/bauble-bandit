import './pixi-filter-context';
import { CanvasTextMetrics, Container, DOMAdapter, Text } from 'pixi.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScoreHud, scoreTier, SCORE_TIERS } from '../src/presentation/ScoreHud';
import { PlaySession } from '../src/application/PlaySession';
import { createGame, type ResolutionEvent } from '../src/domain';
const metrics=()=>vi.spyOn(CanvasTextMetrics,'measureText').mockImplementation((text,style)=>({width:String(text).length*Number(style.fontSize)*.6+4,height:Number(style.fontSize)*1.2+4} as ReturnType<typeof CanvasTextMetrics.measureText>));
beforeEach(()=>vi.spyOn(DOMAdapter.get(),'createCanvas').mockReturnValue({getContext:()=>null} as unknown as HTMLCanvasElement));
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
it('uses explicit score milestones with progressively richer ornaments and bounded long totals across all skins',()=>{
  const measure=metrics();
  for(const warm of [false,true])for(const value of [0,1000,10000,50000,250000,1000000,9999999999999]) {
    const s=new PlaySession({...createGame(1),score:value}),hud=new ScoreHud(s,warm),digits=hud.root.children.find(child=>child.label==='primary-score-digits')!,text=digits.children.find(child=>child.label==='primary-score') as Text;
    expect(text.text).toBe(value.toLocaleString('en-US'));expect(text.style.fontFamily).toContain('Rowshift Fredoka');
    expect(hud.root.children.filter(c=>c.label==='score-milestone-ornament'&&c.visible)).toHaveLength(scoreTier(value)===5?6:scoreTier(value));
    const bounds=hud.root.getBounds();expect(bounds.minX).toBeGreaterThanOrEqual(warm?186:120);expect(bounds.maxX).toBeLessThanOrEqual(warm?390:270);expect(bounds.maxY).toBeLessThan(warm?205:113);
    hud.destroy();
  }
  expect(SCORE_TIERS.map(scoreTier)).toEqual([0,1,2,3,4,5]);measure.mockRestore();
});
it('changes digits on awards only, retains pooled objects, and rebuilds the same displayed prefix/punch without double counting',()=>{
  const s=new PlaySession(createGame(1)),hud=new ScoreHud(s,true),objects=[...hud.root.children],digits=hud.root.children.find(c=>c.label==='primary-score-digits')!,number=digits.children.find(c=>c.label==='primary-score') as Text,setter=vi.spyOn(number,'text','set');
  s.update(16);hud.update();expect(setter).not.toHaveBeenCalled();
  const event={type:'clear',scoreDelta:600,scoreTotal:600,score:{groups:[{ids:['a','b','c'],base:300,locksCleared:0},{ids:['d','e','f'],base:300,locksCleared:0}],simultaneousMultiplier:1,cascadeMultiplier:1,levelMultiplier:1}} as unknown as ResolutionEvent;
  s.scoreDisplay.clear(event);hud.update();expect(number.text).toBe('300');expect(setter).toHaveBeenCalledTimes(1);s.update(60);expect(digits.scale.x).toBeGreaterThan(1);
  s.pause();const scale=digits.scale.x;s.update(5000);expect(digits.scale.x).toBe(scale);expect(number.text).toBe('300');
  hud.destroy();const rebuilt=new ScoreHud(s,true),next=rebuilt.root.children.find(c=>c.label==='primary-score-digits')!;expect((next.children.find(c=>c.label==='primary-score') as Text).text).toBe('300');expect(next.scale.x).toBeCloseTo(scale);
  s.resume();s.update(40);expect((next.children.find(c=>c.label==='primary-score') as Text).text).toBe('600');expect(s.scoreDisplay.revision).toBe(2);expect(objects.every(c=>c.destroyed)).toBe(true);
  rebuilt.destroy();expect(()=>s.update(100)).not.toThrow();
});
it('keeps the rich reduced-motion tier static while applying discrete per-group totals',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  const s=new PlaySession({...createGame(1),score:1000000}),hud=new ScoreHud(s,true),digits=hud.root.children.find(c=>c.label==='primary-score-digits') as Container;
  s.scoreDisplay.pulse=220;s.scoreDisplay.lastAward=3000;hud.update();s.update(60);expect(digits.scale.x).toBe(1);expect(hud.root.children.filter(c=>c.label==='score-milestone-ornament'&&c.visible)).toHaveLength(6);hud.destroy();
});
