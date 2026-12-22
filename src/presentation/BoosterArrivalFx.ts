import { Container, Graphics, Sprite } from 'pixi.js';
import { eventDuration, type PlayFrame } from '../application/PlaySession';
import { SIZE, type Board, type ResolutionEvent } from '../domain';
import type { BoosterKind } from '../domain/boosters';
import { boosterTrayCenter } from './BaubleBoosterTray';
import type { BoardProjection } from './BaubleBoardPerspective';
import { BOARD_CELL } from './layout';
import type { TileProjection } from './playProjection';
import { boardPoint, screenPoint } from './BakedDepth';
import type { PixiCampaignBoardLayer } from './CampaignBoardLayer';
import { comet, contactSparks, sparkDust, swirlRibbon, RUBY_LIGHT, CROSS_LIGHT } from './BoosterSparkArt';
import { walletCoin } from './BaubleCurrency';

type Point = { x: number; y: number };
type Booster = { id: string; kind: BoosterKind };
interface Arrival extends Booster { sources?: readonly number[] }

const GOLD = 0xffaf26, LIGHT = 0xffdf77, CORE = 0xfff9d6;
const ARRIVAL_TIME_SCALE = .85;
const HOOK_SEAT_AGE = 860;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ramp = (age: number, start: number, end: number) => {
  const u = clamp((age-start)/(end-start));
  return u*u*(3-2*u);
};

export function earnedArrivals(board: Board, event: ResolutionEvent): Arrival[] {
  if (event.type !== 'clear') return [];
  return event.added.flatMap(piece => {
    if (!piece.booster) return [];
    const change = event.cells.find(c => c.after === piece.id);
    const group = event.score?.groups.find(g => change?.before && g.ids.includes(change.before));
    if (!group || !change) return [];
    const matched = group.ids.filter(id => id !== change.before);
    const count = Math.min(3, matched.length);
    const sources = Array.from({ length: count }, (_, i) =>
      board.cells.indexOf(matched[Math.round(i * (matched.length - 1) / Math.max(1, count - 1))]));
    return [{ id: piece.id, kind: piece.booster, sources }];
  });
}

export function arrivalPose(kind: BoosterKind, age: number, reduced: boolean) {
  if (reduced) return { rotation: 0, scale: 1, lift: 0, alpha: .6 + .4*ramp(age,0,100),
    light: (.65+.35*ramp(age,0,100))*(1-ramp(age,600,780)) };
  const rise = ramp(age,175,365), seat = ramp(age,665,905);
  const lift = rise*(1-seat);
  const kick = Math.sin(Math.PI * ramp(age,860,1000));
  const rotation = kind === 'bomb' ? .24*lift + .27*kick :
    kind === 'color-sweep' ? -1.05*(1-rise) - .13*lift + .23*kick : -.33*lift - .29*kick;
  return { rotation, scale: 1 + .82*lift + .08*kick, lift, alpha: ramp(age,148,220),
    light: ramp(age,115,300)*(1-ramp(age,725,965)) };
}

function glint(g: Graphics, p: Point, size: number, alpha: number) {
  const { x, y } = p;
  g.circle(x,y,size*1.35).fill({ color: GOLD, alpha: alpha*.2 })
    .circle(x,y,size*.75).fill({ color: LIGHT, alpha: alpha*.68 })
    .poly([x,y-size, x+size*.22,y-size*.22, x+size*.83,y, x+size*.22,y+size*.22,
      x,y+size, x-size*.22,y+size*.22, x-size*.83,y, x-size*.22,y-size*.22]).fill({ color: CORE, alpha });
}

function flight(g: Graphics, from: Point, to: Point, t: number, purchased: boolean, bright: boolean) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const bend = purchased ? Math.min(76, Math.abs(dy)*.38) : 14;
  const midX = (from.x + to.x)/2 + (dx >= 0 ? -bend : bend);
  const midY = (from.y + to.y)/2 - bend*.58;
  const point = (u: number) => ({
    x: (1-u)**2*from.x + 2*(1-u)*u*midX + u*u*to.x,
    y: (1-u)**2*from.y + 2*(1-u)*u*midY + u*u*to.y,
  });
  const start = Math.max(0,t-(purchased ? .54 : .4));
  const alpha = Math.min(1, (1-t)*9) * (bright ? 1 : .65);
  if (purchased) {
    const span = Math.min(.25, 30 / Math.max(1, Math.hypot(dx, dy)));
    const samples = Array.from({ length: 7 }, (_, index) => point(Math.max(0, t - span * index / 6)));
    comet(g, samples, 4.9);
    sparkDust(g, samples.filter((_, index) => index > 1 && index % 2 === 0), t * 200);
    return;
  }
  for (const [width,color,opacity] of [[8,GOLD,.22],[4.3,GOLD,.83],[1.7,CORE,1]]) {
    const p = point(start);
    g.moveTo(p.x,p.y);
    for (let i=1;i<=8;i++) {
      const q=point(start+(t-start)*i/8);
      g.lineTo(q.x,q.y);
    }
    g.stroke({ width: bright ? width : width*.55, color, alpha: opacity*alpha, cap: 'round', join: 'round' });
  }
  glint(g, point(t), bright ? 6.4 : 3.8, alpha);
}

/** Metallic rays stay behind the borrowed board sprite. All fan geometry is static. */
function makeFan() {
  const g = new Graphics({ label: 'arrival-gold-fan', eventMode: 'none' });
  g.context.batchMode = 'no-batch';
  for (let r=72; r>=46; r-=4) g.circle(0,0,r).fill({ color: 0xe9c485, alpha: .035 });
  for (let i=0;i<16;i++) {
    const a=i*Math.PI/8, r=i%2 ? 56 : 70, half=i%2 ? .09 : .13;
    const point=(angle: number,radius: number) => [Math.cos(angle)*radius,Math.sin(angle)*radius];
    const left=point(a-half,32), right=point(a+half,32), tip=point(a,r), base=point(a,31);
    g.poly([...left,...tip,...right]).fill({color: i%2 ? 0xe9a75b : 0xc98e4c,alpha:.86});
    g.poly([...left,...tip,...base]).fill({color: i%2 ? 0xffedb5 : 0xffe6a3,alpha:.93});
    if (!(i%2)) g.circle(tip[0],tip[1],1.7).fill(CORE);
  }
  g.circle(0,0,44).fill({color:0x15382b,alpha:.88}).stroke({color:0xffe296,width:2})
    .circle(0,0,40).stroke({color:0xb78d57,width:2.1})
    .circle(0,0,35).fill({color:0xe9c485,alpha:.18}).stroke({color:CORE,width:1.6});
  for (const [x,y,size] of [[-48,-34,7],[47,-32,5],[-42,40,4],[49,32,8]]) glint(g,{x,y},size,1);
  return g;
}

const PAID_COIN_COUNT = 5, PAID_LAUNCH = 28, PAID_STAGGER = 78, PAID_TRAVEL = 365;

/** A committed purchase sends the wallet's stamped coins toward the lifted piece. */
class PaidCoinStream extends Container {
  private readonly contacts = this.addChild(new Graphics({ label: 'paid-coin-contact', eventMode: 'none' }));
  private readonly coins = Array.from({ length: PAID_COIN_COUNT }, (_, index) => {
    const coin = this.addChild(new Container({ label: 'paid-flight-coin:' + index, eventMode: 'none' }));
    coin.addChild(new Graphics().ellipse(0, 3, 10, 7).fill({ color: 0x98621d, alpha: .36 }));
    coin.addChild(walletCoin());
    coin.addChild(new Graphics().moveTo(-5, -4).quadraticCurveTo(-3, -7, 1, -7)
      .stroke({ color: 0xfffcdb, width: 1.4, cap: 'round' }));
    return coin;
  });

  constructor() {
    super({ label: 'paid-coin-stream', eventMode: 'none', visible: false });
    this.contacts.context.batchMode = 'no-batch';
  }

  draw(from: Point, to: Point, age: number, boardScale: number): void {
    this.visible = age < PAID_LAUNCH + (PAID_COIN_COUNT - 1) * PAID_STAGGER + PAID_TRAVEL + 130;
    this.contacts.clear();
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const bend = Math.max(34, Math.min(94, distance * .19));
    const size = Math.max(.85, boardScale) * 1.28;
    for (const [index, coin] of this.coins.entries()) {
      const elapsed = age - PAID_LAUNCH - index * PAID_STAGGER;
      coin.visible = elapsed >= 0 && elapsed < PAID_TRAVEL;
      if (coin.visible) {
        const u = elapsed / PAID_TRAVEL;
        const t = u * (.68 + .32 * u);
        const arc = 4 * t * (1 - t);
        const lane = (index - (PAID_COIN_COUNT - 1) / 2) * 4;
        coin.position.set(from.x + (to.x - from.x) * t + arc * (lane + (to.x >= from.x ? -1 : 1) * bend * .28),
          from.y + (to.y - from.y) * t - arc * (bend + lane));
        const turn = Math.cos((u * 1.5 + index * .19) * Math.PI);
        const swell = size * (1 + .11 * Math.sin(Math.PI * u) - .12 * u);
        coin.scale.set(swell * (.66 + .34 * Math.abs(turn)), swell);
        coin.rotation = (index % 2 ? -1 : 1) * (u * .6 + .14);
        coin.alpha = 1;
      }
      const contactAge = elapsed - PAID_TRAVEL;
      if (contactAge >= 0 && contactAge < 130) {
        const fade = 1 - contactAge / 130;
        glint(this.contacts, {x:to.x + (index - 2) * 5 * size, y:to.y}, (5 + 6 * (1 - fade)) * size, fade);
        this.contacts.circle(to.x, to.y, (10 + 16 * (1 - fade)) * size)
          .stroke({ color: CORE, width: 1.75 * size, alpha: fade * .65 });
      }
    }
  }
}

/** One transient foreground sprite borrows the same atlas frame as the board stamp. */
export class BoosterArrivalFx {
  readonly root = new Container({ label: 'booster-arrival-event', eventMode: 'none' });
  private readonly ink = new Graphics({ label: 'booster-arrival-glint', eventMode: 'none' });
  private readonly impact = new Graphics({ label: 'booster-arrival-contact', eventMode: 'none' });
  private readonly fan = makeFan();
  private readonly hero = new Sprite({ anchor: .5, label: 'arrival-hero', eventMode: 'none' });
  private readonly star = new Sprite({ anchor: .5, label: 'arrival-star', eventMode: 'none' });
  private readonly queue: Arrival[] = [];
  private current?: Arrival;
  private art?: ReturnType<PixiCampaignBoardLayer['arrivalArt']>;
  private lastClear?: ResolutionEvent;
  private elapsedMs = 0;
  private landed?: Arrival;
  private readonly paidCoins?: PaidCoinStream;
  private readonly paidId?: string;
  emphasis = 0;

  constructor(private readonly layer: Pick<PixiCampaignBoardLayer,'arrivalArt'>, placement?: Booster,
    private readonly canPresent: () => boolean = () => true,
    private readonly onTrayFlight?: (column: number) => void,
    private readonly onLand?: (id: string, kind: BoosterKind, current: () => boolean) => void,
    private readonly trayOrigin = boosterTrayCenter,
    private readonly walletOrigin?: () => Point | undefined) {
    this.current = placement;
    this.root.addChild(this.ink,this.fan,this.hero,this.star,this.impact);
    if (placement && walletOrigin) {
      this.paidId = placement.id;
      this.paidCoins = this.root.addChild(new PaidCoinStream());
    }
    this.root.visible = false;
    if (this.paidCoins) this.paidCoins.visible = false;
    this.ink.context.batchMode = 'no-batch';
    this.impact.context.batchMode = 'no-batch';
  }

  cancel() {
    this.queue.length = 0;
    this.current = undefined;
    this.art = undefined;
    this.root.visible = false;
    if (this.paidCoins) this.paidCoins.visible = false;
    this.emphasis = 0;
  }

  presenting(id: string): boolean {
    // Queued pieces already have a visible board stamp and may be consumed before their turn.
    return this.current?.id === id;
  }

  update(frame: PlayFrame, tiles: readonly TileProjection[], board: Container, projection: BoardProjection,
    reduced: boolean, delta: number): readonly TileProjection[] {
    const step = frame.transition;
    const clear = step?.event.type === 'clear' && !step.anticipation ? step.event : undefined;
    if (!this.current && !this.queue.length && clear === this.lastClear) return tiles;
    this.elapsedMs += delta;
    if (clear && clear !== this.lastClear) {
      this.queue.push(...earnedArrivals(frame.board,clear));
    }
    this.lastClear = clear;
    // A player's next drag takes visual ownership of the line immediately.
    if (frame.preview || !this.canPresent()) { this.cancel(); return tiles; }
    const duration = (reduced ? 780 : 1000)*ARRIVAL_TIME_SCALE;
    // A long frame can cross the seat and the end of the animation together.
    if (this.current && this.elapsedMs >= duration && this.root.visible &&
        tiles.some(tile => tile.id === this.current!.id && tile.booster === this.current!.kind) &&
        !clear?.removed.some(piece => piece.id === this.current!.id)) this.land(this.current);
    if (!this.current || this.elapsedMs >= duration || clear?.removed.some(piece => piece.id === this.current?.id)) {
      this.current = undefined;
      this.art = undefined;
      while (this.queue.length && !this.current) {
        const next = this.queue.shift()!;
        if (tiles.some(t => t.id === next.id && t.booster) && !clear?.removed.some(piece => piece.id === next.id)) {
          this.current = next;
          // If the original group has already cleared, begin at the surviving booster.
          this.elapsedMs = clear?.added.some(p => p.id === next.id) ? step!.progress*eventDuration(clear) : 245*ARRIVAL_TIME_SCALE;
        }
      }
    }
    const arrival = this.current;
    const tile = arrival && tiles.find(t => t.id === arrival.id && t.booster === arrival.kind);
    if (!arrival || !tile) { this.cancel(); return tiles; }

    // Sample all cues on the original timeline so their poses and easing stay in sync.
    const age = this.elapsedMs / ARRIVAL_TIME_SCALE;
    if (reduced || age >= HOOK_SEAT_AGE) this.land(arrival);
    const pose = arrivalPose(arrival.kind,age,reduced);
    if (!this.art && !arrival.sources) this.onTrayFlight?.(tile.x);
    const art = this.art ??= this.layer.arrivalArt(arrival.kind,tile.color);
    this.root.visible = true;
    this.emphasis = pose.light;
    this.ink.clear();
    this.impact.clear();
    board.updateLocalTransform();
    const project = (x: number,y: number) => board.localTransform.apply(projection.project((x+.5)*BOARD_CELL,(y+.5)*BOARD_CELL));
    const p = project(tile.x,tile.y);
    const stamp = screenPoint(boardPoint((tile.x+.5)*BOARD_CELL,(tile.y+.5)*BOARD_CELL,0));
    const boardScale = Math.hypot(board.localTransform.a, board.localTransform.b);
    const scale = stamp.scale * boardScale;
    // In the outer lanes, lift toward the inside of the board so the crest clears the HUD and controls.
    const inset = 72*stamp.scale;
    const local = projection.project((tile.x+.5)*BOARD_CELL,(tile.y+.5)*BOARD_CELL);
    const peak = board.localTransform.apply({
      x: Math.max(inset,Math.min(SIZE*BOARD_CELL-inset,local.x)),
      y: Math.max(inset,Math.min(SIZE*BOARD_CELL-inset,local.y-22*stamp.scale)),
    });
    const x = p.x + (peak.x-p.x)*pose.lift, y = p.y + (peak.y-p.y)*pose.lift;

    if (this.paidCoins) {
      const origin = !reduced && arrival.id === this.paidId ? this.walletOrigin?.() : undefined;
      if (origin) this.paidCoins.draw(origin, { x, y }, age, boardScale);
      else this.paidCoins.visible = false;
    }

    this.fan.visible = pose.light > 0;
    this.fan.position.set(x,y);
    this.fan.scale.set(scale*(reduced ? .55 : .58+.44*pose.lift));
    this.fan.alpha = pose.light;
    this.fan.rotation = reduced ? 0 : .10*(1-pose.lift);

    const seat = reduced ? 0 : ramp(age,790,960);
    const ringAlpha = reduced ? pose.light : (1-ramp(age,905,1000))*(.65+.35*seat);
    const ovalY = p.y+19*scale;
    for (const [width,color,opacity] of [[7,GOLD,.27],[3.6,GOLD,1],[1.7,CORE,1]]) {
      this.ink.ellipse(p.x,ovalY,(22+8*seat)*scale,(5+3*seat)*scale).stroke({width,color,alpha:opacity*ringAlpha});
    }
    if (!reduced && age < 245) {
      if (arrival.sources) {
        for (const [i,index] of arrival.sources.entries()) {
          const t = clamp((age-i*12)/200);
          if (t < 1) flight(this.ink,project(index%SIZE,Math.floor(index/SIZE)),p,t,false,i===0);
        }
      } else {
        const origin = this.trayOrigin(arrival.kind);
        const lip = { x:origin.x+16, y:origin.y-24 };
        const launch = 1-clamp(age/160);
        if (launch > 0) {
          this.ink.circle(origin.x,origin.y,31).stroke({width:4,color:LIGHT,alpha:launch});
          glint(this.ink,lip,10,launch);
        }
        const t = clamp((age-25)/200);
        if (t > 0 && t < 1) flight(this.ink,lip,p,t,true,true);
      }
    }
    if (!reduced && seat > 0) {
      for (const side of [-1,1]) glint(this.ink,{x:p.x+side*(20+9*seat)*scale,y:ovalY-(5+10*seat)*scale},
        (4+2*seat)*scale,Math.sin(seat*Math.PI));
    }
    const jewel = arrival.kind === 'bomb' ? RUBY_LIGHT : arrival.kind === 'crossburst' ? CROSS_LIGHT : GOLD;
    const contactAge = reduced ? age : age - (arrival.sources ? 200 : 225);
    contactSparks(this.impact, p, contactAge, tile.y * SIZE + tile.x, reduced, arrival.sources ? 1.3 : 1.2,
      arrival.sources ? jewel : GOLD);
    if (!reduced && contactAge >= 0 && contactAge < 165) {
      const pulse = contactAge / 165;
      const orbit = Array.from({ length: 25 }, (_, i) => {
        const a = i * Math.PI / 12;
        const radius = (14 + 27 * pulse) * scale;
        return { x: p.x + radius * Math.cos(a), y: p.y + radius * .9 * Math.sin(a) };
      });
      swirlRibbon(this.impact, orbit, jewel, 1 - pulse, scale);
    }

    this.hero.visible = pose.alpha > 0;
    this.hero.texture = art.body;
    this.hero.position.set(x,y);
    this.hero.scale.set(tile.scale*tile.stretchX*scale*pose.scale/art.density,tile.scale*tile.stretchY*scale*pose.scale/art.density);
    this.hero.rotation = tile.rotation+pose.rotation;
    this.hero.alpha = tile.alpha*pose.alpha;
    this.star.visible = this.hero.visible && tile.starred;
    if (this.star.visible) {
      const offset = 18*projection.project((tile.x+.5)*BOARD_CELL,(tile.y+.5)*BOARD_CELL).scale*pose.scale*boardScale;
      this.star.texture = art.star;
      this.star.position.set(x+offset*(Math.cos(this.hero.rotation)+Math.sin(this.hero.rotation)),
        y+offset*(Math.sin(this.hero.rotation)-Math.cos(this.hero.rotation)));
      this.star.rotation = this.hero.rotation;
      this.star.scale.copyFrom(this.hero.scale);
      this.star.alpha = this.hero.alpha;
    }
    // The logical piece stays on the board. Draw its body in only one layer at a time.
    return tiles.map(t => t.id !== tile.id ? t :
      !reduced && !arrival.sources && age < 148 ? { ...t, booster: undefined } : { ...t, alpha: 0 });
  }

  private land(arrival: Arrival): void {
    if (this.landed === arrival) return;
    this.landed = arrival;
    this.onLand?.(arrival.id, arrival.kind, () => this.current === arrival && !this.root.destroyed);
  }
}
