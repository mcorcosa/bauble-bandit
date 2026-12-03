/** Synthetic session fixtures; actual production HUD paint, no product debug route. */
import { Application } from 'pixi.js';
import { PlaySession } from '../src/application/PlaySession';
import { collectStars, createGame } from '../src/domain';
import { WarmMorningHud, warmBackground } from '../src/presentation/WarmMorningHud';
import { loadWarmMorningArt } from '../src/presentation/WarmMorningArt';
import { preloadScoreFont } from '../src/presentation/MatchScores';
import { GameSound } from '../src/presentation/GameSound';
await preloadScoreFont();
const art = await loadWarmMorningArt();
for (const mode of ['Rest','Attention · full urgency','Active clue · pulse peak']) {
  const panel = document.createElement('section'), label = document.createElement('div'), canvas = document.createElement('canvas');
  label.className = 'label'; label.textContent = mode; panel.append(label,canvas); document.querySelector('main')!.append(panel);
  const app = new Application(); await app.init({canvas,width:390,height:205,resolution:2,preference:'webgl',background:0xfff4ec}); app.ticker.stop();
  const game = createGame(1), session = new PlaySession({...game,score:12480,director:collectStars(game.director,15)});
  const hud = new WarmMorningHud(session,art,new GameSound(),()=>{});
  app.stage.addChild(warmBackground(),hud.root);
  if(mode.startsWith('Attention')) for(let i=0;i<4;i++){session.update(5000);session.interact();}
  if(mode.startsWith('Active')) await session.requestHint();
  // Exact session-owned pulse peak, kept separate from synthetic attention fixture time.
  if(mode!=='Rest') hud.advance(350);
  hud.update(); app.render();
}
document.body.dataset.ready = 'true';
