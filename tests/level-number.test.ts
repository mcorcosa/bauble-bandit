import './pixi-filter-context';
import { Container, Graphics, Text } from 'pixi.js';
import { expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { collectStars, createGame } from '../src/domain';
import { ProgressionHud } from '../src/presentation/ProgressionHud';
import { GAME_LAYOUT } from '../src/presentation/layout';
import { WARM_LAYOUT } from '../src/presentation/WarmLayout';

function all(parent:Container):Container[]{return parent.children.flatMap(c=>[c,...all(c)]);}
it.each([true,false])('fits colored level numbers and exact factors/counts in the warm=%s header',warm=>{
  const widths:number[]=[],sizes:number[]=[];
  for(const [total,level,factor,count] of [[3,2,'1.15','0/4★'],[21,5,'1.7','3/6★'],[50,10,'3','2/7\u2605']] as const){
    const game=createGame(1),session=new PlaySession({...game,director:collectStars(game.director,total)}),hud=new ProgressionHud(session,warm);
    const nodes=all(hud.root),badge=nodes.find(c=>c.label==='level-badge')!,face=nodes.find(c=>c.label==='level-number-ground') as Graphics;
    const number=nodes.find(c=>c.label==='level-number') as Text,multiplier=nodes.find(c=>c.label==='level-score-multiplier') as Text;
    const bounds=face.getLocalBounds();widths.push(bounds.width);sizes.push(number.style.fontSize as number);
    expect(number.text).toBe(String(level));expect(multiplier.text).toBe(`Score: ${factor}x`);
    expect((nodes.find(c=>c.label==='star-progress-count') as Text).text).toBe(count.replace('★',''));
    expect(badge.x+bounds.minX).toBeGreaterThanOrEqual(0);expect(badge.x+bounds.maxX).toBeLessThan(135);
    expect(nodes.some(c=>c.label==='level-banner-face')).toBe(false);
    const boardY=warm?WARM_LAYOUT.board.y:GAME_LAYOUT.board.y;
    expect(badge.y+bounds.maxY).toBeLessThan(boardY);expect(multiplier.y+13).toBeLessThan(boardY);
    expect(multiplier.x).toBe(badge.x);expect(number.style.fill).not.toBe(0xfffcf4);
    const geometry=face.context.instructions.length;session.update(200);hud.update();expect(face.context.instructions.length).toBe(geometry);
    hud.destroy();session.destroy();
  }
  if(warm){expect(widths[1]).toBe(widths[0]);expect(widths[2]).toBe(widths[0]);expect(sizes[2]).toBeLessThan(sizes[0]);}
  else {expect(widths[1]).toBeGreaterThan(widths[0]);expect(widths[2]).toBeGreaterThan(widths[1]);expect(sizes[2]).toBeGreaterThan(sizes[0]);}
});

it('keeps reference-sized Warm header spacing and translates flights with the moved board',()=>{
  const session=new PlaySession(createGame(1)),hud=new ProgressionHud(session,true),nodes=all(hud.root);
  const track=nodes.find(c=>c.label==='star-progress')!.getLocalBounds();
  expect(track.minX).toBeCloseTo(87.45);expect(track.minY).toBeCloseTo(204.45);
  expect(track.width).toBeCloseTo(281.1);expect(track.height).toBeCloseTo(31.1);
  expect(WARM_LAYOUT.board.width).toBe(360);
  expect(WARM_LAYOUT.board.y/WARM_LAYOUT.screen.height).toBeLessThan(.42);
  const factor=nodes.find(c=>c.label==='level-score-multiplier')!;
  const badge=nodes.find(c=>c.label==='level-badge')!,number=nodes.find(c=>c.label==='level-number')!,caption=nodes.find(c=>c.label==='level-caption')!;
  const numberBaseline=badge.y+number.y*badge.scale.y;
  expect(badge.y+caption.y*badge.scale.y).toBeCloseTo(188);
  expect(numberBaseline).toBeCloseTo(219);
  const ice=nodes.find(c=>c.label==='level-medallion')!.getLocalBounds();
  expect(ice.width).toBeCloseTo(55.4);expect(ice.height).toBeCloseTo(55.4);
  const gap=track.minX-(badge.x+ice.maxX);
  expect(gap).toBeGreaterThan(8);expect(gap).toBeLessThan(13);
  expect(badge.x+ice.minX).toBeGreaterThan(20);expect(badge.x+ice.minX).toBeLessThan(24);
  expect((badge.x+ice.minX+track.maxX)/2).toBeCloseTo(195,0);
  expect(factor.y).toBe(252);
  expect(WARM_LAYOUT.board.y-factor.y).toBeGreaterThan(20);
  expect(WARM_LAYOUT.board.y-factor.y).toBeLessThan(40);
  const flight=session.progression.flights[0];Object.assign(flight,{active:true,x:63,y:247,age:0,duration:500});hud.update();
  const star=hud.effects.children.find(c=>c.label==='collected-star-flight')!;
  expect([star.x,star.y]).toEqual([63,292]);
  flight.age=500;hud.update();expect([star.x,star.y]).toEqual([356,220]);
  expect([flight.x,flight.y]).toEqual([63,247]);
  hud.destroy();session.destroy();
});

it.each([true,false])('reuses emphatic flight and landing paint without changing progression, warm=%s',warm=>{
  const session=new PlaySession(createGame(1)),hud=new ProgressionHud(session,warm);
  const effects=hud.effects.children.slice(),root=hud.root.children.slice();
  const flight=session.progression.flights[0];Object.assign(flight,{active:true,x:63,y:247,age:250,duration:500});hud.update();
  const star=effects.find(c=>c.label==='collected-star-flight')!;
  expect(star.scale.x).toBeGreaterThan(1.15);
  expect(effects.filter(c=>c.label==='collected-star-trail')).toHaveLength(24);
  expect(effects.filter(c=>c.label==='collected-star-trail'&&c.visible)).toHaveLength(4);
  const snapshot=JSON.stringify(session.progression);hud.update();expect(JSON.stringify(session.progression)).toBe(snapshot);
  flight.active=false;session.progression.landing=250;hud.update();
  expect(effects.filter(c=>c.label==='collected-star-trail'&&c.visible)).toHaveLength(0);
  const ring=effects.find(c=>c.label==='star-landing-ring')!;
  expect(ring.visible).toBe(true);expect(ring.scale.x).toBeGreaterThan(1);
  expect(root.find(c=>c.label==='star-progress')!.scale.y).toBeGreaterThan(1);
  expect(root.find(c=>c.label==='star-progress-glow')!.visible).toBe(true);
  session.progression.landing=0;hud.update();expect(ring.visible).toBe(false);
  expect(root.find(c=>c.label==='star-progress')!.scale.y).toBe(1);
  expect(hud.effects.children).toEqual(effects);expect(hud.root.children).toEqual(root);
  hud.destroy();session.destroy();
});

it('keeps reduced-motion landing static and suppresses flight, trail and burst',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  const session=new PlaySession(createGame(1)),hud=new ProgressionHud(session,true);
  try {
    Object.assign(session.progression.flights[0],{active:true,age:250});session.progression.landing=250;hud.update();
    expect(hud.effects.children.every(c=>!c.visible)).toBe(true);
    expect(hud.root.children.find(c=>c.label==='star-progress')!.scale.y).toBe(1);
    expect(hud.root.children.find(c=>c.label==='star-progress-glow')!.visible).toBe(true);
  } finally {hud.destroy();session.destroy();vi.unstubAllGlobals();}
});


it.each([true,false])('keeps L10 art and fits long endless labels in the same badge, warm=%s',warm=>{
  const game=createGame(1),director=collectStars(game.director,48);
  const sessions=[10,100,1000,Number.MAX_SAFE_INTEGER].map(level=>new PlaySession({...game,director:{...director,level}}));
  const huds=sessions.map(session=>new ProgressionHud(session,warm));
  const find=(hud:ProgressionHud,label:string)=>all(hud.root).find(c=>c.label===label)!;
  const ten=find(huds[0],'level-number') as Text;
  for(let i=0;i<huds.length;i++) {
    const text=find(huds[i],'level-number') as Text;
    expect(text.text).toBe(String(sessions[i].progression.level));expect(text.style.fill).toBe(ten.style.fill);
    expect(text.style.fontSize).toBe(ten.style.fontSize);if(text.text.length>2) expect((Number(text.style.fontSize)*text.text.length+4)*text.scale.x).toBeLessThanOrEqual(48.01);
    expect(find(huds[i],'level-number-ground').getLocalBounds()).toEqual(find(huds[0],'level-number-ground').getLocalBounds());
    expect((find(huds[i],'level-score-multiplier') as Text).text).toBe('Score: 3x');
  }
  huds.forEach(h=>h.destroy());sessions.forEach(s=>s.destroy());
});
