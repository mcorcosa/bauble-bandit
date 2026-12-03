/** Synthetic terminal board, real session clock/projection/skin art/Pixi scene. No domain mutation. */
import { Application, Container, Text } from 'pixi.js';
import { createGame, collectStars, DEFAULT_COLORS } from '../src/domain';
import { PlaySession } from '../src/application/PlaySession';
import { PixiShell } from '../src/presentation/PixiShell';
import { preloadScoreFont } from '../src/presentation/MatchScores';
import { loadWarmMorningArt } from '../src/presentation/WarmMorningArt';
window.addEventListener('unhandledrejection',event=>{document.body.textContent=String(event.reason?.stack??event.reason);});
const reduced=new URLSearchParams(location.search).has('reduced');
if(reduced)window.matchMedia=()=>({matches:true} as MediaQueryList);
await preloadScoreFont();
const art=await loadWarmMorningArt();
for(const age of [0,900,1600,2800,3750,4150]) {
  const sample=document.createElement('div'),label=document.createElement('div'),canvas=document.createElement('canvas');
  label.className='label';label.textContent=`Synthetic ${reduced?'reduced motion':'normal'} · ${age}ms · ${age===0?'settled':age===900?'headline entry':age===1600?'read hold':age===2800?reduced?'fade':'gravity fall':age===3750?'empty beat':'popup'}`;
  sample.append(label,canvas);document.body.append(sample);
  const app=new Application();await app.init({canvas,width:390,height:680,resolution:1,preference:'webgl'});app.ticker.stop();
  const initial=createGame(72),pieces={...initial.board.pieces};
  initial.board.cells.forEach((id,index)=>{if(id)pieces[id]={...pieces[id],color:DEFAULT_COLORS[index%9],locked:index===0||index===35,starred:index===0||index===35};});
  const gray=initial.board.cells[0]!;pieces[gray]={...pieces[gray],color:'gray'};
  const session=new PlaySession({...initial,score:12480,gameOver:true,director:collectStars(initial.director,15),board:{...initial.board,pieces}});
  session.update(age);session.pause();new PixiShell(app,art).board(session,()=>{},()=>{},()=>{});app.render();
  const content=app.stage.children[0],board=content.children.find(child=>child.label==='board-input')!,headline=board.children.find(child=>child.label==='terminal-headline')!,pool=board.children.find(child=>child.label==='tile-pool')!;
  document.body.setAttribute('data-headline-'+age,String(headline.visible));
  document.body.setAttribute('data-tiles-'+age,String(pool.children.filter(child=>child.visible).length));
  document.body.setAttribute('data-popup-'+age,String(session.gameOverReady));
  const visibleText=(root:Container):Text[]=>root.children.flatMap(child=>!child.visible?[]:child instanceof Text?[child]:visibleText(child));
  document.body.setAttribute('data-heading-count-'+age,String(visibleText(content).filter(text=>text.text==='No moves left').length));
}
