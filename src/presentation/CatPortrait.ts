import { Container, Mesh, PlaneGeometry, Rectangle, Sprite, Texture } from 'pixi.js';
import { CAT_GESTURE_ART, CAT_GESTURE_CLIPS } from './catGestureFrames';
import { CatForelimbs } from './CatForelimbs';
import type { WardrobeAttachments } from './BaubleWardrobeAccessories';

export type CatTake = keyof typeof CAT_GESTURE_CLIPS;
export type PortraitArt = { body: Texture; eyes: Texture; irises: Texture; backing: Texture; lids: Texture; parts: Texture };
export const REST = {
  headX: 0, headY: 0, turn: 0, pride: 0, lids: 0, tail: 0, roll: 0, grip: 0,
  reachX: 0, reachY: 0, wrist: 0, palm: 0, gazeX: 0, gazeY: 0, smile: 0,
};
type Pose = typeof REST;
const POSES: Record<CatTake, Partial<Pose>> = {
  pocket: { headX: -4, headY: -2, turn: -.085, roll: 1, gazeX: -16, gazeY: 1, smile: .85, lids: .26 },
  bulb: { headX: -9, headY: -3, turn: -.04, tail: 1, lids: .45, gazeX: 1, gazeY: -2 },
  doze: { headX: -7, headY: 12, lids: 1, gazeX: -4, gazeY: 3 },
  pounce: { headY: 11, turn: .13, reachX: 3, reachY: -44, wrist: -.15, gazeX: -10, gazeY: 8, smile: .40 },
  'pounce-left': { headX: -13, headY: 8, turn: .22, reachX: -45, reachY: -33, wrist: -.53, gazeX: -21, gazeY: 6, lids: .11, smile: .50 },
  'pounce-right': { headX: 13, headY: 8, turn: .065, reachX: 67, reachY: -32, wrist: .50, gazeX: 2, gazeY: 7, lids: .11, smile: .50 },
  clamp: {
    headX: -8, headY: 7, turn: .09, grip: 1, roll: .42, reachX: -36, reachY: -43,
    wrist: -.62, lids: .46, gazeX: -16, gazeY: 4, smile: 1.10
  },
  innocent: {},
};
const keys = Object.keys(REST) as (keyof Pose)[];
const timing = new Map((Object.keys(CAT_GESTURE_CLIPS) as CatTake[]).map(take => {
  const { durations, reducedFrame } = CAT_GESTURE_CLIPS[take];
  const peak = durations.slice(0, reducedFrame).reduce((a, b) => a + b, 0);
  return [take, { peak, release: peak + durations[reducedFrame], end: durations.reduce<number>((a, b) => a + b, 0) }];
}));
const ramp = (n: number) => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t); };
export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const result = { ...a };
  for (const key of keys) result[key] += (b[key] - a[key]) * t;
  return result;
}

export function clipPose(take: CatTake, age: number, reduced = false): Pose {
  if (take === 'innocent') {
    const dip = reduced ? 0 : ramp(age / 170) * (1 - ramp((age - 170) / 280));
    const rise = reduced ? 1 : ramp((age - 155) / 365);
    const settle = reduced ? 1 : ramp((age - 1190) / 380);
    const raised = reduced ? 0 : rise * (1 - ramp((age - 1100) / 460));
    const wave = Math.sin(2 * Math.PI * ramp((age - 500) / 620)) * raised;
    return {
      ...REST, pride: rise * (1 - .18 * settle) - .52 * dip,
      lids: .38 * dip + .18 * rise, gazeX: -12 * rise - 6 * dip, gazeY: -3.5 * rise + 3 * dip, tail: .32 * rise,
      reachX: 97 * raised + 7 * wave, reachY: -61 * raised, wrist: .46 * raised + .49 * wave, palm: raised, smile: 1.22 * rise
    };
  }
  const { peak, release, end } = timing.get(take)!;
  const entry = (start: number, finish: number) => reduced ? 1 : ramp((age - start) / (finish - start));
  const leave = reduced ? 1 : 1 - ramp((age - release) / (end - release));
  const target = { ...REST, ...POSES[take] };
  const pose = mixPose(REST, target, entry(0, peak) * leave);
  const reach = entry(peak * .27, peak) * leave;
  pose.reachX = target.reachX * reach;
  pose.reachY = target.reachY * reach;
  pose.wrist = target.wrist * reach;
  pose.gazeX = target.gazeX * entry(0, peak * .46) * leave;
  pose.gazeY = target.gazeY * entry(0, peak * .46) * leave;
  if (take === 'pocket') {
    pose.roll = entry(145, peak) * leave;
    const glance = reduced ? 0 : ramp(age / 108) * (1 - ramp((age - 230) / 235));
    pose.headY += 7 * glance;
    pose.gazeY += 6 * glance;
    pose.smile = target.smile * entry(peak * .70, peak) * leave;
  } else if (take.startsWith('pounce') || take === 'clamp') {
    const ready = reduced ? 0 : ramp(age / (peak * .28)) * (1 - ramp((age - peak * .28) / (peak * .42)));
    pose.headY -= 6 * ready;
    pose.lids += .32 * ready;
    pose.reachY += 4 * ready;
    pose.smile = target.smile * entry(peak * .62, peak) * leave;
  }
  return pose;
}

export function portraitTailInfluence(stageX: number, stageY: number) {
  const x = stageX - 390, y = stageY - 35;
  return (1 - ramp((Math.hypot((x - 317) / 92, (y - 96) / 114) - .55) / .45)) * (1 - ramp((y - 125) / 82));
}

/** Stage coordinates of the head's common pivot. Glasses, hats, lids, irises
 * and muzzle use this same turn. The neck shares part of the displacement. */
export function headAttachmentOffset(x: number, y: number, pride: number, turn: number) {
  const angle = turn - .23 * pride, c = Math.cos(angle) - 1, s = Math.sin(angle);
  return { x: c * (x - 590) - s * (y - 200) + 2 * pride, y: s * (x - 590) + c * (y - 200) - 13 * pride, angle };
}

function axis(size: number, fineFrom: number, fineTo: number) {
  const values = [0];
  for (let n = 0; n < size;) {
    n = Math.min(size, n + (n >= fineFrom && n < fineTo ? 2 : 7));
    values.push(n);
  }
  return values;
}

/** One continuous face texture. The smile lifts the corners of the original
 * mouth and cheek on a locally denser mesh, with the original nose untouched. */
export class CatPortrait {
  readonly root = new Container({ eventMode: 'none' });
  readonly body: Mesh;
  readonly restingHead: Mesh;
  private readonly skin: PlaneGeometry;
  private readonly iris: PlaneGeometry;
  private readonly limbs: CatForelimbs;
  private readonly rest: Float32Array;
  private readonly smileDelta: Float32Array;
  private readonly lids: Sprite;
  private readonly lidFrames: Texture[];
  private readonly bowRest?: { x: number; y: number; rotation: number };
  private lastPose?: Pose;
  private accessories?: WardrobeAttachments;

  constructor(art: PortraitArt, private readonly bow?: Sprite, private readonly stageScale = { x: 1, y: 1 }) {
    const { width, height } = CAT_GESTURE_ART;
    const xs = axis(width, 175, 229), ys = axis(height, 165, 204);
    const grid = { width, height, verticesX: xs.length, verticesY: ys.length };
    this.skin = new PlaneGeometry(grid);
    this.iris = new PlaneGeometry(grid);
    for (const geometry of [this.skin, this.iris]) {
      const pos = geometry.getBuffer('aPosition'), uv = geometry.getBuffer('aUV');
      let i = 0;
      for (const y of ys) for (const x of xs) {
        pos.data[i] = x;
        uv.data[i++] = x / width;
        pos.data[i] = y;
        uv.data[i++] = y / height;
      }
      pos.update();
      uv.update();
    }
    const body = new Texture({ source: art.body.source });
    this.body = new Mesh({ texture: body, geometry: this.skin, label: 'campaign-cat-gesture' });
    this.root.addChild(new Sprite(art.backing));
    this.limbs = new CatForelimbs(this.root, art.parts, portraitTailInfluence);
    this.root.addChild(new Mesh({ texture: art.eyes, geometry: this.skin }), new Mesh({ texture: art.irises, geometry: this.iris }), this.body);
    this.restingHead = this.root.addChild(new Mesh({ texture: body, geometry: this.skin }));
    this.lidFrames = Array.from({ length: 16 }, (_, i) => new Texture({ source: art.lids.source, frame: new Rectangle(i % 4 * 128, Math.floor(i / 4) * 92, 128, 92) }));
    this.lids = this.root.addChild(new Sprite({ texture: this.lidFrames[0], visible: false }));
    this.limbs.bringHoldingPawForward(this.root);
    this.rest = Float32Array.from(this.skin.getBuffer('aPosition').data);
    this.smileDelta = new Float32Array(this.rest.length);
    for (let i = 0; i < this.rest.length; i += 2) {
      const x = this.rest[i] + 26 - 225, y = this.rest[i + 1] + 31 - 213;
      const weight = Math.exp(-.65 * ((x / 18) ** 2 + (y / 13) ** 2)) * ramp((y + 15) / 9);
      this.smileDelta[i] = weight * (.90 * x + 1.6);
      this.smileDelta[i + 1] = weight * (-.47 * y - .047 * x * x - .21 * x + 1);
    }
    if (bow) this.bowRest = { x: bow.x, y: bow.y, rotation: bow.rotation };
    this.root.once('destroyed', () => {
      this.skin.destroy();
      this.iris.destroy();
      body.destroy();
      for (const t of this.lidFrames) t.destroy();
    });
  }

  draw(p: Pose) {
    if (this.lastPose && keys.every(k => this.lastPose![k] === p[k])) return;
    this.lastPose = p;
    this.fitAccessories(p);
    this.limbs.draw(p);
    const turn = p.turn - .23 * p.pride, c = Math.cos(turn), s = Math.sin(turn);
    const skin = this.skin.getBuffer('aPosition'), iris = this.iris.getBuffer('aPosition');
    const hx = p.headX + 2 * p.pride, hy = p.headY - 13 * p.pride;
    const gx = p.gazeX, gy = p.gazeY * (1 - .65 * p.lids);
    for (let i = 0; i < this.rest.length; i += 2) {
      const x = this.rest[i] - 174 + this.smileDelta[i] * p.smile, y = this.rest[i + 1] - 134 + this.smileDelta[i + 1] * p.smile;
      skin.data[i] = 174 + c * x - s * y + hx;
      skin.data[i + 1] = 134 + s * x + c * y + hy;
      iris.data[i] = skin.data[i] + c * gx - s * gy;
      iris.data[i + 1] = skin.data[i + 1] + s * gx + c * gy;
    }
    skin.update();
    iris.update();
    const level = Math.min(16, Math.round(p.lids * 16));
    this.lids.visible = level > 0;
    if (level > 0) {
      this.lids.texture = this.lidFrames[level - 1];
      const lid = headAttachmentOffset(522, 163, p.pride, p.turn);
      this.lids.position.set(106 + p.headX + lid.x, 97 + p.headY + lid.y);
      this.lids.rotation = turn;
    }
    if (this.bow && this.bowRest) {
      const n = headAttachmentOffset(590.5, 287.4, p.pride, p.turn);
      this.bow.position.set(this.bowRest.x + .50 * (p.headX + n.x) * this.stageScale.x, this.bowRest.y + .50 * (p.headY + n.y) * this.stageScale.y);
      this.bow.rotation = this.bowRest.rotation + .50 * n.angle;
    }
  }

  set wardrobe(view: WardrobeAttachments | undefined) {
    this.accessories = view;
    this.fitAccessories(this.lastPose ?? REST);
  }
  private fitAccessories(p: Pose) {
    this.accessories?.setPortraitPose({
      headX: p.headX, headY: p.headY, neckX: .50 * p.headX, neckY: .50 * p.headY,
      tailX: -18 * p.tail, tailY: 7 * p.tail, pride: p.pride, turn: p.turn
    });
  }
}
