import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Application, Container, Sprite, Texture, TextureSource, type Ticker } from 'pixi.js';
import { expect, it, vi } from 'vitest';
import { PlaySession, GAME_OVER_HOLD_MS } from '../src/application/PlaySession';
import { createGame } from '../src/domain';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { PolarArt, type PolarManifest } from '../src/presentation/PolarArt';
import { projectTiles } from '../src/presentation/playProjection';
import { terminalHeadline, terminalTile } from '../src/application/TerminalPlayback';
const terminalSession=()=>new PlaySession({...createGame(72),gameOver:true});
it('holds650ms, enters/holds the headline, falls2150–3600, clears the headline by4000 and opens exactly4150',()=>{
  const s=terminalSession();expect(GAME_OVER_HOLD_MS).toBe(4150);
  s.update(649);expect(terminalHeadline(s.frame.terminal!.elapsed).visible).toBe(false);expect(projectTiles(s.frame).every(p=>p.rotation===0)).toBe(true);
  s.update(1);expect(terminalHeadline(s.frame.terminal!.elapsed).visible).toBe(true);
  s.update(500);expect(terminalHeadline(s.frame.terminal!.elapsed)).toMatchObject({alpha:1,scale:1});
  s.update(999);expect(terminalTile(0,'p0',s.frame.terminal!.elapsed).y).toBe(0);
  s.update(2);expect(s.frame.terminal!.elapsed).toBe(2151);
  s.update(449);expect(projectTiles(s.frame).some(p=>p.rotation!==0)).toBe(true);
  s.update(1000);expect(projectTiles(s.frame)).toHaveLength(0);expect(terminalHeadline(3600).visible).toBe(true);
  s.update(400);expect(terminalHeadline(s.frame.terminal!.elapsed).visible).toBe(false);
  s.update(149);expect(s.gameOverReady).toBe(false);expect(s.begin(1,.5,.5)).toBe(false);s.update(1);expect(s.gameOverReady).toBe(true);
});
it('freezes and reconstructs all phases on Pause and preserves deterministic closed-form variation without changing authority',()=>{
  for(const time of [0,800,1500,2300,3100,3800,4149]) {
    const s=terminalSession(),authority=s.state;s.update(time);const frame=s.frame,tiles=projectTiles(frame),headline=terminalHeadline(frame.terminal!.elapsed);
    s.pause();s.update(50000);expect(s.frame).toEqual(frame);expect(projectTiles(s.frame)).toEqual(tiles);expect(terminalHeadline(s.frame.terminal!.elapsed)).toEqual(headline);
    s.resume();s.update(1);expect(s.frame.terminal!.elapsed).toBe(time+1);expect(s.state).toBe(authority);
  }
  expect(terminalTile(12,'stable-id',2800)).toEqual(terminalTile(12,'stable-id',2800));
  expect(terminalTile(12,'other-id',2800)).not.toEqual(terminalTile(12,'stable-id',2800));
});
it('uses a static readable headline and board fade for reduced motion with the same gate',()=>{
  const s=terminalSession();s.update(1500);expect(terminalHeadline(1500,true)).toMatchObject({alpha:1,scale:1,y:154});
  s.update(1200);const tiles=projectTiles(s.frame,true);expect(tiles.every(p=>p.rotation===0&&p.y<6&&p.x>=0&&p.x<6&&p.alpha>0&&p.alpha<1)).toBe(true);
  s.update(900);expect(projectTiles(s.frame,true)).toHaveLength(0);s.update(549);expect(s.gameOverReady).toBe(false);s.update(1);expect(s.gameOverReady).toBe(true);
});
it.each(['penguins','bubbles','soft-penguins'] as const)('%s keeps locked/starred/gray layers attached through fall and reuses/destroys its bounded pool/headline',skin=>{
  const manifest=JSON.parse(readFileSync('public/assets/good-v1/manifest.json','utf8')) as PolarManifest;
  const art=new PolarArt(manifest,Object.fromEntries(manifest.assets.map(spec=>[spec.id,new Texture({source:new TextureSource({width:spec.width,height:spec.height})})])),skin);
  const initial=createGame(72),id=initial.board.cells[0]!,state={...initial,gameOver:true,board:{...initial.board,pieces:{...initial.board.pieces,[id]:{...initial.board.pieces[id],color:'gray',locked:true,starred:true}}}};
  const session=new PlaySession(state),parent=new Container(),ticker={add:vi.fn(),remove:vi.fn()},app={ticker} as unknown as Application;
  const board=new PixiBoard(app,parent,session,()=>{},art),root=parent.children[0],pool=root.children.find(c=>c.label==='tile-pool')!,headline=root.children.find(c=>c.label==='terminal-headline')!;
  const slots=pool.children.slice(),layers=slots.flatMap(slot=>slot.children),tick=ticker.add.mock.calls[0][0] as (ticker:Ticker)=>void;
  tick({deltaMS:2800} as Ticker);
  const piece=projectTiles(session.frame).find(piece=>piece.id===id)!,slot=pool.children.find(slot=>slot.label===id)!;
  expect(piece).toMatchObject({color:'gray',locked:true,starred:true});expect(slot.rotation).toBe(piece.rotation);expect(slot.rotation).not.toBe(0);
  expect((slot.children[1] as Sprite).texture).toBe(art.penguin('gray'));expect(slot.getChildByLabel('lock_overlay_ice')!.visible).toBe(true);expect(slot.getChildByLabel('piece-star')!.visible).toBe(true);
  expect(headline.visible).toBe(true);expect(pool.mask).toBeFalsy();expect(root.children.find(child=>child.label==='board-clip')!.visible).toBe(false);expect(pool.children).toEqual(slots);expect(pool.children.flatMap(slot=>slot.children)).toEqual(layers);expect(pool.children).toHaveLength(42);
  tick({deltaMS:800} as Ticker);expect(pool.children.every(slot=>!slot.visible)).toBe(true);
  tick({deltaMS:550} as Ticker);expect(headline.visible).toBe(false);expect(session.gameOverReady).toBe(true);
  board.destroy();expect(headline.destroyed).toBe(true);expect(parent.children).toHaveLength(0);expect(ticker.remove).toHaveBeenCalledWith(tick);
});
