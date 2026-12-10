import { Graphics, type PointData } from 'pixi.js';
import type { PlayFrame } from '../application/PlaySession';
import { SIZE, type Cell, type ResolutionEvent } from '../domain';
import type { BoardProjection } from './BaubleBoardPerspective';
import { BOARD_CELL } from './layout';
import { bakedCampaignMaterial } from './BaubleBanditArt';

type ScreenPoint = PointData & { scale: number };
type Cue =
  | { kind: 'bomb'; origin: ScreenPoint }
  | { kind: 'crossburst'; origin: ScreenPoint; arms: readonly ScreenPoint[] }
  | { kind: 'color-sweep'; origin: ScreenPoint; targets: readonly ScreenPoint[]; color: number };
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const limit = (t: number) => Math.min(1, Math.max(0, t));
const MAX_CUES = 6;

/** Brief origin, lane, and link cues live on the board and use the domain's recorded blast footprints. */
export class BoosterEffects {
  readonly root = new Graphics({ label: 'booster-light-cues', eventMode: 'none', zIndex: .8 });
  private lastEvent?: ResolutionEvent;
  private lastProjection?: BoardProjection;
  private cues: Cue[] = [];

  update(frame: PlayFrame, reduced: boolean, projection?: BoardProjection): void {
    const transition = frame.transition;
    const event = transition?.event;
    const blasts = event?.boosterBlasts;
    this.root.visible = !!transition && !!blasts?.length && !transition.anticipation && transition.progress < (reduced ? .24 : .74);
    if (!this.root.visible || !transition || !blasts) return;
    if (event !== this.lastEvent || projection !== this.lastProjection) {
      this.lastEvent = event;
      this.lastProjection = projection;
      const project = ({ row, column }: Cell) => {
        const x = (column + .5) * BOARD_CELL, y = (row + .5) * BOARD_CELL;
        return projection?.project(x, y) ?? { x, y, scale: 1 };
      };
      this.cues = blasts.slice(0, MAX_CUES).map(({ kind, origin: cell, cells }) => {
        const origin = project(cell);
        if (kind === 'bomb') return { kind, origin };
        if (kind === 'crossburst') {
          const row = cells.filter(target => target.row === cell.row);
          const column = cells.filter(target => target.column === cell.column);
          return { kind, origin, arms: [row[0], row.at(-1), column[0], column.at(-1)].filter((target): target is Cell => !!target)
            .filter(target => target.row !== cell.row || target.column !== cell.column).map(project) };
        }
        const id = frame.board.cells[cell.row * SIZE + cell.column];
        const color = (id && bakedCampaignMaterial(frame.board.pieces[id].color)?.body) || 0x168678;
        return { kind, origin, color, targets: cells.filter(target => target.row !== cell.row || target.column !== cell.column).slice(0, 12).map(project) };
      });
    }
    this.root.clear();
    const t = transition.progress / .74;
    for (const cue of this.cues) {
      if (reduced) {
        this.root.circle(cue.origin.x, cue.origin.y, 13 * cue.origin.scale)
          .stroke({ color: cue.kind === 'color-sweep' ? cue.color : 0xe6a13e, width: 2, alpha: .82 });
      } else if (cue.kind === 'bomb') this.bomb(cue.origin, t);
      else if (cue.kind === 'crossburst') this.cross(cue.origin, cue.arms, t);
      else this.sweep(cue.origin, cue.targets, cue.color, t);
    }
  }

  private bomb({ x, y, scale }: ScreenPoint, t: number): void {
    const reach = 1 - (1 - t) ** 2.4;
    const fade = (1 - t) ** 1.4;
    this.root.ellipse(x, y, (13 + reach * 80) * scale, (11 + reach * 67) * scale)
      .stroke({ color: 0xae5727, width: 5, alpha: .38 * fade })
      .stroke({ color: 0xffc267, width: 3.4, alpha: fade });
    for (let i = 0; i < 9; i++) {
      const angle = i * Math.PI * 2 / 9;
      const reachX = Math.cos(angle) * scale, reachY = Math.sin(angle) * scale * .85;
      const leading = 21 + reach * (70 + i % 3 * 7);
      this.root.moveTo(x + reachX * (leading - 8), y + reachY * (leading - 8))
        .lineTo(x + reachX * leading, y + reachY * leading)
        .stroke({ color: 0xffe6a3, width: 3, cap: 'round', alpha: fade });
    }
  }

  private cross(origin: ScreenPoint, arms: readonly ScreenPoint[], t: number): void {
    const front = 1 - (1 - t) ** 2.4;
    const tail = Math.max(0, front - .39);
    const fade = 1 - t;
    for (const end of arms) {
      this.root.moveTo(lerp(origin.x, end.x, tail), lerp(origin.y, end.y, tail))
        .lineTo(lerp(origin.x, end.x, front), lerp(origin.y, end.y, front))
        .stroke({ color: 0x684d94, width: 8, alpha: .62 * fade, cap: 'round' })
        .stroke({ color: 0xe9d9ff, width: 4, alpha: fade, cap: 'round' })
        .stroke({ color: 0xfff9f4, width: 1.6, alpha: fade, cap: 'round' });
    }
  }

  private sweep(origin: ScreenPoint, targets: readonly ScreenPoint[], color: number, t: number): void {
    for (const [i, end] of targets.entries()) {
      const p = limit((t - (i % 4) * .075) / .64);
      const x = lerp(origin.x, end.x, p), y = lerp(origin.y, end.y, p) - Math.sin(Math.PI * p) * 15;
      const flicker = Math.min(1, p * 12, (1 - t) * 3);
      if (p === 0) continue;
      const width = p < 1 ? 4 : 7 + (t - .64) * 16;
      this.root.moveTo(x - width, y).lineTo(x + width, y).moveTo(x, y - width).lineTo(x, y + width)
        .stroke({ color, width: 4.5, cap: 'round', alpha: .9 * flicker })
        .stroke({ color: 0xfff3d9, width: 1.8, cap: 'round', alpha: flicker });
    }
  }
}
