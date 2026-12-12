import { Application, Container, type Texture } from 'pixi.js';
import { caughtLightsGestureArt, caughtLightsWinArt, LIGHTS_SCALE, loadCampaignEvergreen } from '../src/presentation/BaubleCampaignEvergreen';
import { CampaignCatGestures } from '../src/presentation/CampaignCatGestures';
import { BaubleCampaignResultCat, loadCampaignResultPortraits, RESULT_CAT_DURATION } from '../src/presentation/BaubleCampaignResultCat';
import { CaughtLightsWin, type TreeLightArt } from '../src/presentation/CaughtLightsWin';
import { CAMPAIGN_WIN_HOLD_MS } from '../src/presentation/campaignWinTiming';
import { CAT_GESTURE_ART } from '../src/presentation/catGestureFrames';
import type { CatTake, PortraitArt } from '../src/presentation/CatPortrait';

type Selection = CatTake | 'blink' | 'win' | 'loss';
const groups = {
  'Quiet moments': { blink: 'Blink', pocket: 'Pocket the bauble', bulb: 'Watch the tail bulb', doze: 'Doze off' },
  'Board reactions': { 'pounce-left': 'Pounce left', pounce: 'Pounce center', 'pounce-right': 'Pounce right',
    clamp: 'Clamp the bauble', innocent: 'Proud board win' },
  'Result portraits': { win: 'Win portrait', loss: 'Loss portrait' },
} as const;
const labels = { ...groups['Quiet moments'], ...groups['Board reactions'], ...groups['Result portraits'] } satisfies Record<Selection, string>;
const width = 528, height = 390;

/** A close-up of the production stage. The camera moves, the portrait registration stays fixed. */
export class CatAnimationPreview {
  readonly root = new Container();
  private readonly board = this.root.addChild(new Container());
  private readonly gestures: CampaignCatGestures;
  private tree?: CaughtLightsWin;
  private portrait?: BaubleCampaignResultCat;
  private take: Selection = 'blink';
  private reduced = false;
  private age = 0;

  constructor(background: Container, art: PortraitArt, private readonly lights: TreeLightArt,
    private readonly results: Record<'win' | 'loss', Texture>) {
    this.board.scale.set(1 / LIGHTS_SCALE.x, 1 / LIGHTS_SCALE.y);
    this.board.x = width - 912;
    this.board.addChild(background);
    this.gestures = new CampaignCatGestures(art, undefined, LIGHTS_SCALE);
    this.gestures.root.position.set(CAT_GESTURE_ART.x * LIGHTS_SCALE.x, CAT_GESTURE_ART.y * LIGHTS_SCALE.y);
    this.gestures.root.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.board.addChild(this.gestures.root);
  }

  restart(take: Selection, reduced: boolean) {
    this.take = take;
    this.reduced = reduced;
    this.age = 0;
    this.tree?.root.destroy({ children: true });
    this.portrait?.root.destroy({ children: true });
    this.tree = this.portrait = undefined;
    this.board.visible = take !== 'win' && take !== 'loss';
    if (take === 'win' || take === 'loss') {
      const cat = this.portrait = new BaubleCampaignResultCat(take, width / 2, height / 2,
        take === 'win' ? 140 : 132, reduced, Promise.resolve(this.results[take]));
      // Magnify the whole result-card pose, including its entrance travel.
      cat.root.scale.set(2);
      this.root.addChild(cat.root);
    } else {
      this.gestures.restart(take);
      if (take === 'innocent') {
        this.tree = new CaughtLightsWin(this.lights, false);
        this.board.addChild(this.tree.root);
      }
    }
    this.advance(0);
  }

  /** Returns true while the selected production take still needs another frame. */
  advance(delta: number): boolean {
    this.age += delta;
    const { take, reduced, age } = this;
    if (take === 'win' || take === 'loss') {
      this.portrait!.update(delta, reduced);
      return !reduced && age < RESULT_CAT_DURATION[take];
    }
    const winAge = take === 'innocent' ? Math.min(age, CAMPAIGN_WIN_HOLD_MS) : undefined;
    this.gestures.update(delta, reduced, 'quiet', winAge);
    if (winAge !== undefined) {
      this.tree!.update(winAge, reduced);
      return age < CAMPAIGN_WIN_HOLD_MS;
    }
    return this.gestures.sprite.visible || (take === 'blink' && !reduced && age === 0);
  }
}

async function openPreview(status: HTMLElement) {
  const canvas = document.querySelector<HTMLCanvasElement>('#preview')!;
  const reduced = document.querySelector<HTMLInputElement>('#reduced')!;
  const replay = document.querySelector<HTMLButtonElement>('#replay')!;
  const heading = document.querySelector<HTMLElement>('#selection')!;
  const buttons = new Map<Selection, HTMLButtonElement>();
  const app = new Application();
  await app.init({ canvas, width, height, autoStart: false, background: 0xfff4e3, antialias: true,
    resolution: Math.min(2, window.devicePixelRatio || 1) });
  const portraits = loadCampaignResultPortraits();
  const [background, win, loss] = await Promise.all([loadCampaignEvergreen(), portraits.win, portraits.loss]);
  const art = caughtLightsGestureArt(), lights = caughtLightsWinArt();
  if (!art || !lights || !win || !loss) throw new Error('Campaign cat artwork is unavailable.');
  const scene = new CatAnimationPreview(background(), art, lights, { win, loss });
  app.stage.addChild(scene.root);
  let selected: Selection = 'blink';
  let frame = 0;

  function play(take: Selection) {
    cancelAnimationFrame(frame);
    selected = take;
    scene.restart(take, reduced.checked);
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === take));
    heading.textContent = labels[take];
    const suppressed = reduced.checked && take in groups['Quiet moments'];
    status.textContent = suppressed ? 'Quiet moments stay still in reduced motion.' : 'Playing';
    let last: number | undefined;
    const tick = (now: number) => {
      const playing = scene.advance(last === undefined ? 0 : Math.min(100, Math.max(0, now - last)));
      last = now;
      app.render();
      if (playing) frame = requestAnimationFrame(tick);
      else if (!suppressed) status.textContent = 'Finished';
    };
    frame = requestAnimationFrame(tick);
  }

  for (const [name, takes] of Object.entries(groups)) {
    const field = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = name;
    const options = document.createElement('div');
    options.className = 'options';
    field.append(legend, options);
    document.querySelector('#takes')!.append(field);
    for (const take of Object.keys(takes) as Selection[]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = labels[take];
      button.onclick = () => play(take);
      buttons.set(take, button);
      options.append(button);
    }
  }
  reduced.checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
  reduced.disabled = replay.disabled = false;
  reduced.onchange = replay.onclick = () => play(selected);
  play(selected);
}

if (import.meta.env.DEV && typeof location !== 'undefined' && location.pathname === '/__dev/cat-animations' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
  const status = document.querySelector<HTMLElement>('#status')!;
  void openPreview(status).catch(error => { status.textContent = 'Could not load preview. ' + String(error); });
}
