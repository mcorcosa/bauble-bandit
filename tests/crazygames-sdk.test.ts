import { afterEach, expect, test, vi } from 'vitest';
import { createCrazyGamesPlatform, type CrazyGamesSdk } from '@playbridge/crazygames';
import { CrazyGamesCampaignStore, CRAZYGAMES_CAMPAIGN_KEY as KEY, CRAZYGAMES_MIGRATION_KEY as MIGRATED } from '../src/platform/CrazyGamesCampaignStore';
import { emptyCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { CampaignBoot, type CampaignShell } from '../src/application/CampaignBoot';
import replays from './domain/campaign-winning-replays.json';
import { createCampaignAttempt, type Shift } from '../src/domain';
import { campaignAttemptRevision } from '../src/domain/campaignDifficulty';
import { bindBrowserLifecycle } from '../src/application/browserLifecycle';
import { crazyGamesSDKLoader, runCrazyGamesCampaign } from '../src/platform/CrazyGamesEntry';

afterEach(() => vi.unstubAllGlobals());
function fixture() {
  const sdkValues = new Map<string,string>(), browser = new Map<string,string>(), events: string[] = [];
  let writeError = false, readError = false, ready = false;
  const sdk: CrazyGamesSdk = { init: async () => { ready = true; events.push('init'); }, environment:'local',
    data: {
      getItem(key) { expect(ready).toBe(true); events.push('read'); if(readError) throw Error('disabled'); return sdkValues.get(key) ?? null; },
      setItem(key, value) { expect(ready).toBe(true); events.push('write'); if(writeError) throw Error('quota'); sdkValues.set(key,value); },
    },
  };
  const platform = createCrazyGamesPlatform({ storage:'sdk-data', getSdk:()=>sdk });
  const legacy = { getItem:(key:string)=>browser.get(key)??null, setItem:(key:string,value:string)=>{browser.set(key,value);} };
  const make = () => new CrazyGamesCampaignStore(platform.persistence, ()=>legacy);
  return { sdkValues, browser, events, platform, make, failWrite:(value:boolean)=>{writeError=value;}, failRead:(value:boolean)=>{readError=value;} };
}
const saveAt = (revision:number) => {
  const state=createCampaignAttempt(1);
  return revision===0 ? emptyCampaignSave() : {...emptyCampaignSave(), revision, levelDefinitionVersion:campaignAttemptRevision(state),attempt:{id:revision,state,shifts:[]}};
};
const envelope = (revision=0) => ({version:1,save:saveAt(revision),receipts:Array.from({length:revision},(_,i)=>`op-${i}`)});
test('fresh SDK read precedes first write; real session reload keeps exact campaign',async()=>{
  const f=fixture(), session=await CampaignSession.open(f.make());
  expect(f.events).toEqual(['init','read']); expect(f.sdkValues.has(KEY)).toBe(false);
  await session.start(); await session.shift(replays[0].moves[0] as Shift);
  const saved=await f.make().read(), reopened=await CampaignSession.open(f.make());
  expect(reopened.snapshot).toEqual(session.snapshot); expect(saved.revision).toBe(2);
  expect(f.events.indexOf('read')).toBeLessThan(f.events.indexOf('write'));
});
test('legacy imports once only when SDK absent; lower revision account always wins and original bytes remain',async()=>{
  const f=fixture(), legacy=JSON.stringify(envelope(12)); f.browser.set(KEY,legacy);
  expect((await f.make().read()).revision).toBe(12); expect(f.browser.get(KEY)).toBe(legacy); expect(f.browser.get(MIGRATED)).toBe('considered');
  f.sdkValues.set(KEY,JSON.stringify(envelope(1)));
  expect((await f.make().read()).revision).toBe(1);
  f.sdkValues.delete(KEY); expect((await f.make().read()).revision).toBe(0);
  const g=fixture(); g.browser.set(KEY,legacy); g.sdkValues.set(KEY,JSON.stringify(envelope(1)));
  expect((await g.make().read()).revision).toBe(1); expect(g.events).not.toContain('write');
});
test.each(['null','{}','bad json',JSON.stringify({...envelope(),version:9})])('malformed/future nonempty SDK bytes %s are preserved',async raw=>{
  const f=fixture(); f.browser.set(KEY,JSON.stringify(envelope(2))); f.sdkValues.set(KEY,raw);
  await expect(f.make().read()).rejects.toBeDefined(); expect(f.sdkValues.get(KEY)).toBe(raw); expect(f.events).not.toContain('write');
});
test('failed reads cannot write; disabled SDK Data and failed migration retry preserve bytes',async()=>{
  const f=fixture(), raw=JSON.stringify(envelope(2)); f.browser.set(KEY,raw); f.failRead(true);
  await expect(f.make().read()).rejects.toBeDefined(); expect(f.events).not.toContain('write');
  f.failRead(false); f.failWrite(true); const store=f.make(); await expect(store.read()).rejects.toBeDefined();
  expect(f.browser.get(KEY)).toBe(raw); expect(f.sdkValues.has(KEY)).toBe(false);
  f.failWrite(false); expect((await store.read()).revision).toBe(2);
});
test('receipts confirm same-operation retry/superseded, reject stale operations and cap size without replacing save',async()=>{
  const f=fixture(), store=f.make(), first=saveAt(1), second=saveAt(2);
  expect((await store.commit(0,'first',first)).status).toBe('committed');
  expect((await store.commit(0,'first',first)).status).toBe('committed');
  expect((await store.commit(0,'different',first)).status).toBe('stale');
  await store.commit(1,'second',second); expect((await store.commit(0,'first',first)).status).toBe('superseded');
  const before=f.sdkValues.get(KEY); await expect(store.commit(2,'x'.repeat(910000),saveAt(3))).rejects.toBeDefined(); expect(f.sdkValues.get(KEY)).toBe(before);
  f.sdkValues.set(KEY,JSON.stringify(envelope(2100))); await store.commit(2100,'latest',saveAt(2101));
  const bounded=JSON.parse(f.sdkValues.get(KEY)!); expect(bounded.receipts.length).toBe(2048); expect(bounded.receiptStart).toBe(53);
  expect((await store.commit(0,'op-0',first)).status).toBe('stale');
});
test('host gameplay stops for manual pause/results, resumes once, browser focus freezes locally without host events',async()=>{
  const f=fixture(), events:boolean[]=[], signal=(value:boolean)=>{if(events.at(-1)!==value)events.push(value);};
  const shell: CampaignShell={loading:vi.fn(),error:vi.fn(),campaignBoard:vi.fn(),campaignPause:vi.fn(),campaignMenu:vi.fn(),campaignWardrobe:vi.fn(),campaignEnd:vi.fn()};
  const boot=new CampaignBoot(f.make(),shell,true,undefined,signal); await boot.run();
  const board=()=>vi.mocked(shell.campaignBoard).mock.lastCall![0];
  expect(events).toEqual([true]);
  const page=new EventTarget(), host=new EventTarget(), background=vi.fn((inactive:boolean)=>boot.background(inactive));
  const unbind=bindBrowserLifecycle(page as Document,host as Window,background,async()=>{});
  host.dispatchEvent(new Event('blur')); expect(background).toHaveBeenLastCalledWith(true); expect(events).toEqual([true]);
  host.dispatchEvent(new Event('focus')); expect(events).toEqual([true]);
  board().pause(); expect(events).toEqual([true,false]);
  host.dispatchEvent(new Event('blur')); host.dispatchEvent(new Event('focus')); expect(events).toEqual([true,false]);
  vi.mocked(shell.campaignPause).mock.lastCall![0](); expect(events).toEqual([true,false,true]);
  for(const move of replays[0].moves as Shift[]){ const view=board(); const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
    view.playback.begin(1,x,y);view.playback.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));view.playback.end(1);
    await vi.waitFor(()=>{view.playback.update(100000);expect(view.controls().busy).toBe(false);});
  }
  expect(board().playback.state.outcome.status).toBe('won'); expect(events).toEqual([true,false,true,false]); unbind();
});
test('save failure remains stopped when foreground or achievement UI refreshes before retry',async()=>{
 const f=fixture(), events:boolean[]=[], signal=(value:boolean)=>{if(events.at(-1)!==value)events.push(value);};
 const shell:CampaignShell={loading:vi.fn(),error:vi.fn(),campaignBoard:vi.fn(),campaignPause:vi.fn(),campaignMenu:vi.fn(),campaignWardrobe:vi.fn(),campaignEnd:vi.fn(),campaignAchievements:vi.fn()};
 const boot=new CampaignBoot(f.make(),shell,true,undefined,signal);await boot.run();f.failWrite(true);
 const view=vi.mocked(shell.campaignBoard).mock.lastCall![0],move=replays[0].moves[0] as Shift;
 const x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
 view.playback.begin(1,x,y);view.playback.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));view.playback.end(1);
 await vi.waitFor(()=>expect(view.controls().error).toBeDefined());expect(events).toEqual([true,false]);
 boot.background(true);boot.background(false);expect(events).toEqual([true,false]);
 f.failWrite(false);view.retrySave();await vi.waitFor(()=>{view.playback.update(100000);expect(view.controls().busy).toBe(false);});
});
test('composition initializes, applies startup mute, brackets preload, then starts gameplay; live mute and cleanup',async()=>{
 const values=new Map<string,string>(), events:string[]=[],settings=new Set<(value:{muteAudio:boolean})=>void>(),auth=new Set<(user:unknown)=>void>();
 const sdk:CrazyGamesSdk={init:async()=>{events.push('init');},environment:'local',data:{getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value);}},game:{settings:{muteAudio:true},
 addSettingsChangeListener:fn=>{settings.add(fn);},removeSettingsChangeListener:fn=>{settings.delete(fn);},loadingStart:()=>events.push('loadingStart'),loadingStop:()=>events.push('loadingStop'),gameplayStart:()=>events.push('gameplayStart'),gameplayStop:()=>events.push('gameplayStop')},
 user:{addAuthListener:fn=>{auth.add(fn);},removeAuthListener:fn=>{auth.delete(fn);}}};
 const page=Object.assign(new EventTarget(),{hidden:false}),host=Object.assign(new EventTarget(),{CrazyGames:{SDK:sdk},localStorage:{getItem:()=>null,setItem:vi.fn()},location:{reload:vi.fn()}});
 const shell={loading:vi.fn(),error:vi.fn(),campaignBoard:vi.fn(),campaignPause:vi.fn(),campaignMenu:vi.fn(),campaignWardrobe:vi.fn(),campaignEnd:vi.fn(),setHostMuted:vi.fn(),background:vi.fn(),preload:async()=>{events.push('preload');expect(shell.setHostMuted).toHaveBeenLastCalledWith(true);}};
 const cleanup=await runCrazyGamesCampaign(shell,page as unknown as Document,host as unknown as Window,true);
 expect(events).toEqual(['init','loadingStart','preload','loadingStop','gameplayStart']);expect(shell.error).not.toHaveBeenCalled();
 host.dispatchEvent(new Event('blur'));host.dispatchEvent(new Event('focus'));expect(events.at(-1)).toBe('gameplayStart');
 for(const listener of settings)listener({muteAudio:false});expect(shell.setHostMuted).toHaveBeenLastCalledWith(false);
 for(const listener of auth)listener({});expect(events.at(-1)).toBe('gameplayStop');expect(shell.error).toHaveBeenCalled();
 expect(values.has(KEY)).toBe(true);cleanup();expect(settings.size).toBe(0);expect(auth.size).toBe(0);
});
test('SDK download timeout rejects and a newly available SDK can retry',async()=>{
 let sdk:CrazyGamesSdk|undefined;
 const first=new EventTarget();
 const page={querySelector:()=>first};
 const load=crazyGamesSDKLoader(page as unknown as Document,()=>sdk,2);
 await expect(load()).rejects.toThrow('timed out');
 sdk={init:async()=>{}};await load();
});
