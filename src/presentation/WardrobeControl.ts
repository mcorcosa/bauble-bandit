import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import { BANDIT_FONT } from './BaubleBanditHud';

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
  detail?: string;
  selected?: boolean;
  enabled?: boolean;
  primary?: boolean;
  hint?: string;
  captionOffset?: number;
  detailInset?: number;
}

/** Persistent hit target so wallet and selection updates preserve keyboard focus. */
export class WardrobeControl extends Container {
  private readonly plate = new Graphics();
  private readonly ring = new Graphics();
  private readonly caption: Text;
  private readonly detail: Text;

  constructor(id: string, x: number, y: number, private readonly w: number, private readonly h: number,
    fontSize: number, press: () => void, private readonly thumbnail?: Container) {
    super({ label: id });
    this.position.set(x, y);
    this.hitArea = new Rectangle(0, 0, w, h);
    this.accessiblePointerEvents = 'none';
    this.caption = wardrobeText('', w / 2, h / 2, fontSize);
    this.caption.label = 'caption';
    this.caption.anchor.x = .5;
    this.detail = wardrobeText('', 10, h - 12, 14.5);
    this.detail.label = 'detail';
    this.ring.roundRect(3, 3, w - 6, h - 6, 8).stroke({ color: 0xc37923, width: 3 });
    this.ring.visible = false;
    this.addChild(this.plate, this.caption, this.detail, this.ring);
    if (thumbnail) {
      thumbnail.position.set(23, 24);
      this.addChildAt(thumbnail, 1);
      this.caption.style.wordWrap = true;
      this.caption.style.wordWrapWidth = w - 51;
      this.caption.style.lineHeight = 17;
    }
    this.on('pointertap', () => { if (this.visible && this.eventMode === 'static') press(); });
    this.on('mouseover', () => { this.ring.visible = true; });
    this.on('mouseout', () => { this.ring.visible = false; });
  }

  update({ caption, detail, selected, enabled = true, primary, hint, captionOffset = 0, detailInset = 0 }: ControlState): void {
    this.accessible = enabled && this.visible;
    this.eventMode = enabled ? 'static' : 'none';
    this.cursor = enabled ? 'pointer' : 'default';
    if (!enabled) this.ring.visible = false;
    const strong = enabled && (primary || (selected && !detail));
    const face = !enabled ? 0xeadfcf : strong ? TEAL : selected ? 0xe9f1e6 : PAPER;
    const edge = selected || strong ? TEAL : 0xccbba2;
    this.plate.clear().roundRect(1, 1, this.w - 2, this.h - 2, 10).fill(face)
      .stroke({ color: edge, width: selected ? 2.7 : 1.2 });
    this.caption.text = caption;
    this.caption.style.fill = strong ? PAPER : enabled ? INK : 0x60594c;
    this.caption.anchor.x = detail ? 0 : .5;
    this.caption.position.set(this.thumbnail ? 44 : detail ? 9 : this.w / 2 + captionOffset, detail ? 22 : this.h / 2);
    this.caption.scale.set(1);
    const maxWidth = this.w - (this.thumbnail ? 51 : 18);
    if (this.caption.width > maxWidth) this.caption.scale.set(maxWidth / this.caption.width);
    this.detail.text = detail ?? '';
    this.detail.visible = !!detail;
    this.detail.style.fill = selected ? TEAL : 0x674a32;
    this.detail.scale.set(1);
    const detailWidth = this.w - 20 - detailInset;
    if (detail && this.detail.width > detailWidth) this.detail.scale.set(detailWidth / this.detail.width, 1);
    this.accessibleTitle = this.accessibleHint = hint ?? [caption, detail, selected ? 'Selected' : ''].filter(Boolean).join(', ');
    // Pixi 8 assigns names when it creates the accessibility button. Update an
    // already focused button in place when its action changes from Buy to Equip.
    if (this._accessibleDiv) {
      this._accessibleDiv.title = this.accessibleTitle;
      this._accessibleDiv.setAttribute('aria-label', this.accessibleHint);
    }
  }
}
