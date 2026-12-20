import { Graphics, type PointData } from 'pixi.js';
import type { PlayFrame } from '../application/PlaySession';
import { firingBellPose, KEY_CELL_MS, type BoosterStrikeFrame, type StrikeBeat } from '../application/BoosterStrikePlayback';
import { SIZE, type Cell, type ResolutionEvent } from '../domain';
import type { BoosterBlast } from '../domain/boosters';
import type { BoardProjection } from './BaubleBoardPerspective';
import { BOARD_CELL } from './layout';
import { bakedCampaignMaterial } from './BaubleBanditArt';
import { SwirlLanternEffects } from './SwirlLanternEffects';
import { bellWave, jewelBeam, contactSparks, sparkDust, CROSS_LIGHT, RUBY_LIGHT } from './BoosterSparkArt';

type ScreenPoint = PointData & { scale: number };
type Cue =
  | { kind: 'bomb'; origin: ScreenPoint }
  | { kind: 'crossburst'; origin: ScreenPoint; arms: readonly ScreenPoint[] }
  | { kind: 'color-sweep'; origin: ScreenPoint; targets: readonly ScreenPoint[]; color: number };
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const limit = (t: number) => Math.min(1, Math.max(0, t));
const MAX_CUES = 6;
const GOLD = 0xffbd3e;
const LIGHT = 0xfffbdc;

function screenCell({ row, column }: Cell, projection?: BoardProjection): ScreenPoint {
  const x = (column + .5) * BOARD_CELL, y = (row + .5) * BOARD_CELL;
  return projection?.project(x, y) ?? { x, y, scale: 1 };
}

function keyPoint(origin: Cell, end: Cell, progress: number, projection?: BoardProjection): ScreenPoint {
  return screenCell({ row: lerp(origin.row, end.row, progress), column: lerp(origin.column, end.column, progress) }, projection);
}

function projectCue({ kind, origin: cell, cells }: BoosterBlast, frame: PlayFrame, projection?: BoardProjection): Cue {
  const origin = screenCell(cell, projection);
  const project = (target: Cell) => screenCell(target, projection);
  const others = (target: Cell) => target.row !== cell.row || target.column !== cell.column;
  if (kind === 'bomb') return { kind, origin };
  if (kind === 'crossburst') {
    const row = cells.filter(target => target.row === cell.row);
    const column = cells.filter(target => target.column === cell.column);
    return { kind, origin, arms: [row[0], row.at(-1), column[0], column.at(-1)].filter((target): target is Cell => !!target)
      .filter(others).map(project) };
  }
  const id = frame.board.cells[cell.row * SIZE + cell.column];
  const color = (id && bakedCampaignMaterial(frame.board.pieces[id].color)?.body) || 0x168678;
  return { kind, origin, color, targets: cells.filter(others).slice(0, 12).map(project) };
}

/** Brief origin, lane, and link cues live on the board and use the domain's recorded blast footprints. */
export class BoosterEffects {
  readonly root = new Graphics({ label: 'booster-light-cues', eventMode: 'none', zIndex: .8 });
  readonly lantern = new SwirlLanternEffects();
  private lastEvent?: ResolutionEvent;
  private lastStrike?: BoosterStrikeFrame['strike'];
  private lastProjection?: BoardProjection;
  private cues: Cue[] = [];
  private strikeCues: { cue: Cue; targets: readonly ScreenPoint[] }[] = [];
  private lastContactStrike?: BoosterStrikeFrame['strike'];
  private contacts: { cell: Cell; atMs: number; source: BoosterBlast['kind']; color: string }[] = [];

  update(frame: PlayFrame, reduced: boolean, projection?: BoardProjection): void {
    this.lantern.hide();
    if (frame.boosterStrike) {
      this.strike(frame, frame.boosterStrike, projection);
      return;
    }
    const transition = frame.transition;
    const event = transition?.event;
    const blasts = event?.boosterBlasts;
    this.root.visible = !!transition && !!blasts?.length && !transition.anticipation && !transition.boosterStrikeImpact &&
      transition.progress < (reduced ? .24 : .74);
    if (!this.root.visible || !transition || !blasts) return;
    if (event !== this.lastEvent || projection !== this.lastProjection || this.lastStrike) {
      this.lastEvent = event;
      this.lastStrike = undefined;
      this.lastProjection = projection;
      this.cues = blasts.slice(0, MAX_CUES).map(blast => projectCue(blast, frame, projection));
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

  private strike(frame: PlayFrame, strikeFrame: BoosterStrikeFrame, projection?: BoardProjection): void {
    const { strike, age } = strikeFrame;
    this.root.visible = true;
    this.root.clear();
    this.drawContacts(frame, strikeFrame, projection);
    const index = strike.beats.findIndex(beat => age >= beat.startMs && age < beat.endMs);
    const beat = index < 0 ? strike.beats.at(-1)! : strike.beats[index];
    if (index >= 0 && beat.blast.kind === 'color-sweep') {
      const { row, column } = beat.blast.origin;
      const id = frame.board.cells[row * SIZE + column];
      this.lantern.draw(beat, age - beat.startMs, strike.reduced, id ? frame.board.pieces[id].color : '',
        cell => screenCell(cell, projection), this.root);
      return;
    }
    if (strike.reduced) {
      if (beat.blast.kind === 'crossburst') this.staticKey(beat, projection);
      return;
    }
    if (index < 0) return;
    const elapsed = age - beat.startMs;
    if (beat.blast.kind === 'crossburst') {
      if (elapsed >= beat.windupMs) this.key(beat, elapsed - beat.windupMs, projection);
      return;
    }
    if (strike !== this.lastStrike || projection !== this.lastProjection) {
      this.lastStrike = strike;
      this.lastProjection = projection;
      this.strikeCues = strike.beats.map(({ blast, targets }) => ({ cue: projectCue(blast, frame, projection),
        targets: targets.map(({ cell }) => screenCell(cell, projection)) }));
    }
    const { cue, targets } = this.strikeCues[index];
    const pose = firingBellPose(elapsed, beat.windupMs);
    const origin = { ...cue.origin, scale: cue.origin.scale * pose.scale };
    if (elapsed < beat.windupMs) {
      this.rim(origin, pose.rotation);
      return;
    }
    const flight = elapsed - beat.windupMs;
    const travel = beat.endMs - beat.startMs - beat.windupMs;
    const front = limit(flight / Math.max(1, travel));
    const radius = Math.max(24, ...targets.map(target => Math.hypot(target.x - cue.origin.x, target.y - cue.origin.y)));
    const near = projection?.project(0, 0), far = projection?.project(BOARD_CELL * SIZE, BOARD_CELL * SIZE);
    bellWave(this.root, cue.origin, lerp(14 * cue.origin.scale, radius + 5, front), cue.origin.scale,
      1 - .5 * front, { left: Math.max(4, (far?.x ?? 360) - 360), top: Math.max(3, near?.y ?? 0),
        right: Math.min(356, far?.x ?? 360), bottom: Math.min(356, far?.y ?? 360) });
    for (const [i, target] of beat.targets.entries()) {
      if (flight < target.flightMs) this.spark(origin, targets[i], flight / target.flightMs);
    }
  }

  private drawContacts(frame: PlayFrame, { strike, age }: BoosterStrikeFrame, projection?: BoardProjection): void {
    if (strike !== this.lastContactStrike) {
      this.lastContactStrike = strike;
      const byPiece = new Map(strike.hits.filter(hit => hit.dx || hit.dy).map(hit => [hit.piece.id, hit]));
      for (const beat of strike.beats) {
        if (beat.blast.kind !== 'bomb') continue;
        for (const { cell, flightMs } of beat.targets) {
          const id = frame.board.cells[cell.row * SIZE + cell.column];
          const atMs = beat.startMs + beat.windupMs + flightMs;
          if (id && atMs < (byPiece.get(id)?.atMs ?? Infinity)) {
            const piece = frame.board.pieces[id];
            byPiece.set(id, { piece, cell, atMs, source: 'bomb', dx: 0, dy: 0 });
          }
        }
      }
      this.contacts = [...byPiece.values()].map(hit => ({ ...hit, color: hit.piece.color }));
    }
    for (const { cell, atMs, source, color } of this.contacts) {
      const elapsed = age - atMs;
      if (elapsed < 0 || elapsed >= 88) continue;
      const p = screenCell(cell, projection);
      const tint = source === 'bomb' ? RUBY_LIGHT : source === 'crossburst' ? CROSS_LIGHT :
        bakedCampaignMaterial(color)?.lit ?? 'white';
      contactSparks(this.root, p, elapsed * 1.62, cell.row * SIZE + cell.column, strike.reduced, p.scale,
        typeof tint === 'string' ? Number.parseInt(tint.replace('#', ''), 16) || GOLD : tint);
      if (!strike.reduced && elapsed < 45) this.root.beginPath().circle(p.x, p.y, (7 + elapsed * .23) * p.scale)
        .stroke({ color: GOLD, width: 1.8 * p.scale, alpha: 1 - elapsed / 45 });
    }
  }

  private key({ blast, arms }: StrikeBeat, age: number, projection?: BoardProjection): void {
    for (const { cell, flightMs } of arms) {
      if (age >= flightMs) continue;
      const head = keyPoint(blast.origin, cell, age / flightMs, projection);
      const tail = keyPoint(blast.origin, cell, Math.max(0, age - KEY_CELL_MS * 1.35) / flightMs, projection);
      const origin = screenCell(blast.origin, projection);
      this.root.beginPath().moveTo(origin.x, origin.y).lineTo(head.x, head.y)
        .stroke({ color: CROSS_LIGHT, alpha: .36, width: 7 * head.scale, cap: 'round' });
      jewelBeam(this.root, tail, head, head.scale);
      if (age > 8) sparkDust(this.root, [tail], age, cell.row + cell.column);
    }
  }

  private staticKey({ blast, targets }: StrikeBeat, projection?: BoardProjection): void {
    // Marks live in the space before each hit bauble, leaving its own art untouched.
    for (const { cell } of targets) {
      const span = Math.abs(cell.row - blast.origin.row) + Math.abs(cell.column - blast.origin.column);
      const start = keyPoint(blast.origin, cell, 1 - .63 / span, projection);
      const end = keyPoint(blast.origin, cell, 1 - .37 / span, projection);
      this.root.beginPath().moveTo(start.x, start.y).lineTo(end.x, end.y)
        .stroke({ color: CROSS_LIGHT, width: 3 * end.scale, alpha: .9, cap: 'round' });
    }
  }

  private rim({ x, y, scale }: ScreenPoint, tilt = 0, color = GOLD): void {
    const c = Math.cos(tilt), s = Math.sin(tilt);
    const point = (u: number, v: number): [number, number] => [x + (u * c - v * s) * scale, y + (u * s + v * c) * scale];
    const sides = 20, bottom = 19;
    const path = () => this.root.beginPath().moveTo(...point(-sides, 8))
      .bezierCurveTo(...point(-17, bottom - 1), ...point(-8, bottom), ...point(0, bottom))
      .bezierCurveTo(...point(8, bottom), ...point(17, bottom - 1), ...point(sides, 8));
    path().stroke({ color: RUBY_LIGHT, width: 9 * scale, alpha: .64, cap: 'round' });
    path().stroke({ color, width: 5.2 * scale, cap: 'round' });
    path().stroke({ color: LIGHT, width: 2.6 * scale, cap: 'round' });
  }

  private spark(origin: ScreenPoint, end: ScreenPoint, t: number): void {
    const head = 1 - (1 - t) ** 1.6;
    const tail = Math.max(0, head - .17);
    const y = origin.y + 14 * origin.scale;
    const targetY = end.y;
    const x = lerp(origin.x, end.x, head), headY = lerp(y, targetY, head);
    const path = () => this.root.beginPath().moveTo(lerp(origin.x, end.x, tail), lerp(y, targetY, tail)).lineTo(x, headY);
    path().stroke({ color: RUBY_LIGHT, width: 8, alpha: .8, cap: 'round' });
    path().stroke({ color: GOLD, width: 4.6, cap: 'round' });
    path().stroke({ color: LIGHT, width: 2.1, cap: 'round' });
    this.root.beginPath().circle(x, headY, 5.7 * end.scale).fill({ color: GOLD, alpha: .55 });
    this.root.beginPath().circle(x, headY, 3.55 * end.scale).fill(LIGHT);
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
