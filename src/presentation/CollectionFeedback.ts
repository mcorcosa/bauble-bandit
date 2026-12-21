import { Container, Graphics, GraphicsContext, Point, Sprite, Texture } from 'pixi.js';
import { SIZE, type Board, type CampaignAttempt, type ResolutionEvent } from '../domain';
import type { CampaignPlaybackPresentation } from '../application/CampaignPlayback';
import type { StrikeHit } from '../application/BoosterStrikePlayback';
import { bakedCampaignMaterial } from './BaubleBanditArt';
import { CAMPAIGN_WIN_HOLD_MS, winExitOpacity } from './campaignWinTiming';
import { CampaignWinRibbon } from './CampaignWinRibbon';
import { CHRISTMAS_WIN_HOLD_MS, type ChristmasClear } from './ChristmasWinPresentation';
import { BAUBLE_PERSPECTIVE } from './BaubleBoardPerspective';
import { breaksBaubleShell, SHELL_SPARK_MS } from './baubleBreakTiming';
import { BOARD_CELL, GAME_LAYOUT, type LayoutRect } from './layout';
import { CollectibleStarArt } from './CollectibleStarArt';

const BURST_CAP = 216;
const FLIGHT_CAP = 36;
const TRAIL_COUNT = 4;
const TRAIL_SEGMENTS = 5;
const CASCADE_SPARKS = 2;
const LANDING_COUNT = 6;
const LANDING_MS = 174;
const IMPACT_MS = 174;
const FLIGHT_START_MS = 45;
const FLIGHT_DURATION_MS = 410;
const ARRIVAL_SPACING_MS = 68;
const REDUCED_ARRIVAL_MS = 90;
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
// Each soft segment is built once. Stretch and taper the fixed geometry along the arc.
const pickupRibbon = new GraphicsContext()
  .ellipse(0, 0, .68, .5).fill({ color: 0xffffff, alpha: .19 })
  .ellipse(0, 0, .58, .26).fill({ color: 0xffffff, alpha: .66 });
const pickupGlimmer = new GraphicsContext()
  .circle(0, 0, 4.5).fill({ color: 0xffdf9a, alpha: .19 })
  .poly([0, -7, 1.3, -1.5, 5.5, 0, 1.3, 1.5, 0, 7, -1.3, 1.5, -5.5, 0, -1.3, -1.5])
  .fill(0xfff8d7).circle(0, 0, 1.2).fill(0xffffff);
const ring = new GraphicsContext().circle(0, 0, 11).stroke({ color: 0xffffff, width: 2 });

type Mote = { born: number; life: number; x: number; y: number; node: Graphics };
type Burst = Mote & { dx: number; dy: number; size: number; heading: number; spin: number; tumble: number; tailMs: number };
type Impact = { core: Graphics; wave: Graphics; born: number; scale: number };
type Flight = Omit<Mote, 'node'> & {
  node: Container; bauble: Sprite; star: Sprite | Graphics; fallback: Graphics; trail: Graphics[];
  ribbon: Graphics[]; glimmer: Graphics;
  slot: number; bend: number; tint: number; sparkle: number;
};
type Arrival = { time: number; slot: number; amount: number };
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

function sparkPool(parent: Container, label: string, count: number): Graphics[] {
  return Array.from({ length: count }, (_, i) => parent.addChild(new Graphics({
    context: i % 2 ? dot : spark, label, eventMode: 'none', visible: false,
  })));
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
  private readonly flights: Flight[];
  private readonly landingSparks: Graphics[][];
  private readonly landed: { time: number; tint: number; sparkle: number }[] = [];
  private readonly sweep = new Graphics({ label: 'collection-check-sweep', eventMode: 'none', visible: false });
  private readonly flashes: Graphics[] = [];
  private readonly checkPops: Graphics[] = [];
  private readonly yoke = new Point();
  private readonly origin = new Point();
  private readonly target = new Point();
  private readonly tailPoint = new Point();
  private readonly pending: Arrival[] = [];
  private readonly seen = new Set<string>();
  private readonly creditedWaves = new Set<ResolutionEvent>();
  private readonly pulseAt: number[] = [];
  private remainingCredit: number[] = [];
  private projected?: CampaignAttempt;
  private baseline?: CampaignAttempt;
  private committed?: CampaignAttempt;
  private celebrationAt?: number;
  private ribbon?: CampaignWinRibbon;
  private freshWin = false;
  private finalStrikeClear?: ResolutionEvent;
  private finalWinClear?: ResolutionEvent;
  private winClearAt?: number;
  private winPoints: {x:number;y:number}[] = [];
  private clock = 0;

  constructor(private readonly slots: readonly SlotViews[], private readonly reduced: boolean, private readonly christmas = false) {
    // Keep the moving particle stencil out of the color batch to avoid Firefox/ANGLE triangles over the HUD.
    this.boardClip.context.batchMode = 'no-batch';
    this.boardFx.addChild(this.impactLayer);
    this.impacts = reduced ? [] : Array.from({ length: SIZE * SIZE }, () => {
      const core = new Graphics({ context: impactCore, label: 'collection-impact-flash', eventMode: 'none', visible: false });
      const wave = new Graphics({ context: fractureWave, eventMode: 'none', visible: false });
      this.impactLayer.addChild(wave, core);
      return { core, wave, born: -Infinity, scale: 1 };
    });
    // Flights borrow the objective's framed texture for the lifetime of this HUD.
    const badge = slots.find(slot => slot.icon?.label === 'campaign-star-badge')?.icon;
    const starTexture = badge instanceof Sprite ? badge.texture : undefined;
    const fallbackStar = reduced || starTexture ? undefined : new CollectibleStarArt();
    if (fallbackStar) this.hudFx.once('destroyed', () => fallbackStar.destroy());
    if (!reduced) this.hudFx.on('removed', () => { this.landed.length = 0; });
    this.landingSparks = slots.map(() => sparkPool(this.hudFx, 'collection-pickup-contact', reduced ? 0 : LANDING_COUNT + CASCADE_SPARKS));
    this.flights = !reduced ? Array.from({ length: FLIGHT_CAP }, () => {
      const node = this.hudFx.addChild(new Container({ label: 'collection-particle', eventMode: 'none', visible: false }));
      const ribbon = Array.from({ length: TRAIL_SEGMENTS }, () => node.addChild(new Graphics({
        context: pickupRibbon, label: 'collection-pickup-ribbon', eventMode: 'none', visible: false,
      })));
      const trail = sparkPool(node, 'collection-pickup-trail', TRAIL_COUNT + CASCADE_SPARKS);
      const bauble = node.addChild(new Sprite({ texture: Texture.EMPTY, anchor: .5, label: 'collection-pickup-bauble' }));
      const star = node.addChild(starTexture
        ? new Sprite({ texture: starTexture, anchor: .5, eventMode: 'none' })
        : fallbackStar!.create());
      star.label = 'collection-pickup-star';
      const fallback = node.addChild(new Graphics(flight));
      const glimmer = node.addChild(new Graphics({ context: pickupGlimmer, label: 'collection-pickup-glimmer', eventMode: 'none' }));
      return { node, ribbon, trail, bauble, star, fallback, glimmer,
        born: -Infinity, life: 0, x: 0, y: 0, slot: 0, bend: 0, tint: GOLD, sparkle: 0 };
    }) : [];
    this.hudFx.addChild(this.sweep);
    for (let i = 0; i < slots.length; i++) {
      const flash = new Graphics({ context: ring, label: 'collection-slot-pulse', eventMode: 'none', visible: false });
      const check = new Graphics({ label: 'collection-check-pop', eventMode: 'none', visible: false })
        .moveTo(-3.2, 0).lineTo(-.9, 2.4).lineTo(3.7, -2.7)
        .stroke({ color: GOLD, width: 6, cap: 'round', join: 'round' })
        .moveTo(-3.2, 0).lineTo(-.9, 2.4).lineTo(3.7, -2.7)
        .stroke({ color: TEAL, width: 2.8, cap: 'round', join: 'round' });
      this.flashes.push(flash);
      this.checkPops.push(check);
      this.hudFx.addChild(flash, check);
    }
  }

  /** Elapsed time in the existing hold, only on the move that earned the win. */
  get christmasClear(): ChristmasClear | undefined {
    if (!this.christmas || !this.freshWin || this.winClearAt === undefined) return;
    return {age:this.clock-this.winClearAt,points:this.winPoints};
  }

  get christmasAge(): number | undefined {
    if (!this.christmas || !this.freshWin || this.celebrationAt === undefined) return;
    return this.clock - this.celebrationAt;
  }

  get winAge(): number | undefined {
    if (!this.freshWin || this.celebrationAt === undefined) return;
    const age = this.clock - this.celebrationAt;
    return age < this.winHoldMs ? age : undefined;
  }

  get waitingForWin(): boolean {
    return this.freshWin && (this.celebrationAt === undefined || this.clock < this.celebrationAt + this.winHoldMs);
  }

  private get winHoldMs(): number { return this.christmas ? (this.reduced ? 180 : CHRISTMAS_WIN_HOLD_MS) : CAMPAIGN_WIN_HOLD_MS; }

  /** A reserved credit is due at the end of each flight or on its reduced-motion destination pulse. */
  get waitingForObjectiveArrivals(): boolean { return this.pending.length > 0; }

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
    this.finalWinClear = this.freshWin ? events.filter(event=>event.type==='clear').at(-1) : undefined;
    this.winClearAt=undefined;this.winPoints=[];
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
    if(this.christmas && this.freshWin && event===this.finalWinClear){
      this.finalWinClear=undefined;
      this.winClearAt=this.clock+sparkDelay;
      this.winPoints=event.removed.slice(0,12).flatMap(piece=>{const index=board.cells.indexOf(piece.id);return index<0?[]:[cellCenter(index)];});
    }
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
      this.launch(board, awarded.slice(0, credited), slot, goal.color, credited, delay, event.cascade);
    });
  }

  advance(ms: number): void {
    const previous = this.clock;
    this.clock += ms;
    for (const { born, life, slot, tint, sparkle } of this.flights) {
      const arrival = born + life;
      if (previous < arrival && arrival <= this.clock) this.landed[slot] = { time: this.clock, tint, sparkle };
    }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const { time, slot, amount } = this.pending[i];
      if (time > this.clock) continue;
      this.pending.splice(i, 1);
      this.credit(slot, amount);
    }
    this.beginCelebration();
  }

  draw(board?: Container, reduced = this.reduced, resolution = 1, landscapeBoard?: LayoutRect): void {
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
    if (!this.christmas && age !== undefined && !this.ribbon && this.projected) {
      this.ribbon = new CampaignWinRibbon(this.projected.level % 10 === 0, resolution);
      this.hudFx.addChild(this.ribbon);
    }
    if (this.ribbon) {
      if (age !== undefined) {
        this.ribbon.update(age, reduced);
        if (landscapeBoard) {
          this.ribbon.position.set(landscapeBoard.x + landscapeBoard.width / 2,
            landscapeBoard.y + (reduced ? 52 : landscapeBoard.height / 2));
        }
      }
      board.alpha = age === undefined ? 1 : 1 - .34 * this.ribbon.alpha * winExitOpacity(age);
    }
    for (const mote of this.flights) {
      const t = (this.clock - mote.born) / mote.life;
      const { node } = mote;
      const alive = !reduced && t >= 0 && t < 1;
      if (node.visible !== alive) node.visible = alive;
      if (!alive) continue;
      this.yoke.set(mote.x, mote.y);
      this.hudFx.toLocal(this.yoke, board, this.origin);
      this.slotPosition(mote.slot, this.target);
      this.pickupPoint(t, mote.bend, this.yoke);
      node.position.copyFrom(this.yoke);
      const start = mote.star.visible ? 39 : 34;
      const peak = mote.star.visible ? 47 : 40;
      const size = t < .55 ? lerp(start, peak, Math.sin(Math.PI * t / 1.1))
        : lerp(peak, mote.star.visible ? 18 : 15, ((t - .55) / .45) ** 2);
      const tilt = Math.sin(Math.PI * t * 1.8) * (mote.bend < 0 ? -.38 : .38);
      if (mote.bauble.visible) {
        mote.bauble.setSize(size, size);
        mote.bauble.rotation = tilt;
      } else if (mote.star.visible) {
        mote.star.scale.set(size / (mote.star instanceof Sprite ? mote.star.texture.width : 21));
        mote.star.rotation = tilt;
      } else {
        mote.fallback.scale.set(size / 16);
      }
      node.alpha = Math.min(1, .72 + 4 * t);
      this.drawPickupTrail(mote, t);
      const gleam = Math.sin(Math.PI * clamp((t - .12) / .64)) ** 2;
      mote.glimmer.visible = gleam > .05;
      mote.glimmer.alpha = .9 * gleam;
      mote.glimmer.position.set(size * .31, -size * .30);
      mote.glimmer.scale.set((mote.star.visible ? 1.12 : .8) * (.8 + .25 * gleam));
    }
    const celebrationAge = this.clock - (this.celebrationAt ?? Infinity);
    this.drawSweep(celebrationAge);
    this.slots.forEach(({ check }, slot) => {
      this.drawLanding(slot, reduced);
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

  private pickupPoint(t: number, bend: number, out: Point): void {
    const travel = t * t * (3 - 2 * t);
    const arc = Math.sin(Math.PI * travel);
    out.set(lerp(this.origin.x, this.target.x, travel) + arc * bend,
      lerp(this.origin.y, this.target.y, travel) - arc * 48);
  }

  private drawPickupTrail(mote: Flight, t: number): void {
    const { node, bend, sparkle } = mote;
    this.tailPoint.copyFrom(node.position);
    const fade = Math.min(1, (1 - t) * 12);
    mote.ribbon.forEach((segment, i) => {
      const earlier = Math.max(0, t - (i + 1) * 21 / mote.life);
      this.pickupPoint(earlier, bend, this.yoke);
      const dx = this.tailPoint.x - this.yoke.x, dy = this.tailPoint.y - this.yoke.y;
      const length = Math.hypot(dx, dy);
      segment.visible = length > 1 && fade > 0;
      if (segment.visible) {
        segment.position.set((this.tailPoint.x + this.yoke.x) / 2 - node.x, (this.tailPoint.y + this.yoke.y) / 2 - node.y);
        segment.rotation = Math.atan2(dy, dx);
        segment.scale.set(length * 1.12, (8.5 - i * 1.42) * (mote.star.visible ? 1.14 : 1));
        segment.alpha = (.82 - i * .105) * fade;
      }
      this.tailPoint.copyFrom(this.yoke);
    });
    mote.trail.forEach((particle, i) => {
      const earlier = t - (i + 1) * 23 / mote.life;
      particle.visible = i < TRAIL_COUNT + sparkle && earlier > 0;
      if (!particle.visible) return;
      this.pickupPoint(earlier, bend, this.yoke);
      const offset = (i % 2 ? -1 : 1) * (4 + i * 1.8);
      particle.position.set(this.yoke.x - node.x + offset, this.yoke.y - node.y + 2 + i * 1.8);
      particle.alpha = (.95 - i * .105) * Math.min(1, earlier * 15, fade);
      particle.scale.set(.83 - i * .095);
      particle.rotation = t * (i % 2 ? -3 : 3);
    });
  }

  private drawLanding(slot: number, reduced: boolean): void {
    const landed = this.landed[slot];
    const t = landed && !reduced ? (this.clock - landed.time) / LANDING_MS : 1;
    const particles = this.landingSparks[slot];
    if (landed && t < 1) this.slotPosition(slot, this.target);
    particles.forEach((particle, i) => {
      particle.visible = !!landed && t < 1 && i < LANDING_COUNT + landed.sparkle;
      if (!particle.visible || !landed) return;
      const angle = i * Math.PI * 2 / (LANDING_COUNT + landed.sparkle) - .18;
      const gold = landed.tint === GOLD;
      const reach = 5 + (21 + i % 3 * 3 + (gold ? 4 : 0)) * (1 - (1 - t) ** 2);
      particle.position.set(this.target.x + Math.cos(angle) * reach, this.target.y + Math.sin(angle) * reach * .75);
      particle.tint = i % 3 ? landed.tint : 0xfff0cc;
      particle.rotation = angle + t;
      particle.alpha = .95 * (1 - t);
      particle.scale.set((gold ? .99 : .88) - .5 * t);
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

  private launch(board: Board, pieces: ResolutionEvent['removed'], slot: number, color: string | undefined,
    credited: number, delay: number, cascade: number): void {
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
      const icon = this.slots[slot].icon;
      const texture = color && icon instanceof Sprite ? icon.texture : undefined;
      mote.bauble.visible = !!texture;
      mote.bauble.texture = texture ?? Texture.EMPTY;
      mote.star.visible = !color;
      mote.fallback.visible = !mote.bauble.visible && !mote.star.visible;
      mote.tint = material?.body ?? (color ? TEAL : GOLD);
      mote.sparkle = Math.min(CASCADE_SPARKS, Math.max(0, cascade - 1));
      mote.fallback.tint = mote.tint;
      mote.ribbon.forEach(segment => { segment.tint = material?.lit ?? GOLD; });
      mote.trail.forEach((particle, j) => { particle.tint = j % 2 ? mote.tint : material?.lit ?? GOLD; });
      this.pending.push({ time: mote.born + mote.life, slot, amount: perMote + Number(i < remainder) });
    }
  }

  private credit(slot: number, amount: number): void {
    if (!this.projected) return;
    const goal = this.projected.goals[slot];
    const collected = Math.min(goal.target, goal.collected + amount);
    if (collected <= goal.collected) return;
    const goals = [...this.projected.goals];
    goals[slot] = { ...goal, collected };
    this.projected = { ...this.projected, goals };
    this.pulseAt[slot] = this.clock;
  }

  private beginCelebration(): void {
    if (!this.freshWin || this.celebrationAt !== undefined || this.pending.length || this.finalStrikeClear || (this.christmas && this.finalWinClear) ||
      !this.projected?.goals.every(goal => goal.collected >= goal.target)) return;
    this.celebrationAt = this.clock;
  }
}
