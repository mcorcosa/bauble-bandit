import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { CAT_GESTURE_CLIPS } from './catGestureFrames';

export type CatTake = keyof typeof CAT_GESTURE_CLIPS;
export type Expression = CatTake | 'blink' | 'milestone';
export type PortraitArt = Record<Expression, Texture>;
export type FacePose = { expression: Expression; amount: number };
export const REST: FacePose = { expression: 'blink', amount: 0 };
export const EXPRESSION_GRID = 5;
const ease = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

/** Each exposure is a registered paint-through of the original eye sockets
 * and muzzle. The planted character and all stage art live on the header. */
export function expressionFrames(sheet: Texture): Texture[] {
  const width = sheet.width / EXPRESSION_GRID, height = sheet.height / EXPRESSION_GRID;
  return Array.from({ length: EXPRESSION_GRID ** 2 }, (_, index) => new Texture({
    source: sheet.source,
    frame: new Rectangle(sheet.frame.x + index % EXPRESSION_GRID * width,
      sheet.frame.y + Math.floor(index / EXPRESSION_GRID) * height, width, height),
  }));
}

export function clipPose(take: CatTake, age: number, reduced = false, milestone = false): FacePose {
  const clip = CAT_GESTURE_CLIPS[take];
  const peak = clip.durations.slice(0, clip.reducedFrame).reduce((sum, duration) => sum + duration, 0);
  const hold = peak + clip.durations[clip.reducedFrame];
  const end = clip.durations.reduce<number>((sum, duration) => sum + duration, 0);
  const win = take === 'innocent';
  const expression = win && milestone ? 'milestone' : take;
  if (reduced) return { expression, amount: 1 };
  const entry = ease(age / peak);
  const release = win ? 1 : 1 - ease((age - hold) / (end - hold));
  return { expression, amount: entry * release };
}

export function mixPose(from: FacePose, to: FacePose, t: number): FacePose {
  if (from.expression === to.expression || !from.amount || !to.amount) {
    return { expression: to.amount ? to.expression : from.expression, amount: from.amount + (to.amount - from.amount) * t };
  }
  // Release the outgoing expression through its own painted breakdowns before
  // entering the new one. There is only one pair of eyes at every timestamp.
  return t < .5 ? { ...from, amount: from.amount * (1 - 2 * t) } : { ...to, amount: to.amount * (2 * t - 1) };
}

export class CatPortrait {
  readonly root = new Container({ eventMode: 'none' });
  readonly body = this.root.addChild(new Sprite({ label: 'campaign-cat-gesture', visible: false }));
  private readonly sheets = new Map<Expression, Texture[]>();

  constructor(private readonly art: PortraitArt) {
    this.root.once('destroyed', () => {
      for (const frames of this.sheets.values()) for (const texture of frames) texture.destroy();
    });
  }

  draw(pose: FacePose, label: string) {
    let frames = this.sheets.get(pose.expression);
    if (!frames) {
      frames = expressionFrames(this.art[pose.expression]);
      this.sheets.set(pose.expression, frames);
    }
    const index = Math.max(0, Math.min(frames.length - 1, Math.round(pose.amount * (frames.length - 1))));
    this.body.texture = frames[index];
    this.body.texture.label = label;
    this.body.visible = true;
  }
}
