import { Assets, Rectangle, Sprite, Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { CAT_GESTURE_ART, CAT_GESTURE_CLIPS } from './catGestureFrames';

type Take = keyof typeof CAT_GESTURE_CLIPS;
type GestureFrames = ReadonlyMap<Take, readonly Texture[]>;
type BowPose = { x: number; y: number; scale: number; rotation: number };
type Clip = { durations: readonly number[]; reducedFrame: number; bow?: readonly BowPose[] };
type PlayingClip = {
  take: Take; reaction: boolean; elapsed: number;
  recovery?: { from: number; to: number; elapsed: number };
};
const CLIPS: Readonly<Record<Take, Clip>> = CAT_GESTURE_CLIPS;
const IDLES = [
  { take: 'pocket', wait: 8500 },
  { take: 'bulb', wait: 10500 },
  { take: 'doze', wait: 14000 },
] as const;
const NEUTRAL_BOW: BowPose = { x: 0, y: 0, scale: 1, rotation: 0 };
const REDUCED_HOLD_MS = 420;
export type CatReaction = 'pounce' | 'clamp';
export type CatActivity = 'quiet' | 'resolving' | 'interrupted';

export async function loadCatGestureArt(): Promise<GestureFrames> {
  const { columns, frameWidth, frameHeight } = CAT_GESTURE_ART;
  const takes = Object.keys(CLIPS) as Take[];
  const entries = await Promise.allSettled(takes.map(async name => {
    const sheet = await Assets.load<Texture>(BAUBLE_ASSETS + 'caught-lights/gestures/' + name + '.webp');
    const textures = CLIPS[name].durations.map((_, index) => new Texture({
      label: `campaign-cat-${name}-${index}`,
      source: sheet.source,
      frame: new Rectangle(index % columns * frameWidth, Math.floor(index / columns) * frameHeight, frameWidth, frameHeight),
    }));
    return [name, textures] as const;
  }));
  return new Map(entries.flatMap(result => result.status === 'fulfilled' ? [result.value] : []));
}

function frameAt(durations: readonly number[], age: number): number | undefined {
  for (let i = 0; i < durations.length; i++) {
    if (age < durations[i]) return i;
    age -= durations[i];
  }
}

export class CampaignCatGestures {
  readonly sprite = new Sprite({ label: 'campaign-cat-gesture', visible: false, eventMode: 'none' });
  private active?: PlayingClip;
  private quiet = 0;
  private nextIdle = 0;
  private readonly rest?: { x: number; y: number; scaleX: number; scaleY: number; angle: number };
  private lastBow = NEUTRAL_BOW;

  constructor(private readonly art: GestureFrames, private readonly bow?: Sprite, private readonly stageScale = { x: 1, y: 1 }) {
    if (bow) this.rest = { x: bow.x, y: bow.y, scaleX: bow.scale.x, scaleY: bow.scale.y, angle: bow.rotation };
  }

  react(reaction: CatReaction, column = 3): void {
    let take: Take = reaction;
    if (reaction === 'pounce') {
      // The neutral head is above columns four and five in the portrait.
      if (column < 3 && this.art.has('pounce-left')) take = 'pounce-left';
      if (column >= 5 && this.art.has('pounce-right')) take = 'pounce-right';
    }
    this.active = { take, reaction: true, elapsed: 0 };
    this.quiet = 0;
  }

  update(deltaMS: number, reduced: boolean, activity: CatActivity, winAge?: number): void {
    const delta = Math.max(0, Math.min(100, deltaMS));
    if (winAge !== undefined) {
      this.reset();
      if (!reduced && this.show('innocent', frameAt(CLIPS.innocent.durations, winAge))) return;
    } else if (this.active?.recovery || activity === 'interrupted' || (!this.active?.reaction && (activity !== 'quiet' || reduced))) {
      if (!reduced && this.active && this.recover(this.active, delta)) return;
      this.reset();
    } else {
      if (this.active) this.active.elapsed += delta;
      else {
        this.quiet += delta;
        const idle = IDLES[this.nextIdle];
        if (this.quiet >= idle.wait) {
          this.active = { take: idle.take, reaction: false, elapsed: this.quiet - idle.wait };
          this.nextIdle = (this.nextIdle + 1) % IDLES.length;
          this.quiet = 0;
        }
      }
      if (this.active) {
        const { take, elapsed } = this.active;
        const clip = CLIPS[take];
        const frame = reduced ? (elapsed < REDUCED_HOLD_MS ? clip.reducedFrame : undefined) : frameAt(clip.durations, elapsed);
        if (this.show(take, frame)) return;
        this.reset();
      }
    }
    this.sprite.visible = false;
    this.dress(NEUTRAL_BOW);
  }

  // Input takes effect immediately. Finish the visible movement over a few
  // frames so a paw holding the ornament doesn't teleport back to the floor.
  private recover(active: PlayingClip, delta: number): boolean {
    if (!this.sprite.visible) return false;
    const clip = CLIPS[active.take];
    if (!active.recovery) {
      const from = frameAt(clip.durations, active.elapsed) ?? 0;
      const to = from < clip.reducedFrame ? 0 : clip.durations.length - 1;
      active.recovery = { from, to, elapsed: 0 };
    }
    const recovery = active.recovery;
    recovery.elapsed += delta;
    const duration = Math.min(150, Math.abs(recovery.to - recovery.from) * 32);
    if (recovery.elapsed >= duration) return false;
    const index = Math.round(recovery.from + (recovery.to - recovery.from) * recovery.elapsed / duration);
    return this.show(active.take, index);
  }

  private reset(): void {
    this.active = undefined;
    this.quiet = 0;
  }

  private show(take: Take, index: number | undefined): boolean {
    if (index === undefined) return false;
    const frame = this.art.get(take)?.[index];
    if (!frame) return false;
    this.sprite.texture = frame;
    this.sprite.visible = true;
    this.dress(CLIPS[take].bow?.[index] ?? NEUTRAL_BOW);
    return true;
  }

  private dress(pose: BowPose): void {
    if (!this.bow || !this.rest || pose === this.lastBow) return;
    this.lastBow = pose;
    this.bow.position.set(this.rest.x + pose.x * this.stageScale.x, this.rest.y + pose.y * this.stageScale.y);
    this.bow.scale.set(this.rest.scaleX * pose.scale, this.rest.scaleY * pose.scale);
    this.bow.rotation = this.rest.angle + pose.rotation;
  }
}
