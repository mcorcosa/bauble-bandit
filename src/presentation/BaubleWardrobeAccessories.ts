import { Assets, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { WardrobeItemId, WardrobeSlot } from '../application/CampaignWardrobeCatalog';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { WARDROBE_ART, WARDROBE_ATLAS } from './BaubleWardrobeAccessoryArt';
import { LIGHTS_SCALE } from './BaubleCampaignEvergreen';

export type WardrobeAccessorySlot = WardrobeSlot;
export type WardrobePortraitView = 'campaign' | 'menu' | 'win' | 'loss';
export type WardrobeBeat = 'win' | 'settle';
type Point = readonly [number, number];
type Accessory = {
  cell: number; slot: WardrobeAccessorySlot; pivot: Point;
  bounds: readonly [number, number, number, number];
  fit: Fit; wornCell?: number; accent?: { cell: number; pivot: Point };
};

const PIECES = WARDROBE_ART satisfies Record<WardrobeItemId, Accessory>;

export type WardrobeAccessoryId = keyof typeof PIECES;
export type WardrobeAccessoryLoadout = Readonly<Partial<Record<WardrobeAccessorySlot, WardrobeAccessoryId | null>>>;
let loading: Promise<void> | undefined;
let frames: Texture[] | undefined;

/** Optional preload. Thumbnail and worn constructors also request the shared sheet. */
export function loadWardrobeAccessoryArt(): Promise<void> {
  if (!loading) {
    loading = Assets.load<Texture>(BAUBLE_ASSETS + 'wardrobe/accessories/bandit-accessories.webp').then(atlas => {
      const { columns, cellWidth, cellHeight, cells } = WARDROBE_ATLAS;
      frames = Array.from({ length: cells }, (_, i) => new Texture({
        source: atlas.source,
        frame: new Rectangle((i % columns) * cellWidth, Math.floor(i / columns) * cellHeight, cellWidth, cellHeight),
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

function makePiece(id: WardrobeAccessoryId, worn = false) {
  const data: Accessory = PIECES[id];
  const root = new Container({ label: 'wardrobe-accessory-' + id, eventMode: 'none' });
  root.addChild(cellSprite(worn ? data.wornCell ?? data.cell : data.cell));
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
// The board contains the half-size cat at (438,92). Both result portraits
// sample the same 448-pixel square of the master, beginning at (45,-14).
const PORTRAITS = {
  menu: { width: 680, height: 554, x: 0, y: 0, scale: 1 },
  campaign: { width: 912, height: 1622, x: 438, y: 92, scale: .5 },
  win: { width: 256, height: 256, x: -45*256/448, y: 14*256/448, scale: 256/448 },
  loss: { width: 256, height: 256, x: -45*256/448, y: 14*256/448, scale: 256/448 },
} as const;
const SLOTS: readonly WardrobeAccessorySlot[] = ['tail','neck','head','glasses'];
type WornPiece = ReturnType<typeof makePiece> & { fit: Fit };

export class WardrobeAttachments {
  readonly root = new Container({ label: 'wardrobe-attachments', eventMode: 'none' });
  private readonly pieces = new Map<WardrobeAccessorySlot, WornPiece>();
  private beat = 0;
  private winning = false;

  constructor(private readonly view: WardrobePortraitView, equipped: WardrobeAccessoryLoadout) {
    if (view === 'campaign') this.root.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.root.sortableChildren = true;
    this.setEquipped(equipped);
  }

  setEquipped(equipped: WardrobeAccessoryLoadout): void {
    const model = PORTRAITS[this.view];
    for (const [order,slot] of SLOTS.entries()) {
      const old = this.pieces.get(slot);
      const id = equipped[slot];
      if (old?.id === id) continue;
      old?.root.destroy({ children: true });
      this.pieces.delete(slot);
      if (!id || PIECES[id]?.slot !== slot) continue;
      if ((this.view === 'win' || this.view === 'loss') && (slot === 'neck' || slot === 'tail')) continue;
      const [x,y,scale,angle] = PIECES[id].fit;
      const fit: Fit = [model.x + x*model.scale, model.y + y*model.scale, scale*model.scale, angle];
      const item = { ...makePiece(id, true), fit };
      item.root.zIndex = order;
      this.root.addChild(item.root);
      this.pieces.set(slot,item);
    }
    this.place();
  }

  /** Place beside the cat sprite in its parent's local coordinates. */
  fitToSprite(cat: Sprite): void {
    if (this.view === 'campaign') return;
    const { width, height } = PORTRAITS[this.view];
    this.root.position.copyFrom(cat.position);
    this.root.pivot.set(cat.anchor.x*width, cat.anchor.y*height);
    this.root.rotation = cat.rotation;
    this.root.skew.copyFrom(cat.skew);
    this.root.scale.set(cat.width/width * Math.sign(cat.scale.x), cat.height/height * Math.sign(cat.scale.y));
    this.root.visible = cat.visible;
    this.root.alpha = cat.alpha;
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
    for (const item of this.pieces.values()) {
      const [x,y,scale,angle] = item.fit;
      item.root.position.set(x, y);
      item.root.scale.set(scale);
      item.root.rotation = angle;
      if (item.accent && item.id === 'stolen-star') item.accent.rotation = this.beat*.27;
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
