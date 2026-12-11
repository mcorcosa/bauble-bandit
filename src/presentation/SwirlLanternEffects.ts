import { Container, Graphics } from 'pixi.js';
import type { StrikeBeat } from '../application/BoosterStrikePlayback';
import type { Cell } from '../domain';
import { bakedCampaignMaterial } from './BaubleBanditArt';
import type { BoardScreenPoint } from './BaubleBoardPerspective';

const INK = 0x482337;
const IVORY = 0xfff0cf;
const TURN = 2 * Math.PI;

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
  private readonly rotors: Graphics[] = [];
  private readonly colors: string[] = [];

  hide(): void { this.root.visible = false; }

  draw(beat: StrikeBeat, age: number, reduced: boolean, color: string, project: (cell: Cell) => BoardScreenPoint): void {
    const origin = project(beat.blast.origin);
    let active = 0;
    for (const [index, target] of beat.targets.entries()) {
      const elapsed = age - beat.windupMs - (target.delayMs ?? 0);
      if (elapsed >= target.flightMs || (!reduced && elapsed < 0)) continue;
      const end = project(target.cell);
      let rotor = this.rotors[active];
      if (!rotor) {
        rotor = this.root.addChild(new Graphics({ eventMode: 'none' }));
        this.rotors[active] = rotor;
      }
      if (this.colors[active] !== color) {
        paintRotor(rotor, color);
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
        const bank = Math.sin(Math.PI * t);
        const curve = Math.min(42, 18 + .12 * distance) * (index % 2 ? 1 : -1);
        const advance = 1 - (1 - t) ** 1.15;
        rotor.position.set(origin.x + dx * advance - dy / distance * curve * bank,
          origin.y + dy * advance + (dx / distance * curve - 14) * bank);
        rotor.rotation = Math.atan2(dy, dx) + .0054 * elapsed;
        rotor.scale.set(.86 + .05 * bank, .91 - .05 * bank);
      }
      active++;
    }
    for (let index = active; index < this.rotors.length; index++) this.rotors[index].visible = false;
    this.root.visible = active > 0;
  }
}
