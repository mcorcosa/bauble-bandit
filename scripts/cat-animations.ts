import { Application, Container } from 'pixi.js';
import { caughtLightsGestureArt, caughtLightsWinArt, LIGHTS_SCALE, loadCampaignEvergreen } from '../src/presentation/BaubleCampaignEvergreen';
import { CampaignCatGestures } from '../src/presentation/CampaignCatGestures';
import { BaubleCampaignResultCat, loadCampaignResultPortraits, RESULT_CAT_DURATION, type ResultCatTake } from '../src/presentation/BaubleCampaignResultCat';
import { CaughtLightsWin, type TreeLightArt } from '../src/presentation/CaughtLightsWin';
import { CAMPAIGN_WIN_HOLD_MS } from '../src/presentation/campaignWinTiming';
import { CAT_GESTURE_ART, CAT_GESTURE_CLIPS } from '../src/presentation/catGestureFrames';
import type { CatTake, PortraitArt } from '../src/presentation/CatPortrait';
import { createWardrobeAttachments, loadWardrobeAccessoryArt } from '../src/presentation/BaubleWardrobeAccessories';
import { WARDROBE_CATALOG, WARDROBE_SLOTS, wardrobeItem, type WardrobeLoadout } from '../src/application/CampaignWardrobeCatalog';
import { CAT_WARDROBE_ENABLED } from '../src/application/campaignFeatures';

type Selection = CatTake | 'blink' | 'milestone' | ResultCatTake;
const groups = {
  'Quiet moments': { blink: 'Blink', pocket: 'Sly side-eye', bulb: 'Watch the tail bulb', doze: 'Sleepy eyelids' },
  'Board reactions': { 'pounce-left': 'Glance left', pounce: 'Glance center', 'pounce-right': 'Glance right',
    clamp: 'Cascade squint', innocent: 'Board win smile', milestone: 'Milestone win grin' },
  'Result portraits': { win: 'Win smile', loss: 'Loss frown', 'tee-hee-nod': 'Tee-hee nod', 'tee-hee-tilt': 'Tee-hee tilt' },
} as const;
const labels = { ...groups['Quiet moments'], ...groups['Board reactions'], ...groups['Result portraits'] } satisfies Record<Selection, string>;
const width = 528, height = 390;

function isResult(take: Selection): take is ResultCatTake {
  return Object.hasOwn(RESULT_CAT_DURATION, take);
}

function durationOf(take: Selection, reduced: boolean) {
  if (isResult(take)) return reduced ? 0 : RESULT_CAT_DURATION[take];
  if (take === 'innocent' || take === 'milestone') return CAMPAIGN_WIN_HOLD_MS;
  // The natural blink and reduced reaction hold are timed inside CampaignCatGestures.
  if (reduced) return take in groups['Quiet moments'] ? 0 : 420;
  if (take === 'blink') return 310;
  return CAT_GESTURE_CLIPS[take].durations.reduce((sum, duration) => sum + duration, 0);
}

/** A close-up of the production stage. The camera moves, the portrait registration stays fixed. */
export class CatAnimationPreview {
  readonly root = new Container();
  private readonly board = this.root.addChild(new Container());
  private readonly gestures: CampaignCatGestures;
  private readonly worn = CAT_WARDROBE_ENABLED ? createWardrobeAttachments('campaign', {}) : undefined;
  private equipped: WardrobeLoadout = {};
  private tree?: CaughtLightsWin;
  private portrait?: BaubleCampaignResultCat;
  private take: Selection = 'blink';
  private reduced = false;
  private age = 0;
  private settleAt = Infinity;
  get time() { return this.age; }
  get duration() { return durationOf(this.take, this.reduced); }

  constructor(background: Container, art: PortraitArt, private readonly lights: TreeLightArt,
    private readonly results: ReturnType<typeof loadCampaignResultPortraits>) {
    this.board.scale.set(1 / LIGHTS_SCALE.x, 1 / LIGHTS_SCALE.y);
    this.board.x = width - 912;
    this.board.addChild(background);
    this.gestures = new CampaignCatGestures(art);
    this.gestures.root.position.set(CAT_GESTURE_ART.x * LIGHTS_SCALE.x, CAT_GESTURE_ART.y * LIGHTS_SCALE.y);
    this.gestures.root.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.gestures.wardrobe = this.worn;
    this.board.addChild(this.gestures.root);
    if (this.worn) this.board.addChild(this.worn.root);
  }

  restart(take: Selection, reduced: boolean, equipped = this.equipped) {
    this.take = take;
    this.reduced = reduced;
    this.age = 0;
    this.equipped = CAT_WARDROBE_ENABLED ? equipped : {};
    this.worn?.setEquipped(this.equipped);
    this.settleAt = Infinity;
    this.tree?.root.destroy({ children: true });
    this.portrait?.root.destroy({ children: true });
    this.tree = this.portrait = undefined;
    this.board.visible = !isResult(take);
    if (isResult(take)) {
      const hatOnLoss = take === 'loss' && !!this.equipped.head;
      const size = hatOnLoss ? 120 : take === 'loss' ? 132 : 140;
      const cat = this.portrait = new BaubleCampaignResultCat(take, width / 2, height / 2 + (hatOnLoss ? 12 : 0),
        size, reduced, this.results[take], this.equipped);
      // Magnify the result-card portrait and its fitted accessories together.
      cat.root.scale.set(2);
      this.root.addChild(cat.root);
    } else {
      this.gestures.restart(take === 'milestone' ? 'innocent' : take);
      if (take === 'innocent' || take === 'milestone') {
        this.tree = new CaughtLightsWin(this.lights, take === 'milestone');
        if (this.worn) this.board.addChildAt(this.tree.root, this.board.getChildIndex(this.worn.root));
        else this.board.addChild(this.tree.root);
      } else if (take !== 'blink' && !reduced) {
        const clip = CAT_GESTURE_CLIPS[take];
        this.settleAt = clip.durations.slice(0, clip.reducedFrame + 1).reduce((a, b) => a + b, 0);
      }
    }
    this.update(0);
  }

  seek(time: number) {
    const target = Math.min(this.duration, Math.max(0, time));
    if (target < this.age) this.restart(this.take, this.reduced);
    // The production renderer caps a tick at 100 ms. Hit the settle cue exactly
    // so accessory motion at a given timestamp is independent of scrub direction.
    while (this.age < target) {
      const next = Math.min(target, this.age + 100, this.age < this.settleAt ? this.settleAt : Infinity);
      const delta = next - this.age;
      this.age = next;
      this.update(delta);
    }
  }

  advance(delta: number): boolean {
    this.seek(this.age + delta);
    return this.age < this.duration;
  }

  private update(delta: number) {
    const { take, reduced, age } = this;
    if (isResult(take)) {
      this.portrait!.update(delta, reduced);
      return;
    }
    const winAge = this.tree ? age : undefined;
    this.gestures.update(delta, reduced, 'quiet', winAge, take === 'milestone');
    if (winAge !== undefined) {
      this.tree!.update(winAge, reduced);
    }
  }
}

async function openPreview(status: HTMLElement) {
  const canvas = document.querySelector<HTMLCanvasElement>('#preview')!;
  const reduced = document.querySelector<HTMLInputElement>('#reduced')!;
  const replay = document.querySelector<HTMLButtonElement>('#replay')!;
  const pause = document.querySelector<HTMLButtonElement>('#pause')!;
  const playhead = document.querySelector<HTMLInputElement>('#playhead')!;
  const clock = document.querySelector<HTMLElement>('#clock')!;
  const heading = document.querySelector<HTMLElement>('#selection')!;
  const buttons = new Map<Selection, HTMLButtonElement>();
  const app = new Application();
  await app.init({ canvas, width, height, autoStart: false, background: 0xfff4e3, antialias: true,
    resolution: Math.min(2, window.devicePixelRatio || 1) });
  const portraits = loadCampaignResultPortraits();
  const [background, sheets] = await Promise.all([loadCampaignEvergreen(), Promise.all(Object.values(portraits)),
    CAT_WARDROBE_ENABLED ? loadWardrobeAccessoryArt() : undefined]);
  const art = caughtLightsGestureArt(), lights = caughtLightsWinArt();
  if (!art || !lights || sheets.some(sheet => !sheet)) throw new Error('Campaign cat artwork is unavailable.');
  const scene = new CatAnimationPreview(background(), art, lights, portraits);
  app.stage.addChild(scene.root);
  let selected: Selection = 'blink';
  let frame = 0;
  let playing = false;
  let last: number | undefined;
  let equipped: WardrobeLoadout = {};

  function refresh() {
    const time = Math.round(scene.time);
    playhead.max = String(scene.duration);
    playhead.value = String(time);
    playhead.disabled = scene.duration === 0;
    playhead.setAttribute('aria-valuetext', time + ' milliseconds');
    clock.textContent = time + ' / ' + scene.duration + ' ms';
    pause.textContent = playing ? 'Pause' : 'Resume';
    pause.disabled = scene.time >= scene.duration;
    const state = scene.duration === 0 ? 'Still in reduced motion'
      : playing ? 'Playing' : scene.time === scene.duration ? 'Finished' : 'Paused';
    if (status.textContent !== state) status.textContent = state;
    app.render();
  }

  function tick(now: number) {
    if (!playing) return;
    playing = scene.advance(last === undefined ? 0 : Math.min(100, Math.max(0, now - last)));
    last = now;
    refresh();
    if (playing) frame = requestAnimationFrame(tick);
  }

  function setPlaying(run: boolean) {
    cancelAnimationFrame(frame);
    playing = run && scene.time < scene.duration;
    last = undefined;
    // The production result portrait installs its cached texture in a microtask.
    queueMicrotask(refresh);
    if (playing) frame = requestAnimationFrame(tick);
  }

  function play(take: Selection) {
    selected = take;
    scene.restart(take, reduced.checked, equipped);
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === take));
    heading.textContent = labels[take];
    setPlaying(true);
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
  const wardrobe = document.querySelector<HTMLElement>('#slots')!;
  if (CAT_WARDROBE_ENABLED) wardrobe.closest('details')!.hidden = false;
  for (const slot of CAT_WARDROBE_ENABLED ? WARDROBE_SLOTS : []) {
    const label = document.createElement('label');
    label.textContent = slot[0].toUpperCase() + slot.slice(1);
    const select = document.createElement('select');
    select.add(new Option('None', ''));
    for (const item of WARDROBE_CATALOG.filter(item => item.slot === slot)) select.add(new Option(item.label, item.id));
    select.onchange = () => {
      equipped = { ...equipped, [slot]: wardrobeItem(select.value)?.id };
      const time = scene.time;
      scene.restart(selected, reduced.checked, equipped);
      scene.seek(time);
      setPlaying(playing);
    };
    label.append(select);
    wardrobe.append(label);
  }
  pause.onclick = () => setPlaying(!playing);
  playhead.oninput = () => {
    scene.seek(playhead.valueAsNumber);
    setPlaying(false);
  };
  reduced.disabled = replay.disabled = false;
  reduced.onchange = replay.onclick = () => play(selected);
  play(selected);
}

if (import.meta.env.DEV && typeof location !== 'undefined' && location.pathname === '/__dev/cat-animations' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
  const status = document.querySelector<HTMLElement>('#status')!;
  void openPreview(status).catch(error => { status.textContent = 'Could not load preview. ' + String(error); });
}
