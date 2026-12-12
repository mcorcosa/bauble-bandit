import { Container, Mesh, PlaneGeometry, Rectangle, Sprite, Texture } from 'pixi.js';
import { CAT_GESTURE_ART, CAT_GESTURE_CLIPS } from './catGestureFrames';
import type { WardrobeAttachments } from './BaubleWardrobeAccessories';

export type CatTake = keyof typeof CAT_GESTURE_CLIPS;
export type PortraitArt = { body: Texture; eyes: Texture; irises: Texture; backing: Texture; lids: Texture };
type Pose = { headX: number; headY: number; pride: number; lids: number; tail: number; roll: number; lift: number; grip: number; gazeX: number; gazeY: number };
export const REST: Pose = { headX: 0, headY: 0, pride: 0, lids: 0, tail: 0, roll: 0, lift: 0, grip: 0, gazeX: 0, gazeY: 0 };
const POSES: Record<CatTake, Partial<Pose>> = {
  pocket: { headX: -4, headY: 2, roll: 1, gazeX: -10, gazeY: 1 },
  bulb: { headX: -9, headY: -3, tail: 1, lids: .45, gazeX: 1, gazeY: -2 },
  doze: { headX: -7, headY: 12, lids: 1, roll: .16, gazeX: -4, gazeY: 3 },
  pounce: { headY: 7, lift: 1, gazeX: -5, gazeY: 6 },
  'pounce-left': { headX: -8, headY: 7, lift: 1, gazeX: -20, gazeY: 6 },
  'pounce-right': { headX: 6, headY: 7, lift: 1, gazeX: 1, gazeY: 6 },
  clamp: { headX: -5, headY: 4, grip: 1, roll: .38, lids: .35, gazeX: -10, gazeY: 4 },
  innocent: {},
};
const keys = Object.keys(REST) as (keyof Pose)[];
const timing = new Map((Object.keys(CAT_GESTURE_CLIPS) as CatTake[]).map(take => {
  const { durations, reducedFrame } = CAT_GESTURE_CLIPS[take];
  const peak = durations.slice(0, reducedFrame).reduce((a, b) => a + b, 0);
  return [take, { peak, release: peak + durations[reducedFrame], end: durations.reduce<number>((a, b) => a + b, 0) }];
}));
const smooth = (t: number) => t * t * (3 - 2 * t);
const ramp = (t: number) => smooth(Math.min(1, Math.max(0, t)));
const WIN_PIVOT = { x: 590, y: 200 };
const WIN_LOCAL_X = WIN_PIVOT.x - CAT_GESTURE_ART.x;
const WIN_LOCAL_Y = WIN_PIVOT.y - CAT_GESTURE_ART.y;

export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const result = { ...a };
  for (const key of keys) result[key] += (b[key] - a[key]) * t;
  return result;
}

export function clipPose(take: CatTake, age: number, reduced = false): Pose {
  if (take === 'innocent') {
    const dip = reduced ? 0 : ramp(age/170) * (1-ramp((age-170)/280));
    const rise = reduced ? 1 : ramp((age-155)/365);
    const settle = reduced ? 1 : ramp((age-1190)/380);
    return {
      ...REST,
      pride: rise*(1-.18*settle) - .52*dip,
      lids: .38*dip + .16*rise,
      gazeX: -12*rise - 6*dip, gazeY: -3.5*rise + 3*dip,
      tail: .32*rise,
    };
  }
  const { peak, release, end } = timing.get(take)!;
  const amount = (lead: number) => reduced ? 1 : age < peak ? ramp(age / (peak * lead)) :
    1 - ramp((age - release) / (end - release));
  const result = mixPose(REST, { ...REST, ...POSES[take] }, amount(1));
  result.gazeX = (POSES[take].gazeX ?? 0) * amount(.60);
  result.gazeY = (POSES[take].gazeY ?? 0) * amount(.60);
  return result;
}

// Compact influences measured on the 912px source plate. All coordinates below
// refer to the detail whose origin is (390, 35). The tree and paper are separate.
function weight(x: number, y: number, cx: number, cy: number, rx: number, ry: number) {
  return 1 - ramp((Math.hypot((x-cx)/rx, (y-cy)/ry) - .55) / .45);
}

export function portraitTailInfluence(stageX: number, stageY: number) {
  const x = stageX - 390, y = stageY - 35;
  return weight(x,y,317,96,92,114) * (1-ramp((y-125)/82));
}

// Rotate the complete face about the upper neck. Ease into the shoulder and
// the planted paw outside the muzzle. The tail has its own articulation.
function proudWeight(x: number, y: number) {
  const jaw = 248 - .26*(x-175);
  const rightEdge = 259 + 24*ramp((y-120)/60);
  // Follow the top of the planted toes into the wider ornament. The entire
  // contact patch, including the red ring, stays in source-plate coordinates.
  const toeTop = 212 + .009*(x-94)**2;
  const plantedEdge = 133 + 25*ramp((y-232)/41);
  const contact = (1-ramp((x-plantedEdge)/32))*ramp((y-toeTop+22)/22);
  return (1-ramp((y-jaw)/74))*(1-ramp((x-rightEdge)/64))*(1-contact);
}

function proudTransform(pride: number) {
  const angle = -.23*pride;
  return { angle, c: Math.cos(angle)-1, s: Math.sin(angle), x: 2*pride, y: -13*pride };
}

/** Match headwear, glasses and the neckpiece to their individual points on the plate. */
export function winAttachmentOffset(stageX: number, stageY: number, pride: number) {
  const w = proudWeight(stageX-390, stageY-35);
  const t = proudTransform(pride), x = stageX-WIN_PIVOT.x, y = stageY-WIN_PIVOT.y;
  return { x: w*(t.c*x - t.s*y + t.x), y: w*(t.s*x + t.c*y + t.y), angle: w*t.angle };
}

function influences(x: number, y: number) {
  const head = weight(x,y,172,148,149,131) * (1-ramp((y-217)/45));
  const tail = portraitTailInfluence(x+390,y+35);
  const roll = weight(x,y,97,286,88,81);
  const wrist = weight(x,y,183,318,64,78);
  const upperArm = weight(x,y,219,264,54,57);
  return [head, tail, roll, wrist, upperArm, proudWeight(x,y)];
}

/** Three texture layers share the same deformation. The original lid/rim occludes
 * the independent iris layer, so a moving pupil never covers the muzzle or fur. */
export class CatPortrait {
  readonly root = new Container({ visible: false, eventMode: 'none' });
  readonly body: Mesh;
  private readonly skin: PlaneGeometry;
  private readonly iris: PlaneGeometry;
  private readonly rest: Float32Array;
  private readonly weights: Float32Array;
  private readonly lids: Sprite;
  private readonly lidFrames: Texture[];
  private readonly neck = influences(200,252);
  private readonly bowRest?: { x: number; y: number; rotation: number };
  private lastPose?: Pose;
  private accessories?: WardrobeAttachments;

  constructor(art: PortraitArt, private readonly bow?: Sprite, private readonly stageScale = { x: 1, y: 1 }) {
    const { width, height } = CAT_GESTURE_ART;
    const grid = { width, height, verticesX: 65, verticesY: 55 };
    this.skin = new PlaneGeometry(grid);
    this.iris = new PlaneGeometry(grid);
    // Each portrait owns its frame label. The decoded art is shared across levels.
    const body = new Texture({ source: art.body.source });
    this.body = new Mesh({ texture: body, geometry: this.skin, label: 'campaign-cat-gesture' });
    this.root.addChild(new Sprite(art.backing), new Mesh({ texture: art.eyes, geometry: this.skin }),
      new Mesh({ texture: art.irises, geometry: this.iris }), this.body);
    this.lidFrames = Array.from({ length: 16 }, (_, i) => new Texture({
      source: art.lids.source, frame: new Rectangle(i % 4 * 128, Math.floor(i / 4) * 92, 128, 92),
    }));
    this.lids = this.root.addChild(new Sprite({ texture: this.lidFrames[0], visible: false }));
    this.rest = new Float32Array(this.skin.getBuffer('aPosition').data);
    this.weights = new Float32Array(this.rest.length / 2 * 6);
    for (let i=0; i<this.rest.length; i+=2) {
      this.weights.set(influences(this.rest[i]+26,this.rest[i+1]+31), i/2*6);
    }
    if (bow) this.bowRest = { x: bow.x, y: bow.y, rotation: bow.rotation };
    this.root.once('destroyed', () => {
      this.skin.destroy();
      this.iris.destroy();
      body.destroy();
      for (const texture of this.lidFrames) texture.destroy();
    });
  }

  draw(p: Pose) {
    const previous = this.lastPose;
    if (previous && keys.every(key => previous[key] === p[key])) return;
    this.lastPose = p;
    this.fitAccessories(p);
    const skin = this.skin.getBuffer('aPosition'), iris = this.iris.getBuffer('aPosition');
    const turn = proudTransform(p.pride);
    for (let i=0,w=0; i<this.rest.length; i+=2,w+=6) {
      const head=this.weights[w], tail=this.weights[w+1], roll=this.weights[w+2];
      const wrist=this.weights[w+3], arm=this.weights[w+4];
      const rx = this.rest[i]-WIN_LOCAL_X, ry = this.rest[i+1]-WIN_LOCAL_Y, proud = this.weights[w+5];
      const x = this.rest[i] + proud*(turn.c*rx - turn.s*ry + turn.x) + head*p.headX - 18*tail*p.tail + 14*roll*p.roll
        - wrist*(4*p.lift+12*p.grip) - arm*3*p.grip;
      const y = this.rest[i+1] + proud*(turn.s*rx + turn.c*ry + turn.y) + head*p.headY
        + 7*tail*p.tail - roll*2*p.roll - wrist*(16*p.lift+5*p.grip) - arm*4*p.lift;
      skin.data[i]=x; skin.data[i+1]=y;
      iris.data[i]=x+p.gazeX; iris.data[i+1]=y+p.gazeY*(1-.65*p.lids);
    }
    skin.update(); iris.update();
    const level = Math.min(16, Math.round(p.lids * 16));
    this.lids.visible = level > 0;
    if (level > 0) {
      this.lids.texture = this.lidFrames[level-1];
      const lid = winAttachmentOffset(522,163,p.pride);
      this.lids.position.set(106 + p.headX + lid.x, 97 + p.headY + lid.y);
      this.lids.rotation = turn.angle;
    }
    if (this.bow && this.bowRest) {
      const neck = winAttachmentOffset(590.5,287.4,p.pride);
      this.bow.position.set(this.bowRest.x + (this.neck[0]*p.headX + neck.x)*this.stageScale.x,
        this.bowRest.y + (this.neck[0]*p.headY + neck.y)*this.stageScale.y);
      this.bow.rotation = this.bowRest.rotation + neck.angle;
    }
  }

  set wardrobe(view: WardrobeAttachments | undefined) {
    this.accessories = view;
    this.fitAccessories(this.lastPose ?? REST);
  }

  private fitAccessories(p: Pose) {
    this.accessories?.setPortraitPose({
      headX: p.headX, headY: p.headY,
      neckX: this.neck[0]*p.headX, neckY: this.neck[0]*p.headY,
      tailX: -18*p.tail, tailY: 7*p.tail,
      pride: p.pride,
    });
  }
}
