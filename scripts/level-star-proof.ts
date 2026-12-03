/** Local synthetic starting progression; actual accepted move/replay, source HUD/companion and Pixi rendering. */
import { Application, Text } from 'pixi.js';
import { createGame, collectStars, legalMoves, attemptShift, type GameState } from '../src/domain';
import { PlaySession } from '../src/application/PlaySession';
import { PixiShell } from '../src/presentation/PixiShell';
import { preloadScoreFont } from '../src/presentation/MatchScores';
import { loadPolarArt } from '../src/presentation/PolarArt';
import { createBubbleArt } from '../src/presentation/BubbleArt';
import { loadWarmMorningArt } from '../src/presentation/WarmMorningArt';
window.addEventListener('unhandledrejection',event=>{document.body.textContent=String(event.reason?.stack??event.reason);});
await preloadScoreFont();
const edge=new URLSearchParams(location.search).has('edge');
if(edge)document.body.style.gridTemplateColumns='repeat(2,390px)';
const panels=edge?['MAX long score','before pause','paused','resumed']:['flight','full threshold','level/new color'];
for(const panel of panels)for(const skin of edge?['soft-penguins'] as const:['penguins','bubbles','soft-penguins'] as const) {
  const sample=document.createElement('div'),label=document.createElement('div'),canvas=document.createElement('canvas');
  label.className='label';sample.append(label,canvas);document.body.append(sample);
  const app=new Application();await app.init({canvas,width:390,height:680,resolution:1,preference:'webgl'});app.ticker.stop();
  const art=skin==='penguins'?await loadPolarArt():skin==='bubbles'?createBubbleArt():await loadWarmMorningArt();
  let state:GameState=createGame(72);
  state={...state,score:panel==='MAX long score'?9999999999999:12480,director:panel==='MAX long score'?{...collectStars(state.director,48),stars:2}:{...collectStars(state.director,3),stars:3}};
  if(panel!=='MAX long score') {
    const move=legalMoves(state.board).find(move=>{const result=attemptShift(state,move);return result.accepted&&result.lockEligible;})!;
    const clear=attemptShift(state,move).events.find(event=>event.type==='clear')!;
    const ids=clear.removed.slice(0,2).map(piece=>piece.id);
    state={...state,board:{...state.board,pieces:{...state.board.pieces,...Object.fromEntries(ids.map(id=>[id,{...state.board.pieces[id],starred:true}]))}}};
    // Recreate only before input so the session's visual director begins from the real move-start state.
    const actual=new PlaySession(state),x=move.axis==='column'?move.index+.5:.5,y=move.axis==='row'?move.index+.5:.5;
    actual.begin(1,x,y);actual.move(1,x+(move.axis==='row'?move.offset:0),y+(move.axis==='column'?move.offset:0));actual.end(1);
    const age=panel==='full threshold'?630:panel==='level/new color'?880:380;
    actual.update(age);
    // Keep the reference used below on the fixture only; no production mutation/API.
    await render(actual,age);
  } else await render(new PlaySession(state),0);
  async function render(current:PlaySession,age:number) {
    const shell=new PixiShell(app,art),show=()=>shell.board(current,()=>{},()=>{},()=>{});show();
    if(panel==='paused'||panel==='resumed') {
      current.pause();shell.paused(()=>{});const before=current.progression.flights.find(f=>f.active)!.age;
      current.update(5000);
      if(panel==='resumed'){current.resume();show();}
      document.body.setAttribute('data-pause-'+panel,String(before===current.progression.flights.find(f=>f.active)!.age));
    }
    current.pause();app.render();
    label.textContent='Synthetic '+skin+' · '+panel+' · '+age+'ms';
    const content=app.stage.children[0],hud=content.children.find(child=>child.label==='level-star-hud');
    const overlay=content.children.find(child=>child.label==='star-flight-overlay');
    document.body.setAttribute('data-flights-'+panel.replace(/[^a-zA-Z0-9]/g,'-')+'-'+skin,String(overlay?.children.filter(child=>child.label==='collected-star-flight'&&child.visible).length??0));
    if(hud) {
      const bounds=hud.getBounds();
      document.body.setAttribute('data-header-'+panel.replace(/[^a-zA-Z0-9]/g,'-')+'-'+skin,String(bounds.maxY<235));
      const count=hud.children.find(child=>child.label==='star-progress-count') as Text;
      document.body.setAttribute('data-count-'+panel.replace(/[^a-zA-Z0-9]/g,'-')+'-'+skin,count.text);
    }
  }
}
