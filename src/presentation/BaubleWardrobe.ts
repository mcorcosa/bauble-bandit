import { Container, DOMAdapter, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { BOW_TIE_COST, type CampaignWardrobeState } from '../application/CampaignProgress';
import type { CampaignAction, CampaignSession, CampaignSnapshot } from '../application/CampaignSession';
import { BANDIT_FONT, banditVignette } from './BaubleBanditHud';
import type { PolarArt } from './PolarArt';

export const BAUBLE_WARDROBE_SIZE = { width: 390, height: 448 } as const;

const INK = 0x233c38;
const CREAM = 0xfff8eb;
const GREEN = 0x245c50;

// Coordinates in the accepted 680 × 554 cat image, including its transparent margins.
const TIE = { x: 288 / 680, y: 423 / 554, width: 150 / 680, height: 82 / 554 };
let equippedTexture: Texture | undefined;


function paintBowTie(ctx: CanvasRenderingContext2D | null): void {
  if (!ctx) throw new Error('Bow tie artwork could not initialize.');

  ctx.scale(2, 2);
  // One fabric palette, with a warm highlight and a deeper red in the folds.
  const wing = (mirrored: boolean): void => {
    ctx.save();
    if (mirrored) {
      ctx.translate(150, 0);
      ctx.scale(-1, 1);
    }
    const shape = new Path2D();
    shape.moveTo(71, 33);
    shape.bezierCurveTo(58, 25, 36, 11, 19, 9);
    shape.bezierCurveTo(8, 8, 7, 21, 7, 36);
    shape.bezierCurveTo(7, 57, 8, 68, 18, 68);
    shape.bezierCurveTo(35, 68, 57, 55, 71, 49);
    shape.closePath();

    const satin = ctx.createLinearGradient(4, 8, 24, 72);
    satin.addColorStop(0, '#f17972');
    satin.addColorStop(.24, '#df4d4a');
    satin.addColorStop(.58, '#ba3237');
    satin.addColorStop(.82, '#a02a32');
    satin.addColorStop(1, '#7c2530');
    ctx.fillStyle = satin;
    ctx.fill(shape);
    ctx.clip(shape);

    const crease = ctx.createLinearGradient(23, 30, 71, 49);
    crease.addColorStop(0, '#8e233000');
    crease.addColorStop(1, '#8e2330');
    ctx.fillStyle = crease;
    ctx.beginPath();
    ctx.moveTo(17, 26);
    ctx.bezierCurveTo(39, 27, 55, 36, 72, 39);
    ctx.lineTo(72, 49);
    ctx.bezierCurveTo(59, 45, 28, 38, 17, 26);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(14, 57);
    ctx.bezierCurveTo(29, 59, 46, 52, 59, 48);
    ctx.strokeStyle = '#f7796d72';
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  };

  ctx.save();
  ctx.shadowColor = '#55212672';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#952a32';
  ctx.beginPath();
  ctx.ellipse(75, 43, 62, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  wing(false);
  wing(true);

  const knot = ctx.createLinearGradient(63, 24, 88, 59);
  knot.addColorStop(0, '#f57f72');
  knot.addColorStop(.38, '#dc4e4b');
  knot.addColorStop(1, '#9d2b37');
  ctx.fillStyle = knot;
  ctx.beginPath();
  ctx.roundRect(61, 24, 28, 30, 9);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(66, 35);
  ctx.quadraticCurveTo(67, 29, 77, 29);
  ctx.strokeStyle = '#ffada073';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function bowTieSprite(): Sprite {
  if (!equippedTexture) {
    const canvas = DOMAdapter.get().createCanvas(300, 164);
    paintBowTie(canvas.getContext('2d') as CanvasRenderingContext2D | null);
    equippedTexture = Texture.from(canvas);
  }
  const accessory = new Sprite(equippedTexture);
  accessory.anchor.set(.5);
  accessory.eventMode = 'none';
  return accessory;
}

/** Neck position in the Caught in the Lights campaign portrait. */
export function caughtLightsBowTie(): Sprite {
  const tie = bowTieSprite();
  tie.label = 'campaign-cat-bow-tie';
  tie.position.set(252.5, 120.5);
  tie.setSize(33, 18);
  tie.rotation = -.31;
  return tie;
}

function createBowTie(cat: Sprite): Sprite {
  const accessory = bowTieSprite();
  accessory.width = cat.width * TIE.width;
  accessory.height = cat.height * TIE.height;
  accessory.position.set(
    cat.x + cat.width * (TIE.x - cat.anchor.x),
    cat.y + cat.height * (TIE.y - cat.anchor.y),
  );
  accessory.visible = false;
  return accessory;
}

/** Menu-only vignette. Pass the durable wardrobe state when mounting or showing the menu. */
export function createWardrobeMenuCat(art: PolarArt) {
  const { root, cat } = banditVignette(art);
  root.label = 'wardrobe-menu-cat';
  const accessory = createBowTie(cat);
  accessory.label = 'menu-cat-bow-tie';
  root.addChild(accessory);
  return {
    root,
    setEquipped(wardrobe: CampaignWardrobeState) {
      accessory.visible = wardrobe.bowTieOwned && wardrobe.bowTieEquipped;
    },
  };
}

function label(value: string, x: number, y: number, size: number, fill = INK, wrap?: number): Text {
  const text = new Text({ text: value, style: {
    fontFamily: BANDIT_FONT, fontSize: size, fontWeight: '600', fill, wordWrap: wrap !== undefined, wordWrapWidth: wrap,
  } });
  text.anchor.set(0, .5);
  text.position.set(x, y);
  text.eventMode = 'none';
  return text;
}

const BUTTON_HEIGHT = 58;
const HALF_BUTTON = 170;
const FULL_BUTTON = 354;

class WardrobeButton extends Container {
  private readonly face = new Graphics();
  private readonly caption = label('', 0, BUTTON_HEIGHT / 2, 19);
  private readonly focusRing = new Graphics();

  constructor(id: string, onPress: () => void) {
    super({ label: id });
    this.caption.label = 'caption';
    this.caption.anchor.x = .5;
    this.eventMode = 'static';
    this.focusRing.visible = false;
    this.addChild(this.face, this.caption, this.focusRing);
    this.on('pointertap', onPress);
    this.on('pointerover', () => { this.focusRing.visible = true; });
    this.on('pointerout', () => { this.focusRing.visible = false; });
  }

  update(value: string, x: number, width: number, enabled: boolean, secondary = false): void {
    this.position.set(x, 344);
    this.hitArea = new Rectangle(0, 0, width, BUTTON_HEIGHT);
    this.eventMode = enabled ? 'static' : 'none';
    this.cursor = enabled ? 'pointer' : 'default';
    if (!enabled) this.focusRing.visible = false;
    this.face.clear().roundRect(1, 1, width - 2, BUTTON_HEIGHT - 2, 12)
      .fill(enabled ? secondary ? 0xf7eee0 : GREEN : 0xeadfcf)
      .stroke({ color: enabled ? secondary ? 0xb6b6a1 : GREEN : 0xbcb2a2, width: 1 });
    this.focusRing.clear().roundRect(2, 2, width - 4, BUTTON_HEIGHT - 4, 10)
      .stroke({ color: 0xad5147, width: 2 });
    this.caption.text = value;
    this.caption.x = width / 2;
    this.caption.style.fill = !enabled ? 0x625c4e : secondary ? GREEN : CREAM;
  }
}

/** Mount root in a Pixi Wardrobe route and fit BAUBLE_WARDROBE_SIZE within the available area. */
export class BaubleWardrobe {
  readonly root = new Container({ label: 'cat-wardrobe' });
  private readonly balance = label('', 321, 33, 17, 0x613b19);
  private readonly ownership = label('', 371, 320, 17, 0x66472f);
  private readonly status = label('', 18, 423, 16, 0x613b19, 354);
  private readonly tie: Sprite;
  private readonly preview: WardrobeButton;
  private readonly primary: WardrobeButton;
  private readonly retry: WardrobeButton;
  private previewing = false;
  private saving = false;
  private retryOffered = false;
  private message = '';

  get savePending(): boolean { return this.saving || this.retryOffered; }

  constructor(
    private readonly session: CampaignSession,
    art: PolarArt,
    private readonly onUpdate?: (snapshot: CampaignSnapshot) => void,
  ) {
    const panel = new Graphics()
      .roundRect(1, 1, 388, 446, 24).fill(CREAM).stroke({ color: 0xe4cead, width: 1 })
      .roundRect(18, 62, 354, 232, 18).fill(0xf9e2c1).stroke({ color: 0xefd6b4, width: 1 })
      .roundRect(270, 17, 102, 32, 16).fill(0xf6e5c4);
    const cat = art.sprite('companion_bandit', 252, 252 * 554 / 680);
    cat.position.set(195, 178);
    this.tie = createBowTie(cat);
    this.tie.label = 'wardrobe-bow-tie';
    this.balance.anchor.x = .5;
    this.balance.label = 'coin-balance';
    this.ownership.anchor.x = 1;
    this.ownership.label = 'ownership';
    this.status.label = 'save-status';
    this.preview = new WardrobeButton('preview', () => {
      this.previewing = !this.previewing;
      this.refresh();
    });
    this.primary = new WardrobeButton('primary', () => {
      const { bowTieOwned, bowTieEquipped } = this.session.snapshot.progress.wardrobe;
      void this.save(() => bowTieOwned ? this.session.setBowTieEquipped(!bowTieEquipped) : this.session.buyBowTie());
    });
    this.retry = new WardrobeButton('retry', () => { void this.save(() => this.session.retryPendingSave()); });
    this.root.addChild(
      panel, label('Cat Wardrobe', 18, 33, 26), this.balance, cat, this.tie,
      label('Red bow tie', 18, 320, 21), this.ownership, this.preview, this.primary, this.retry, this.status,
    );
    this.refresh();
  }

  /** Refresh when the route receives a new snapshot from the same session. */
  refresh(): void {
    if (this.root.destroyed) return;
    const snapshot = this.session.snapshot;
    const { coinBalance, unlocks, wardrobe } = snapshot.progress;
    const { bowTieOwned, bowTieEquipped } = wardrobe;
    const unlocked = unlocks.catWardrobe;
    if (!unlocked || bowTieEquipped) this.previewing = false;
    this.tie.visible = unlocked && (this.previewing || bowTieEquipped);
    this.balance.text = coinBalance === 1 ? '1 coin' : `${coinBalance} coins`;
    this.ownership.text = !bowTieOwned ? 'Not owned' : bowTieEquipped ? 'Owned · Equipped' : 'Owned · Unequipped';

    this.preview.visible = !bowTieEquipped;
    this.preview.update(this.previewing ? 'End preview' : 'Preview', 18, HALF_BUTTON, unlocked, true);
    const actionX = bowTieEquipped ? 18 : 202;
    const actionWidth = bowTieEquipped ? FULL_BUTTON : HALF_BUTTON;
    this.primary.visible = !this.retryOffered;
    this.primary.update(
      !bowTieOwned ? `Buy · ${BOW_TIE_COST} coins` : bowTieEquipped ? 'Unequip' : 'Equip',
      actionX, actionWidth, unlocked && !this.saving && (bowTieOwned || coinBalance >= BOW_TIE_COST),
    );
    this.retry.visible = this.retryOffered;
    this.retry.update('Retry save', actionX, actionWidth, !this.saving);
    this.status.text = !unlocked ? 'Clearing Level 5 opens the Wardrobe.' : this.saving ? 'Saving…' : this.message;
    this.onUpdate?.(snapshot);
  }

  private async save(action: () => Promise<CampaignAction>): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    this.refresh();
    const result = await action();
    this.saving = false;
    this.retryOffered = result.status === 'save-failed' || result.status === 'save-pending';
    if (result.status === 'save-failed') {
      this.message = `${result.error.message} Retry to check the save.`;
    } else if (result.status === 'save-pending') {
      this.message = 'A save is pending. Retry to check the save.';
    } else if (result.status === 'stale' || result.status === 'superseded') {
      this.message = 'Campaign save updated from another tab.';
    } else if (result.status === 'busy') {
      this.message = 'A save is in progress. Try again shortly.';
    } else {
      this.message = '';
    }
    this.refresh();
  }
}

