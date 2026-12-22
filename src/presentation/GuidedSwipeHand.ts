import { Container, FillGradient, Graphics } from 'pixi.js';

type Point = { x: number; y: number };
/** Closed-form demonstration: never animates a visible return trip. */
export function guidedHandPose(age: number, reduced = false) {
  if (reduced) return { travel: 0, alpha: 1, press: 1 };
  const t = Math.max(0, age) % 2600;
  const p = Math.max(0, Math.min(1, (t - 330) / 1050));
  return { travel: p * p * (3 - 2 * p),
    alpha: t < 1780 ? 1 : Math.max(0, 1 - (t - 1780) / 260),
    press: t < 180 ? t / 180 : t < 1650 ? 1 : Math.max(0, 1 - (t - 1650) / 390) };
}

/** Finger-tip origin is the exact contact; glove artwork extends away from the swipe. */
export class GuidedSwipeHand {
  readonly root = new Container({ label: 'guided-swipe-hand', eventMode: 'none', visible: false, zIndex: 6 });
  private readonly glove = this.root.addChild(new Container());
  private age = 0;
  private key = '';
  constructor() {
    const shadow = new Graphics().ellipse(16, 49, 25, 16).fill({ color: 0x71482f, alpha: .14 })
      .ellipse(15, 47, 20, 12).fill({ color: 0x71482f, alpha: .12 });
    const fill = new FillGradient({ start: { x: 0, y: 0 }, end: { x: 1, y: .6 },
      colorStops: [{ offset: 0, color: 0xfffdf0 }, { offset: .48, color: 0xffefd7 }, { offset: 1, color: 0xd8b78d }] });
    const body = new Graphics().moveTo(-6, 12).quadraticCurveTo(-7, 0, 0, 0)
      .quadraticCurveTo(7, 0, 7, 10).lineTo(7, 28)
      .quadraticCurveTo(14, 23, 19, 30).quadraticCurveTo(26, 26, 30, 34)
      .quadraticCurveTo(38, 31, 40, 41).lineTo(40, 49)
      .quadraticCurveTo(40, 60, 30, 67).lineTo(8, 67)
      .quadraticCurveTo(0, 61, -4, 53).lineTo(-15, 38)
      .quadraticCurveTo(-20, 29, -12, 28).quadraticCurveTo(-7, 28, -1, 38)
      .lineTo(-6, 12).closePath().fill(fill).stroke({ color: 0x8c6443, width: 1.8 });
    const seams = new Graphics().moveTo(8, 30).quadraticCurveTo(7, 39, 12, 43)
      .moveTo(19, 31).lineTo(20, 43).moveTo(30, 35).lineTo(30, 45)
      .stroke({ color: 0xb48b62, width: 1.3, cap: 'round' })
      .moveTo(-2, 10).lineTo(-1, 23).stroke({ color: 0xffffff, alpha: .8, width: 2.4, cap: 'round' });
    const cuff = new Graphics().roundRect(4, 62, 31, 15, 4).fill(0x17645f).stroke({ color: 0x104f49, width: 1.5 });
    for (let x = 9; x < 34; x += 5) cuff.moveTo(x, 65).lineTo(x, 74);
    cuff.stroke({ color: 0x71a39a, width: 1.5, cap: 'round' });
    cuff.moveTo(6, 64).lineTo(33, 64).stroke({ color: 0xd9ab61, width: 2 });
    this.glove.addChild(shadow, body, seams, cuff);
  }
  update(from: Point | undefined, to: Point | undefined, delta: number, reduced: boolean, identity = ''): void {
    if (!from || !to) { this.root.visible = false; this.key = ''; this.age = 0; return; }
    const key = `${identity}:${from.x}:${from.y}:${to.x}:${to.y}`;
    if (key !== this.key) { this.key = key; this.age = 0; }
    else this.age += Math.max(0, delta);
    const pose = guidedHandPose(this.age, reduced);
    this.root.visible = pose.alpha > 0;
    this.root.alpha = pose.alpha;
    this.root.position.set(from.x + (to.x - from.x) * pose.travel, from.y + (to.y - from.y) * pose.travel);
    const vertical = Math.abs(to.y - from.y) > Math.abs(to.x - from.x);
    this.glove.rotation = vertical ? (Math.max(from.x, to.x) > 280 ? Math.PI / 2 : -Math.PI / 2)
      : Math.max(from.y, to.y) > 280 ? Math.PI : 0;
    this.glove.scale.set(.86 + .07 * (1 - pose.press));
    // Keep horizontal edge paths inside the board without moving the contact.
    const flip = vertical ? (this.glove.rotation < 0 ? Math.min(from.y, to.y) < 40 : Math.max(from.y, to.y) > 320)
      : this.glove.rotation === 0 ? Math.max(from.x, to.x) > 320 : Math.min(from.x, to.x) < 40;
    this.glove.scale.x *= flip ? -1 : 1;
  }
}
