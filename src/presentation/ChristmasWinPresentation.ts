import { Container, Graphics, GraphicsContext, Point } from 'pixi.js';
import type { CampaignLayout } from './BaubleBanditLayout';
import type { LayoutRect } from './layout';

const GOLD = [0xfff1c0, 0xffd477, 0xeeb452, 0xeac88c];
const FOIL = [0xd74f56, 0x9f3144, 0x6da879, 0x3d8763, 0xe9bd6c];
const TAU = Math.PI * 2;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => n * n * (3 - 2 * n);
const tailContext = new GraphicsContext()
  .poly([0, 0, .85, -2.5, 1, -1.6, 1, 1.6, .85, 2.5]).fill({ color: 0xf5c15f, alpha: .22 })
  .poly([0, 0, .94, -.85, 1, 0, .94, .85]).fill(0xffe5a5)
  .rect(.45, -.25, .55, .50).fill(0xfff8d7);
const starContext = new GraphicsContext().poly(Array.from({ length: 10 }, (_, i) => {
  const angle = i * Math.PI / 5 - Math.PI / 2, radius = i % 2 ? .43 : 1;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
})).fill(0xffffff);
const curlContext = new GraphicsContext().moveTo(-.7, -1).bezierCurveTo(1, -.6, -1, .6, .7, 1)
  .stroke({ color: 0xffffff, width: .28, cap: 'round' });
const snowContext = new GraphicsContext().circle(0, 0, 1).fill(0xfff5dc);
const lampContext = new GraphicsContext().circle(0, 0, 17).fill({ color: 0xffc763, alpha: .09 })
  .circle(0, 0, 10).fill({ color: 0xffd775, alpha: .19 })
  .circle(0, 0, 5).fill({ color: 0xffefb5, alpha: .52 }).circle(0, 0, 2.1).fill(0xfff9df);
const lineContext = new GraphicsContext().roundRect(0, -4, 1, 8, 3).fill({ color: 0xf9bc45, alpha: .20 })
  .rect(0, -2, 1, 4).fill({ color: 0xffd77d, alpha: .9 }).rect(0, -.7, 1, 1.4).fill(0xfff9df);

function seed(s: number) {
  let n = s >>> 0;
  return () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };
}

interface SparkSpec {
  angle: number;
  speed: number;
  size: number;
  life: number;
  phase: number;
  spin: number;
  delay: number;
}

function batch(count: number, id: number, kind: 'gold' | 'star' | 'foil'): SparkSpec[] {
  const random = seed(id);
  return Array.from({ length: count }, () => ({
    angle: random() * TAU,
    speed: 80 + random() ** .55 * (kind === 'gold' ? 310 : 240),
    size: kind === 'gold' ? 1.5 + random() * 1.7 : 5 + random() * 4,
    life: .65 + random() * .82,
    phase: random() * TAU,
    spin: (random() - .5) * 11,
    delay: random() * .12,
  }));
}

function position(spec: SparkSpec, time: number, angle: number, scale: number, out: Point): void {
  const drag = (1 - Math.exp(-1.25 * time)) / 1.25;
  out.set(Math.cos(angle) * spec.speed * scale * drag + Math.sin(time * 3 + spec.phase) * 13 * time,
    Math.sin(angle) * spec.speed * scale * drag + 80 * time * time);
}

type VolleyMode = 'primary' | 'secondary' | 'left' | 'right';
interface Spark { spec: SparkSpec; node: Graphics; }

/** A fixed pool of shared geometry. No textures are created or uploaded while a volley moves. */
class Volleys {
  readonly root = new Container({ eventMode: 'none' });
  private readonly gold: Spark[];
  private readonly stars: Spark[];
  private readonly foil: Spark[];
  private readonly point = new Point();
  private readonly previous = new Point();

  constructor(counts: readonly [number, number, number], id: number) {
    const create = (kind: 'gold' | 'star' | 'foil', count: number, context: GraphicsContext, offset: number) =>
      batch(count, id + offset, kind).map((spec, i) => {
        const node = this.root.addChild(new Graphics({ context, eventMode: 'none', visible: false }));
        const colors = kind === 'gold' ? GOLD : FOIL;
        node.tint = colors[i % colors.length];
        return { spec, node };
      });
    this.gold = create('gold', counts[0], tailContext, 3041);
    this.stars = create('star', counts[1], starContext, 943);
    this.foil = create('foil', counts[2], curlContext, 427);
  }

  private angle(spec: SparkSpec, index: number, mode: VolleyMode): number {
    if (mode === 'primary') return index % 3 !== 0 && spec.angle > Math.PI ? TAU - spec.angle : spec.angle;
    if (mode === 'secondary') return spec.angle;
    const left = Math.PI * 1.17 + (spec.angle / TAU) * 1.03;
    return mode === 'left' ? left : 3 * Math.PI - left;
  }

  draw(age: number, origin: Point, scale: number, mode: VolleyMode, gain = 1): void {
    this.root.visible = age >= 0 && age < 1.6 && gain > .02;
    if (!this.root.visible) return;
    this.gold.forEach(({ spec, node }, i) => {
      const time = age - spec.delay;
      node.visible = time >= 0 && time < spec.life;
      if (!node.visible) return;
      const angle = this.angle(spec, i, mode);
      position(spec, time, angle, scale, this.point);
      position(spec, Math.max(0, time - .19), angle, scale, this.previous);
      const dx = this.point.x - this.previous.x, dy = this.point.y - this.previous.y;
      node.position.set(origin.x + this.previous.x, origin.y + this.previous.y);
      node.rotation = Math.atan2(dy, dx);
      node.scale.set(Math.max(.5, Math.hypot(dx, dy)), spec.size * .52);
      node.alpha = gain * Math.min(1, time * 28) * clamp((spec.life - time) / (spec.life * .48));
    });
    for (const group of [this.stars, this.foil]) group.forEach(({ spec, node }, i) => {
      const time = age - spec.delay;
      node.visible = time >= 0 && time < spec.life;
      if (!node.visible) return;
      position(spec, time, this.angle(spec, i, mode), scale, this.point);
      node.position.set(origin.x + this.point.x, origin.y + this.point.y);
      node.rotation = spec.phase + time * spec.spin;
      const curl = group === this.foil ? .45 + .55 * Math.abs(Math.cos(time * 7 + spec.phase)) : 1;
      node.scale.set(spec.size * curl, spec.size);
      node.alpha = gain * Math.min(1, time * 22) * clamp((spec.life - time) / (spec.life * .45));
    });
  }
}

export interface ChristmasClear { age: number; points: readonly { x: number; y: number }[]; }
export const CHRISTMAS_WIN_HOLD_MS = 1240;
const CHRISTMAS_HANDOFF_MS = 500;
export const CHRISTMAS_REVEAL_MS = 260;

/** A bounded scene-space effect. Every glyph uses fixed, shared geometry; ticks only change transforms. */
export class ChristmasWinPresentation {
  readonly root = new Container({ label: 'campaign-christmas-celebration', eventMode: 'none', visible: false });
  private readonly veil = this.root.addChild(new Graphics({ label: 'campaign-christmas-veil', eventMode: 'none' }));
  private readonly lamps = Array.from({ length: 17 }, () => this.root.addChild(new Graphics({
    context: lampContext, eventMode: 'none', visible: false,
  })));
  private readonly trailLayer = this.root.addChild(new Container({ label: 'campaign-christmas-trails', eventMode: 'none' }));
  private readonly trails = Array.from({ length: 12 }, () => Array.from({ length: 10 }, () => this.trailLayer.addChild(new Graphics({
    context: lineContext, eventMode: 'none', visible: false,
  }))));
  private readonly primary = new Volleys([104, 40, 42], 13);
  private readonly secondary = new Volleys([76, 24, 25], 713);
  private readonly echo = new Volleys([46, 15, 13], 248);
  private readonly snow = Array.from({ length: 60 }, (_, i) => {
    const random = seed(1000 + i * 311);
    return { x: random(), y: random(), z: random(), phase: random() * TAU,
      node: new Graphics({ context: snowContext, eventMode: 'none' }) };
  });
  private readonly point = new Point();
  private readonly tail = new Point();
  private viewport?: LayoutRect;

  constructor() {
    this.primary.root.label = 'campaign-christmas-primary';
    this.secondary.root.label = 'campaign-christmas-secondary';
    this.echo.root.label = 'campaign-christmas-echo';
    this.root.addChild(this.primary.root, this.secondary.root, this.echo.root);
    this.snow.forEach(s => this.root.addChild(s.node));
  }

  draw(clear: ChristmasClear | undefined, winAge: number | undefined, profile: CampaignLayout,
    board: Container, mascot: Container | undefined, reduced: boolean, viewport: LayoutRect): void {
    const active = !!clear && !reduced && (winAge === undefined || winAge < CHRISTMAS_WIN_HOLD_MS + CHRISTMAS_HANDOFF_MS);
    this.root.visible = active;
    if (!active || !clear) return;
    this.layoutVeil(viewport);
    const age = clear.age, wide = profile.landscape, scale = wide ? 1.1 : 1;
    const handoff = winAge === undefined ? 0 : clamp((winAge - CHRISTMAS_WIN_HOLD_MS) / CHRISTMAS_REVEAL_MS);
    this.veil.alpha = ease(clamp(age / 480)) * (1 - handoff);
    // The native registered art and its reflected landscape transform also own
    // the cat and ornaments. Convert those precise positions into this layer.
    const local = (x: number, y: number, out = new Point()) =>
      this.root.toLocal({ x: x * 390 / 912, y: y * 680 / 1622 }, mascot, out);
    const star = mascot ? local(837, 56) : new Point(wide ? 245 : 356, 55);
    const tail = mascot ? local(699, 143, this.tail) : new Point(wide ? 311 : 293, 95);
    const bulbs = mascot ? [[699, 143], [730, 217], [850, 246], [805, 224], [890, 211], [820, 157], [846, 109], [837, 56]]
      .map(([x, y]) => local(x, y)) : [];
    const garland = wide ? [[10, 40], [33, 4], [81, 7], [120, 8]] : [[8, 96], [22, 52], [29, 7], [77, 12], [123, 19], [161, 20], [178, 24]];
    for (const [x, y] of garland) bulbs.push(new Point(viewport.x + x, viewport.y + y));
    this.drawLights(bulbs, age, handoff);
    this.drawTrails(clear.points, age, tail, board, wide);
    const fire = winAge === undefined ? -.01 : (winAge - 200) / 1000;
    const fade = winAge === undefined ? 1 : 1 - clamp((winAge - CHRISTMAS_WIN_HOLD_MS) / CHRISTMAS_HANDOFF_MS);
    this.primary.draw(fire, star, scale, 'primary', fade);
    this.secondary.draw(fire - .34,
      new Point(wide ? profile.screen.width * .84 : profile.screen.width * .24, profile.screen.height * (wide ? .52 : .74)), scale, 'secondary', fade);
    this.echo.draw(fire - .53, new Point(profile.screen.width * .54, profile.screen.height * .48), .70, 'secondary', fade);
    for (const s of this.snow) {
      s.node.visible = fire > 0;
      s.node.position.set((s.x * viewport.width + Math.sin(age * .0017 + s.phase) * 28 + viewport.width) % viewport.width + viewport.x,
        (s.y * viewport.height + age * (.018 + s.z * .038)) % viewport.height + viewport.y);
      s.node.scale.set(.6 + s.z * 2);
      s.node.alpha = (.3 + s.z * .3) * fade;
    }
  }

  private layoutVeil(viewport: LayoutRect): void {
    const previous = this.viewport;
    if (previous && previous.x === viewport.x && previous.y === viewport.y && previous.width === viewport.width && previous.height === viewport.height) return;
    this.viewport = viewport;
    this.veil.clear().rect(viewport.x, viewport.y, viewport.width, viewport.height).fill({ color: 0x102c2c, alpha: .31 });
  }

  private drawLights(points: readonly Point[], age: number, handoff: number): void {
    this.lamps.forEach((light, i) => {
      const point = points[i], t = clamp((age - 460 - i * 34) / 95);
      light.visible = t > 0 && !!point;
      if (!light.visible || !point) return;
      light.position.copyFrom(point);
      light.scale.set(i === 7 ? 1.65 : 1);
      light.alpha = t * (.64 + .36 * (1 - clamp((age - 1100) / 800))) * (1 - handoff);
    });
  }

  private drawTrails(starts: ChristmasClear['points'], age: number, tail: Point, board: Container, wide: boolean): void {
    this.trails.forEach((segments, i) => {
      const start = starts[i], t = ease(clamp((age - i * 30) / 490));
      if (!start || age > 570 + i * 30) { segments.forEach(node => node.visible = false); return; }
      const source = this.root.toLocal(start, board, this.point);
      const b = wide ? { x: source.x - 100, y: Math.min(source.y - 70, 16) } : { x: source.x + 150, y: source.y + 35 };
      const c = wide ? { x: tail.x + 85, y: 15 } : { x: tail.x + 86, y: tail.y + 45 };
      const at = (u: number) => {
        const q = 1 - u;
        return { x: q*q*q*source.x + 3*q*q*u*b.x + 3*q*u*u*c.x + u*u*u*tail.x,
          y: q*q*q*source.y + 3*q*q*u*b.y + 3*q*u*u*c.y + u*u*u*tail.y };
      };
      segments.forEach((node, j) => {
        const u = Math.max(0, t - j * .035), v = Math.max(0, u - .037), p = at(u), previous = at(v);
        const dx = p.x - previous.x, dy = p.y - previous.y, length = Math.hypot(dx, dy);
        node.visible = u > 0 && length > 1;
        if (!node.visible) return;
        node.position.set(previous.x, previous.y);
        node.rotation = Math.atan2(dy, dx);
        node.scale.set(length, 1 - j * .055);
        node.alpha = (1 - j * .06) * (1 - clamp((age - i * 30 - 490) / 80));
      });
    });
  }
}

/** The reward contact is behind the opaque plaque. No payout/accounting state lives in this effect. */
export class ChristmasRewardImpact {
  readonly root = new Container({ label: 'campaign-christmas-reward-impact', eventMode: 'none', visible: false });
  private readonly left = new Volleys([56, 24, 21], 1182);
  private readonly right = new Volleys([56, 24, 21], 2417);

  constructor() { this.root.addChild(this.left.root, this.right.root); }

  draw(age: number, card: LayoutRect, landscape: boolean, reduced: boolean): void {
    const time = age / 1000 * 1.65, gain = 1 - clamp((time - .60) / .24);
    this.root.visible = !reduced && time >= 0 && time < .84 && gain > .02;
    if (!this.root.visible) return;
    const margin = landscape ? 37 : 80, y = card.y + (landscape ? 55 : 30), scale = landscape ? 1.38 : 1.55;
    this.left.draw(time, new Point(card.x + margin, y), scale, 'left', gain);
    this.right.draw(time, new Point(card.x + card.width - margin, y), scale, 'right', gain);
  }
}
