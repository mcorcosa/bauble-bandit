import './pixi-filter-context';
import 'pixi.js/events';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Application, CanvasTextMetrics, Container, EventBoundary, FederatedPointerEvent, Texture, TextureSource } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { PixiShell } from '../src/presentation/PixiShell';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { PlaySession, eventAnticipationMs, eventDuration } from '../src/application/PlaySession';
import { attemptShift, collectStars, createGame, legalMoves, starsRequired } from '../src/domain';
import { ProgressionPlayback } from '../src/application/ProgressionPlayback';
import type { ResolutionEvent } from '../src/domain';
import { GameSound } from '../src/presentation/GameSound';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
const archivedAudio = 'docs/artifacts/legacy-public-assets-2026-11-09/original-png-wav/audio/';
function assertRuntimeAudio(file: string): void {
 // This immutable pre-audition inventory pins the shipped M4A derivatives.
 const inventory = readFileSync('art/audio/level-up-penguin/cartoon-v1/cartoon-v1-provenance.json', 'utf8').replace(/\r\n/g, '\n');
 expect(createHash('sha256').update(inventory).digest('hex')).toBe('5b2b48365e474bf7619a1a060084247b8805d0dc770dc1bcdd5e433976cbde08');
 const hashes = JSON.parse(inventory).verification.protectedFileHashes as Record<string, string>;
 const runtime = 'public/assets/audio/' + file + '.m4a';
 expect(createHash('sha256').update(readFileSync(runtime)).digest('hex')).toBe(hashes[runtime.replaceAll('/', '\\')]);
}
it('first ordinary board gesture enables audible clear playback without toggling sound', async()=>{
 const started=vi.fn();
 vi.spyOn(CanvasTextMetrics,'measureText').mockReturnValue({width:50,height:25} as ReturnType<typeof CanvasTextMetrics.measureText>);
 class Audio {
  state='running';currentTime=0;destination={};
  createGain(){return {gain:{value:1,setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn()};}
  createOscillator(){return {frequency:{setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn(),start:started,stop:vi.fn()};}
  createBufferSource(){return {buffer:null,connect:vi.fn(),disconnect:vi.fn(),start:started,stop:vi.fn()};}
  decodeAudioData(){return Promise.resolve({duration:.2});} resume(){return Promise.resolve();}close(){return Promise.resolve();}
 }
 vi.stubGlobal('AudioContext',Audio);vi.stubGlobal('localStorage',{getItem:()=>null,setItem:vi.fn()});
 vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(8)})));
 const manifest=JSON.parse(readFileSync('public/assets/good-v1/manifest.json','utf8')) as PolarManifest;
 const art=new PolarArt(manifest,Object.fromEntries(manifest.assets.map(s=>[s.id,new Texture({source:new TextureSource({width:s.width,height:s.height})})])),'soft-penguins');
 const stage=new Container(),app={stage,ticker:{add:vi.fn(),remove:vi.fn()},screen:{width:390,height:680},renderer:{resolution:1,on:vi.fn(),off:vi.fn()}} as unknown as Application;
 const shell=new PixiShell(app,art),session=new PlaySession(createGame(1));shell.board(session,vi.fn(),vi.fn(),vi.fn());
 const content=stage.children[0],board=content.children.find(c=>c.label==='board') ?? content.children.find(c=>c.eventMode==='static'&&c.hitArea);
 expect(board).toBeDefined();
 const boundary=new EventBoundary(stage),e=new FederatedPointerEvent(boundary);e.type='pointerdown';e.target=board!;e.pointerId=1;e.global.set(45,310);
 boundary.propagate(e,'pointerdown');await new Promise(r=>setTimeout(r,0));
 // Commit a real legal gesture, then advance its authoritative replay.
 session.cancel();const move=legalMoves(session.state.board)[0];
 const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
 session.begin(2,x,y);session.move(2,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(2);session.update(1000);
 await new Promise(r=>setTimeout(r,0));expect(started).toHaveBeenCalled();shell.destroy();
});

function audioFixture(saved:string|null=null) {
 const starts:unknown[]=[],sources:{buffer:unknown;start:()=>void;stop:ReturnType<typeof vi.fn>;onended?:()=>void}[]=[],gains:{value:number}[]=[];
 let serial=0;
 class Audio {
  state='running';currentTime=0;destination={};
  createGain(){const gain={value:1};gains.push(gain);return {gain,connect:vi.fn(),disconnect:vi.fn()};}
  createBufferSource(){const source={buffer:null as unknown,start:()=>{starts.push(source.buffer);},stop:vi.fn(),connect:vi.fn(),disconnect:vi.fn()};sources.push(source);return source;}
  decodeAudioData(bytes:ArrayBuffer){return Promise.resolve({id:new Uint8Array(bytes)[0]});}
  resume=vi.fn(async()=>{this.state='running';});close=vi.fn(async()=>{});
 }
 const created:Audio[]=[];vi.stubGlobal('AudioContext',class extends Audio{constructor(){super();created.push(this);}});
 let stored=saved;vi.stubGlobal('localStorage',{getItem:()=>stored,setItem:(_k:string,v:string)=>{stored=v;}});
 const fetcher=vi.fn(async()=>({ok:true,arrayBuffer:async()=>new Uint8Array([++serial]).buffer}));vi.stubGlobal('fetch',fetcher);
 return {sound:new GameSound(),starts,sources,gains,created,fetcher};
}
const wave=(colors:string[],cascade=1)=>({type:'clear',cascade,removed:colors.map((color,i)=>({id:String(i),color})),score:{groups:colors.map((_c,i)=>({ids:[String(i)]}))}} as unknown as ResolutionEvent);
const settle=()=>new Promise(r=>setTimeout(r,0));
it('host mute is independent of personal sound and background interruption',async()=>{
 const f=audioFixture();
 f.sound.setHostMuted(true);f.sound.unlock();expect(f.created).toHaveLength(0);expect(f.sound.enabled).toBe(true);
 f.sound.toggle();f.sound.toggle();expect(f.created).toHaveLength(0);expect(f.sound.enabled).toBe(true);
 f.sound.setHostMuted(false);f.sound.unlock();await settle();f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(1);
 f.sound.setHostMuted(true);f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(1);
 f.sound.setInterrupted(true);f.sound.setHostMuted(false);f.sound.unlock();expect(f.starts).toHaveLength(1);
 f.sound.toggle();f.sound.setInterrupted(false);expect(f.sound.enabled).toBe(false);f.sound.unlock();f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(1);
 f.sound.destroy();
});
it('uses every authoritative group color at once and unchanged pops for cascades without cooldown',async()=>{
 const f=audioFixture();f.sound.unlock();f.sound.clear(wave(['red','blue','gray']));await settle();
 expect(f.starts).toEqual([{id:1},{id:5},{id:9}]);
 f.sound.clear(wave(['blue'],4));await settle();expect(f.starts.at(-1)).toEqual({id:5});expect(f.starts).toHaveLength(4);
 expect(f.gains.slice(-4).every(g=>g.value===.25)).toBe(true);f.sound.destroy();expect(f.sources.every(s=>s.stop.mock.calls.length===1)).toBe(true);
});
it('honors saved off until on, mutes current voices and survives repeated toggle',async()=>{
 const f=audioFixture('off');f.sound.unlock();f.sound.clear(wave(['red']));await settle();expect(f.created).toHaveLength(0);
 f.sound.toggle();f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(1);
 f.sound.toggle();expect(f.sources[0].stop).toHaveBeenCalledOnce();f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(1);
 f.sound.toggle();f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(2);f.sound.destroy();
});
it.each(['stop','toggle','destroy'] as const)('cancels deferred first-load playback on %s',async action=>{
 const f=audioFixture();let resolve!:(x: {ok:boolean;arrayBuffer:()=>Promise<ArrayBuffer>})=>void;
 const pending=new Promise<{ok:boolean;arrayBuffer:()=>Promise<ArrayBuffer>}>(r=>{resolve=r;});f.fetcher.mockImplementation(()=>pending);
 f.sound.unlock();f.sound.clear(wave(['red']));f.sound.clear({...wave(['red']),removed:[{id:'0',color:'red',locked:true}]} as unknown as ResolutionEvent);f.sound.lock(createGame(1).board,newLock());f.sound.levelUp(()=>true);f.sound.blocked(()=>true);f.sound.starCollect(()=>true);f.sound[action]();resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});await settle();expect(f.starts).toHaveLength(0);f.sound.destroy();
});
it('retries suspended context and failed asset loads on subsequent ordinary unlocks',async()=>{
 const f=audioFixture();f.fetcher.mockRejectedValueOnce(new Error('offline'));f.sound.unlock();await settle();
 f.created[0].state='suspended';f.sound.unlock();f.sound.clear(wave(['red']));await settle();expect(f.created[0].resume).toHaveBeenCalledOnce();expect(f.starts).toHaveLength(1);expect(f.fetcher).toHaveBeenCalledTimes(15);f.sound.destroy();
});
const newLock=()=>({type:'lock',added:[{...Object.values(createGame(1).board.pieces)[0],locked:true}]} as unknown as ResolutionEvent);
it('plays only new application locks, never restored locks, clear/break or blocked-line state',async()=>{
 const f=audioFixture(),board=createGame(1).board,event=newLock();f.sound.unlock();f.sound.lock(board,event);await settle();expect(f.starts).toEqual([{id:10}]);
 const p=event.added[0];f.sound.lock({...board,pieces:{...board.pieces,[p.id]:p}},event);
 f.sound.lock(board,{...event,type:'clear'});f.sound.lock(board,{...event,added:[]});await settle();expect(f.starts).toHaveLength(1);
 f.sound.toggle();f.sound.lock(board,event);await settle();expect(f.starts).toHaveLength(1);f.sound.destroy();
});
it('discards delayed freeze audio once its visual lock application is over',async()=>{
 const f=audioFixture();f.sound.unlock();let current=true;f.sound.lock(createGame(1).board,newLock(),()=>current);current=false;await settle();expect(f.starts).toHaveLength(0);f.sound.destroy();
});
it('uses the supplied voice only for a current achievement and honors mute/expiry',async()=>{
 const f=audioFixture();f.sound.unlock();let current=true;f.sound.levelUp(()=>current);current=false;await settle();expect(f.starts).toHaveLength(0);
 f.sound.levelUp(()=>true);await settle();expect(f.starts).toEqual([{id:11}]);
 expect(f.fetcher).toHaveBeenCalledWith('/assets/audio/level-up-penguin-icy-v1/level-up-penguin-icy.m4a',expect.anything());
 f.sound.toggle();f.sound.levelUp(()=>true);await settle();expect(f.starts).toHaveLength(1);f.sound.destroy();
});
it('preserves the PCM honk/jingle mix and earlier pops/freeze, and pins their shipped M4A derivatives',()=>{
 const root='art/audio/level-up-penguin/',voice=readFileSync(root+'level-up-penguin.wav'),mix=readFileSync(root+'level-up-penguin-icy.wav'),jingle=readFileSync(root+'icy-jingle.wav');
 expect(createHash('sha256').update(voice).digest('hex')).toBe('8f12c44dc76ae715c2acf8ece7b15a458b9950d97681b9f1f3c365d7c59e52e8');
 expect(readFileSync(archivedAudio+'level-up-penguin-icy-v1/level-up-penguin-icy.wav').equals(mix)).toBe(true);
 assertRuntimeAudio('level-up-penguin-icy-v1/level-up-penguin-icy');
 let maxResidual=0,maxPeak=0;for(let i=44;i<mix.length;i+=2){const extra=i<jingle.length?jingle.readInt16LE(i):0;maxResidual=Math.max(maxResidual,Math.abs(mix.readInt16LE(i)-voice.readInt16LE(i)-extra));maxPeak=Math.max(maxPeak,Math.abs(mix.readInt16LE(i)));}
 expect(maxResidual).toBeLessThanOrEqual(1);expect(maxPeak).toBeLessThan(32767);
 for(const color of ['red','orange','yellow','green','blue','purple','cyan','pink','gray']) {
  expect(readFileSync(archivedAudio+`color-pops-v3/pop-${color}.wav`).equals(readFileSync(`art/audio/frosted-bubble-party-preview/v3-reference-pop/pop-${color}.wav`))).toBe(true);
  assertRuntimeAudio(`color-pops-v3/pop-${color}`);
 }
 expect(readFileSync(archivedAudio+'lock-freeze-v1/lock-freeze.wav').equals(readFileSync('art/audio/freezing-lock/lock-freeze.wav'))).toBe(true);
 assertRuntimeAudio('lock-freeze-v1/lock-freeze');
});
it.each([false,true])('announces L10 only after settled gate, never restored or repeated subthreshold stars, reduced=%s',reduced=>{
 const game=createGame(1);let director=game.director;while(director.level<9)director=collectStars(director,starsRequired(director.level)!);
 director={...director,stars:starsRequired(9)!-1};const target=collectStars(director,1),voice=vi.fn(),p=new ProgressionPlayback(director,reduced,voice);
 p.event(game.board,{type:'director',directorAfter:target} as ResolutionEvent);p.advance(300,false);expect(voice).not.toHaveBeenCalled();
 p.advance(1,true);expect(voice).toHaveBeenCalledOnce();expect(voice.mock.calls[0][0].level).toBe(10);
 p.advance(400,true);p.event(game.board,{type:'director',directorAfter:collectStars(target,5)} as ResolutionEvent);p.advance(3000,true);expect(voice).toHaveBeenCalledOnce();
 const restored=new ProgressionPlayback(target,reduced,voice);restored.advance(5000,true);expect(voice).toHaveBeenCalledOnce();
});
it('dispatches one new-lock cue exactly at replay onset, with no replay on pause/resume or observer rebuild',()=>{
 let fixture: {game:ReturnType<typeof createGame>;move:ReturnType<typeof legalMoves>[number]}|undefined;
 for(let seed=1;seed<=30&&!fixture;seed++){
  const base=createGame(seed),game={...base,director:{...collectStars(base.director,1000),pressure:10000,graceMovesRemaining:0}};
  for(const move of legalMoves(game.board))if(attemptShift(game,move).events.some(e=>e.type==='lock')){fixture={game,move};break;}
 }
 expect(fixture).toBeDefined();const {game,move}=fixture!,session=new PlaySession(game),lock=vi.fn();
 let unsubscribe=session.observePlayback({advance:()=>{},clear:()=>{},lock});
 const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
 session.begin(1,x,y);session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(1);
 for(let ms=0;ms<20000&&lock.mock.calls.length===0;ms++)session.update(1);
 expect(lock).toHaveBeenCalledOnce();expect(session.frame.transition?.event.type).toBe('lock');expect(session.frame.transition?.progress).toBe(0);
 session.pause();session.update(1000);session.resume();session.update(100);expect(lock).toHaveBeenCalledOnce();
 unsubscribe();unsubscribe=session.observePlayback({advance:()=>{},clear:()=>{},lock});session.update(5000);expect(lock).toHaveBeenCalledOnce();unsubscribe();session.destroy();
});
it('waits for asynchronous suspended-context resume before the first clear and retries rejection',async()=>{
 const f=audioFixture();f.sound.unlock();await settle();const ctx=f.created[0];ctx.state='suspended';
 ctx.resume.mockRejectedValueOnce(new Error('gesture denied'));f.sound.unlock();f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(0);
 let finish!:()=>void;ctx.resume.mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=()=>{ctx.state='running';resolve();};}));
 f.sound.unlock();f.sound.clear(wave(['red']));await settle();expect(f.starts).toHaveLength(0);finish();await settle();expect(f.starts).toHaveLength(1);f.sound.destroy();
});
it('plays one priority escape mix per locked wave plus ordinary group pops, never for nonclear or expired waves',async()=>{
 const f=audioFixture();f.sound.unlock();await settle();const event={...wave(['red','blue']),removed:[{id:'0',color:'red',locked:true},{id:'1',color:'blue',locked:true}]} as unknown as ResolutionEvent;
 f.sound.clear(event);await settle();expect(f.starts).toEqual([{id:12},{id:1},{id:5}]);
 expect(f.gains.slice(-3).map(g=>g.value)).toEqual([.6,.2,.2]);
 f.sound.clear({...event,type:'lock'});f.sound.clear(event,()=>false);await settle();expect(f.starts).toHaveLength(3);
 f.sound.toggle();f.sound.clear(event);await settle();expect(f.starts).toHaveLength(3);f.sound.destroy();
});
it('starts escape audio only at rupture after260ms stress, once for multiple locks, and not on observer rebuild',async()=>{
 const f=audioFixture();f.sound.unlock();await settle();const base=createGame(72);let chosen:{state:typeof base;move:ReturnType<typeof legalMoves>[number]}|undefined;
 for(const move of legalMoves(base.board)){
  const clear=attemptShift(base,move).events.find(e=>e.type==='clear')!;
  const ids=clear.removed.map(p=>p.id).filter(id=>{const cell=base.board.cells.indexOf(id);return(move.axis==='row'?Math.floor(cell/6):cell%6)!==move.index;}).slice(0,2);
  if(ids.length<2)continue;const pieces={...base.board.pieces};for(const id of ids)pieces[id]={...pieces[id],locked:true};const state={...base,board:{...base.board,pieces}};
  if(attemptShift(state,move).accepted){chosen={state,move};break;}
 }
 expect(chosen).toBeDefined();const {state,move}=chosen!,session=new PlaySession(state),observer={advance:()=>{},clear:(_board:unknown,event:ResolutionEvent)=>f.sound.clear(event,()=>session.frame.transition?.event===event)};let unsubscribe=session.observePlayback(observer);
 const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;session.begin(1,x,y);session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(1);
 session.update(130);session.update(259);await settle();expect(f.starts).toHaveLength(0);expect(session.frame.transition?.anticipation).toBe(true);
 session.update(1);await settle();expect(f.starts.filter((x:any)=>x.id===12)).toHaveLength(1);expect(session.frame.transition?.progress).toBe(0);
 session.pause();session.update(500);session.resume();unsubscribe();unsubscribe=session.observePlayback(observer);session.update(30);await settle();expect(f.starts.filter((x:any)=>x.id===12)).toHaveLength(1);unsubscribe();session.destroy();f.sound.destroy();
});
function frozenSession(){const base=createGame(72),id=base.board.cells[6]!;return new PlaySession({...base,director:collectStars(base.director,3),board:{...base.board,pieces:{...base.board.pieces,[id]:{...base.board.pieces[id],locked:true}}}});}
it.each([['row',false],['column',false],['row',true],['column',true]] as const)('says refusal once at actual frozen %s resistance onset, reduced=%s',async(axis,reduced)=>{
 vi.stubGlobal('matchMedia',()=>({matches:reduced}));const f=audioFixture(),s=frozenSession();f.sound.unlock();await settle();
 const blocked=vi.fn((_r:unknown,current:()=>boolean)=>f.sound.blocked(current));let unsubscribe=s.observePlayback({advance:()=>{},clear:()=>{},blocked});
 expect(f.starts).toHaveLength(0);const x=axis==='row'?2.5:.5,y=axis==='row'?1.5:2.5;
 s.begin(1,x,y);s.move(1,x+(axis==='row'?.5:0),y+(axis==='column'?.5:0));await settle();expect(blocked).toHaveBeenCalledOnce();expect(f.starts).toEqual([{id:13}]);expect(s.frame.blocked?.elapsed).toBe(0);
 for(let i=0;i<8;i++)s.move(1,x+1+i*.1,y+1);s.end(1);await settle();expect(blocked).toHaveBeenCalledOnce();
 const current=blocked.mock.calls[0][1];expect(current()).toBe(true);s.pause();s.resume();expect(current()).toBe(false);
 unsubscribe();unsubscribe=s.observePlayback({advance:()=>{},clear:()=>{},blocked});s.update(1000);await settle();expect(f.starts).toHaveLength(1);
 // An unrelated unlocked row gesture never calls the refusal producer.
 s.begin(2,.5,.5);s.move(2,1.5,.5);s.end(2);expect(blocked).toHaveBeenCalledOnce();unsubscribe();s.destroy();f.sound.destroy();
});
it('discards late refusal after pause/resume and respects explicit mute',async()=>{
 const f=audioFixture();
 // One shared pending response for all assets.
 let resolve!:(x:{ok:boolean;arrayBuffer:()=>Promise<ArrayBuffer>})=>void;const pending=new Promise<{ok:boolean;arrayBuffer:()=>Promise<ArrayBuffer>}>(r=>{resolve=r;});f.fetcher.mockImplementation(()=>pending);
 const s=frozenSession();s.observePlayback({advance:()=>{},clear:()=>{},blocked:(_r,current)=>f.sound.blocked(current)});f.sound.unlock();s.begin(1,2.5,1.5);s.move(1,3,1.5);s.pause();s.resume();resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});await settle();expect(f.starts).toHaveLength(0);
 f.sound.toggle();f.sound.blocked(()=>true);await settle();expect(f.starts).toHaveLength(0);s.destroy();f.sound.destroy();
});
it('clusters dense shine cues to two layers without suppressing pops/achievement, honoring expiry and mute',async()=>{
 const f=audioFixture();f.sound.unlock();await settle();f.sound.starCollect(()=>false);await settle();expect(f.starts).toHaveLength(0);
 f.sound.starCollect(()=>true);f.sound.starCollect(()=>true);f.sound.starCollect(()=>true);await settle();expect(f.starts).toEqual([{id:14},{id:14}]);
 f.sound.clear(wave(['blue']));f.sound.levelUp(()=>true);await settle();expect(f.starts.slice(-2)).toEqual([{id:5},{id:11}]);
 f.sources[0].onended?.();f.sound.starCollect(()=>true);await settle();expect(f.starts.at(-1)).toEqual({id:14});
 f.sound.toggle();f.sound.starCollect(()=>true);await settle();expect(f.starts).toHaveLength(5);f.sound.destroy();
});
it('keeps new-star refill silent after final settlement/director completion, even with asynchronous audio resume',async()=>{
 const f=audioFixture();f.sound.unlock();await settle();f.created[0].state='suspended';f.sound.unlock();
 let selected:{state:ReturnType<typeof createGame>;move:ReturnType<typeof legalMoves>[number];finish:number}|undefined;
 for(let seed=1;seed<20&&!selected;seed++){const base=createGame(seed),state={...base,director:{...base.director,starCharge:1000}};for(const move of legalMoves(state.board)){const r=attemptShift(state,move),index=r.events.findIndex(e=>e.type==='refill'&&e.added.some(p=>p.starred));if(index>0&&r.events.slice(index+1).every(e=>e.type==='director')){selected={state,move,finish:130+r.events.slice(1,index+1).reduce((n,e)=>n+eventAnticipationMs(e)+eventDuration(e),0)};break;}}}
 expect(selected).toBeDefined();const {state,move,finish}=selected!,s=new PlaySession(state),collect=vi.fn((current:()=>boolean)=>f.sound.starCollect(current));s.observePlayback({advance:()=>{},clear:()=>{},starCollect:collect});
 const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;s.begin(1,x,y);s.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));s.end(1);s.update(finish+1);
 expect(s.frame.board).toBe(s.state.board);expect(collect).not.toHaveBeenCalled();await settle();expect(f.starts).toHaveLength(0);
 expect(f.fetcher).not.toHaveBeenCalledWith('/assets/audio/star-cues-v1/star-entry.wav',expect.anything());f.sound.starCollect(()=>true);await settle();expect(f.starts).toEqual([{id:14}]);s.destroy();f.sound.destroy();
});
it('lets an already playing collect finish naturally while later effects fill the voice budget',async()=>{
 const f=audioFixture();f.sound.unlock();await settle();f.sound.starCollect(()=>true);await settle();const collection=f.sources[0],originalGain=f.gains[1].value;
 f.sound.clear(wave(Array(12).fill('red')));f.sound.levelUp(()=>true);f.sound.blocked(()=>true);f.sound.lock(createGame(1).board,newLock());f.sound.clear(wave(['blue']));await settle();
 expect(f.gains[1].value).toBe(originalGain);expect(collection.stop).not.toHaveBeenCalled();collection.onended?.();f.sound.destroy();expect(collection.stop).not.toHaveBeenCalled();
});
it('retains the source PCM collect decay beyond700ms, pins its runtime M4A, and keeps entry audio absent',()=>{
 const b=readFileSync(archivedAudio+'star-cues-v1/star-collect.wav');
 expect(b.equals(readFileSync('art/audio/star-cues/star-collect.wav'))).toBe(true);
 expect(createHash('sha256').update(b).digest('hex')).toBe('0ed6d4fafd2cb834055878d8fa4df43b98709d51ffd050ce70878a3248ad0545');
 assertRuntimeAudio('star-cues-v1/star-collect');
 expect((b.length-44)/96000).toBe(3.5);expect(existsSync('public/assets/audio/star-cues-v1/star-entry.wav')).toBe(false);
 expect(existsSync('public/assets/audio/star-cues-v1/star-entry.m4a')).toBe(false);
 let sum=0,count=0,peak=0;for(let i=44;i<b.length;i+=2)peak=Math.max(peak,Math.abs(b.readInt16LE(i)/32768));
 for(let frame=16800;frame<31200;frame++)for(let c=0;c<2;c++){sum+=(b.readInt16LE(44+frame*4+c*2)/32768)**2;count++;}expect(Math.sqrt(sum/count)).toBeGreaterThan(.001);expect(peak).toBeLessThanOrEqual(.40);
 let endPeak=0;for(let i=b.length-1920;i<b.length;i+=2)endPeak=Math.max(endPeak,Math.abs(b.readInt16LE(i)/32768));expect(endPeak).toBeLessThan(10**(-70/20));
});
it('holds both collect gains stable while leaving at least48percent bus gain for achievement',async()=>{
 const f=audioFixture();f.sound.unlock();await settle();f.sound.starCollect(()=>true);f.sound.starCollect(()=>true);f.sound.levelUp(()=>true);await settle();expect(f.gains.slice(1).map(g=>g.value)).toEqual([.45,.45,.64]);f.sound.destroy();
});
it.each(['stop','toggle','destroy'] as const)('still cancels a playing protected collect on explicit %s',async action=>{
 const f=audioFixture();f.sound.unlock();await settle();f.sound.starCollect(()=>true);await settle();f.sound[action]();expect(f.sources[0].stop).toHaveBeenCalledOnce();f.sound.destroy();
});
