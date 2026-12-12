import { Assets, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { WardrobeItemId, WardrobeSlot } from '../application/CampaignWardrobeCatalog';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { LIGHTS_SCALE } from './BaubleCampaignEvergreen';
import { portraitTailInfluence, headAttachmentOffset } from './CatPortrait';

export type WardrobeAccessorySlot = WardrobeSlot;
export type WardrobePortraitView = 'campaign' | 'menu' | 'win' | 'loss';
export type WardrobeBeat = 'win' | 'settle';
type Point = readonly [number, number];
type Accessory = {
  cell: number; slot: WardrobeAccessorySlot; pivot: Point;
  bounds: readonly [number, number, number, number];
  accent?: { cell: number; pivot: Point };
};

const PIECES = {
  'paper-party-crown': { cell: 0, slot: 'head', pivot: [80,81], bounds: [14,12,131,82] },
  'stocking-cap': { cell: 1, slot: 'head', pivot: [64,83], bounds: [11,14,134,83], accent: { cell: 13, pivot: [129,48] } },
  'bauble-crown': { cell: 2, slot: 'head', pivot: [80,82], bounds: [15,14,132,81] },
  'red-bow-tie': { cell: 3, slot: 'neck', pivot: [80,56], bounds: [9,20,142,72] },
  'midnight-bandana': { cell: 4, slot: 'neck', pivot: [77,46], bounds: [10,30,144,72] },
  'evergreen-scarf': { cell: 5, slot: 'neck', pivot: [72,47], bounds: [8,27,141,74] },
  'jingle-collar': { cell: 6, slot: 'neck', pivot: [80,47], bounds: [8,30,141,61], accent: { cell: 14, pivot: [81,58] } },
  'crooked-monocle': { cell: 7, slot: 'glasses', pivot: [76,51], bounds: [45,22,72,65] },
  'lookout-specs': { cell: 8, slot: 'glasses', pivot: [77,52], bounds: [0,25,160,58] },
  'frost-frames': { cell: 9, slot: 'glasses', pivot: [77,52], bounds: [0,25,160,58] },
  'peppermint-tail-cuff': { cell: 10, slot: 'tail', pivot: [80,52], bounds: [43,15,74,78] },
  'gift-ribbon-tail-bow': { cell: 11, slot: 'tail', pivot: [81,56], bounds: [20,19,116,82] },
  'stolen-star': { cell: 12, slot: 'tail', pivot: [70,26], bounds: [42,17,78,83] },
} as const satisfies Record<WardrobeItemId, Accessory>;

export type WardrobeAccessoryId = keyof typeof PIECES;
export type WardrobeAccessoryLoadout = Readonly<Partial<Record<WardrobeAccessorySlot, WardrobeAccessoryId | null>>>;
const CELLS = 15, WIDTH = 160, HEIGHT = 112;
let loading: Promise<void> | undefined;
let frames: Texture[] | undefined;

/** Optional preload. Thumbnail and worn constructors also request the shared sheet. */
export function loadWardrobeAccessoryArt(): Promise<void> {
  if (!loading) {
    loading = Assets.load<Texture>(BAUBLE_ASSETS + 'wardrobe/accessories/bandit-accessories.webp').then(atlas => {
      frames = Array.from({ length: CELLS }, (_, i) => new Texture({
        source: atlas.source,
        frame: new Rectangle((i % 4) * WIDTH * 2, Math.floor(i / 4) * HEIGHT * 2, WIDTH * 2, HEIGHT * 2),
      }));
    }).catch(() => { loading = undefined; });
  }
  return loading;
}

function cellSprite(cell: number) {
  const sprite = new Sprite({ texture: frames?.[cell] ?? Texture.EMPTY, eventMode: 'none' });
  sprite.scale.set(.5);
  if (!frames) {
    void loadWardrobeAccessoryArt().then(() => {
      if (!sprite.destroyed && frames) sprite.texture = frames[cell];
    });
  }
  return sprite;
}

function makePiece(id: WardrobeAccessoryId) {
  const data: Accessory = PIECES[id];
  const root = new Container({ label: 'wardrobe-accessory-' + id, eventMode: 'none' });
  root.addChild(cellSprite(data.cell));
  let accent: Container | undefined;
  if (data.accent) {
    accent = root.addChild(new Container({ eventMode: 'none' }));
    accent.pivot.set(...data.accent.pivot);
    accent.position.copyFrom(accent.pivot);
    accent.addChild(cellSprite(data.accent.cell));
  }
  root.pivot.set(...data.pivot);
  return { root, id, accent };
}

/** Centered at (0,0), constrained to size × size by the visible accessory bounds. */
export function createAccessoryThumbnail(id: WardrobeAccessoryId, size: number): Container {
  const { root } = makePiece(id);
  const [x,y,w,h] = PIECES[id].bounds;
  root.pivot.set(x + w/2, y + h/2);
  root.scale.set(size / Math.max(w,h));
  return root;
}

type Fit = readonly [x: number, y: number, scale: number, radians: number];
type PortraitFit = {
  width: number; height: number; head: Fit; glasses: Fit; monocle: Fit; neck?: Fit; tail?: Fit; cuff?: Fit;
};
// All placements are registered to the original untrimmed source images.
// The result cards depict the head alone, with the jaw defining the lower edge.
const FIT: Record<WardrobePortraitView, PortraitFit> = {
  campaign: {
    width: 912, height: 1622, head: [533,150,.71,-.40], glasses: [590,214,.94,-.44],
    monocle: [557,230,.95,-.40], neck: [590.5,287.4,.52,-.31], tail: [744,145,.55,.49],
    cuff: [757,231,.82,1.72],
  },
  menu: {
    width: 680, height: 554, head: [230,128,1.08,-.24], glasses: [272,282,1.78,-.29],
    monocle: [200,303,1.58,-.26], neck: [288,423,1,0], tail: [579,165,1.20,.53],
    cuff: [626,224,1.48,1.30],
  },
  win: {
    width: 320, height: 320, head: [142,88,.97,-.24], glasses: [177,185,1.45,-.20],
    monocle: [122,196,1.23,-.27],
  },
  loss: {
    width: 320, height: 320, head: [172,68,1.02,.08], glasses: [173,166,1.29,-.06],
    monocle: [124,170,1.19,-.17],
  },
};

type AttachmentPose = {
  pride?: number;
  turn?: number;
  headX: number; headY: number; neckX: number; neckY: number; tailX: number; tailY: number;
};
const REST: AttachmentPose = { headX: 0, headY: 0, neckX: 0, neckY: 0, tailX: 0, tailY: 0 };
const SLOTS: readonly WardrobeAccessorySlot[] = ['tail','neck','head','glasses'];
type WornPiece = ReturnType<typeof makePiece> & { fit: Fit; tailInfluence: number };

export class WardrobeAttachments {
  readonly root = new Container({ label: 'wardrobe-attachments', eventMode: 'none' });
  private readonly pieces = new Map<WardrobeAccessorySlot, WornPiece>();
  private pose = REST;
  private beat = 0;
  private winning = false;

  constructor(private readonly view: WardrobePortraitView, equipped: WardrobeAccessoryLoadout) {
    if (view === 'campaign') this.root.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.root.sortableChildren = true;
    this.setEquipped(equipped);
  }

  setEquipped(equipped: WardrobeAccessoryLoadout): void {
    const model = FIT[this.view];
    for (const [order,slot] of SLOTS.entries()) {
      const old = this.pieces.get(slot);
      const id = equipped[slot];
      if (old?.id === id) continue;
      old?.root.destroy({ children: true });
      this.pieces.delete(slot);
      if (!id || PIECES[id]?.slot !== slot) continue;
      const fit = id === 'crooked-monocle' ? model.monocle : id === 'peppermint-tail-cuff' ? model.cuff : model[slot];
      if (!fit) continue;
      const tailInfluence = this.view === 'campaign' && slot === 'tail' ? portraitTailInfluence(fit[0],fit[1]) : 0;
      const item = { ...makePiece(id), fit, tailInfluence };
      item.root.zIndex = order;
      this.root.addChild(item.root);
      this.pieces.set(slot,item);
    }
    this.place();
  }

  /** Place beside the cat sprite in its parent's local coordinates. */
  fitToSprite(cat: Sprite): void {
    if (this.view === 'campaign') return;
    const { width, height } = FIT[this.view];
    this.root.position.copyFrom(cat.position);
    this.root.pivot.set(cat.anchor.x*width, cat.anchor.y*height);
    this.root.rotation = cat.rotation;
    this.root.skew.copyFrom(cat.skew);
    this.root.scale.set(cat.width/width * Math.sign(cat.scale.x), cat.height/height * Math.sign(cat.scale.y));
    this.root.visible = cat.visible;
    this.root.alpha = cat.alpha;
  }

  /** Native stage-pixel offsets from the same head, neck and tail deformation as the fur. */
  setPortraitPose(pose: AttachmentPose): void {
    this.pose = pose;
    this.place();
  }

  /** Absolute age of this one-shot beat. Zero and reduced motion both give the fitted rest pose. */
  update(beatAgeMs: number, reduced: boolean, beat: WardrobeBeat): void {
    const t = Math.min(1, Math.max(0, beatAgeMs / 540));
    const amount = reduced || t === 1 ? 0 : Math.sin(t*2*Math.PI) * (1-t)**1.6;
    if (this.beat === amount && this.winning === (beat === 'win')) return;
    this.beat = amount;
    this.winning = beat === 'win';
    this.place();
  }

  private place(): void {
    const p = this.pose;
    for (const [slot,item] of this.pieces) {
      const [x,y,scale,angle] = item.fit;
      const dx = slot === 'tail' ? p.tailX*item.tailInfluence : slot === 'neck' ? p.neckX : p.headX;
      const dy = slot === 'tail' ? p.tailY*item.tailInfluence : slot === 'neck' ? p.neckY : p.headY;
      item.root.position.set(x+dx, y+dy);
      item.root.scale.set(scale);
      item.root.rotation = angle;
      if ((p.pride || p.turn) && slot !== 'tail') {
        const turn = headAttachmentOffset(x, y, p.pride ?? 0, p.turn ?? 0);
        const follow = slot === 'neck' ? .50 : 1;
        item.root.position.set(x+dx+follow*turn.x, y+dy+follow*turn.y);
        item.root.rotation += follow*turn.angle;
      }
      if (item.id === 'peppermint-tail-cuff') item.root.scale.x *= .62;
      if (item.id === 'stolen-star') {
        item.root.position.x -= 9*scale;
        item.root.rotation = angle - .49 + this.beat*.27;
      }
      if (item.id === 'gift-ribbon-tail-bow') item.root.rotation -= .48;
      if (item.accent && item.id === 'stocking-cap') {
        const bounce = this.winning ? this.beat : 0;
        item.accent.position.y = item.accent.pivot.y - bounce*4;
        item.accent.rotation = bounce*.20;
      }
      if (item.accent && item.id === 'jingle-collar') item.accent.rotation = this.beat*.38;
    }
  }
}

export function createWardrobeAttachments(view: WardrobePortraitView, equipped: WardrobeAccessoryLoadout) {
  return new WardrobeAttachments(view, equipped);
}
