import { Container, Graphics, GraphicsContext, Point } from 'pixi.js';
import { SIZE, type Board, type CampaignAttempt, type ResolutionEvent } from '../domain';
import type { CampaignPlaybackPresentation } from '../application/CampaignPlayback';
import { bakedCampaignMaterial } from './BaubleBanditArt';
import { BAUBLE_PERSPECTIVE } from './BaubleBoardPerspective';
import { breaksBaubleShell, SHELL_SPARK_MS } from './baubleBreakTiming';
import { BOARD_CELL, GAME_LAYOUT } from './layout';

const BURST_CAP = 216;
const FLIGHT_CAP = 36;
const IMPACT_MS = 174;
const WIN_HOLD = 1000;
const GOLD = 0xffc159;
const TEAL = 0x168678;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const dot = new GraphicsContext().circle(0, 0, 3.8).fill(0xdadada)
  .circle(-1.1, -1.2, 1.1).fill(0xffffff);
const spark = new GraphicsContext().poly([0, -4.7, 2, -1.7, 3.6, 0, 1.7, 1.6, 0, 4.7, -1.5, 1.5, -3.2, 0, -1.5, -1.6])
  .fill(0xffffff);
const sparkStreak = new GraphicsContext()
  .poly([0, -12, 2.7, 1, 0, 5, -2.7, 1]).fill(0xdcdcdc)
  .moveTo(0, -4).lineTo(0, 2.4).stroke({ color: 0xffffff, width: 1.45, cap: 'round' });
const impactCore = new GraphicsContext()
  .circle(0, 0, 16).fill({ color: 0xffc159, alpha: .24 })
  .circle(0, 0, 9.5).fill({ color: 0xffde9c, alpha: .78 })
  .poly([0, -26, 4, -5, 22, 0, 4, 5, 0, 22, -4, 5, -22, 0, -4, -5]).fill(0xfff8dd)
  .circle(0, 0, 4.5).fill(0xffffff);
const fractureWave = new GraphicsContext()
  .circle(0, 0, 19).stroke({ color: 0xffffff, width: 2.9, alpha: .85 })
  .circle(0, 0, 14).stroke({ color: 0xffffff, width: 1.3, alpha: .56 });
const shellShards = [
  new GraphicsContext()
    .moveTo(-7, 3).quadraticCurveTo(-4, -7, 7, -7).lineTo(4, 0).lineTo(6, 5).lineTo(-2, 6).closePath()
    .fill(0xd9d9d9).stroke({ color: 0x929292, width: 1.2, join: 'round' })
    .poly([-5, 4, 4, 0, 6, 5, -2, 6]).fill(0x9b9b9b)
    .moveTo(-5, 1).quadraticCurveTo(-2, -5, 4, -5.3).stroke({ color: 0xffffff, width: 1.4, cap: 'round' }),
  new GraphicsContext()
    .moveTo(-7, -5).quadraticCurveTo(3, -8, 7, 2).lineTo(0, 3).lineTo(-4, 7).lineTo(-2, 0).closePath()
    .fill(0xd9d9d9).stroke({ color: 0x929292, width: 1.2, join: 'round' })
    .poly([-7, -5, -2, 0, -4, 7, 0, 3, 1, -1]).fill(0x9b9b9b)
    .moveTo(-4, -4.3).quadraticCurveTo(2, -4.7, 5, .2).stroke({ color: 0xffffff, width: 1.4, cap: 'round' }),
];
const flight = new GraphicsContext().poly([0, -6.5, 3.5, -.8, 0, 5.2, -3.5, -.8])
  .fill(0xffffff).stroke({ color: 0x9a9a9a, width: 1.2, join: 'round' });
const ring = new GraphicsContext().circle(0, 0, 11).stroke({ color: 0xffffff, width: 2 });

type Mote = { born: number; life: number; x: number; y: number; node: Graphics };
type Burst = Mote & { dx: number; dy: number; size: number; heading: number; spin: number; tumble: number };
type Impact = { core: Graphics; wave: Graphics; born: number; scale: number };
type Flight = Mote & { slot: number; bend: number };
type Arrival = { time: number; slot: number };
type SlotViews = { icon?: Container; count: Container; check: Graphics };

function createPool<T extends Mote>(root: Container, cap: number, extra: () => Omit<T, keyof Mote>, context: GraphicsContext): T[] {
  return Array.from({ length: cap }, () => {
    const node = new Graphics({ context,
      label: 'collection-particle', eventMode: 'none', visible: false });
    root.addChild(node);
    return { born: -Infinity, life: 0, x: 0, y: 0, node, ...extra() } as T;
  });
}

function cellCenter(index: number) {
  return BAUBLE_PERSPECTIVE.project((index % SIZE + .5) * BOARD_CELL, (Math.floor(index / SIZE) + .5) * BOARD_CELL);
}

/** Replays the committed clear stream into the HUD and animates it on the same clock as the board. */
export class CollectionFeedback implements CampaignPlaybackPresentation {
  readonly boardFx = new Container({ label: 'collection-bursts', eventMode: 'none', zIndex: .65 });
  readonly hudFx = new Container({ label: 'collection-hud-fx', eventMode: 'none' });
  private readonly boardClip = new Graphics({ eventMode: 'none' })
    .rect(-10, -5, GAME_LAYOUT.board.width + 20, GAME_LAYOUT.board.height + 16).fill(0xffffff);
  private readonly impactLayer = new Container({ label: 'collection-impacts', eventMode: 'none' });
  private readonly impacts: readonly Impact[];
  private readonly bursts = createPool<Burst>(this.boardFx, BURST_CAP, () => ({
    dx: 0, dy: 0, size: 0, heading: 0, spin: 0, tumble: 0,
  }), dot);
  private readonly flights = createPool<Flight>(this.hudFx, FLIGHT_CAP, () => ({ slot: 0, bend: 0 }), flight);
  private readonly sweep = new Graphics({ label: 'collection-check-sweep', eventMode: 'none', visible: false });
  private readonly flashes: Graphics[] = [];
  private readonly checkPops: Graphics[] = [];
  private readonly yoke = new Point();
  private readonly origin = new Point();
  private readonly target = new Point();
  private readonly pending: Arrival[] = [];
  private readonly seen = new Set<string>();
  private readonly goalClearEvents = new Set<ResolutionEvent>();
  private readonly pulseAt: number[] = [];
  private readonly collectAt: number[] = [];
  private projected?: CampaignAttempt;
  private baseline?: CampaignAttempt;
  private completionAt?: number;
  private celebrationAt?: number;
  private freshWin = false;
  private clock = 0;

  constructor(private readonly slots: readonly SlotViews[], private readonly reduced: boolean) {
    // Keep the moving particle stencil out of the color batch to avoid Firefox/ANGLE triangles over the HUD.
    this.boardClip.context.batchMode = 'no-batch';
    this.boardFx.addChild(this.impactLayer);
    this.impacts = reduced ? [] : Array.from({ length: SIZE * SIZE }, () => {
      const core = new Graphics({ context: impactCore, label: 'collection-impact-flash', eventMode: 'none', visible: false });
      const wave = new Graphics({ context: fractureWave, eventMode: 'none', visible: false });
      this.impactLayer.addChild(wave, core);
      return { core, wave, born: -Infinity, scale: 1 };
    });
    this.hudFx.addChild(this.sweep);
    for (let i = 0; i < slots.length; i++) {
      const flash = new Graphics({ context: ring, label: 'collection-slot-pulse', eventMode: 'none', visible: false });
      const check = new Graphics({ label: 'collection-check-pop', eventMode: 'none', visible: false })
        .moveTo(0, 0).lineTo(3.2, 3.2).lineTo(9.6, -4)
        .stroke({ color: GOLD, width: 6, cap: 'round', join: 'round' })
        .moveTo(0, 0).lineTo(3.2, 3.2).lineTo(9.6, -4)
        .stroke({ color: TEAL, width: 2.8, cap: 'round', join: 'round' });
      this.flashes.push(flash);
      this.checkPops.push(check);
      this.hudFx.addChild(flash, check);
    }
  }

  get waitingForWin(): boolean {
    return this.freshWin && (this.celebrationAt === undefined || this.clock < this.celebrationAt + WIN_HOLD);
  }

  start(before: CampaignAttempt, committed: CampaignAttempt, events: readonly ResolutionEvent[]): void {
    this.baseline = before;
    this.projected = { ...before, movesRemaining: committed.movesRemaining };
    this.seen.clear();
    this.freshWin = before.outcome.status === 'playing' && committed.outcome.status === 'won';
    this.goalClearEvents.clear();
    if (this.freshWin) {
      const colors = new Set<string>(before.goals.flatMap(goal => goal.color ? [goal.color] : []));
      for (const event of events) {
        if (event.type === 'clear' && event.removed.some(piece => colors.has(piece.color))) this.goalClearEvents.add(event);
      }
    }
    this.completionAt = this.celebrationAt = undefined;
  }

  view(settled: CampaignAttempt): CampaignAttempt {
    return this.baseline === settled ? this.projected ?? settled : settled;
  }

  clear(board: Board, event: ResolutionEvent): void {
    const prior = this.projected;
    if (!prior) return;
    this.goalClearEvents.delete(event);
    const pieces = event.removed.filter(piece => {
      if (this.seen.has(piece.id)) return false;
      this.seen.add(piece.id);
      return true;
    });
    const tiers = new Map(event.score?.groups.flatMap(group => group.ids.map(id => [id, group.ids.length] as const)));
    const sparkDelay = !this.reduced && pieces.some(breaksBaubleShell) ? SHELL_SPARK_MS : 0;
    this.burst(board, pieces, tiers, event.cascade, sparkDelay);
    const goals = prior.goals.map((goal, slot) => {
      const awarded = pieces.filter(piece => goal.kind === 'stars' ? piece.starred : piece.color === goal.color);
      const collected = goal.kind === 'points' ? event.scoreTotal ?? goal.collected + event.scoreDelta
        : goal.collected + awarded.length;
      const credited = Math.min(goal.target, collected) - Math.min(goal.target, goal.collected);
      if (credited > 0) this.collectAt[slot] = this.clock;
      if (goal.color && awarded.length) this.launch(board, awarded, slot, goal.color, credited, sparkDelay);
      return { ...goal, collected };
    });
    this.projected = { ...prior, goals };
    if (this.freshWin && this.completionAt === undefined && goals.every(goal => goal.collected >= goal.target)) {
      this.completionAt = this.clock;
    }
    this.beginCelebration(this.clock);
  }

  advance(ms: number): void {
    this.clock += ms;
    let latest = this.completionAt ?? 0;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const { time, slot } = this.pending[i];
      if (time > this.clock) continue;
      this.pending.splice(i, 1);
      this.pulseAt[slot] = Math.max(time, this.pulseAt[slot] ?? -Infinity);
      latest = Math.max(latest, time);
    }
    this.beginCelebration(latest);
  }

  draw(board?: Container): void {
    if (board && !this.boardFx.parent) {
      board.addChild(this.boardClip, this.boardFx);
      this.boardFx.mask = this.boardClip;
    }
    let active = this.drawImpacts();
    for (const mote of this.bursts) {
      const t = (this.clock - mote.born) / mote.life;
      const { node } = mote;
      const alive = t >= 0 && t < 1;
      if (node.visible !== alive) node.visible = alive;
      if (!alive) continue;
      active = true;
      const travel = 1 - (1 - t) ** 2.7;
      node.position.set(mote.x + mote.dx * travel, mote.y + mote.dy * travel + (this.reduced ? 0 : 29 * t ** 2));
      node.alpha = Math.min(1, (1 - t) * 2.9);
      node.rotation = mote.heading + mote.spin * t;
      const size = mote.size * (1 - .41 * t);
      node.scale.set(size * (1 - .46 * Math.sin(mote.tumble * t) ** 2), size);
    }
    this.boardFx.visible = active;
    if (!board || !this.hudFx.parent) return;
    for (const mote of this.flights) {
      const t = (this.clock - mote.born) / mote.life;
      const { node } = mote;
      const alive = t >= 0 && t < 1;
      if (node.visible !== alive) node.visible = alive;
      if (!alive) continue;
      this.yoke.set(mote.x, mote.y);
      this.hudFx.toLocal(this.yoke, board, this.origin);
      this.slotPosition(mote.slot, this.target);
      const travel = t * t * (3 - 2 * t);
      node.position.set(lerp(this.origin.x, this.target.x, travel) + Math.sin(Math.PI * travel) * mote.bend,
        lerp(this.origin.y, this.target.y, travel) - Math.sin(Math.PI * travel) * 48);
      node.rotation = Math.atan2(this.target.x - this.origin.x + Math.cos(Math.PI * travel) * mote.bend * Math.PI,
        this.origin.y - this.target.y + Math.cos(Math.PI * travel) * 48 * Math.PI);
      node.alpha = Math.min(1, .6 + 4 * t, (1 - t) * 13);
      node.scale.set(1.05 - .4 * t);
    }
    const celebrationAge = this.clock - (this.celebrationAt ?? Infinity);
    this.drawSweep(celebrationAge);
    this.slots.forEach(({ check }, slot) => {
      const collect = this.clock - (this.collectAt[slot] ?? -Infinity);
      const arrived = this.clock - (this.pulseAt[slot] ?? -Infinity);
      const beat = celebrationAge - slot * 135;
      const celebrate = !this.reduced && beat >= 0 && beat < 450;
      const flash = this.flashes[slot];
      flash.visible = (!this.reduced && (collect < 135 || arrived < 260)) || celebrate;
      if (flash.visible) {
        this.slotPosition(slot, this.target);
        const time = celebrate ? beat / 450 : arrived < 260 ? arrived / 260 : collect / 135;
        flash.position.copyFrom(this.target);
        flash.tint = celebrate ? (beat < 170 ? GOLD : TEAL) : arrived < 260 ? GOLD : TEAL;
        flash.scale.set((celebrate ? .8 : .68) + time * .93);
        flash.alpha = (1 - time) * (celebrate ? .9 : .72);
      }
      const pop = this.checkPops[slot];
      pop.visible = celebrate && check.visible;
      if (pop.visible) {
        this.yoke.set(0, 0);
        this.hudFx.toLocal(this.yoke, check, this.target);
        pop.position.copyFrom(this.target);
        pop.scale.set(1 + .45 * Math.sin(Math.PI * clamp(beat / 320)));
        pop.alpha = Math.min(1, beat / 45, (450 - beat) / 140);
      }
    });
  }

  private drawImpacts(): boolean {
    let active = false;
    for (const { core, wave, born, scale } of this.impacts) {
      const t = (this.clock - born) / IMPACT_MS;
      core.visible = t >= 0 && t < .52;
      wave.visible = t >= 0 && t < 1;
      if (core.visible) {
        core.alpha = .94 * (1 - t / .52) ** 1.8;
        core.scale.set(scale * (1 - .4 * t), scale * (1 + .85 * t));
      }
      if (wave.visible) {
        active = true;
        wave.alpha = .86 * (1 - t) ** 1.7;
        wave.scale.set(scale * (.68 + 1.04 * (1 - (1 - t) ** 2)));
      }
    }
    return active;
  }

  private drawSweep(age: number): void {
    const duration = 410 + 105 * (this.slots.length - 1);
    this.sweep.visible = !this.reduced && this.slots.length > 0 && age >= 0 && age < duration;
    if (!this.sweep.visible) return;
    this.slotPosition(0, this.origin);
    this.slotPosition(this.slots.length - 1, this.target);
    const left = this.origin.x - 19, right = this.target.x + 43;
    const t = age / duration, head = lerp(left, right, t), tail = Math.max(left, head - 37);
    const y = this.target.y + 16;
    const alpha = Math.min(1, t * 6, (1 - t) * 6);
    this.sweep.clear().moveTo(tail, y).lineTo(head, y).stroke({ color: TEAL, alpha: alpha * .7, width: 2.2, cap: 'round' })
      .moveTo(Math.max(tail, head - 11), y).lineTo(head, y).stroke({ color: GOLD, alpha, width: 2.5, cap: 'round' });
  }

  private slotPosition(slot: number, out: Point): void {
    const { icon, count } = this.slots[slot];
    this.yoke.set(0, 0);
    this.hudFx.toLocal(this.yoke, icon ?? count, out);
  }

  private burst(board: Board, pieces: ResolutionEvent['removed'], tiers: Map<string, number>, cascade: number, delay: number): void {
    if (!pieces.length) return;
    let count = 0;
    const available = this.bursts.filter(mote => this.clock >= mote.born + mote.life);
    const allotment = Math.max(1, Math.floor(available.length / pieces.length));
    for (const [pieceIndex, piece] of pieces.entries()) {
      const index = board.cells.indexOf(piece.id);
      if (index < 0) continue;
      const { x, y, scale } = cellCenter(index);
      const power = Math.max(0, Math.min(5, (tiers.get(piece.id) ?? 3) - 3) + Math.min(3, cascade - 1));
      const quantity = this.reduced ? 1 : Math.min(allotment, 20 + power);
      const shardCount = this.reduced ? 0 : 5 + Math.min(2, Math.floor(power / 2));
      const material = bakedCampaignMaterial(piece.color);
      const impact = this.impacts[index];
      if (impact) {
        impact.born = this.clock + delay;
        impact.scale = scale * (1 + .065 * power);
        impact.core.position.set(x, y);
        impact.core.rotation = index % 2 ? -.19 : .19;
        impact.wave.position.set(x, y);
        impact.wave.tint = material?.lit ?? GOLD;
      }
      for (let i = 0; i < quantity; i++) {
        const mote = available[count];
        if (!mote) return;
        const shard = i < shardCount;
        const streak = !shard && !this.reduced && i % 3 === 1;
        const angle = 2 * Math.PI * ((i * .618034) % 1) + (index + pieceIndex) * 2.39996;
        const radius = this.reduced ? 0 : ((shard ? 43 : 36) + power * 4 + (i % 4) * 8) * scale;
        mote.born = this.clock + delay + (shard || this.reduced ? 0 : (i % 4) * 13);
        mote.life = this.reduced ? 100 : (shard ? 325 : 250) + power * 19 + (i % 3) * 22;
        const originOffset = this.reduced ? 0 : (shard ? 9 : 5) * scale;
        mote.x = x + Math.cos(angle) * originOffset;
        mote.y = y + Math.sin(angle) * originOffset;
        mote.dx = Math.cos(angle) * radius;
        mote.dy = Math.sin(angle) * radius;
        mote.size = this.reduced ? 1.1 : ((shard ? 1.24 : .88) + (i % 3) * .21) * scale;
        mote.heading = streak ? angle - Math.PI / 2 : 0;
        mote.spin = this.reduced || streak ? 0 : (i % 2 ? 1 : -1) * (shard ? 5.2 + i % 3 : 2);
        mote.tumble = shard ? 4.1 + (i % 3) * 1.6 : 0;
        mote.node.context = shard ? shellShards[(i + index) % 2] : streak ? sparkStreak : !this.reduced && i % 3 === 0 ? spark : dot;
        mote.node.label = shard ? 'collection-shell-shard' : 'collection-particle';
        mote.node.tint = shard || streak || i % 4 === 0 ? material?.lit ?? GOLD : material?.body ?? TEAL;
        count++;
      }
    }
  }

  private launch(board: Board, pieces: ResolutionEvent['removed'], slot: number, color: string, credited: number, delay: number): void {
    const sources = pieces.map(piece => board.cells.indexOf(piece.id)).filter(index => index >= 0);
    if (!sources.length) return;
    if (this.reduced) {
      this.pulseAt[slot] = this.clock;
      return;
    }
    let last = this.clock;
    let dots = 0;
    const material = bakedCampaignMaterial(color);
    const quantity = credited > 0 ? Math.min(5, 2 + credited) : 2;
    for (let i = 0; i < quantity; i++) {
      const mote = this.flights.find(mote => this.clock >= mote.born + mote.life);
      if (!mote) break;
      const { x, y } = cellCenter(sources[i % sources.length]);
      mote.x = x + (i % 3 - 1) * 6;
      mote.y = y;
      mote.slot = slot;
      mote.bend = (i % 2 ? -1 : 1) * (16 + i * 6);
      mote.born = this.clock + delay + 45 + 23 * i;
      mote.life = 375 + y * .21 + i * 9;
      mote.node.tint = i % 4 === 0 ? material?.lit ?? GOLD : material?.body ?? TEAL;
      last = Math.max(last, mote.born + mote.life);
      dots++;
    }
    if (dots) this.pending.push({ time: last, slot });
  }

  private beginCelebration(at: number): void {
    if (this.completionAt === undefined || this.celebrationAt !== undefined || this.pending.length || this.goalClearEvents.size) return;
    this.celebrationAt = at;
  }
}
