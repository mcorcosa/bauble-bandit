import './pixi-filter-context';
import { expect, it, vi } from 'vitest';
import { Assets, MeshPlane, Texture, TextureSource } from 'pixi.js';
import { CompanionPuppet, type CompanionPose } from '../src/presentation/CompanionPuppet';
import { PolarArt } from '../src/presentation/PolarArt';
import { WarmMorningHud } from '../src/presentation/WarmMorningHud';
import { GameSound } from '../src/presentation/GameSound';
import { PlaySession } from '../src/application/PlaySession';
import { loadWarmMorningArt } from '../src/presentation/WarmMorningArt';
import { loadSoftPenguinArt } from '../src/presentation/SoftPenguinArt';
vi.mock('../src/presentation/SoftPenguinArt', () => ({ loadSoftPenguinArt: vi.fn() }));

function fixture() {
  const original=new Texture({source:new TextureSource({width:256,height:256})});
  const art=new PolarArt({version:1,nominalDensity:2,assets:[{id:'companion_warm',file:'companion.png',width:256,height:256,anchor:[.5,.5]}]}, {companion_warm:original},'soft-penguins');
  return {art,original};
}
const pose: CompanionPose = {age:0,speaking:false,reaction:0,reactionDuration:5000,mood:'cheer',combo:0};
const mesh=(puppet:CompanionPuppet)=>puppet.children[0] as MeshPlane;
const vertices=(puppet:CompanionPuppet)=>Array.from(mesh(puppet).geometry.getAttribute('aPosition').buffer.data);

it('uses the original texture and preserves every neutral position and UV, without generated parts',()=>{
  const {art,original}=fixture(),puppet=new CompanionPuppet(art),rest=vertices(puppet),uv=Array.from(mesh(puppet).geometry.getAttribute('aUV').buffer.data);
  expect(puppet.children).toHaveLength(1);expect(mesh(puppet).texture).toBe(original);
  puppet.update(pose);expect(vertices(puppet)).toEqual(rest);
  puppet.update({...pose,age:1100,speaking:true});expect(vertices(puppet)).not.toEqual(rest);
  expect(Array.from(mesh(puppet).geometry.getAttribute('aUV').buffer.data)).toEqual(uv);expect(mesh(puppet).texture).toBe(original);
  puppet.update(pose);expect(vertices(puppet)).toEqual(rest);
  puppet.destroy({children:true});expect(original.destroyed).toBe(false);
});

it('reconstructs motion from time without drift and keeps the feet planted during breathing',()=>{
  const {art}=fixture(),a=new CompanionPuppet(art),b=new CompanionPuppet(art),rest=vertices(a);
  const frame={...pose,age:1100,speaking:true,reaction:4700,combo:3};
  for(let age=0;age<=1100;age+=20)a.update({...frame,age});b.update(frame);expect(vertices(a)).toEqual(vertices(b));
  const moved=vertices(a);for(let i=0;i<rest.length;i+=2) {
    if(rest[i+1]>=216)expect(moved.slice(i,i+2)).toEqual(rest.slice(i,i+2));
    expect(Number.isFinite(moved[i])&&Number.isFinite(moved[i+1])).toBe(true);
  }
  a.destroy({children:true});b.destroy({children:true});
});

it('keeps the original geometry exactly still under reduced motion',()=>{
  const {art}=fixture(),puppet=new CompanionPuppet(art,true),rest=vertices(puppet);
  puppet.update({...pose,age:3750,speaking:true,reaction:4800,celebration:400});expect(vertices(puppet)).toEqual(rest);
  puppet.destroy({children:true});
});

it('keeps session pause/resume and HUD reconstruction deterministic',()=>{
  const {art}=fixture(),session=new PlaySession(),sound=new GameSound(),hud=new WarmMorningHud(session,art,sound,()=>{});
  const puppet=hud.root.children.find(child=>child.label==='companion') as CompanionPuppet;
  expect(puppet).toBeInstanceOf(CompanionPuppet);session.update(3750);hud.update();const before=vertices(puppet);
  session.pause();session.update(9000);hud.update();expect(vertices(puppet)).toEqual(before);
  hud.destroy();const rebuilt=new WarmMorningHud(session,art,sound,()=>{}),next=rebuilt.root.children.find(child=>child.label==='companion') as CompanionPuppet;
  expect(vertices(next)).toEqual(before);session.resume();session.update(300);rebuilt.update();expect(vertices(next)).not.toEqual(before);
  rebuilt.destroy();sound.destroy();session.destroy();
});

it('loads only companion.png and never requests the generated atlas',async()=>{
  const {original}=fixture(),base=new PolarArt({version:1,nominalDensity:2,assets:[]},{},'soft-penguins');
  vi.mocked(loadSoftPenguinArt).mockResolvedValue(base);
  const load=vi.spyOn(Assets,'load').mockResolvedValue(original as unknown as Record<string,unknown>);
  try {
    const art=await loadWarmMorningArt();expect(load).toHaveBeenCalledTimes(1);expect(load).toHaveBeenCalledWith('/assets/warm-morning-v1/companion.png');
    expect(art.texture('companion_warm')).toBe(original);expect(art.manifest.assets).toHaveLength(1);
    art.destroy();expect(original.destroyed).toBe(false);
  } finally {load.mockRestore();}
});
