import { BufferImageSource, Container, Graphics, Matrix, Text, Texture } from 'pixi.js';
import { gameLocale } from '../localization/GameLocale';
import { fitText } from './LocaleText';
import { BANDIT_CAMPAIGN_LAYOUT } from './BaubleBanditLayout';

const progress = (ms: number, start: number, duration: number) => Math.max(0, Math.min(1, (ms - start) / duration));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const BOARD = BANDIT_CAMPAIGN_LAYOUT.board;
const HEADER = { x: BOARD.x + BOARD.width / 2, y: 222, scale: .76 };

/** Sample the broad satin highlights once for this win. Linear filtering keeps the folds soft at any resolution. */
function satinTexture(milestone: boolean): Texture {
  const width = 96, height = 32;
  const pixels = new Uint8Array(width * height * 4);
  const base = milestone ? [146, 34, 52] : [10, 87, 79];
  const highlight = milestone ? [228, 87, 95] : [44, 153, 134];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1), v = y / (height - 1);
      const fold = Math.cos((u - .09 * v) * Math.PI * 3.6 - 1.8);
      const light = .20 + .31 * fold + .32 * (1 - v);
      const offset = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) pixels[offset + c] = Math.max(0, base[c] + (highlight[c] - base[c]) * light);
      pixels[offset + 3] = 255;
    }
  }
  return new Texture({ source: new BufferImageSource({ resource: pixels, width, height, format: 'rgba8unorm', scaleMode: 'linear' }) });
}

function silkFace(texture: Texture): Graphics {
  const face = new Graphics();
  const weave = new Matrix().scale(274 / texture.width, 76 / texture.height).translate(-137, -43);
  face.moveTo(-137,-29).quadraticCurveTo(-136,-32,-132,-33)
    .bezierCurveTo(-58,-45,60,-45,132,-33).quadraticCurveTo(137,-32,137,-28)
    .lineTo(137,28).quadraticCurveTo(137,33,132,32)
    .bezierCurveTo(55,20,-55,20,-132,32).quadraticCurveTo(-137,33,-137,28).closePath()
    .fill({ texture, textureSpace: 'global', matrix: weave }).stroke({ color: 0x704619, width: 2, join: 'round' })
    .moveTo(-135,-29).bezierCurveTo(-50,-45,50,-45,135,-29)
    .moveTo(-135,29).bezierCurveTo(-50,15,50,15,135,29)
    .stroke({ color: 0xefbd61, width: 3.8, cap: 'round' })
    .moveTo(-132,-28).bezierCurveTo(-52,-42,52,-42,132,-28)
    .moveTo(-132,26).bezierCurveTo(-52,12,52,12,132,26)
    .stroke({ color: 0xffe6a3, width: 1, cap: 'round' });
  for (const x of [-119,119]) {
    face.poly([x,-11, x+3.1,-4, x,3, x-3.1,-4]).fill(0xffda88);
  }
  return face;
}

function foldedTail(milestone: boolean): Graphics {
  const silk = milestone ? 0x9c263d : 0x0d6258;
  const fold = milestone ? 0x621829 : 0x073f3a;
  return new Graphics()
    .moveTo(114,-8).quadraticCurveTo(145,-9,180,-1)
    .lineTo(165,15).lineTo(178,39).quadraticCurveTo(148,35,111,46).closePath()
    .fill(silk).stroke({ color: 0x935e28, width: 1.8, join: 'round' })
    .moveTo(143,-6).quadraticCurveTo(164,-5,177,-1)
    .moveTo(137,38).lineTo(175,36).stroke({ color: 0xe9b35d, width: 2 })
    .moveTo(112,43).quadraticCurveTo(120,31,136,18).lineTo(136,30)
    .quadraticCurveTo(130,38,112,46).closePath().fill(fold)
    .moveTo(112,44).quadraticCurveTo(125,40,136,31).stroke({ color: 0xc98d40, width: 1.3 });
}

const PAPER = {
  gold: [0xffe9aa, 0xefbd58, 0xd79c3d, 0xeab04c, 0xffda7b, 0x9f682c],
  green: [0x9ab685, 0x4c8770, 0x286655, 0x397d66, 0x7aa388, 0x24584a],
} as const;

/** Five creases meet at the center of each cut-paper star. */
function paperStar(green: boolean): Graphics {
  const colors = green ? PAPER.green : PAPER.gold;
  const outline = Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 === 0 ? 1 : .47;
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  });
  const star = new Graphics().poly(outline).fill(colors[1]);
  for (let i = 0; i < 5; i++) {
    const a = outline[i * 2], b = outline[i * 2 + 1], c = outline[(i * 2 + 2) % 10];
    star.poly([0,0, a.x,a.y, b.x,b.y]).fill(colors[i]);
    star.poly([0,0, b.x,b.y, c.x,c.y]).fill(colors[(i + 2) % 5]);
  }
  star.poly(outline).stroke({ color: colors[5], width: .075, join: 'round' });
  return star;
}

const FAN = [
  { x: 0, y: -59, size: 23, green: false, tilt: .06 },
  { x: -40, y: -51, size: 14, green: true, tilt: -.29 },
  { x: 40, y: -52, size: 14, green: true, tilt: .25 },
  { x: -79, y: -49, size: 10, green: false, tilt: -.24 },
  { x: 77, y: -49, size: 9, green: false, tilt: .17 },
  { x: -65, y: 37, size: 12, green: true, tilt: -.28 },
  { x: 56, y: 39, size: 12, green: false, tilt: .33 },
  { x: 18, y: 46, size: 7, green: true, tilt: .18 },
  { x: -109, y: -51, size: 9, green: true, tilt: .24 },
  { x: 108, y: -54, size: 12, green: false, tilt: -.21 },
  { x: -21, y: 51, size: 8, green: false, tilt: -.32 },
  { x: 93, y: 42, size: 9, green: true, tilt: -.15 },
] as const;

export class CampaignWinRibbon extends Container {
  private readonly satin: Texture;
  private readonly fabric = new Container({ label: 'campaign-win-ribbon-face' });
  private readonly tails = new Container({ label: 'campaign-win-ribbon-tails' });
  private readonly lettering: Text;
  private readonly letteringScale: number;
  private readonly stars: Graphics[];
  private handoffOrigin = HEADER;
  private header = HEADER;

  constructor(milestone: boolean, resolution: number) {
    super({ label: 'campaign-win-ribbon', eventMode: 'none', visible: false });
    this.position.set(BOARD.x + BOARD.width / 2, BOARD.y + BOARD.height / 2);
    this.stars = FAN.slice(0, milestone ? FAN.length : 8).map(spec => {
      const star = paperStar(spec.green);
      star.label = 'campaign-win-paper-star';
      return this.addChild(star);
    });
    this.addChild(this.tails, this.fabric);
    const left = this.tails.addChild(foldedTail(milestone));
    left.scale.x = -1;
    this.tails.addChild(foldedTail(milestone));
    const shadow = new Graphics().moveTo(-133,-20).quadraticCurveTo(0,-44,133,-20)
      .lineTo(135,32).quadraticCurveTo(135,38,128,37)
      .quadraticCurveTo(0,12,-129,37).quadraticCurveTo(-135,38,-135,31).closePath()
      .fill({ color: 0x412d22, alpha: .24 });
    this.satin = satinTexture(milestone);
    this.fabric.addChild(shadow, silkFace(this.satin));
    this.lettering = this.addChild(new Text({
      label: 'campaign-win-headline', text: gameLocale.text('Level Clear!'), resolution, anchor: .5,
      style: { fontFamily: gameLocale.fonts(), fontWeight: '700', fontSize: 41, fill: 0xfff4d8,
        dropShadow: { color: milestone ? 0x661a25 : 0x043e37, alpha: .95, angle: Math.PI / 2, blur: 0, distance: 2 } },
    }));
    this.lettering.y = -7;
    if (typeof window !== 'undefined') fitText(this.lettering, 218, 48);
    this.letteringScale = this.lettering.scale.x;
  }

  override destroy(): void {
    if (this.destroyed) return;
    super.destroy({ children: true, context: true });
    this.satin.destroy(true);
  }

  update(age: number | undefined, reduced: boolean): void {
    this.alpha = age === undefined ? 0 : progress(age, 180, reduced ? 170 : 115);
    this.visible = this.alpha > 0;
    if (!this.visible || age === undefined) return;
    this.position.set(HEADER.x, reduced ? HEADER.y : BOARD.y + BOARD.height / 2);
    this.scale.set(reduced ? HEADER.scale : 1);
    const spread = reduced ? 1 : easeOut(progress(age, 180, 286));
    this.fabric.scale.set(.18 + .82 * spread, .72 + .28 * spread);
    const tails = reduced ? 1 : easeOut(progress(age, 211, 266));
    this.tails.scale.set(.16 + .84 * tails, .72 + .28 * tails);
    const title = reduced ? 1 : easeOut(progress(age, 258, 172));
    this.lettering.alpha = title;
    this.lettering.scale.set(this.letteringScale * (.92 + .08 * title));
    this.stars.forEach((star, i) => {
      const spec = FAN[i];
      const fan = reduced ? 1 : easeOut(progress(age, 215 + (i % 3) * 22, 234));
      star.position.set(spec.x * (.72 + .28 * fan), spec.y * fan);
      star.scale.set(spec.size * (.45 + .55 * fan));
      star.rotation = spec.tilt * fan;
      star.alpha = reduced ? 0 : 1;
    });
  }

  startHandoff(y = HEADER.y): void {
    this.handoffOrigin = { x: this.x, y: this.y, scale: this.scale.x };
    this.header = { ...HEADER, y };
  }

  dock(progress: number): void {
    const from = this.handoffOrigin;
    const eased = progress * progress * (3 - 2 * progress);
    this.position.set(from.x + (this.header.x - from.x) * eased, from.y + (this.header.y - from.y) * eased);
    this.scale.set(from.scale + (this.header.scale - from.scale) * eased);
    for (const star of this.stars) star.alpha = 1 - eased;
  }

  showHeader(y = this.header.y): void {
    this.update(500, true);
    this.position.y = y;
  }
}
