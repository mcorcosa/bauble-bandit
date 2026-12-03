/** Local-only real Pixi fixture; excluded from production entry/build. Synthetic states are explicit. */
import { Application } from 'pixi.js';
import { createGame, collectStars, legalMoves, attemptShift, type GameState } from '../src/domain';
import { PlaySession } from '../src/application/PlaySession';
import { PixiShell } from '../src/presentation/PixiShell';
import { loadPolarArt } from '../src/presentation/PolarArt';
import { createBubbleArt } from '../src/presentation/BubbleArt';
import { loadSoftPenguinArt } from '../src/presentation/SoftPenguinArt';
const mode=new URLSearchParams(location.search).get('mode');
for(const skin of ['penguins','bubbles','soft-penguins'] as const) {
  const app=new Application();await app.init({canvas:document.getElementById(skin) as HTMLCanvasElement,width:390,height:680,resolution:1,preference:'webgl'});
  const art=skin==='penguins'?await loadPolarArt():skin==='bubbles'?createBubbleArt():await loadSoftPenguinArt();
  let state:GameState=createGame(72);
  if(mode==='levelup'||mode==='collection') {
    state={...state,director:{...collectStars(state.director,3),stars:mode==='collection'?0:3}};
    const move=legalMoves(state.board).find(move=>{const result=attemptShift(state,move);return result.accepted&&result.lockEligible;})!;
    const result=attemptShift(state,move),ids=result.events.find(e=>e.type==='clear')!.removed.slice(0,1).map(p=>p.id);
    state={...state,board:{...state.board,pieces:{...state.board.pieces,...Object.fromEntries(ids.map(id=>[id,{...state.board.pieces[id],starred:true}]))}}};
    const session=new PlaySession(state),x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
    session.begin(1,x,y);session.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));session.end(1);session.update(100000);session.update(100);session.pause();
    new PixiShell(app,art).board(session,()=>{},()=>{},()=>{});
  } else {
    const ids=state.board.cells.slice(0,9) as string[];
    state={...state,director:{...collectStars(state.director,18),stars:2},board:{...state.board,pieces:{...state.board.pieces,
      ...Object.fromEntries(ids.map((id,i)=>[id,{...state.board.pieces[id],color:state.colors[i],starred:i===4||i===8,locked:i===4||i===8}]))}}};
    const session=new PlaySession(state);session.pause();new PixiShell(app,art).board(session,()=>{},()=>{},()=>{});
  }
}
