import { Container, Graphics, GraphicsContext, Point } from 'pixi.js';
import { SIZE, type Board, type CampaignAttempt, type ResolutionEvent } from '../domain';
import type { CampaignPlaybackPresentation } from '../application/CampaignPlayback';
import type { StrikeHit } from '../application/BoosterStrikePlayback';
import { bakedCampaignMaterial } from './BaubleBanditArt';
import { CAMPAIGN_WIN_HOLD_MS, winExitOpacity } from './campaignWinTiming';
import { CampaignWinRibbon } from './CampaignWinRibbon';
import { BAUBLE_PERSPECTIVE } from './BaubleBoardPerspective';
import { breaksBaubleShell, SHELL_SPARK_MS } from './baubleBreakTiming';
import { BOARD_CELL, GAME_LAYOUT } from './layout';

const BURST_CAP = 216;
const FLIGHT_CAP = 36;
const IMPACT_MS = 174;
const FLIGHT_START_MS = 45;
const FLIGHT_DURATION_MS = 410;
const ARRIVAL_SPACING_MS = 68;
const REDUCED_ARRIVAL_MS = 90;
const COUNT_BOUNCE_MS = 150;
const COUNT_POP_MS = 34;
const KEY_BURST_COUNT = 14;
const KEY_FADE_TAIL_MS = 128;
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
type Burst = Mote & { dx: number; dy: number; size: number; heading: number; spin: number; tumble: number; tailMs: number };
type Impact = { core: Graphics; wave: Graphics; born: number; scale: number };
type Flight = Mote & { slot: number; bend: number };
type Arrival = { time: number; slot: number; amount: number; flight?: true };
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
    dx: 0, dy: 0, size: 0, heading: 0, spin: 0, tumble: 0, tailMs: 0,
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
  private readonly creditedWaves = new Set<ResolutionEvent>();
  private readonly pulseAt: number[] = [];
  private readonly countBounceAt: number[] = [];
  private remainingCredit: number[] = [];
  private projected?: CampaignAttempt;
  private baseline?: CampaignAttempt;
  private committed?: CampaignAttempt;
  private celebrationAt?: number;
  private ribbon?: CampaignWinRibbon;
  private freshWin = false;
  private finalStrikeClear?: ResolutionEvent;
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
    this.hudFx.on('removed', () => {
      this.countBounceAt.length = 0;
      for (const { count } of slots) if (!count.destroyed) count.scale.set(1);
    });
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

  /** Elapsed time in the existing hold, only on the move that earned the win. */
  get winAge(): number | undefined {
    if (!this.freshWin || this.celebrationAt === undefined) return;
    const age = this.clock - this.celebrationAt;
    return age < CAMPAIGN_WIN_HOLD_MS ? age : undefined;
  }

  get waitingForWin(): boolean {
    return this.freshWin && (this.celebrationAt === undefined || this.clock < this.celebrationAt + CAMPAIGN_WIN_HOLD_MS);
  }

  takeWinRibbon(): CampaignWinRibbon | undefined {
    const ribbon = this.ribbon;
    this.ribbon = undefined;
    return ribbon;
  }

  start(before: CampaignAttempt, committed: CampaignAttempt, events: readonly ResolutionEvent[] = []): void {
    const displayed = this.view(before);
    this.baseline = before;
    this.committed = committed;
    this.projected = { ...before, goals: displayed.goals, movesRemaining: committed.movesRemaining };
    // Reserve this turn's credits from the committed goals, including when a previous turn's dots are still in flight.
    this.remainingCredit = before.goals.map((goal, slot) =>
      Math.max(0, Math.min(goal.target, committed.goals[slot].collected) - Math.min(goal.target, goal.collected)));
    this.seen.clear();
    this.creditedWaves.clear();
    this.freshWin = before.outcome.status === 'playing' && committed.outcome.status === 'won';
    this.finalStrikeClear = events.some(event => event.boosterBlasts?.some(blast => blast.kind !== 'bomb'))
      ? events.filter(event => event.type === 'clear').at(-1) : undefined;
    this.celebrationAt = undefined;
  }

  view(settled: CampaignAttempt): CampaignAttempt {
    return this.baseline === settled || (this.committed === settled && this.pending.length)
      ? this.projected ?? settled : settled;
  }

  clear(board: Board, event: ResolutionEvent): void {
    if (!this.projected || this.creditedWaves.has(event)) return;
    this.creditedWaves.add(event);
    if (this.finalStrikeClear === event) this.finalStrikeClear = undefined;
    const pieces = this.unseen(event.removed);
    const sparkDelay = !this.reduced && pieces.some(breaksBaubleShell) ? SHELL_SPARK_MS : 0;
    this.showPieces(board, event, pieces, sparkDelay);
    this.projected.goals.forEach((goal, slot) => {
      if (goal.kind !== 'points') return;
      const credited = Math.min(this.remainingCredit[slot], event.scoreDelta);
      this.remainingCredit[slot] -= credited;
      this.credit(slot, credited);
    });
    this.beginCelebration();
  }

  strikeHits(board: Board, event: ResolutionEvent, hits: readonly StrikeHit[]): void {
    if (!this.projected) return;
    const pieces = this.unseen(hits.map(hit => hit.piece));
    const directions = new Map(hits.map(hit => [hit.piece.id, hit]));
    this.showPieces(board, event, pieces, 0, directions);
  }

  private unseen(pieces: ResolutionEvent['removed']): ResolutionEvent['removed'] {
    return pieces.filter(piece => {
      if (this.seen.has(piece.id)) return false;
      this.seen.add(piece.id);
      return true;
    });
  }

  private showPieces(board: Board, event: ResolutionEvent, pieces: ResolutionEvent['removed'], delay: number,
    directions?: ReadonlyMap<string, StrikeHit>): void {
    if (!pieces.length || !this.projected) return;
    const tiers = new Map(event.score?.groups.flatMap(group => group.ids.map(id => [id, group.ids.length] as const)));
    this.burst(board, pieces, tiers, event.cascade, delay, directions);
    this.projected.goals.forEach((goal, slot) => {
      if (goal.kind === 'points') return;
      const awarded = pieces.filter(piece => goal.kind === 'stars' ? piece.starred : piece.color === goal.color);
      const credited = Math.min(this.remainingCredit[slot], awarded.length);
      if (credited <= 0) return;
      this.remainingCredit[slot] -= credited;
      if (goal.color || directions) this.launch(board, awarded.slice(0, credited), slot, goal.color, credited, delay);
      else this.credit(slot, credited);
    });
  }

  advance(ms: number): void {
    this.clock += ms;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const { time, slot, amount, flight } = this.pending[i];
      if (time > this.clock) continue;
      this.pending.splice(i, 1);
      this.credit(slot, amount, flight);
    }
    this.beginCelebration();
  }

  draw(board?: Container, reduced = this.reduced, resolution = 1): void {
    if (board && !this.boardFx.parent) {
      board.addChild(this.boardClip, this.boardFx);
      this.boardFx.mask = this.boardClip;
    }
    let active = this.drawImpacts();
    for (const mote of this.bursts) {
      const age = this.clock - mote.born;
      const { node } = mote;
      const alive = age >= 0 && age < mote.life;
      if (node.visible !== alive) node.visible = alive;
      if (!alive) continue;
      active = true;
      const motionMs = mote.life - mote.tailMs;
      const t = Math.min(1, age / motionMs);
      const drift = mote.tailMs ? .08 * Math.max(0, age - motionMs) / mote.tailMs : 0;
      const travel = 1 - (1 - t) ** 2.7 + drift;
      node.position.set(mote.x + mote.dx * travel, mote.y + mote.dy * travel + (this.reduced ? 0 : 29 * (t ** 2 + drift)));
      node.alpha = Math.min(1, (mote.life - age) / (motionMs / 2.9 + mote.tailMs));
      node.rotation = mote.heading + mote.spin * t;
      const size = mote.size * (1 - .41 * t);
      node.scale.set(size * (1 - .46 * Math.sin(mote.tumble * t) ** 2), size);
    }
    this.boardFx.visible = active;
    if (!board || !this.hudFx.parent) return;
    const age = this.winAge;
    if (age !== undefined && !this.ribbon && this.projected) {
      this.ribbon = new CampaignWinRibbon(this.projected.level % 10 === 0, resolution);
      this.hudFx.addChild(this.ribbon);
    }
    if (this.ribbon) {
      if (age !== undefined) this.ribbon.update(age, reduced);
      board.alpha = age === undefined ? 1 : 1 - .34 * this.ribbon.alpha * winExitOpacity(age);
    }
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
      node.alpha = Math.min(1, .6 + 4 * t);
      node.scale.set(1.05 - .4 * t);
    }
    const celebrationAge = this.clock - (this.celebrationAt ?? Infinity);
    this.drawSweep(celebrationAge);
    if (reduced) this.countBounceAt.length = 0;
    this.slots.forEach(({ count, check }, slot) => {
      const bounce = this.clock - (this.countBounceAt[slot] ?? -Infinity);
      if (bounce < COUNT_BOUNCE_MS) {
        const lift = 1 - (1 - clamp(bounce / COUNT_POP_MS)) ** 2;
        const t = clamp((bounce - COUNT_POP_MS) / (COUNT_BOUNCE_MS - COUNT_POP_MS));
        const settle = t * t * (3 - 2 * t);
        count.scale.set(lerp(lerp(.99, 1.16, lift), 1, settle), lerp(lerp(.96, 1.18, lift), 1, settle));
      } else if (count.scale.x !== 1 || count.scale.y !== 1) {
        count.scale.set(1);
      }
      const arrived = this.clock - (this.pulseAt[slot] ?? -Infinity);
      const colorArrival = !!this.projected?.goals[slot]?.color;
      const pulseDuration = reduced ? 130 : colorArrival ? 215 : 135;
      const beat = celebrationAge - slot * 16;
      const celebrate = !this.reduced && beat >= 0 && beat < 190;
      const flash = this.flashes[slot];
      flash.visible = arrived < pulseDuration || celebrate;
      if (flash.visible) {
        this.slotPosition(slot, this.target);
        const time = celebrate ? beat / 190 : arrived / pulseDuration;
        flash.position.copyFrom(this.target);
        flash.tint = celebrate ? (beat < 85 ? GOLD : TEAL) : colorArrival ? GOLD : TEAL;
        flash.scale.set(reduced ? .88 : (celebrate ? .8 : .68) + time * .93);
        flash.alpha = (1 - time) * (celebrate ? .9 : .72);
      }
      const pop = this.checkPops[slot];
      pop.visible = celebrate && check.visible;
      if (pop.visible) {
        this.yoke.set(0, 0);
        this.hudFx.toLocal(this.yoke, check, this.target);
        pop.position.copyFrom(this.target);
        pop.scale.set(1 + .45 * Math.sin(Math.PI * clamp(beat / 155)));
        pop.alpha = Math.min(1, beat / 45, (190 - beat) / 55);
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
    const duration = 190;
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

  private burst(board: Board, pieces: ResolutionEvent['removed'], tiers: Map<string, number>, cascade: number, delay: number,
    directions?: ReadonlyMap<string, StrikeHit>): void {
    if (!pieces.length) return;
    let count = 0;
    const available = this.bursts.filter(mote => this.clock >= mote.born + mote.life);
    if (!directions) {
      // Regular clears can reclaim the extended fade once its original motion window has ended.
      available.push(...this.bursts.filter(mote => this.clock < mote.born + mote.life &&
        this.clock >= mote.born + mote.life - mote.tailMs));
    } else if (available.length < pieces.length * 4) {
      const occupied = this.bursts.filter(mote => this.clock < mote.born + mote.life).sort((a, b) => a.born - b.born);
      available.push(...occupied.slice(0, pieces.length * 4 - available.length));
    }
    const allotment = Math.max(1, Math.floor(available.length / pieces.length));
    for (const [pieceIndex, piece] of pieces.entries()) {
      const index = board.cells.indexOf(piece.id);
      if (index < 0) continue;
      const { x, y, scale } = cellCenter(index);
      const impulse = directions?.get(piece.id);
      const rich = !this.reduced && impulse?.source === 'crossburst' && breaksBaubleShell(piece);
      const shellDelay = !this.reduced && impulse && breaksBaubleShell(piece) ? SHELL_SPARK_MS : 0;
      const power = Math.max(0, Math.min(5, (tiers.get(piece.id) ?? 3) - 3) + Math.min(3, cascade - 1));
      const quantity = this.reduced ? 1 : Math.min(allotment, rich ? KEY_BURST_COUNT : impulse ? 9 : 20 + power);
      const shardCount = this.reduced ? 0 : rich ? 8 : 5 + Math.min(2, Math.floor(power / 2));
      const material = bakedCampaignMaterial(piece.color);
      const impact = this.impacts[index];
      if (impact && !impulse) {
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
        const chip = rich && shard && i >= 4;
        const streak = !shard && !this.reduced && i % 3 === 1;
        const angle = 2 * Math.PI * ((i * .618034) % 1) + (index + pieceIndex) * 2.39996;
        const radius = this.reduced ? 0 : ((shard ? 43 : 36) + power * 4 + (i % 4) * 8) * scale;
        mote.born = this.clock + delay + shellDelay + (shard || this.reduced ? 0 : (i % 4) * 13);
        mote.tailMs = rich ? KEY_FADE_TAIL_MS : 0;
        mote.life = this.reduced ? 100 : (shard ? 325 : 250) + power * 19 + (i % 3) * 22 + mote.tailMs;
        const originOffset = this.reduced ? 0 : (shard ? 9 : 5) * scale;
        const kickX = this.reduced ? 0 : (impulse?.dx ?? 0) * scale;
        const kickY = this.reduced ? 0 : (impulse?.dy ?? 0) * scale;
        mote.x = x + Math.cos(angle) * originOffset + 3 * kickX;
        mote.y = y + Math.sin(angle) * originOffset + 3 * kickY;
        mote.dx = Math.cos(angle) * radius + 24 * kickX;
        mote.dy = Math.sin(angle) * radius + 24 * kickY;
        let size = (shard ? 1.24 : .88) + (i % 3) * .21;
        if (rich && (chip || !shard)) size *= chip ? .55 : .74;
        mote.size = this.reduced ? 1.1 : size * scale;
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

  private launch(board: Board, pieces: ResolutionEvent['removed'], slot: number, color: string | undefined, credited: number, delay: number): void {
    const sources = pieces.map(piece => board.cells.indexOf(piece.id)).filter(index => index >= 0);
    const motes = this.reduced || !sources.length ? []
      : this.flights.filter(mote => this.clock >= mote.born + mote.life).slice(0, Math.min(sources.length, 5));
    const start = this.clock + delay + FLIGHT_START_MS;
    if (!motes.length) {
      // When no particle can be drawn, deliver the same reserved credit through the destination pulse.
      this.pending.push({ time: this.reduced ? this.clock + REDUCED_ARRIVAL_MS : start + FLIGHT_DURATION_MS, slot, amount: credited });
      return;
    }
    const material = color ? bakedCampaignMaterial(color) : undefined;
    const perMote = Math.floor(credited / motes.length);
    const remainder = credited % motes.length;
    for (const [i, mote] of motes.entries()) {
      const { x, y } = cellCenter(sources[i]);
      mote.x = x + (i % 3 - 1) * 6;
      mote.y = y;
      mote.slot = slot;
      mote.bend = (i % 2 ? -1 : 1) * (16 + i * 6);
      mote.born = start + 20 * i;
      mote.life = FLIGHT_DURATION_MS + (ARRIVAL_SPACING_MS - 20) * i;
      mote.node.tint = i % 4 === 0 ? material?.lit ?? GOLD : material?.body ?? (color ? TEAL : GOLD);
      this.pending.push({ time: mote.born + mote.life, slot, amount: perMote + Number(i < remainder), flight: true });
    }
  }

  private credit(slot: number, amount: number, flight = false): void {
    if (!this.projected) return;
    const goal = this.projected.goals[slot];
    const collected = Math.min(goal.target, goal.collected + amount);
    if (collected <= goal.collected) return;
    const goals = [...this.projected.goals];
    goals[slot] = { ...goal, collected };
    this.projected = { ...this.projected, goals };
    this.pulseAt[slot] = this.clock;
    if (flight) this.countBounceAt[slot] = this.clock;
  }

  private beginCelebration(): void {
    if (!this.freshWin || this.celebrationAt !== undefined || this.pending.length || this.finalStrikeClear ||
      !this.projected?.goals.every(goal => goal.collected >= goal.target)) return;
    this.celebrationAt = this.clock;
  }
}
