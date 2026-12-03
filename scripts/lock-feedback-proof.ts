/** Synthetic local-only real Pixi board: actual lock projection, poses, skin art and filters. */
import { Application } from 'pixi.js';
import { createGame, type ResolutionEvent } from '../src/domain';
import { PlaySession } from '../src/application/PlaySession';
import { PixiShell } from '../src/presentation/PixiShell';
import { preloadScoreFont } from '../src/presentation/MatchScores';
import { loadPolarArt } from '../src/presentation/PolarArt';
import { createBubbleArt } from '../src/presentation/BubbleArt';
import { loadSoftPenguinArt } from '../src/presentation/SoftPenguinArt';
window.addEventListener('unhandledrejection',event=>{document.body.textContent=String(event.reason?.stack??event.reason);});
await preloadScoreFont();
const edge=new URLSearchParams(location.search).has('edge');
const phases=edge?[400]:[30,100,220,400];
for(const age of phases) for(const skin of ['penguins','bubbles','soft-penguins'] as const) {
  const sample=document.createElement('div');sample.className='sample';
  const label=document.createElement('div');label.className='label';
  label.textContent=`Synthetic ${skin} · ${age}ms ${edge?'settled edge/color pairs':age===30?'gather':age===100?'freeze impact':age===220?'rebound':'settled'}`;
  const crop=document.createElement('div');crop.className='crop';const canvas=document.createElement('canvas');crop.append(canvas);sample.append(label,crop);document.body.append(sample);
  const app=new Application();await app.init({canvas,width:390,height:680,resolution:1,preference:'webgl'});
  const art=skin==='penguins'?await loadPolarArt():skin==='bubbles'?createBubbleArt():await loadSoftPenguinArt();
  const state=createGame(72), pieces={...state.board.pieces};
  const pairs=edge?[[0,1,'red'],[14,15,'yellow'],[35,34,'cyan']]:[[12,13,'red'],[14,15,'yellow'],[16,17,'cyan']];
  const locked:string[]=[];
  for(const [lockedCell,unlockedCell,color] of pairs) {
    for(const cell of [lockedCell,unlockedCell]) {
      const id=state.board.cells[Number(cell)]!;pieces[id]={...pieces[id],color:String(color),locked:false,starred:edge&&Number(cell)===14};
    }
    locked.push(state.board.cells[Number(lockedCell)]!);
  }
  const before={...state.board,pieces},after={...before,pieces:{...pieces}};
  locked.forEach(id=>{after.pieces[id]={...pieces[id],locked:true};});
  const event={type:'lock',cascade:1,cells:[],movements:[],removed:locked.map(id=>pieces[id]),added:locked.map(id=>after.pieces[id]),scoreDelta:0} as ResolutionEvent;
  const session=new PlaySession({...state,board:before});session.pause();
  Object.defineProperty(session,'frame',{get:()=>age===400?{board:after}:{board:before,transition:{event,after,progress:age/400}}});
  new PixiShell(app,art).board(session,()=>{},()=>{},()=>{});app.render();
  document.body.setAttribute(`data-body-${skin}-${age}`,String(locked.every(id=>{
    const root=app.stage.children[0],board=root.children.find(child=>child.label==='board-input')!,pool=board.children.find(child=>child.label==='tile-pool')!;
    const slot=pool.children.find(child=>child.label===id)!;const body=slot.children[1];
    return Math.abs(body.width-60)<.01&&Math.abs(body.height-60)<.01&&body.y===0;
  })));
}
