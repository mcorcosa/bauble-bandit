import { Container, Graphics, Rectangle, Text, type FederatedPointerEvent } from 'pixi.js';
import { BANDIT_FONT } from './BaubleBanditHud';
import { coinAmount, walletCoin } from './BaubleCurrency';

const INK = 0x233c38, TEAL = 0x245c50, PAPER = 0xfff8eb;

export function wardrobeText(value: string, x: number, y: number, size: number, fill = INK): Text {
  const text = new Text({ text: value, resolution: 2, eventMode: 'none',
    style: { fontFamily: BANDIT_FONT, fontSize: size, fontWeight: '600', fill } });
  text.anchor.set(0, .5);
  text.position.set(x, y);
  return text;
}

interface ControlState {
  caption: string;
  itemState?: 'Locked' | 'Unlocked' | 'Bought' | 'Equipped';
  amount?: number;
  locked?: boolean;
  selected?: boolean;
  enabled?: boolean;
  primary?: boolean;
  hint?: string;
}

/** Persistent hit target so wallet and selection updates preserve keyboard focus. */
export class WardrobeControl extends Container {
  private readonly plate = new Graphics();
  private readonly ring = new Graphics();
  private readonly caption: Text;
  private readonly amount = wardrobeText('', 0, 0, 15, 0x613b19);
  private readonly coin = walletCoin();
  private readonly tick = new Graphics({ label: 'equip-tick', eventMode: 'none' });
  private readonly itemState = wardrobeText('', 10, 0, 14);
  private readonly lock = new Graphics({ label: 'wardrobe-padlock', eventMode: 'none' })
    .moveTo(-4.3, -1.5).lineTo(-4.3, -5)
    .quadraticCurveTo(-4.3, -9, 0, -9).quadraticCurveTo(4.3, -9, 4.3, -5).lineTo(4.3, -1.5)
    .stroke({ color: 0x644a38, width: 2, cap: 'round' })
    .roundRect(-7, -2.7, 14, 11, 2.8).fill(0x644a38)
    .circle(0, 2, 1.4).fill(0xfff8eb).roundRect(-.65, 2, 1.3, 3.3, .65).fill(0xfff8eb);

  constructor(id: string, x: number, y: number, private readonly w: number, private readonly h: number,
    fontSize: number, press: (event: FederatedPointerEvent) => void, private readonly thumbnail?: Container) {
    super({ label: id });
    this.position.set(x, y);
    this.hitArea = new Rectangle(0, 0, w, h);
    this.accessiblePointerEvents = 'none';
    this.caption = wardrobeText('', w / 2, h / 2, fontSize);
    this.caption.label = 'caption';
    this.caption.anchor.x = .5;
    this.amount.label = 'coin-amount';
    this.itemState.label = 'item-state';
    this.amount.anchor.x = 1;
    this.coin.scale.set(.76);
    this.tick.position.set(w - 17, 22);
    this.itemState.y = h - 12;
    this.ring.roundRect(3, 3, w - 6, h - 6, 8).stroke({ color: 0xc37923, width: 3 });
    this.ring.visible = false;
    this.addChild(this.plate, this.caption, this.itemState, this.coin, this.amount, this.tick, this.lock, this.ring);
    if (thumbnail) {
      thumbnail.position.set(23, 24);
      this.addChildAt(thumbnail, 1);
      this.caption.style.wordWrap = true;
      this.caption.style.wordWrapWidth = w - 76;
      this.caption.style.lineHeight = 16;
    }
    this.on('pointertap', event => { if (this.visible && this.eventMode === 'static') press(event); });
    this.on('mouseover', () => { this.ring.visible = true; });
    this.on('mouseout', () => { this.ring.visible = false; });
  }

  update({ caption, itemState, amount, selected, enabled = true, primary, hint, locked = itemState === 'Locked' }: ControlState): void {
    this.accessible = (enabled || (locked && !!primary)) && this.visible;
    this.tabIndex = enabled ? 0 : -1;
    this.eventMode = enabled ? 'static' : 'none';
    this.cursor = enabled ? 'pointer' : 'default';
    if (!enabled) this.ring.visible = false;
    const strong = enabled && !!primary;
    const face = !enabled ? 0xeadfcf : strong ? TEAL : selected ? 0xe5f0e5 : itemState === 'Locked' ? 0xf2e5d6 : PAPER;
    const edge = selected || strong ? TEAL : 0xccbba2;
    this.plate.clear().roundRect(1, 1, this.w - 2, this.h - 2, 10).fill(face)
      .stroke({ color: edge, width: selected ? 2.7 : 1.2 });
    this.caption.text = caption;
    this.caption.style.fill = strong ? PAPER : enabled ? INK : 0x60594c;
    this.caption.anchor.x = itemState ? 0 : .5;
    this.caption.position.set(itemState ? 43 : this.w / 2, itemState ? 23 : this.h / 2);
    this.caption.scale.set(1);
    const maxWidth = this.w - (this.thumbnail ? 76 : 18);
    if (this.caption.width > maxWidth) this.caption.scale.set(maxWidth / this.caption.width);
    this.itemState.visible = !!itemState && !locked;
    this.itemState.text = itemState ?? '';
    this.itemState.style.fill = itemState === 'Bought' ? 0x724b18 : TEAL;
    this.lock.visible = locked;
    this.lock.position.set(itemState ? this.w - 17 : this.w / 2, this.h / 2);
    this.lock.scale.set(itemState ? 1 : 1.35);
    this.tick.visible = !!itemState && !locked;
    this.tick.clear();
    if (this.tick.visible) {
      const equipped = itemState === 'Equipped';
      this.tick.circle(0, 0, 8).fill(equipped ? TEAL : PAPER)
        .stroke({ color: equipped ? TEAL : 0xa5957d, width: 1.1 });
      if (equipped) this.tick.moveTo(-3.5, 0).lineTo(-.8, 2.8).lineTo(4, -2.6)
        .stroke({ color: PAPER, width: 1.6, cap: 'round', join: 'round' });
    }
    this.coin.visible = this.amount.visible = amount !== undefined;
    if (amount !== undefined) {
      this.amount.text = coinAmount(amount);
      this.amount.style.fill = strong ? PAPER : 0x613b19;
      const priceWidth = this.amount.width + 19;
      this.amount.position.set(itemState ? this.w - 10 : (this.w + this.caption.width + 12 + priceWidth) / 2,
        itemState ? this.h - 12 : this.h / 2);
      this.coin.position.set(this.amount.x - this.amount.width - 11, this.amount.y);
      if (!itemState) this.caption.x = (this.w - 12 - priceWidth) / 2;
    }
    this.accessibleTitle = this.accessibleHint = hint ?? [caption, selected ? 'Selected' : ''].filter(Boolean).join(', ');
    // Pixi 8 assigns names when it creates the accessibility button. Update an
    // already focused button in place when its action changes from Buy to Equip.
    if (this._accessibleDiv) {
      this._accessibleDiv.title = this.accessibleTitle;
      this._accessibleDiv.setAttribute('aria-label', this.accessibleHint);
      this._accessibleDiv.setAttribute('aria-disabled', String(!enabled));
    }
  }
}
