import './pixi-filter-context';
import { readFileSync } from 'node:fs';
import { Application, Container, Graphics, Sprite, Text, Texture, TextureSource, type Ticker } from 'pixi.js';
import { expect, it, vi } from 'vitest';
import { attemptShift, collectStars, createGame, legalMoves, type GameState } from '../src/domain';
import { PlaySession, eventDuration, eventFeedback } from '../src/application/PlaySession';
import { PolarArt, PENGUIN_TEXTURES, type PolarManifest } from '../src/presentation/PolarArt';
import { loadSoftPenguinArt } from '../src/presentation/SoftPenguinArt';
import { PixiShell } from '../src/presentation/PixiShell';
import { GAME_LAYOUT } from '../src/presentation/layout';
import { gameplayHud, projectTiles } from '../src/presentation/playProjection';

const manifest=JSON.parse(readFileSync('public/assets/good-v1/manifest.json','utf8')) as PolarManifest;
const descendants=(parent:Container):Container[]=>parent.children.flatMap(c=>[c,...descendants(c)]);
it.each(['penguins','bubbles','soft-penguins'] as const)('%s renders the ninth gray color and pooled star above a lock without allocating per tick',skin=>{
  const textures=Object.fromEntries(manifest.assets.map(spec=>[spec.id,new Texture({source:new TextureSource({width:spec.width,height:spec.height})})]));
  const art=new PolarArt(manifest,textures,skin),game=createGame(9),id=game.board.cells[0]!;
  const state:GameState={...game,director:collectStars(game.director,18),board:{...game.board,pieces:{...game.board.pieces,[id]:{...game.board.pieces[id],color:'gray',locked:true,starred:true}}}};
  const session=new PlaySession(state), stage=new Container(),ticker={add:vi.fn(),remove:vi.fn()};
  const app={stage,ticker,screen:{width:390,height:680},renderer:{resolution:1,on:vi.fn(),off:vi.fn()}} as unknown as Application;
  const shell=new PixiShell(app,art);shell.board(session,()=>{},()=>{},()=>{});
  const all=descendants(stage),pool=all.find(c=>c.label==='tile-pool')!,slot=pool.children.find(c=>c.label===id)!;
  const star=slot.children.find(child=>child.label==='piece-star') as Graphics;
  const marker=slot.children.find(c=>c.label==='lock_overlay_ice')!;
  expect(slot.children.map(c=>c.label)).toEqual(expect.arrayContaining(['tile_shadow_soft','piece_red','lock_overlay_ice','lock-edge-flash','piece-star']));
  expect(slot.children.indexOf(star)).toBeGreaterThan(slot.children.indexOf(marker));
  expect((slot.children.find(c=>c.label==='piece_red') as Sprite).texture).toBe(textures.piece_grey);expect(marker.visible).toBe(true);expect(star.visible).toBe(true);
  expect([star.x,star.y]).toEqual([18,-18]); expect(pool.children).toHaveLength(42);
  expect((all.find(c=>c.label==='level-number') as Text).text).toBe('5');
  expect((all.find(c=>c.label==='level-score-multiplier') as Text).text).toBe('Score: 1.7x');
  expect((all.find(c=>c.label==='star-progress-count') as Text).text).toBe('0/6');
  const counterStar=all.find(c=>c.label==='star-progress-icon') as Graphics;
  const flightStar=all.find(c=>c.label==='collected-star-flight') as Graphics;
  expect(counterStar.context).toBe(flightStar.context);
  const paths=star.context.instructions.map(i=>(i as unknown as {data:{path:{instructions:{action:string}[]}}}).data.path.instructions);
  expect(paths.flat().some(command=>command.action==='circle')).toBe(false);
  expect(star.context.instructions).toHaveLength(counterStar.context.instructions.length);
  const children=slot.children.slice();for(let n=0;n<20;n++) ticker.add.mock.calls[0][0]({deltaMS:16} as Ticker);
  expect(slot.children).toEqual(children);expect(projectTiles(session.frame).find(t=>t.id===id)).toMatchObject({starred:true,locked:true,color:'gray'});
  shell.destroy();expect(ticker.remove).toHaveBeenCalledOnce();
});
it('loads the promoted Soft Penguins reserve at its unchanged source dimensions',async()=>{
  // Rejecting texture creation proves that gray is requested before any procedural UI is painted.
  const seen:string[]=[];
  await expect(loadSoftPenguinArt(async url=>{seen.push(url);return new Texture({source:new TextureSource({width:128,height:128})});})).rejects.toThrow('could not initialize');
  expect(seen).toHaveLength(9);expect(seen.some(url=>url.endsWith('piece_grey.png'))).toBe(true);
  expect(readFileSync('public/assets/soft-penguins-v1/piece_grey.png')).toEqual(readFileSync('docs/art/soft-penguins-v1/reserve/piece_grey.png'));
  expect(PENGUIN_TEXTURES.gray).toBe('piece_grey');
});
it('fits level progress above instructions, below touch controls and clear of board/frame/notices',()=>{
  const {level,instructions,controls}=GAME_LAYOUT;
  expect(level.y).toBeGreaterThan(controls.pause.y+controls.pause.height);
  expect(level.y+level.height).toBeLessThan(instructions.y);
  expect(level.width).toBe(320);
  const game=createGame(1),session=new PlaySession({...game,director:{...game.director,stars:2}});
  expect(gameplayHud(session)).toMatchObject({progress:2/3,level:'Level 1  ×1.00  ★ 2/3'});
});
it('announces level/color through explicit director metadata and consumes director metadata instantly',()=>{
  const before=createGame(1).director,after=collectStars(before,7);
  const event={type:'director' as const,cascade:0,cells:[],movements:[],removed:[],added:[],scoreDelta:0,directorBefore:before,directorAfter:after};
  expect(eventFeedback(event)).toEqual([{kind:'level',text:'Level 3! New color!'}]);
  expect(eventDuration(event)).toBe(0);
});

function collectedSession(starsBefore = 0, elapsed = 100000) {
  const initial = createGame(72), move = legalMoves(initial.board).find(move => {
    const result = attemptShift(initial, move); return result.accepted && result.lockEligible;
  })!;
  const clear = attemptShift(initial, move).events.find(event => event.type === 'clear')!, id = clear.removed[0].id;
  const state = {...initial, director:{...initial.director,stars:starsBefore}, board:{...initial.board,pieces:{...initial.board.pieces,[id]:{...initial.board.pieces[id],starred:true}}}};
  const session = new PlaySession(state), x = move.axis === 'column' ? move.index + .5 : .5, y = move.axis === 'row' ? move.index + .5 : .5;
  session.begin(1,x,y); session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0)); session.end(1); session.update(elapsed);
  return session;
}
it('rebuilds bounded flights from the session clock on Pause/Resume and advances count only on landing',()=>{
  const session=collectedSession(0,380),stage=new Container(),ticker={add:vi.fn(),remove:vi.fn()};
  const app={stage,ticker,screen:{width:390,height:680},renderer:{resolution:1,on:vi.fn(),off:vi.fn()}} as unknown as Application;
  const shell=new PixiShell(app),show=()=>shell.board(session,()=>{},()=>{},()=>{});show();
  const count=()=>descendants(stage).find(c=>c.label==='star-progress-count') as Text;
  expect(count().text).toBe('0/3');expect(session.state.director.stars).toBe(1);
  const flights=descendants(stage).filter(c=>c.label==='collected-star-flight');expect(flights).toHaveLength(6);expect(flights.filter(c=>c.visible)).toHaveLength(1);
  const age=session.progression.flights.find(f=>f.active)!.age;
  session.pause();shell.paused(()=>{});session.update(10000);expect(session.progression.flights.find(f=>f.active)!.age).toBe(age);
  session.resume();show();expect(count().text).toBe('0/3');
  session.update(250);expect(count().text).toBe('1/3');expect(session.progression.landing).toBe(350);
  expect(descendants(stage).filter(c=>c.label==='collected-star-flight'&&c.visible)).toHaveLength(0);
  shell.menu(()=>{},()=>{});expect(descendants(stage).some(c=>c.label==='star-flight-overlay')).toBe(false);shell.destroy();
});
it('prioritizes level/color unlock over collection text and burst on a threshold star',()=>{
  const session=collectedSession(2), hud=gameplayHud(session);
  expect(hud.notice).toContain('Level 2!');expect(hud.collection).toBe('');expect(hud.collectionPulse).toBe(0);
  expect(session.feedback.some(item=>item.kind==='star')).toBe(false);
});

it('level ten shows ordinary collection feedback and progress',()=>{
  const before={...collectStars(createGame(1).director,48),stars:4},after={...before,stars:5};
  const event={type:'director' as const,cascade:0,cells:[],movements:[],removed:[],added:[],scoreDelta:0,starsCollected:1,directorBefore:before,directorAfter:after};
  expect(before.level).toBe(10);expect(eventFeedback(event)).toEqual([{kind:'star',text:'Star collected! 5/7'}]);
  const session=new PlaySession({...createGame(1),director:after});
  expect(gameplayHud(session)).toMatchObject({level:'Level 10  ×3.00  ★ 5/7',progress:5/7});
});
