/** Synthetic locked/starred gray starting group, then a valid domain move through production replay/Pixi. */
import { Application, type Ticker } from 'pixi.js';
import { createGame, collectStars, legalMoves, attemptShift, type GameState, type Shift } from '../src/domain';
import { PlaySession } from '../src/application/PlaySession';
import { PixiShell } from '../src/presentation/PixiShell';
import { preloadScoreFont } from '../src/presentation/MatchScores';
import { loadPolarArt } from '../src/presentation/PolarArt';
import { createBubbleArt } from '../src/presentation/BubbleArt';
import { loadWarmMorningArt } from '../src/presentation/WarmMorningArt';
import { WARM_LAYOUT } from '../src/presentation/WarmLayout';
window.addEventListener('unhandledrejection',event=>{document.body.textContent=String(event.reason?.stack??event.reason);});
await preloadScoreFont();
const base=createGame(72),initial={...base,score:12480,director:collectStars(base.director,18)};
let selected:{move:Shift;id:string;group:readonly string[];rank:number}|undefined;
for(const move of legalMoves(initial.board)) {
  const clear=attemptShift(initial,move).events.find(event=>event.type==='clear')!;
  for(const group of clear.score!.groups)for(const id of group.ids) {
    const cell=initial.board.cells.indexOf(id),row=Math.floor(cell/6),column=cell%6;
    if((move.axis==='row'?row:column)===move.index)continue;
    const rank=(row-2.5)**2+(column-2.5)**2;
    if(!selected||rank<selected.rank)selected={move,id,group:group.ids,rank};
  }
}
if(!selected)throw new Error('No crossing blocker fixture');
const pieces={...initial.board.pieces};for(const id of selected.group)pieces[id]={...pieces[id],color:'gray'};
pieces[selected.id]={...pieces[selected.id],locked:true,starred:true};
const state:GameState={...initial,board:{...initial.board,pieces}};
if(!attemptShift(state,selected.move).accepted)throw new Error('Synthetic fixture did not preserve a valid match');
const arts={penguins:await loadPolarArt(),'soft-penguins':await loadWarmMorningArt(),bubbles:createBubbleArt()};
for(const age of [90,150,370])for(const skin of ['penguins','soft-penguins','bubbles'] as const) {
  const panel=document.createElement('div'),label=document.createElement('div'),crop=document.createElement('div'),canvas=document.createElement('canvas');
  label.className='label';label.textContent=`Synthetic ${skin} · ${age}ms · ${age===90?'stress / score held':age===150?'rupture / award':'shards + frost'}`;crop.className='crop';
  canvas.style.transform=`translateY(-${skin==='soft-penguins'?WARM_LAYOUT.board.y-15:220}px)`;crop.append(canvas);panel.append(label,crop);document.body.append(panel);
  const app=new Application();await app.init({canvas,width:390,height:680,resolution:1,preference:'webgl'});app.ticker.stop();app.ticker.autoStart=false;
  let tick:(ticker:Ticker)=>void=()=>{};const add=app.ticker.add.bind(app.ticker);
  app.ticker.add=((fn:(ticker:Ticker)=>void,...rest:unknown[])=>{tick=fn;return (add as Function)(fn,...rest);}) as typeof app.ticker.add;
  const session=new PlaySession(state);new PixiShell(app,arts[skin]).board(session,()=>{},()=>{},()=>{});app.ticker.add=add;
  const move=selected.move,x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
  session.begin(1,x,y);session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(1);
  tick({deltaMS:130+age} as Ticker);app.render();
  document.body.setAttribute(`data-score-${skin}-${age}`,String(session.scoreDisplay.displayed));
  document.body.setAttribute(`data-burst-${skin}-${age}`,String(session.blockerBreaks.forId(selected.id)?.age));
}
