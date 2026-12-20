import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import type { StrikeBeat } from '../application/BoosterStrikePlayback';
import type { Cell } from '../domain';
import { BAUBLE_ASSETS, bakedCampaignMaterial } from './BaubleBanditArt';
import type { BoardScreenPoint } from './BaubleBoardPerspective';
import { sparkDust, swirlRibbon } from './BoosterSparkArt';

const INK = 0x482337;
const IVORY = 0xfff0cf;
const TURN = 2 * Math.PI;
const lanternStamps = new Map<string, Texture>();
let loadingStamps = false;

function loadLanternStamps(): void {
  if (loadingStamps || typeof window === 'undefined') return;
  loadingStamps = true;
  const base = BAUBLE_ASSETS + 'baked/';
  void Promise.all([
    Assets.load<Texture>(base + 'boosters.png'),
    fetch(base + 'manifest.json').then(response => response.json() as Promise<{
      boosterFrames: Record<string, { x: number; y: number; w: number; h: number }>;
    }>),
  ]).then(([atlas, manifest]) => {
    for (const [key, frame] of Object.entries(manifest.boosterFrames)) {
      const color = /^booster-color-sweep-(.+)-2$/.exec(key)?.[1];
      if (color) lanternStamps.set(color, new Texture({ source: atlas.source,
        frame: new Rectangle(frame.x, frame.y, frame.w, frame.h) }));
    }
  }).catch(() => { /* The painted stationary cues also work if the atlas is unavailable. */ });
}

function paintRotor(art: Graphics, color: string): void {
  const material = bakedCampaignMaterial(color) ?? bakedCampaignMaterial('cyan');
  art.clear();
  for (let blade = 0; blade < 3; blade++) {
    const angle = blade * TURN / 3;
    const c = Math.cos(angle), s = Math.sin(angle);
    const point = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
    const shape = () => art.beginPath().moveTo(...point(1, -2))
      .bezierCurveTo(...point(6, -6), ...point(5, -12), ...point(10, -13))
      .bezierCurveTo(...point(16, -14), ...point(17, -4), ...point(11, 0))
      .quadraticCurveTo(...point(8, 3), ...point(1, 4)).closePath();
    shape().stroke({ color: INK, width: 3.8, join: 'round' });
    shape().fill(material.body).stroke({ color: IVORY, width: 1.45, join: 'round' });
    art.beginPath().moveTo(...point(6, -4))
      .quadraticCurveTo(...point(10, -6), ...point(10, -10))
      .stroke({ color: material.lit, width: 2.8, cap: 'round' });
  }
  art.beginPath().circle(0, 0, 4.65).fill(INK);
  art.beginPath().circle(0, 0, 3.2).fill(IVORY);
  art.beginPath().circle(-.4, -.4, 1.5).fill(material.body);
}

/** Reuse the painted minis and only move their transforms as they bank toward their targets. */
export class SwirlLanternEffects {
  readonly root = new Container({ label: 'swirl-lantern-minis', eventMode: 'none', zIndex: .81, visible: false });
  private readonly rotors: Container[] = [];
  private readonly colors: string[] = [];

  constructor() { loadLanternStamps(); }

  hide(): void { this.root.visible = false; }

  draw(beat: StrikeBeat, age: number, reduced: boolean, color: string, project: (cell: Cell) => BoardScreenPoint, ink?: Graphics): void {
    const origin = project(beat.blast.origin);
    const material = bakedCampaignMaterial(color) ?? bakedCampaignMaterial('cyan');
    const light = Number.parseInt(material.lit.slice(1), 16);
    if (ink && !reduced) {
      const charge = Math.min(1, age / beat.windupMs);
      const after = Math.max(0, age - beat.windupMs);
      const fade = Math.max(0, 1 - after / 290);
      if (fade > 0) for (let arm = 0; arm < 3; arm++) {
        const points = Array.from({ length: 10 }, (_, index) => {
          const t = index / 9;
          const theta = arm * TURN / 3 + charge * TURN + t * 1.5;
          const radius = (14 + 19 * t + 7 * charge) * origin.scale;
          return { x: origin.x + radius * Math.cos(theta), y: origin.y + radius * Math.sin(theta) };
        });
        swirlRibbon(ink, points, light, (.2 + .75 * charge) * fade, origin.scale);
      }
    }
    let active = 0;
    for (const [index, target] of beat.targets.entries()) {
      const elapsed = age - beat.windupMs - (target.delayMs ?? 0);
      if (elapsed >= target.flightMs || (!reduced && elapsed < 0)) continue;
      const end = project(target.cell);
      let rotor = this.rotors[active];
      if (!rotor) {
        rotor = this.root.addChild(new Container({ eventMode: 'none' }));
        rotor.addChild(new Graphics({ eventMode: 'none' }),
          new Sprite({ anchor: .5, label: 'lantern-mini-atlas', eventMode: 'none', visible: false }));
        this.rotors[active] = rotor;
      }
      const mark = rotor.children[0] as Graphics, sprite = rotor.children[1] as Sprite;
      const stamp = !reduced && lanternStamps.get(color);
      sprite.visible = !!stamp;
      mark.visible = !stamp;
      if (stamp) {
        sprite.texture = stamp;
        sprite.width = sprite.height = 39;
      } else if (this.colors[active] !== color) {
        paintRotor(mark, color);
        this.colors[active] = color;
      }
      rotor.label = `lantern-mini:${target.cell.row}:${target.cell.column}`;
      rotor.visible = true;
      if (reduced) {
        rotor.position.set(end.x + 18 * end.scale, end.y + 16 * end.scale);
        rotor.rotation = 0;
        rotor.scale.set(.75);
      } else {
        const t = elapsed / target.flightMs;
        const dx = end.x - origin.x, dy = end.y - origin.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const curve = Math.min(42, 18 + .12 * distance) * (index % 2 ? 1 : -1);
        const path = (u: number) => {
          const bank = Math.sin(Math.PI * u);
          const advance = 1 - (1 - u) ** 1.15;
          return { x: origin.x + dx * advance - dy / distance * curve * bank,
            y: origin.y + dy * advance + (dx / distance * curve - 14) * bank };
        };
        rotor.position.copyFrom(path(t));
        rotor.rotation = Math.atan2(dy, dx) + .0054 * elapsed;
        const bank = Math.sin(Math.PI * t);
        rotor.scale.set(.86 + .05 * bank, .91 - .05 * bank);
        if (ink && elapsed > 25) {
          const trail = Array.from({ length: 7 }, (_, step) => path(Math.max(0, (elapsed - 190 * (1 - step / 6)) / target.flightMs)));
          swirlRibbon(ink, trail, light, .75);
          sparkDust(ink, [35, 75, 110].map(lag => path(Math.max(0, (elapsed - lag) / target.flightMs))), elapsed, index);
        }
      }
      active++;
    }
    for (let index = active; index < this.rotors.length; index++) this.rotors[index].visible = false;
    this.root.visible = active > 0;
  }
}
