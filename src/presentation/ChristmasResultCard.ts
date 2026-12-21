import { Container, DOMAdapter, FillGradient, Graphics, GraphicsContext, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import type { LayoutRect } from './layout';

const gold = new FillGradient({ start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: 'local', colorStops: [
  { offset: 0, color: 0xb47c39 }, { offset: .19, color: 0xf6d88c }, { offset: .45, color: 0xc28b47 },
  { offset: .72, color: 0xffe6a3 }, { offset: 1, color: 0xa3692b },
] });
const pine = new FillGradient({ start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: 'local', colorStops: [
  { offset: 0, color: 0x163b2b }, { offset: .44, color: 0x315e45 }, { offset: .77, color: 0x1b4333 }, { offset: 1, color: 0x0d291f },
] });
const scarlet = new FillGradient({ start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: 'local', colorStops: [
  { offset: 0, color: 0x792532 }, { offset: .45, color: 0xe8756b }, { offset: .7, color: 0xb63b49 }, { offset: 1, color: 0x792537 },
] });
const berry = new FillGradient({ type: 'radial', center: { x: .30, y: .25 }, outerCenter: { x: .54, y: .59 },
  innerRadius: 0, outerRadius: .65, textureSpace: 'local', colorStops: [
    { offset: 0, color: 0xf78e77 }, { offset: .32, color: 0xe44c45 }, { offset: .68, color: 0xb2293b }, { offset: 1, color: 0x792337 },
  ] });
const bulb = new FillGradient({ type: 'radial', center: { x: .32, y: .27 }, outerCenter: { x: .50, y: .55 },
  innerRadius: 0, outerRadius: .66, textureSpace: 'local', colorStops: [
    { offset: 0, color: 0xfff8d7 }, { offset: .35, color: 0xffe9a1 }, { offset: .72, color: 0xedb850 }, { offset: 1, color: 0xb76e26 },
  ] });

function leafContext(light: number, middle: number, dark: number): GraphicsContext {
  const gradient = new FillGradient({ start: { x: .15, y: 0 }, end: { x: .68, y: 1 }, textureSpace: 'local', colorStops: [
    { offset: 0, color: dark }, { offset: .27, color: light }, { offset: .50, color: middle },
    { offset: .88, color: dark }, { offset: 1, color: 0x253d28 },
  ] });
  const leaf = new GraphicsContext()
    .moveTo(0, 1).bezierCurveTo(8, -5, 23, -5, 31, -1).quadraticCurveTo(38, 2, 33, 5)
    .bezierCurveTo(25, 10, 8, 7, 0, 1).fill({ color: 0x142c21, alpha: .58 })
    .moveTo(0, 0).bezierCurveTo(7, -6.8, 23, -7, 31, -3).quadraticCurveTo(37, 0, 32, 3.8)
    .bezierCurveTo(22, 8, 8, 5, 0, 0).fill(gradient)
    .moveTo(4, -.4).quadraticCurveTo(18, -4.7, 29, -1.5)
    .stroke({ color: light, width: .75, alpha: .36, cap: 'round' });
  return leaf;
}

let leaves: readonly GraphicsContext[] | undefined;
function foliageArt(): readonly GraphicsContext[] {
  return leaves ??= [leafContext(0x9caa6d, 0x65834c, 0x365438),
    leafContext(0x829e62, 0x547b49, 0x2d5239), leafContext(0x76935b, 0x466b44, 0x294831)];
}
const LEAF_DENSITY = 4;
const LEAF_WIDTH = 44;
const LEAF_HEIGHT = 24;
let leafTextures: readonly Texture[] | undefined;

/** A tiny shared paint atlas keeps the soft leaf relief in native colour at any screen scale. */
function sculptedLeafArt(): readonly Texture[] | undefined {
  if (leafTextures || typeof window === 'undefined') return leafTextures;
  const canvas = DOMAdapter.get().createCanvas(LEAF_WIDTH * LEAF_DENSITY * 3, LEAF_HEIGHT * LEAF_DENSITY);
  const paint = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!paint) return undefined;
  const palettes = [
    ['#a7b67c', '#839861', '#5b7d4a', '#34543a'],
    ['#a0b674', '#72945a', '#537749', '#2f5037'],
    ['#93aa72', '#688650', '#466b43', '#294a35'],
  ];
  palettes.forEach(([light, upper, middle, dark], i) => {
    paint.save();
    paint.scale(LEAF_DENSITY, LEAF_DENSITY);
    paint.translate(i * LEAF_WIDTH + 5, 12);
    const path = () => {
      paint.beginPath(); paint.moveTo(0, 0);
      paint.bezierCurveTo(7, -6.8, 23, -7, 31, -3);
      paint.quadraticCurveTo(37, 0, 32, 3.8);
      paint.bezierCurveTo(22, 8, 8, 5, 0, 0); paint.closePath();
    };
    paint.save(); paint.translate(.5, 1.2); paint.shadowColor = '#10281f98'; paint.shadowBlur = 1.8;
    path(); paint.fillStyle = '#203b27aa'; paint.fill(); paint.restore();
    path();
    const shade = paint.createLinearGradient(0, -7, 0, 7);
    shade.addColorStop(0, upper); shade.addColorStop(.24, light); shade.addColorStop(.53, middle);
    shade.addColorStop(.89, dark); shade.addColorStop(1, '#203b2a');
    paint.fillStyle = shade; paint.fill();
    paint.save(); path(); paint.clip();
    const sheen = paint.createRadialGradient(15, -3.1, 0, 17, -2, 20);
    sheen.addColorStop(0, '#d4dda250'); sheen.addColorStop(.42, '#c6d59130'); sheen.addColorStop(1, '#c6d59100');
    paint.fillStyle = sheen; paint.fillRect(0, -8, 36, 16);
    const base = paint.createLinearGradient(0, 0, 10, 0);
    base.addColorStop(0, '#172f22ad'); base.addColorStop(1, '#172f2200');
    paint.fillStyle = base; paint.fillRect(0, -8, 12, 16);
    paint.restore();
    path(); paint.strokeStyle = '#193b2862'; paint.lineWidth = .40; paint.stroke();
    paint.restore();
  });
  const atlas = Texture.from(canvas);
  leafTextures = palettes.map((_, i) => new Texture({ source: atlas.source,
    frame: new Rectangle(i * LEAF_WIDTH * LEAF_DENSITY, 0, LEAF_WIDTH * LEAF_DENSITY, LEAF_HEIGHT * LEAF_DENSITY) }));
  return leafTextures;
}

/** Prepare the shared sculpted foliage before a campaign board reveals its result. */
export const preloadChristmasCard = () => Promise.resolve(sculptedLeafArt() ?? foliageArt());

function plaque(g: Graphics, { x, y, width: w, height: h }: LayoutRect): Graphics {
  return g.moveTo(x + w * .16, y).bezierCurveTo(x + w * .30, y, x + w * .29, y - 12, x + w * .50, y - 13)
    .bezierCurveTo(x + w * .71, y - 12, x + w * .70, y, x + w * .84, y).quadraticCurveTo(x + w * .96, y - 1, x + w * .97, y + 21)
    .quadraticCurveTo(x + w, y + 24, x + w, y + 44).lineTo(x + w, y + h - 36)
    .quadraticCurveTo(x + w, y + h - 16, x + w * .96, y + h - 13).quadraticCurveTo(x + w * .94, y + h, x + w * .87, y + h)
    .lineTo(x + w * .13, y + h).quadraticCurveTo(x + w * .06, y + h, x + w * .04, y + h - 13)
    .quadraticCurveTo(x, y + h - 16, x, y + h - 36).lineTo(x, y + 44)
    .quadraticCurveTo(x, y + 24, x + w * .03, y + 21).quadraticCurveTo(x + w * .04, y - 1, x + w * .16, y).closePath();
}
function inset(r: LayoutRect, n: number): LayoutRect { return { x: r.x + n, y: r.y + n, width: r.width - 2 * n, height: r.height - 2 * n }; }
function shifted(r: LayoutRect, dx: number, dy: number): LayoutRect { return { ...r, x: r.x + dx, y: r.y + dy }; }

/** A continuous sculpted garland follows the curved gold shoulders into tapered individual sprays. */
export class ChristmasResultCard {
  readonly root = new Container({ label: 'campaign-christmas-card', eventMode: 'none' });
  private readonly plate = this.root.addChild(new Graphics({ eventMode: 'none' }));
  private readonly foliage = this.root.addChild(new Container({ label: 'campaign-christmas-garland', eventMode: 'none' }));
  private readonly crest = this.root.addChild(new Graphics({ eventMode: 'none' }));

  draw(r: LayoutRect): void {
    const g = this.plate.clear();
    plaque(g, shifted(inset(r, -4), 0, 8)).fill({ color: 0x172b22, alpha: .27 });
    plaque(g, shifted(r, 0, 4)).fill(0x825524);
    plaque(g, r).fill(gold).stroke({ color: 0x95612c, width: 1.6 });
    plaque(g, inset(r, 7)).fill(pine).stroke({ color: 0xffeab5, width: 1.4 });
    plaque(g, inset(r, 13)).stroke({ color: 0xb99458, width: .9, alpha: .91 });
    this.drawFoliage(r);
    this.drawSwag(r);
  }

  private drawFoliage({ x, y, width }: LayoutRect): void {
    for (const child of this.foliage.removeChildren()) child.destroy();
    const art = foliageArt(), textures = sculptedLeafArt(), center = x + width / 2;
    const shoulder = width / 2 - 35;
    const curve = (side: number, t: number) => {
      if (t <= .78) {
        const u = t / .78;
        return { x: center + side * (19 + (shoulder - 19) * u), y: y + 4 + Math.sin(u * Math.PI) * 5 };
      }
      const u = (t - .78) / .22, a = u * Math.PI / 2;
      return { x: center + side * (shoulder + 25 * Math.sin(a)), y: y + 4 + 30 * (1 - Math.cos(a)) };
    };
    for (const side of [-1, 1]) {
      const stem = this.foliage.addChild(new Graphics({ eventMode: 'none' }));
      const start = curve(side, 0);
      stem.moveTo(start.x, start.y);
      for (let i = 1; i <= 20; i++) { const p = curve(side, i / 20); stem.lineTo(p.x, p.y); }
      stem.stroke({ color: 0x584b32, width: 3.1, cap: 'round', join: 'round' });
      const count = width < 400 ? 12 : 15;
      // Work from the tips back to the bow so overlapping leaves bury the stem and each other's roots.
      for (let i = count - 1; i >= 0; i--) {
        const t = i / (count - 1), p = curve(side, t), near = curve(side, Math.max(0, t - .03));
        const direction = i === 0 ? (side === 1 ? 0 : Math.PI) : Math.atan2(p.y - near.y, p.x - near.x);
        const taper = 1 - .50 * Math.max(0, (t - .79) / .21);
        const size = (width < 400 ? .80 : .93) * taper;
        const offset = (i % 3 - 1) * .10 * side;
        const place = (rotation: number, length: number, thickness: number, tone: number, dx = 0, dy = 0) => {
          const leaf = textures ? new Sprite({ texture: textures[tone], anchor: { x: 5 / LEAF_WIDTH, y: .5 }, eventMode: 'none' })
            : new Graphics({ context: art[tone], eventMode: 'none' });
          this.foliage.addChild(leaf);
          leaf.position.set(p.x + dx, p.y + dy);
          leaf.rotation = rotation;
          const density = textures ? LEAF_DENSITY : 1;
          leaf.scale.set(size * length / density, size * thickness / density);
        };
        place(direction - .67 * side + offset, .92 + (i % 3) * .13, .92, 2);
        place(direction + .68 * side + offset, 1.03 - (i % 2) * .12, 1.05, 2);
        place(direction - .37 * side + offset, .95, .88, 1, -side * 3, 0);
        place(direction + .34 * side - offset, .84 + (i % 3) * .08, .95, i % 2, side, -1.5);
      }
    }
  }

  private drawSwag({ x, y, width: w }: LayoutRect): void {
    const g = this.crest.clear(), center = x + w / 2;
    for (const sign of [-1, 1]) {
      for (const [offset, r, color] of [[.29, 11, 0xb32d3e], [.36, 8, 0xe5ac4a]] as const) {
        const bx = center + sign * w * offset, by = y + 17;
        g.circle(bx, by + 2, r).fill(0x5c3326).circle(bx, by, r).fill(color)
          .circle(bx - r * .28, by - r * .27, r * .33).fill({ color: 0xffd5a4, alpha: .67 })
          .roundRect(bx - r * .24, by - r - 2, r * .48, 5, 1.4).fill(0xd6ac60);
        if (color === 0xb32d3e) g.circle(bx, by, r * .55).stroke({ color: 0xf48680, width: 1.4, alpha: .83 }).circle(bx, by, r * .15).fill(0xf48680);
        else g.poly(Array.from({ length: 10 }, (_, i) => {
          const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? r * .23 : r * .48;
          return { x: bx + Math.cos(a) * d, y: by + Math.sin(a) * d };
        })).fill(0xffef99);
      }
      for (const [distance, dy, radius] of [[w*.18, 19, 4.7], [w*.18+8, 23, 4.7], [w*.18+13, 16, 5], [w/2-26, 13, 6], [w/2-16, 20, 5.3], [w/2-28, 24, 4.8]]) {
        const bx = center + sign * distance, by = y + dy;
        g.circle(bx, by + 1.35, radius + .4).fill({ color: 0x302721, alpha: .6 })
          .circle(bx, by, radius).fill(berry).circle(bx - radius * .3, by - radius * .3, radius * .22).fill({ color: 0xffc7a6, alpha: .5 });
      }
      for (const [distance, dy, radius] of [[w/2-52, 4, 3.8], [w/2-36, 8, 3.7], [w/2-10, 31, 3.5], [w/2-7, 46, 3]]) {
        const bx = center + sign * distance, by = y + dy;
        g.circle(bx, by, radius + 5).fill({ color: 0xffd16c, alpha: .08 })
          .circle(bx, by, radius + 2.2).fill({ color: 0xffd16c, alpha: .20 })
          .circle(bx, by, radius).fill(bulb);
      }
      const sx = (n: number) => center + sign * n;
      g.moveTo(sx(1), y - 1).bezierCurveTo(sx(12), y - 23, sx(43), y - 32, sx(47), y - 15)
        .bezierCurveTo(sx(52), y + 5, sx(27), y + 9, sx(1), y + 1).fill(scarlet).stroke({ color: 0x782637, width: 1.4 })
        .moveTo(sx(9), y).bezierCurveTo(sx(20), y - 13, sx(37), y - 17, sx(36), y - 10)
        .quadraticCurveTo(sx(28), y - 1, sx(9), y).fill(0x812d3c)
        .moveTo(sx(9), y + 2).quadraticCurveTo(sx(25), y + 11, sx(30), y + 33).lineTo(sx(18), y + 27)
        .lineTo(sx(10), y + 35).quadraticCurveTo(sx(12), y + 19, center, y + 4).fill(scarlet);
    }
    g.ellipse(center, y, 9, 10).fill(scarlet).stroke({ color: 0x9d3542, width: 1.2 });
  }
}

const actionGold = (top: number, middle: number, bottom: number) => new FillGradient({
  start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local', colorStops: [
    { offset: 0, color: top }, { offset: .42, color: middle }, { offset: 1, color: bottom },
  ],
});
const actionFaces = {
  rest: actionGold(0xffedb5, 0xf4d38b, 0xdfae60),
  hover: actionGold(0xfff5cc, 0xffe1a2, 0xecbb6b),
  down: actionGold(0xe9c279, 0xddad59, 0xc88f43),
};
const ACTION_INK = 0x16483b;

/** Replace the shell's paint, preserving its actual hit area, callbacks and accessible control. */
export function styleChristmasWinAction(control: Container, bounds: LayoutRect, rtl: boolean, caption?: Text): void {
  for (const child of control.children) if (child !== caption) child.renderable = false;
  const { width, height } = bounds, radius = Math.min(14, height / 3);
  const paint = (state: keyof typeof actionFaces) => {
    const pressed = state === 'down', faceY = pressed ? 3 : 0, faceHeight = height - faceY - (pressed ? 1 : 4);
    return new Graphics({ label: 'campaign-win-action-' + state, eventMode: 'none' })
      .roundRect(0, 4, width, height - 4, radius).fill(0xa46c32).stroke({ color: 0x895728, width: 1 })
      .roundRect(0, faceY, width, faceHeight, radius).fill(actionFaces[state]).stroke({ color: 0xa47036, width: 1.15 })
      .roundRect(3, faceY + 3, width - 6, faceHeight - 6, radius - 3)
      .stroke({ color: pressed ? 0xf5d58b : 0xfff6d2, width: 1.15, alpha: .82 });
  };
  const rest = control.addChildAt(paint('rest'), 0), hover = control.addChildAt(paint('hover'), 1), down = control.addChildAt(paint('down'), 2);
  const arrowX = rtl ? 23 : width - 23, direction = rtl ? -1 : 1;
  const arrow = control.addChild(new Graphics({ label: 'campaign-win-action-chevron', eventMode: 'none' })
    .moveTo(-direction * 3, -6).lineTo(direction * 3, 0).lineTo(-direction * 3, 6)
    .stroke({ color: ACTION_INK, width: 2.8, cap: 'round', join: 'round' }));
  const focus = control.addChild(new Graphics({ label: 'campaign-win-action-focus', eventMode: 'none' })
    .roundRect(2, 2, width - 4, height - 8, radius - 2).stroke({ color: 0x24604a, width: 1.35, alpha: .86 })
    .roundRect(4, 4, width - 8, height - 12, radius - 4).stroke({ color: 0xfff7d4, width: 1.2 }));
  if (caption) caption.style.fill = ACTION_INK;
  let highlighted = false, pressed = false;
  const refresh = () => {
    rest.visible = !highlighted && !pressed;
    hover.visible = highlighted && !pressed;
    down.visible = pressed;
    focus.visible = highlighted && !pressed;
    const y = height / 2 - 1 + (pressed ? 2 : 0);
    if (caption) caption.y = y;
    arrow.position.set(arrowX, y);
  };
  const reset = () => { pressed = false; highlighted = false; refresh(); };
  control.on('pointerover', () => { highlighted = true; refresh(); });
  control.on('mouseover', () => { highlighted = true; refresh(); });
  control.on('pointerdown', () => { pressed = true; refresh(); });
  control.on('pointerup', () => { pressed = false; refresh(); });
  control.on('pointerout', reset).on('mouseout', reset).on('pointerupoutside', reset).on('pointercancel', reset);
  refresh();
}
