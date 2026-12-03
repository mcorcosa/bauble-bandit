import './pixi-filter-context';
import { expect, it, vi } from 'vitest';
import { Container, Texture, TextureSource } from 'pixi.js';
import { companionDance, companionJoy, COMPANION_DANCE_MS } from '../src/presentation/CompanionMotion';
import { WarmMorningHud } from '../src/presentation/WarmMorningHud';
import { ProgressionHud } from '../src/presentation/ProgressionHud';
import { PolarArt } from '../src/presentation/PolarArt';
import { GameSound } from '../src/presentation/GameSound';
import { PlaySession } from '../src/application/PlaySession';

function fixture() {
  const session=new PlaySession(),sound=new GameSound();
  const art=new PolarArt({version:1,nominalDensity:2,assets:[{id:'companion_warm',file:'companion.png',width:256,height:256,anchor:[.5,.5]}]},
    {companion_warm:new Texture({source:new TextureSource({width:256,height:256})})},'soft-penguins');
  const hud=new WarmMorningHud(session,art,sound,()=>{});
  return {session,sound,art,hud};
}
const pose=(node:Container)=>[node.x,node.y,node.rotation,node.scale.x,node.scale.y,node.alpha,node.visible];

it('extends the happy jump into alternating side steps and returns exactly to neutral',()=>{
  expect(companionDance(300)).toEqual({x:0,...companionJoy(300)});
  expect(companionDance(1070).x).toBeLessThan(0);expect(companionDance(1500).x).toBeGreaterThan(0);
  expect(companionDance(2420).rotation).not.toBe(0);
  expect(companionDance(COMPANION_DANCE_MS)).toEqual({x:0,...companionJoy(0)});
});

it('continues dancing after the level reading gate, freezes on pause, and rebuilds without restarting',()=>{
  const f=fixture();f.session.progression.levelUp={fromLevel:1,level:2,newColor:false,elapsed:1700};f.hud.update();
  f.session.update(600);f.hud.update();expect(f.session.frame.levelUp).toBeUndefined();expect(f.session.locked).toBe(false);
  const companion=f.hud.root.children.find(node=>node.label==='companion')!;expect(companion.x).not.toBe(54);
  const before=pose(companion);f.session.pause();f.session.update(8000);f.hud.update();expect(pose(companion)).toEqual(before);
  f.hud.destroy();const rebuilt=new WarmMorningHud(f.session,f.art,f.sound,()=>{}),next=rebuilt.root.children.find(node=>node.label==='companion')!;
  expect(pose(next)).toEqual(before);f.session.resume();f.session.update(1000);rebuilt.update();expect(next.x).toBe(54);expect(next.rotation).toBe(0);
  rebuilt.destroy();f.sound.destroy();f.session.destroy();
});

it('preallocates idle sparkles and progress glow, advances on session time, and preserves both across pause',()=>{
  const f=fixture(),progress=new ProgressionHud(f.session,true);
  const stars=f.hud.root.children.filter(node=>node.label==='companion-idle-star'),nodes=[...f.hud.root.children];expect(stars).toHaveLength(6);
  expect(stars.some(star=>star.visible)).toBe(true);
  const halo=progress.root.children.find(node=>node.label==='star-progress-ambient-glow')!,alpha=halo.alpha;
  f.session.update(500);f.hud.update();progress.update();expect(halo.alpha).not.toBe(alpha);
  const clock=f.session.activeMilliseconds,starPoses=stars.map(pose),glowPose=pose(halo);f.session.pause();f.session.update(5000);f.hud.update();progress.update();
  expect(f.session.activeMilliseconds).toBe(clock);expect(stars.map(star=>pose(star).slice(0,-1))).toEqual(starPoses.map(p=>p.slice(0,-1)));expect(pose(halo)).toEqual(glowPose);expect(f.hud.root.children).toEqual(nodes);
  f.session.resume();f.hud.update();expect(stars.map(pose)).toEqual(starPoses);
  progress.destroy();f.hud.destroy();f.sound.destroy();f.session.destroy();
});

it('keeps the reduced-motion glow and visible idle stars static',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));
  try {
    const f=fixture(),progress=new ProgressionHud(f.session,true);
    const visible=f.hud.root.children.filter(node=>node.label==='companion-idle-star'&&node.visible),before=visible.map(pose);
    const halo=progress.root.children.find(node=>node.label==='star-progress-ambient-glow')!,haloBefore=pose(halo);
    f.session.update(900);f.hud.update();progress.update();expect(visible.map(pose)).toEqual(before);expect(pose(halo)).toEqual(haloBefore);
    progress.destroy();f.hud.destroy();f.sound.destroy();f.session.destroy();
  } finally {vi.unstubAllGlobals();}
});
