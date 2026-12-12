import { Assets, type Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { CAT_GESTURE_CLIPS } from './catGestureFrames';
import { CatPortrait, clipPose, mixPose, REST, type CatTake, type PortraitArt } from './CatPortrait';
import type { WardrobeAttachments } from './BaubleWardrobeAccessories';

const IDLES = [
  { take: 'pocket', wait: 8500 }, { take: 'bulb', wait: 10500 }, { take: 'doze', wait: 14000 },
] as const;
const REDUCED_HOLD_MS = 420;
const HANDOFF_MS = 135;
const RELEASE_MS = 150;
const BLINK_START_MS = 2200;
export type CatReaction = 'pounce' | 'clamp';
export type CatActivity = 'quiet' | 'resolving' | 'interrupted';
export type CatIdle = (typeof IDLES)[number]['take'];

export async function loadCatGestureArt(): Promise<PortraitArt | undefined> {
  const load = (name: string) => Assets.load<Texture>(`${BAUBLE_ASSETS}caught-lights/gesture-${name}.webp`);
  try {
    const [body, eyes, irises, backing, lids, parts] = await Promise.all(['body', 'eyes', 'irises', 'backing', 'lids', 'parts'].map(load));
    return { body, eyes, irises, backing, lids, parts };
  } catch {
    // Let the HUD keep the original baked idle if a layer is unavailable.
    return undefined;
  }
}

function frameAt(durations: readonly number[], age: number): number | undefined {
  for (let i = 0; i < durations.length; i++) {
    if (age < durations[i]) return i;
    age -= durations[i];
  }
}

export class CampaignCatGestures {
  private readonly portrait: CatPortrait;
  get sprite() { return this.portrait.body; }
  get root() { return this.portrait.root; }
  onIdle?: (take: CatIdle) => () => void;
  private stopIdle?: () => void;
  private active?: { take: CatTake; reaction: boolean; elapsed: number; cued: boolean };
  private quiet = 0;
  private blinkClock = 0;
  private nextIdle = 0;
  private pose = REST;
  private startPose = REST;
  private recovering?: number;
  private winning = false;
  private accessories?: WardrobeAttachments;
  private settleAge = 0;
  private settling = false;

  constructor(art: PortraitArt, bow?: Sprite, stageScale = { x: 1, y: 1 }) {
    this.portrait = new CatPortrait(art, bow, stageScale);
    this.portrait.draw(REST);
    this.sprite.visible = false;
  }

  private start(take: CatTake, reaction: boolean, elapsed = 0) {
    this.endIdle();
    this.startPose = this.pose;
    this.active = { take, reaction, elapsed, cued: false };
    this.recovering = undefined;
    this.quiet = 0;
    this.settling = false;
  }

  set wardrobe(view: WardrobeAttachments | undefined) {
    this.accessories = view;
    this.portrait.wardrobe = view;
  }

  react(reaction: CatReaction, column = 3): void {
    const take = reaction === 'clamp' ? reaction : column < 3 ? 'pounce-left' : column >= 5 ? 'pounce-right' : 'pounce';
    this.start(take, true);
  }

  /** Cue a single take from rest, independently of board activity and idle scheduling. */
  restart(take: CatTake | 'blink'): void {
    this.rest();
    this.winning = this.settling = false;
    this.quiet = this.settleAge = 0;
    this.blinkClock = take === 'blink' ? BLINK_START_MS : 0;
    if (take !== 'blink' && take !== 'innocent') {
      this.start(take, take !== 'pocket' && take !== 'bulb' && take !== 'doze');
    }
  }

  interruptIdle(reduced: boolean): void {
    if (!this.active?.reaction) this.update(0, reduced, 'interrupted');
  }

  update(deltaMS: number, reduced: boolean, activity: CatActivity, winAge?: number): void {
    const delta = Math.min(100, Math.max(0, deltaMS));
    if (this.settling) this.settleAge += delta;
    this.updatePose(delta, reduced, activity, winAge);
    this.accessories?.update(winAge ?? (this.settling ? this.settleAge : 0), reduced, winAge === undefined ? 'settle' : 'win');
  }

  private updatePose(delta: number, reduced: boolean, activity: CatActivity, winAge?: number): void {
    if (winAge !== undefined) {
      if (!this.winning) this.start('innocent', true);
      this.winning = true;
      const clip = CAT_GESTURE_CLIPS.innocent;
      const frame = reduced ? clip.reducedFrame : frameAt(clip.durations, winAge) ?? clip.durations.length-1;
      const target = clipPose('innocent', winAge, reduced);
      const blend = reduced ? 1 : Math.min(1, winAge/HANDOFF_MS);
      this.draw(blend === 1 ? target : mixPose(this.startPose, target, blend*blend*(3-2*blend)),
        `campaign-cat-innocent-${frame}`);
      return;
    }
    if (this.winning) this.rest();
    this.winning = false;
    const cancelIdle = !this.active?.reaction && (activity !== 'quiet' || reduced);
    if (this.recovering !== undefined || activity === 'interrupted' || cancelIdle) {
      this.release(delta, reduced);
      return;
    }
    if (!this.active) {
      this.quiet += delta;
      const idle = IDLES[this.nextIdle];
      if (this.quiet >= idle.wait) {
        this.start(idle.take, false, this.quiet - idle.wait);
        this.nextIdle = (this.nextIdle + 1) % IDLES.length;
      } else {
        this.blinkClock = (this.blinkClock + delta) % 7600;
        const blink = (this.blinkClock - BLINK_START_MS) / 310;
        if (blink > 0 && blink < 1) this.draw({ ...REST, lids: 1.18 * Math.sin(Math.PI * blink) ** 2 }, 'campaign-cat-blink');
        else this.rest();
        return;
      }
    } else this.active.elapsed += delta;
    const active = this.active!;
    if (this.play(active.take, active.elapsed, reduced)) return;
    this.rest();
    this.quiet = this.blinkClock = 0;
  }

  private release(delta: number, reduced: boolean) {
    this.endIdle();
    this.quiet = this.blinkClock = 0;
    if (!reduced && this.sprite.visible) {
      if (this.recovering === undefined) {
        this.recovering = 0;
        this.startPose = this.pose;
        this.beginSettle();
      }
      this.recovering += delta;
      const t = Math.min(1, this.recovering / RELEASE_MS);
      if (t < 1) {
        this.draw(mixPose(this.startPose, REST, t*t*(3-2*t)), this.sprite.texture.label ?? 'campaign-cat-release');
        return;
      }
    }
    this.rest();
  }

  private play(take: CatTake, age: number, reduced: boolean) {
    const clip = CAT_GESTURE_CLIPS[take];
    const index = reduced ? (age < REDUCED_HOLD_MS ? clip.reducedFrame : undefined) : frameAt(clip.durations, age);
    if (index === undefined) return false;
    if (index > clip.reducedFrame && !this.settling) this.beginSettle();
    const target = clipPose(take, age, reduced);
    const t = reduced ? 1 : Math.min(1, age / HANDOFF_MS);
    this.draw(t === 1 ? target : mixPose(this.startPose, target, t*t*(3-2*t)), `campaign-cat-${take}-${index}`);
    if (this.active && (take === 'pocket' || take === 'bulb' || take === 'doze')) {
      if (index === clip.reducedFrame && !this.active.cued) {
        this.active.cued = true;
        this.stopIdle = this.onIdle?.(take);
      } else if (take === 'doze' && index > clip.reducedFrame) this.endIdle();
    }
    return true;
  }

  private draw(pose: typeof REST, label: string) {
    this.pose = pose;
    this.portrait.restingHead.visible = false;
    this.sprite.visible = true;
    this.sprite.texture.label = label;
    this.portrait.draw(pose);
  }

  private rest() {
    this.endIdle();
    if (this.sprite.visible) this.portrait.draw(REST);
    this.portrait.restingHead.visible = true;
    this.sprite.visible = false;
    this.pose = REST;
    this.active = undefined;
    this.recovering = undefined;
  }

  private endIdle() {
    this.stopIdle?.();
    this.stopIdle = undefined;
  }

  private beginSettle() {
    this.settleAge = 0;
    this.settling = true;
  }
}
