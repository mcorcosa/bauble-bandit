import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { BoosterKind } from '../domain/boosters';
import { baubleGoalTexture, bakedCampaignMaterial } from './BaubleBanditArt';
import { bellWave, jewelBeam, swirlRibbon } from './BoosterSparkArt';
import type { PolarArt } from './PolarArt';

type Target = { x: number; y: number; color: string; hit: boolean };
type BoosterArt = Readonly<Record<BoosterKind, Texture>>;
const GOLD = 0xffdf8d;
const DURATION = 1050;
const INTRO_MS = 1650;
const SWIRL = 'purple';

/** Floating ornaments illustrate the footprint, with no board grid or playable controls. */
export function lessonDemoTargets(kind: BoosterKind): Target[] {
  if (kind === 'bomb') {
    return [-1, 0, 1].flatMap(y => [-1, 0, 1].filter(x => x || y).map(x => ({
      x: x * 19, y: y * 18, color: ['blue', 'green', 'red', 'yellow'][(x + 2 * y + 4) % 4], hit: true,
    })));
  }
  if (kind === 'crossburst') {
    return [-37, -20, 20, 37].map((x, i) => ({ x, y: 0, color: ['red', 'yellow', 'green', 'purple'][i], hit: true }))
      .concat([-19, 19].map(y => ({ x: 0, y, color: 'blue', hit: true })),
        [{ x: -27, y: -17, color: 'green', hit: false }, { x: 27, y: 17, color: 'red', hit: false }]);
  }
  return [
    { x: -35, y: -15, color: SWIRL, hit: true }, { x: 29, y: -18, color: SWIRL, hit: true },
    { x: 36, y: 12, color: SWIRL, hit: true }, { x: -23, y: 18, color: SWIRL, hit: true },
    { x: -44, y: 10, color: 'green', hit: false }, { x: 7, y: -20, color: 'yellow', hit: false },
  ];
}

export class CampaignLessonDemo {
  readonly root = new Container({ label: 'campaign-power-demo', eventMode: 'none' });
  private readonly ground = this.root.addChild(new Graphics());
  private readonly ink = this.root.addChild(new Graphics({ label: 'lesson-demo-effect' }));
  private readonly ornaments = this.root.addChild(new Container());
  private readonly hero: Sprite;
  private readonly targets: Target[];
  private readonly pieces: Container[] = [];
  private readonly textures = new Map<string, Texture>();
  private age: number;
  private still = false;
  private painted = -1;

  constructor(private readonly kind: BoosterKind, fresh: boolean, art?: PolarArt, boosterArt?: BoosterArt) {
    this.targets = lessonDemoTargets(kind);
    this.age = fresh ? 0 : INTRO_MS;
    this.ground.roundRect(-50, -28, 100, 56, 20).fill(0x173b2c)
      .stroke({ color: 0xb99255, width: 1 });
    for (const target of this.targets) {
      const piece = this.ornaments.addChild(new Container({ label: `lesson-demo-${target.hit ? 'target' : 'other'}:${target.color}`, eventMode: 'none' }));
      piece.position.set(target.x, target.y);
      let texture = this.textures.get(target.color);
      if (!texture && art) {
        texture = baubleGoalTexture(art, target.color);
        if (texture) this.textures.set(target.color, texture);
      }
      if (texture) {
        const sprite = piece.addChild(new Sprite({ texture, anchor: .5 }));
        sprite.scale.set(13.5 / Math.max(texture.width, texture.height));
      } else {
        piece.addChild(new Graphics().circle(0, 0, 6).fill(bakedCampaignMaterial(target.color).body));
      }
      this.pieces.push(piece);
    }
    this.hero = this.root.addChild(new Sprite({ texture: boosterArt?.[kind], anchor: .5, label: `lesson-demo-booster:${kind}` }));
    if (boosterArt?.[kind]) this.hero.scale.set(31 / Math.max(this.hero.texture.width, this.hero.texture.height));
    else this.hero.visible = false;
    this.root.once('destroyed', () => this.textures.forEach(texture => texture.destroy()));
    this.draw();
  }

  advance(deltaMS: number, reduced: boolean, active: boolean): void {
    if (reduced) this.still = true;
    if (active) this.age = Math.min(INTRO_MS, this.age + Math.max(0, deltaMS));
    this.draw();
  }

  get showUnlock(): boolean { return this.age < INTRO_MS; }

  private draw(): void {
    const age = this.still ? DURATION : Math.min(DURATION, this.age);
    if (this.painted === age) return;
    this.painted = age;
    const settled = age === DURATION;
    const progress = settled ? 1 : Math.max(0, Math.min(1, (age - 200) / 600));
    const origin = { x: 0, y: 0 };
    this.ink.clear();
    if (this.kind === 'bomb') {
      const radius = 8 + 19 * progress;
      bellWave(this.ink, origin, radius, .34, settled ? .8 : 1, { left: -39, top: -27, right: 39, bottom: 27 });
    } else if (this.kind === 'crossburst') {
      for (const [x, y] of [[-37,0],[37,0],[0,-19],[0,19]]) {
        jewelBeam(this.ink, origin, { x: x * progress, y: y * progress }, .28);
      }
    } else {
      for (const target of this.targets.filter(target => target.hit)) {
        const ribbon = Array.from({ length: 10 }, (_, i) => {
          const t = progress * i / 9;
          return { x: target.x * t, y: target.y * t + Math.sin(Math.PI * t) * (target.x < 0 ? -9 : 9) };
        });
        swirlRibbon(this.ink, ribbon, 0xf2a6e7, 1, .6);
        if (!settled && progress > 0) {
          const front = ribbon.at(-1)!;
          this.ink.circle(front.x, front.y, 3).fill(GOLD);
        }
      }
    }
    this.targets.forEach((target, index) => {
      const hit = target.hit && progress >= (this.kind === 'bomb' ? .77 : .97);
      const piece = this.pieces[index];
      piece.alpha = !target.hit ? .72 : 1;
      if (hit) this.ink.circle(target.x, target.y, 8).stroke({ color: GOLD, width: 1.15, alpha: .9 });
    });
  }
}
