import { Application, Assets, Container, type Texture } from 'pixi.js';
import { BoosterSandboxPlayback } from '../src/application/BoosterSandboxPlayback';
import { BOOSTER_SANDBOX_GOAL } from '../src/domain/boosterSandbox';
import type { BoosterKind } from '../src/domain/boosters';
import { loadBaubleBanditArt } from '../src/presentation/BaubleBanditArt';
import { BANDIT_CAMPAIGN_LAYOUT } from '../src/presentation/BaubleBanditLayout';
import { preloadScoreFont } from '../src/presentation/MatchScores';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { LOGICAL_SCREEN } from '../src/presentation/layout';
import bombImage from './assets/booster-sandbox/bauble-bomb.png';
import crossburstImage from './assets/booster-sandbox/crossburst.png';
import colorSweepImage from './assets/booster-sandbox/color-sweep.png';

const NAMES: Record<BoosterKind, string> = { bomb: 'Bauble Bomb', crossburst: 'Crossburst', 'color-sweep': 'Color Sweep' };
const IMAGES: Record<BoosterKind, string> = { bomb: bombImage, crossburst: crossburstImage, 'color-sweep': colorSweepImage };
const points = new Intl.NumberFormat('en');

export async function loadBoosterOverlays(): Promise<Record<BoosterKind, Texture>> {
  const textures = await Assets.load<Texture>(Object.values(IMAGES));
  return { bomb: textures[bombImage], crossburst: textures[crossburstImage], 'color-sweep': textures[colorSweepImage] };
}

async function runSandbox(status: HTMLElement): Promise<void> {
  const host = document.querySelector<HTMLElement>('#board')!;
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  const reset = document.querySelector<HTMLButtonElement>('#reset')!;
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.legend button'));
  const score = document.querySelector<HTMLOutputElement>('#score')!;
  document.querySelector<HTMLElement>('#goal')!.textContent = points.format(BOOSTER_SANDBOX_GOAL);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const app = new Application();
  await app.init({ canvas, resizeTo: host, background: 0xe8dfd3, antialias: true, autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2) });
  const [art, overlays] = await Promise.all([loadBaubleBanditArt(), loadBoosterOverlays(), preloadScoreFont()]);
  const scene = new Container({ label: 'booster-sandbox', eventMode: 'static' });
  app.stage.addChild(scene);

  let board: PixiBoard | undefined;
  let playback: BoosterSandboxPlayback;
  let notice = '';
  let lastBlast = '';
  function show(message: string): void {
    if (status.textContent !== message) status.textContent = message;
  }
  function update(): void {
    const { outcome } = playback.state;
    const canHint = !playback.replaying && outcome.status === 'playing';
    for (const button of buttons) if (button.disabled === canHint) button.disabled = !canHint;
    if (outcome.status === 'won') show('Goal reached! Reset the board to play again.');
    else if (outcome.status === 'retry') show('No matching slides remain. Reset the board to try again.');
    else show(notice || lastBlast || 'Slide a row or column to match three or more of one color.');
  }
  function restart(): void {
    board?.destroy();
    notice = lastBlast = '';
    score.value = '0';
    playback = new BoosterSandboxPlayback(reduced, message => { notice = message; lastBlast = ''; });
    playback.observePlayback({
      advance() {},
      clear(_, event) {
        score.value = points.format(event.scoreTotal!);
        if (event.boosterBlasts) {
          const names = event.boosterBlasts.map(blast => NAMES[blast.kind]);
          const bonus = event.blastBonus ? ` · +${points.format(event.blastBonus)} blast points` : '';
          lastBlast = `${names.join(' + ')} fired${bonus}`;
        }
      },
    });
    board = new PixiBoard(app, scene, playback, update, art, undefined, { ...BANDIT_CAMPAIGN_LAYOUT.board, y: 15 }, overlays);
  }

  for (const button of buttons) {
    const kind = button.dataset.kind as BoosterKind;
    button.querySelector('img')!.src = IMAGES[kind];
    button.addEventListener('click', () => {
      const hint = playback.suggest(kind);
      if (hint) {
        const direction = hint.axis === 'row' ? hint.offset > 0 ? 'right' : 'left' : hint.offset > 0 ? 'down' : 'up';
        const distance = Math.abs(hint.offset);
        notice = `Slide ${hint.axis} ${hint.index + 1} ${direction} ${distance} ${distance === 1 ? 'cell' : 'cells'} from the arrow.`;
      } else {
        notice = `No ${NAMES[kind]} move here. Keep sliding or reset the board.`;
      }
      update();
    });
  }
  reset.addEventListener('click', restart);

  const layout = () => {
    board?.cancelInput();
    scene.scale.set(app.screen.width / LOGICAL_SCREEN.width);
  };
  app.renderer.on('resize', layout);
  new ResizeObserver(() => app.queueResize()).observe(host);
  window.addEventListener('blur', () => board?.cancelInput());
  layout();
  restart();
  reset.disabled = false;
}

if (import.meta.env.DEV && typeof location !== 'undefined' && location.pathname === '/__dev/booster-sandbox') {
  const status = document.querySelector<HTMLElement>('#status')!;
  void runSandbox(status).catch(error => {
    status.textContent = 'The sandbox could not load. Reload the page to retry.';
    console.error('Booster sandbox could not load', error);
  });
}
