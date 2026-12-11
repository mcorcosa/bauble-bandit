import { scoreAwards } from '../application/ScorePlayback';
export { scoreAwards } from '../application/ScorePlayback';
import { Container, DOMAdapter, Graphics, Text } from 'pixi.js';
import type { Board, ResolutionEvent } from '../domain';
import type { PlaybackObserver } from '../application/PlaySession';
import type { SkinId } from './skinPreference';
import type { BoardProjection } from './BaubleBoardPerspective';

let fontReady: Promise<void> | undefined;
/** Locally bundled OFL font; preload before creating any score Text. */
export function preloadScoreFont(): Promise<void> {
  if (typeof FontFace === 'undefined') return Promise.resolve();
  fontReady ??= new FontFace('Rowshift Fredoka', 'url("' + import.meta.env.BASE_URL + 'assets/fonts/Fredoka.ttf")', { weight: '300 700' })
    .load().then(font => { DOMAdapter.get().getFontFaceSet()?.add(font); }).catch(error => { fontReady = undefined; throw error; });
  return fontReady;
}

const COLORS: Record<string, number> = {
  red: 0xef3e48, orange: 0xff861b, yellow: 0xf6d62b, green: 0x32c96a,
  blue: 0x3049c8, purple: 0x9c50ec, cyan: 0x2ce2d5, pink: 0xf454ae, gray: 0x84929d,
};
export function scoreEmphasis(points: number): number {
  return Math.max(0, Math.min(1, Math.log(Math.max(300, points) / 300) / Math.log(2500 / 300)));
}
interface Slot {
  root: Container; number: Text; rim: Text; accents: Graphics[];
  age: number; lifetime: number; x: number; y: number; posedY: number; wave: number; color: number;
  emphasis: number; width: number; height: number; travel: number;
  burst: boolean; accentCount: number; radiusX: number; radiusY: number; direction: number;
}
export interface MatchScoreLabel {
  readonly text: string; readonly size: number; readonly color: number; readonly alpha: number;
  readonly x: number; readonly y: number; readonly scaleX: number; readonly scaleY: number; readonly rotation: number;
}
export const MATCH_SCORE_POOL_SIZE = 24;
const CREAM = 0xfff3d1;
function deeperHue(color: number): number {
  return (Math.round((color >> 16 & 255) * .48) << 16)
    | (Math.round((color >> 8 & 255) * .48) << 8) | Math.round((color & 255) * .48);
}
/** Two waves × at most twelve connected triples; no text changes or drawing per frame. */
export class MatchScores implements PlaybackObserver {
  readonly root = new Container();
  private readonly pool: Slot[] = [];
  private projection?: BoardProjection;
  private wave = 0;
  constructor(_skin: SkinId = 'penguins',
    private readonly reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    private readonly showBlastPoints = false, private readonly reserveBoosterCells = false) {
    this.root.label = 'match-scores';
    this.root.eventMode = 'none';
    this.root.zIndex = 3;
    for (let i = 0; i < MATCH_SCORE_POOL_SIZE; i++) {
      const root = new Container();
      const style = { fontFamily: ['Rowshift Fredoka', 'Comic Sans MS', 'cursive'],
        fontWeight: '600' as const, fontSize: 24, align: 'center' as const };
      const rim = new Text({ text: '', style: { ...style, stroke: { color: 0x734d13, width: 3.2 } } });
      const number = new Text({ text: '', style: { ...style, stroke: { color: CREAM, width: 1.2 } } });
      rim.anchor.set(.5);
      number.anchor.set(.5);
      const accents = Array.from({ length: 6 }, () => {
        const accent = new Graphics().poly([-2, 0, 0, -5, 2, 0, 0, 5]).fill(0xffffff);
        accent.visible = false;
        return accent;
      });
      root.addChild(...accents, rim, number);
      root.visible = false;
      root.eventMode = 'none';
      this.root.addChild(root);
      this.pool.push({ root, number, rim, accents, age: 0, lifetime: 450, x: 0, y: 0, posedY: 0,
        wave: 0, color: 0, emphasis: 0, width: 0, height: 0, travel: 0, burst: false, accentCount: 0,
        radiusX: 0, radiusY: 0, direction: 1 });
    }
  }
  clear(board: Board, event: ResolutionEvent): void {
    this.wave++;
    // Clear starts are >=650ms apart; even the largest award ends at600ms.
    for (const slot of this.pool) if (slot.wave < this.wave - 1) slot.root.visible = false;
    const awards = scoreAwards(event);
    // Keep an earned silhouette readable for the entire score label's lifetime.
    const landings = this.reserveBoosterCells ? event.added.flatMap(piece => {
      if (!piece.booster) return [];
      const cell = event.cells.find(c => c.after === piece.id)?.cell;
      return cell ? [{ x: (cell.column + .5)*60, y: (cell.row + .5)*60, width: 56, height: 56, travel: 0 }] : [];
    }) : [];
    const labels = event.score!.groups.map(({ ids }, i) => ({
      points: awards[i], cells: ids.map(id => board.cells.indexOf(id)), color: COLORS[board.pieces[ids[0]].color],
    }));
    if (this.showBlastPoints && event.blastBonus && event.boosterBlasts?.length) {
      const { row, column } = event.boosterBlasts[0].origin;
      labels.push({ points: event.blastBonus, cells: [row * 6 + column], color: 0xfbb557 });
    }
    labels.forEach(({ points, cells, color }, i) => {
      const slot = this.pool.find(item => !item.root.visible)!;
      slot.color = color;
      slot.emphasis = scoreEmphasis(points);
      slot.age = 0;
      slot.lifetime = 450 + 150 * slot.emphasis;
      slot.travel = this.reduced ? 0 : 12 + 6 * slot.emphasis;
      slot.wave = this.wave;
      slot.burst = !this.reduced && points >= 1000;
      slot.accentCount = slot.burst ? points >= 2500 ? 6 : 4 : 0;
      slot.direction = i % 2 ? 1 : -1;
      const size = Math.min(48, 24 + 20 * Math.log(Math.max(300, points) / 300) / Math.log(2500 / 300));
      for (const text of [slot.rim, slot.number]) {
        text.text = '+' + points;
        text.style.fontSize = size;
        text.style.fill = color;
        text.y = 0;
      }
      slot.rim.style.stroke = { color: deeperHue(color), width: 3.2 };
      const textBounds = slot.rim.getLocalBounds();
      const centerY = (textBounds.minY + textBounds.maxY) / 2;
      slot.number.y = slot.rim.y = -centerY;
      slot.radiusX = textBounds.width / 2 + 8;
      slot.radiusY = textBounds.height / 2 + 5;
      // Reserve the entire burst at maximum reach, not only its current animation pose.
      slot.accents.forEach((accent, index) => {
        accent.visible = index < slot.accentCount;
        accent.tint = index % 2 ? CREAM : color;
        const angle = (index / Math.max(1, slot.accentCount) * Math.PI * 2) - Math.PI / 2;
        accent.rotation = angle;
        accent.scale.set(points >= 2500 ? 1.2 : .9);
        accent.position.set(Math.cos(angle) * (slot.radiusX + 10), Math.sin(angle) * (slot.radiusY + 10));
      });
      const bounds = slot.root.getLocalBounds();
      const peakX = this.reduced ? 1 : 1.08 + .22 * slot.emphasis;
      const peakY = this.reduced ? 1 : 1.08 + .32 * slot.emphasis;
      const tilt = this.reduced ? 0 : Math.sin(5 * slot.emphasis * Math.PI / 180);
      // Conservative rotation envelope (cos<=1), plus peak nonuniform scale and full drift.
      const width = 2 * Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX));
      const height = 2 * Math.max(Math.abs(bounds.minY), Math.abs(bounds.maxY));
      slot.width = width * peakX + height * peakY * tilt + 4;
      slot.height = height * peakY + width * peakX * tilt + 4;
      slot.x = cells.reduce((sum, cell) => sum + (cell % 6 + .5) * 60, 0) / cells.length;
      slot.y = cells.reduce((sum, cell) => sum + (Math.floor(cell / 6) + .5) * 60, 0) / cells.length;
      slot.x = Math.max(slot.width / 2, Math.min(360 - slot.width / 2, slot.x));
      const top = slot.height / 2 + slot.travel, bottom = 360 - slot.height / 2;
      const desired = Math.max(top, Math.min(bottom, slot.y));
      const occupied = [...this.pool.filter(item => item.root.visible), ...landings]
        .filter(item => Math.abs(item.x - slot.x) < (item.width + slot.width) / 2);
      const candidates = [desired, top, bottom, ...occupied.flatMap(item => [
        item.y - item.travel - (item.height + slot.height) / 2 - 4,
        item.y + (item.height + slot.height) / 2 + slot.travel + 4,
      ])].filter(y => y >= top && y <= bottom).sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired));
      slot.y = candidates.find(y => occupied.every(item =>
        y + slot.height / 2 + 3 <= item.y - item.travel - item.height / 2
        || y - slot.travel - slot.height / 2 >= item.y + item.height / 2 + 3)) ?? desired;
      slot.root.visible = true;
    });
    this.paint();
  }
  advance(milliseconds: number): void {
    for (const slot of this.pool) if (slot.root.visible) {
      slot.age += milliseconds;
      if (slot.age >= slot.lifetime) slot.root.visible = false;
    }
    this.paint();
  }
  setProjection(projection: BoardProjection | undefined): void {
    if (this.projection === projection) return;
    this.projection = projection;
    this.paint();
  }
  labels(): readonly MatchScoreLabel[] {
    const labels: MatchScoreLabel[] = [];
    for (const slot of this.pool) if (slot.root.visible && slot.root.alpha > .005) {
      labels.push({
        text: slot.number.text, size: Number(slot.number.style.fontSize), color: slot.color, alpha: slot.root.alpha,
        x: slot.x, y: slot.posedY, scaleX: slot.root.scale.x, scaleY: slot.root.scale.y, rotation: slot.root.rotation,
      });
    }
    return labels;
  }
  private paint(): void {
    for (const slot of this.pool) if (slot.root.visible) {
      const time = slot.age, emphasis = slot.emphasis;
      const peakX = 1.08 + .22 * emphasis, peakY = 1.08 + .32 * emphasis;
      let scaleX = 1, scaleY = 1;
      if (!this.reduced && time < 70) {
        const pop = 1 - (1 - time / 70) ** 2;
        scaleX = .85 + .1 * emphasis + (peakX - .85 - .1 * emphasis) * pop;
        scaleY = .85 - .2 * emphasis + (peakY - .85 + .2 * emphasis) * pop;
      } else if (!this.reduced && time < 120) {
        const settle = (time - 70) / 50;
        scaleX = peakX + (1 - .08 * emphasis - peakX) * settle;
        scaleY = peakY + (1 + .04 * emphasis - peakY) * settle;
      } else if (!this.reduced && time < 180) {
        const settle = (time - 120) / 60;
        scaleX = 1 - .08 * emphasis * (1 - settle);
        scaleY = 1 + .04 * emphasis * (1 - settle);
      }
      slot.root.scale.set(scaleX, scaleY);
      slot.root.rotation = this.reduced || time >= 180 ? 0
        : slot.direction * 5 * emphasis * Math.PI / 180 * Math.cos(Math.PI * time / 100) * (1 - time / 180);
      const drift = Math.max(0, (time - 120) / (slot.lifetime - 120));
      const y = slot.y - slot.travel * (1 - (1 - drift) ** 2);
      slot.posedY = y;
      const anchor = this.projection?.project(slot.x, y);
      slot.root.position.set(anchor?.x ?? slot.x, anchor?.y ?? y);
      slot.root.alpha = (this.reduced ? Math.min(1, time / 50) : 1)
        * (1 - Math.max(0, (time - (slot.lifetime - (160 + 20 * emphasis))) / (160 + 20 * emphasis)) ** 2);
      for (let index = 0; index < slot.accents.length; index++) {
        const accent = slot.accents[index];
        if (!slot.burst || time >= 220) { accent.visible = false; continue; }
        const t = time / 220, angle = index / Math.max(1, slot.accentCount) * Math.PI * 2 - Math.PI / 2;
        accent.position.set(Math.cos(angle) * (slot.radiusX + 10 * t), Math.sin(angle) * (slot.radiusY + 10 * t));
        accent.alpha = (1 - t) ** 2;
      }
    }
  }
  destroy(): void {
    this.root.destroy({ children: true });
    this.pool.length = 0;
  }
}
