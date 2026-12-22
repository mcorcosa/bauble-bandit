import { BlockerBreakFx } from './BlockerBreakFx';
import { CollectibleStarArt } from './CollectibleStarArt';
import { BLOCKER_STRESS_MS } from '../application/BlockerBreakPlayback';
import { FrozenBubble } from './FrozenBubble';
import { blockedLinePose } from '../application/BlockedLinePlayback';
import { TerminalHeadline } from './TerminalHeadline';
import { LevelUpCelebration } from './LevelUpCelebration';
import { END_GAME_FALL_MS } from '../application/TerminalPlayback';
import { lockPose } from './lockFeedback';
import { MatchScores } from './MatchScores';
import { MatchBurstFx } from './MatchBurstFx';
import { BoosterEffects } from './BoosterEffects';
import type { BoosterArrivalFx } from './BoosterArrivalFx';
import { Application, ColorMatrixFilter, Container, FederatedPointerEvent, Graphics, Polygon, Rectangle, RenderLayer, Sprite, Text, Texture, type GraphicsContext, type Ticker } from 'pixi.js';
import type { PlaySession } from '../application/PlaySession';
import type { BoosterKind } from '../domain/boosters';
import { BOARD_CELL, GAME_LAYOUT, type LayoutRect } from './layout';
import { WARM_LAYOUT } from './WarmLayout';
import { campaignHintAlpha, projectBaublePreview, projectTiles, TILE_POOL_SIZE, type TileProjection } from './playProjection';
import type { BoardGlassFrame, CampaignBoardLayer } from './CampaignBoardLayer';
import type { BoardProjection } from './BaubleBoardPerspective';
import type { PolarArt } from './PolarArt';
import type { SkinId } from './skinPreference';
import { BAUBLE_COLORS } from './BaubleBanditArt';
import { BANDIT_INK, BANDIT_LAYOUT } from './BaubleBanditLayout';
import { BaubleSwipeMotion } from './BaubleSwipeMotion';
import { CampaignPlayback } from '../application/CampaignPlayback';
import { GuidedSwipeHand } from './GuidedSwipeHand';
import { selectCampaignHint } from '../application/CampaignHint';
import type { CampaignAttempt } from '../domain';
import type { IdleHintMove } from '../application/IdleHintPlayback';

type BoardPlayback = Pick<PlaySession, 'begin' | 'move' | 'end' | 'cancel' | 'interact' | 'update' | 'frame' | 'observePlayback' | 'boardImpact' | 'blockerBreaks'>;

const CELL = BOARD_CELL, EDGE = GAME_LAYOUT.board.width;
const PERF_HUD_ENABLED = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('perf');
export const TILE_CANVAS = BOARD_CELL;
export { TILE_POOL_SIZE } from './playProjection';
export const LOCKED_SATURATION = 0.97;
export const LOCK_ICE_CANVAS = 64;
// Representative body tones sampled from the supplied PNGs; Bubbles uses its painter palette.
const WING_COLORS: Readonly<Record<SkinId, Readonly<Record<string, number>>>> = {
  penguins: { red:0xf71828, orange:0xff7808, yellow:0xffc808, green:0x58a808, cyan:0x08a8f8, blue:0x0858e8, purple:0x9808e8, pink:0xff3888, gray:0xa8b8d8 },
  'soft-penguins': { red:0xf75348, orange:0xfda64a, yellow:0xfdce11, green:0xa1d444, cyan:0x34cac6, blue:0x4097fa, purple:0xba77dd, pink:0xfc96a1, gray:0xa1a1a3 },
  bubbles: { red:0xef3e48, orange:0xff861b, yellow:0xf6d62b, green:0x32c96a, cyan:0x2ce2d5, blue:0x3049c8, purple:0x9c50ec, pink:0xf454ae, gray:0x84929d },
  'bauble-bandit': BAUBLE_COLORS,
};
export function potentialWingColor(skin: SkinId, color: string): number {
  const value = WING_COLORS[skin][color];
  if (value === undefined) throw new Error('Missing wing body color: ' + skin + '/' + color);
  return value;
}
interface TileView { edgeContext: GraphicsContext; view: Container; shadow: Sprite; body: Sprite; lock: Sprite; star: Graphics; boosterOverlay?: Sprite; flash: Graphics; flecks: Graphics[]; wings: Graphics[]; potentialFrame: Graphics; grade: number }
/** Projection only; textures are preloaded and display objects are bounded for the view lifetime. */
export class PixiBoard {
  private guidedHand?: GuidedSwipeHand;
  private guidedState?: CampaignAttempt;
  private guidedMove?: IdleHintMove;
  private readonly campaignForeground?: Container;
  private scoreRenderLayer?: RenderLayer;
  private readonly glassFrame: BoardGlassFrame = { deltaMS: 0 };
  private glassTouchPointer?: number;
  private readonly clearGlassTouch = () => { this.glassFrame.touchedId = undefined; };
  private readonly starArt=new CollectibleStarArt();
  private readonly root = new Container();
  private readonly boardBounds = new Rectangle(0, 0, EDGE, EDGE);
  private readonly campaignLayerView?: Container;
  private projection?: BoardProjection;
  private readonly tiles = new Container();
  private readonly matchBursts = new MatchBurstFx();
  private readonly boosterEffects?: BoosterEffects;
  private scoresDetached = false;
  private flapTime = 0;
  private readonly scores: MatchScores;
  private readonly unobserve: () => void;
  private readonly pool: TileView[] = [];
  private readonly breakFx: BlockerBreakFx;
  private readonly headline: TerminalHeadline;
  private readonly levelUp: LevelUpCelebration;
  private readonly hintArrow = new Container();
  private readonly hintShaftHalo = new Graphics().moveTo(0, 0).lineTo(1, 0).stroke({ color: 0xffffff, width: 7 });
  private readonly hintHeadHalo = new Graphics().moveTo(-9, -7).lineTo(0, 0).lineTo(-9, 7).stroke({ color: 0xffffff, width: 7 });
  private readonly hintShaft = new Graphics().moveTo(0, 0).lineTo(1, 0).stroke({ color: 0xffffff, width: 3.5 });
  private readonly hintHead = new Graphics().moveTo(-9, -7).lineTo(0, 0).lineTo(-9, 7).stroke({ color: 0xffffff, width: 3.5 });
  private readonly hintDestination = new Container();
  private readonly hintRingHalo = new Graphics().circle(0, 0, 22).stroke({ color: 0xffffff, width: 7 });
  private readonly hintRing = new Graphics().circle(0, 0, 22).stroke({ color: 0xffffff, width: 3.5 });
  private readonly hintSource = new Graphics({ label: 'campaign-hint-source', eventMode: 'none', visible: false, zIndex: 3 })
    .circle(0, 0, 26).stroke({ color: 0x104f49, width: 5 })
    .circle(0, 0, 26).stroke({ color: 0xfff3dc, width: 3 });
  private readonly hintTrail = new Graphics({ label: 'campaign-hint-trail', eventMode: 'none', visible: false });
  private hintTrailDistance = 0;
  private readonly interaction = () => { this.session.interact(); this.draw(); };
  private readonly pointerMotion = (event: FederatedPointerEvent) => { if (event.buttons) this.interaction(); };
  private readonly frozenBubble = new FrozenBubble();
  private readonly motionPreference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  private readonly reduced = this.motionPreference?.matches ?? false;
  private readonly swipeMotion?: BaubleSwipeMotion;
  private swipePointer?: number;
  private releasedSwipe?: number;
  // Immutable grades/arrays shared by pool slots; no per-tick filter creation.
  private readonly lockGrades = Array.from({length:16},(_,i) => {
    if (!i) return null;
    const filter = new ColorMatrixFilter();
    filter.saturate((LOCKED_SATURATION-1)*i/15,false);
    return [filter];
  });
  private readonly mask = new Graphics().rect(0, 0, EDGE, EDGE).fill(0xffffff);
  // Each stencil pass needs distinct batch vertices. Reusing the tile mask for
  // effects leaves earlier mask vertices at the old transform after resize.
  private readonly burstMask = new Graphics().rect(0, 0, EDGE, EDGE).fill(0xffffff);
  private readonly blockerMask = new Graphics().rect(0, 0, EDGE, EDGE).fill(0xffffff);
  // Rupture heroes may cross the frame, but never the header/controls or screen sides.
  private readonly breakMask = new Graphics().rect(-15, -24, EDGE + 30, EDGE + 78).fill(0xffffff);
  private readonly boardLayout;
  private readonly bandit: boolean;
  private readonly perfText?: Text;
  private perfElapsed = 0;
  private perfFrames = 0;
  private perfDrawMs = 0;
  private perfTiles = 0;
  private readonly tick = (ticker: Ticker) => {
    const started = this.perfText ? performance.now() : 0;
    this.session.update(ticker.deltaMS); this.flapTime = (this.flapTime + ticker.deltaMS) % 520;
    this.swipeMotion?.advance(ticker.deltaMS);
    this.draw(ticker.deltaMS);
    if (this.releasedSwipe !== undefined && !this.swipeMotion?.catchingUp) this.finishSwipe();
    if (this.perfText) { this.perfFrames++; this.perfDrawMs += performance.now() - started; this.perfElapsed += ticker.deltaMS; this.updatePerf(); }
  };
  constructor(private readonly app: Application, private readonly parent: Container, private readonly session: BoardPlayback,
    private readonly onFrame: (projection: BoardProjection | undefined, board: Container, deltaMS: number,
      tiles: readonly TileProjection[], hint: BoardPlayback['frame']['hint']) => void = () => {},
    private readonly art?: PolarArt, scores?: MatchScores, layout?: LayoutRect,
    private readonly boosterTextures?: Readonly<Record<BoosterKind, Texture>>, private readonly campaignLayer?: CampaignBoardLayer,
    private readonly arrivals?: BoosterArrivalFx, private readonly guidedAttempt?: () => CampaignAttempt | undefined) {
    this.bandit = art?.skin === 'bauble-bandit';
    this.boardLayout = layout ?? (this.bandit ? BANDIT_LAYOUT.board : art?.skin === 'soft-penguins' ? WARM_LAYOUT.board : GAME_LAYOUT.board);
    this.root.position.set(this.boardLayout.x, this.boardLayout.y);
    this.root.eventMode = 'static'; this.root.hitArea = this.boardBounds;
    this.root.cursor = 'grab';
    this.root.label = 'board-input'; this.tiles.label = 'tile-pool';
    // Keep foreground ownership explicit even if children are later reordered.
    this.root.sortableChildren = true;
    this.tiles.zIndex = 0; this.mask.zIndex = 1;
    if (campaignLayer) {
      if (!this.reduced) this.swipeMotion = new BaubleSwipeMotion('root' in campaignLayer);
      this.campaignLayerView = 'root' in campaignLayer ? campaignLayer.root
        : new Sprite({ texture: campaignLayer.texture, label: 'campaign-board-3d', eventMode: 'none' });
      this.campaignLayerView.visible = false;
      this.campaignLayerView.zIndex = -1;
      this.root.addChild(this.campaignLayerView);
      if ('root' in campaignLayer) {
        this.campaignForeground = campaignLayer.root.getChildByLabel('baked-board-foreground') ?? undefined;
        if (this.campaignForeground) {
          this.campaignForeground.zIndex = 3.5;
          this.root.addChild(this.campaignForeground);
        }
      }
    }
    if (!this.bandit) {
      const glass = art?.sprite('board_glass_ice', GAME_LAYOUT.frame.width) ?? new Sprite(Texture.EMPTY);
      glass.label = 'board_glass_ice'; glass.anchor.set(0.5); glass.width = glass.height = GAME_LAYOUT.frame.width;
      glass.position.set(EDGE / 2, EDGE / 2); glass.zIndex = -1; glass.eventMode = 'none';
      this.root.addChild(glass);
    }
    this.mask.label = 'board-clip';
    this.root.addChild(this.tiles, this.mask); this.tiles.mask = this.mask;
    this.matchBursts.root.zIndex = .5;
    this.matchBursts.root.mask = this.burstMask;
    this.root.addChild(this.burstMask, this.matchBursts.root);
    if (boosterTextures || (campaignLayer && 'root' in campaignLayer)) {
      this.boosterEffects = new BoosterEffects();
      this.root.addChild(this.boosterEffects.root, this.boosterEffects.lantern.root);
    }
    this.breakFx = new BlockerBreakFx(session.blockerBreaks, art?.skin === 'bubbles', this.reduced, art?.texture('lock_overlay_ice'));
    this.breakMask.label = 'blocker-break-envelope';
    // During recoil, a hidden blocker layer's stencil can update a batch slot
    // already reused by the HUD. Give both blocker stencils their own draws.
    if (campaignLayer && 'root' in campaignLayer) {
      this.blockerMask.context.batchMode = 'no-batch';
      this.breakMask.context.batchMode = 'no-batch';
    }
    this.root.addChild(this.blockerMask, this.breakMask, this.breakFx.back, this.breakFx.front);
    this.breakFx.back.mask = this.blockerMask; this.breakFx.front.mask = this.breakMask;
    for (let i = 0; i < TILE_POOL_SIZE; i++) {
      const view = new Container();
      const shadow = this.layer('tile_shadow_soft'), body = this.layer('piece_red'), lock = this.layer('lock_overlay_ice');
      const star = this.starArt.create();
      star.position.set(18,-18); star.label = 'piece-star';
      const boosterOverlay = boosterTextures && new Sprite({
        label: 'booster-overlay', texture: boosterTextures.bomb, anchor: .5, width: CELL, height: CELL, eventMode: 'none', visible: false,
      });
      const flash = new Graphics();
      if (this.bandit) flash.ellipse(0, 1.8, 26.5, 26);
      else if (art?.skin === 'bubbles') flash.circle(0, 0, 30.5);
      else flash.roundRect(-31, -31, 62, 62, 10);
      flash.stroke({ color: 0xf0fcff, width: 2.2 });
      flash.label = 'lock-edge-flash'; flash.eventMode = 'none';
      const flecks = Array.from({ length: 4 }, () => {
        const fleck = new Graphics().poly([-2, 0, 0, -4, 2, 0, 0, 4]).fill(0xebfbff).stroke({color:0x91cce3,width:.7});
        fleck.label = 'lock-fleck'; fleck.eventMode = 'none'; return fleck;
      });
      const wings = [-1, 1].map(side => {
        const wing = new Graphics();
        const soft = art?.skin === 'soft-penguins', bubbles = art?.skin === 'bubbles';
        wing.ellipse(side * 5, 0, 8, bubbles ? 3.5 : 4.5)
          .fill({ color: 0xffffff, alpha: bubbles ? .8 : 1 })
          .stroke({ color: soft ? 0xc5c5c5 : 0xe0e0e0, width: 1 });
        wing.position.set(side * 20, 3); wing.label = 'potential-match-wing'; wing.eventMode = 'none';
        return wing;
      });
      const potentialFrame = this.bandit ? new Graphics().ellipse(0, 2, 24.5, 24)
        .stroke({ color: 0xfff3dc, width: 2.8 }).stroke({ color: BANDIT_INK, width: 1 })
        : new Graphics().roundRect(-28, -28, 56, 56, 11)
        .stroke({ color: 0xffffff, width: 1.2 })
        // Cached inward falloff: no blur/filter or geometry changes during playback.
        .roundRect(-26, -26, 52, 52, 10).stroke({ color: 0xffffff, width: 3, alpha: .9 })
        .roundRect(-23.5, -23.5, 47, 47, 8).stroke({ color: 0xffffff, width: 3, alpha: .55 })
        .roundRect(-21, -21, 42, 42, 6).stroke({ color: 0xffffff, width: 3, alpha: .25 });
      potentialFrame.label = 'potential-match-frame'; potentialFrame.eventMode = 'none'; potentialFrame.alpha = this.bandit ? .85 : .38; potentialFrame.visible = false;
      shadow.alpha = 0.6; view.eventMode = 'none'; view.addChild(shadow, body);
      if (boosterOverlay) view.addChild(boosterOverlay);
      view.addChild(...wings, potentialFrame, lock, flash, ...flecks, star);
      this.tiles.addChild(view); this.pool.push({ edgeContext: flash.context, view, shadow, body, lock, star, boosterOverlay, flash, flecks, wings, potentialFrame, grade:-1 });
    }
    if (!this.bandit) {
      const frame = art?.sprite('board_frame_ice', GAME_LAYOUT.frame.width) ?? new Sprite(Texture.EMPTY);
      frame.label = 'board_frame_ice'; frame.anchor.set(0.5); frame.width = frame.height = GAME_LAYOUT.frame.width;
      frame.zIndex = 2;
      frame.position.set(EDGE / 2, EDGE / 2); frame.eventMode = 'none'; this.root.addChild(frame);
    }
    this.scores=scores ?? new MatchScores(art?.skin);this.root.addChild(this.scores.root);
    this.unobserve=session.observePlayback(this.scores);
    this.headline = new TerminalHeadline(this.reduced); this.root.addChild(this.headline.root, this.frozenBubble.root);
    this.levelUp = new LevelUpCelebration(this.reduced); this.root.addChild(this.levelUp.root);
    this.hintArrow.label = 'idle-hint-arrow'; this.hintArrow.eventMode = 'none'; this.hintArrow.alpha = .7; this.hintArrow.zIndex = 3;
    const hintHalo = this.bandit ? BANDIT_INK : art?.skin === 'soft-penguins' ? 0x25333f : 0xfff9e9;
    this.hintShaftHalo.tint = this.hintHeadHalo.tint = this.hintRingHalo.tint = hintHalo;
    this.hintShaftHalo.label = 'hint-shaft-halo'; this.hintHeadHalo.label = 'hint-head-halo'; this.hintRingHalo.label = 'hint-ring-halo';
    this.hintShaft.label = 'hint-shaft-color'; this.hintHead.label = 'hint-head-color'; this.hintRing.label = 'hint-ring-color';
    this.hintArrow.addChild(this.hintShaftHalo, this.hintHeadHalo, this.hintShaft, this.hintHead);
    this.hintDestination.addChild(this.hintRingHalo, this.hintRing);
    this.hintDestination.label = 'idle-hint-destination'; this.hintDestination.eventMode = 'none'; this.hintDestination.zIndex = 3;
    this.root.addChild(this.hintArrow, this.hintDestination);
    if (PERF_HUD_ENABLED && !layout) {
      const text = new Text({ text: '', style: { fontFamily: 'monospace', fontSize: 10, fill: 0xffffff, stroke: { color: 0x13202c, width: 3 } } });
      text.position.set(3, 3); text.eventMode = 'none'; text.zIndex = 20; text.label = 'development-performance-hud';
      this.perfText = text; this.root.addChild(text);
    }
    parent.addChild(this.root);
    parent.on('pointerdowncapture', this.interaction); parent.on('pointerupcapture', this.interaction);
    parent.on('globalpointermove', this.pointerMotion);
    this.root.on('pointerdown', this.down);
    this.root.on('globalpointermove', this.move);
    this.root.on('pointerup', this.up);
    this.root.on('pointerupoutside', this.up);
    this.root.on('pointercancel', this.cancel);
    // Pixi's event boundary does not forward the browser's native pointercancel.
    this.app.canvas?.addEventListener('pointercancel', this.cancel);
    globalThis.addEventListener?.('blur', this.clearGlassTouch);
    this.app.canvas?.ownerDocument?.addEventListener('visibilitychange', this.clearGlassTouch);
    this.app.ticker.add(this.tick); this.draw();
  }
  private point(e: FederatedPointerEvent) {
    const local = this.root.toLocal(e.global);
    const p = this.projection?.unproject(local.x, local.y) ?? local;
    return { x: p.x / CELL, y: p.y / CELL };
  }

  private applyProjection(projection: BoardProjection | undefined): void {
    if (this.projection === projection) return;
    // A renderer loss can happen during a drag. Avoid applying the new scale to the old drag start.
    if (this.projection) this.cancelInput();
    this.projection = projection;
    this.hintTrailDistance = 0;
    const corners = projection && [[0, 0], [EDGE, 0], [EDGE, EDGE], [0, EDGE]].flatMap(([x, y]) => {
      const point = projection.project(x, y);
      return [point.x, point.y];
    });
    this.root.hitArea = corners ? new Polygon(corners) : this.boardBounds;
    for (const mask of [this.mask, this.burstMask, this.blockerMask]) {
      mask.clear();
      if (corners) mask.poly(corners); else mask.rect(0, 0, EDGE, EDGE);
      mask.fill(0xffffff);
    }
    this.scores.setProjection(projection);
  }
  private readonly down = (e: FederatedPointerEvent) => {
    const p = this.point(e);
    if (this.session.begin(e.pointerId, p.x, p.y)) {
      this.glassTouchPointer = e.pointerId;
      this.glassFrame.touchedId = this.session.frame.board.cells[Math.floor(p.y) * 6 + Math.floor(p.x)] ?? undefined;
      if (this.projection && this.swipeMotion) this.swipePointer = e.pointerId;
    }
  };
  private readonly move = (e: FederatedPointerEvent) => {
    if (e.pointerId === this.releasedSwipe) return;
    const p = this.point(e);
    this.session.move(e.pointerId, p.x, p.y);
    if (e.pointerId === this.swipePointer) this.swipeMotion?.follow(this.session.frame.preview?.offset ?? 0);
  };
  private readonly up = (e: FederatedPointerEvent) => {
    if (this.glassTouchPointer === e.pointerId) this.glassFrame.touchedId = undefined;
    if (e.pointerId === this.releasedSwipe) return;
    this.move(e);
    if (e.pointerId !== this.swipePointer) {
      this.session.end(e.pointerId);
      return;
    }
    // Let the last visible wrap finish before playback can shatter the matched pieces.
    this.releasedSwipe = e.pointerId;
    if (!this.swipeMotion?.catchingUp) this.finishSwipe();
  };
  private finishSwipe(): void {
    const pointer = this.releasedSwipe;
    this.resetSwipe();
    if (pointer !== undefined) this.session.end(pointer);
  }
  private resetSwipe(): void {
    this.swipePointer = this.releasedSwipe = undefined;
    this.swipeMotion?.reset();
  }
  private readonly cancel = (e: FederatedPointerEvent | PointerEvent) => {
    if (this.glassTouchPointer === e.pointerId) this.glassFrame.touchedId = undefined;
    if (e.pointerId === this.releasedSwipe) return;
    if (e.pointerId === this.swipePointer) this.resetSwipe();
    this.session.cancel(e.pointerId);
  };
  private layer(id: string): Sprite {
    const sprite = this.art?.sprite(id, TILE_CANVAS) ?? new Sprite(Texture.EMPTY);
    sprite.label = id; sprite.anchor.set(0.5); sprite.width = sprite.height = TILE_CANVAS;
    return sprite;
  }
  private tile(slot: TileView, { id, color, locked, starred, booster, x, y, alpha, scale, stretchX, stretchY, lockAlpha, rotation, blockedAge }: TileProjection, potential: boolean, usingCampaignLayer: boolean): void {
    const previewColor = potentialWingColor(this.art?.skin ?? 'penguins', color);
    slot.potentialFrame.visible = potential && !usingCampaignLayer; slot.potentialFrame.tint = this.bandit ? 0xffffff : previewColor;
    for (let i = 0; i < slot.wings.length; i++) {
      const wing = slot.wings[i]; wing.visible = potential && !this.bandit && !usingCampaignLayer;
      wing.tint = previewColor;
      wing.rotation = (i ? 1 : -1) * (this.reduced ? -.35 : -.35 + .55 * Math.sin(this.flapTime / 520 * Math.PI * 2));
    }
    slot.view.visible = true; slot.view.label = id;
    const centerX = (x + .5) * CELL, centerY = (y + .5) * CELL;
    const anchor = this.projection?.project(centerX, centerY);
    slot.view.position.set(anchor?.x ?? centerX, anchor?.y ?? centerY);
    const size = scale * (anchor?.scale ?? 1);
    slot.view.scale.set(size * stretchX, size * stretchY); slot.view.alpha = alpha; slot.view.rotation = rotation;
    slot.body.visible = slot.shadow.visible = !usingCampaignLayer;
    const progress = locked ? lockAlpha : 0;
    if (!usingCampaignLayer) {
      const texture = this.art?.penguin(color) ?? Texture.EMPTY;
      if (slot.body.texture !== texture) slot.body.texture = texture;
      slot.body.width = slot.body.height = slot.shadow.width = slot.shadow.height = TILE_CANVAS;
      const grade = this.art?.skin === 'bubbles' ? 0 : Math.round((this.reduced && locked ? 1 : progress)*15);
      if (grade !== slot.grade) {
        slot.body.filters = this.lockGrades[grade]; slot.grade = grade;
      }
    }
    slot.star.visible = starred && !usingCampaignLayer;
    if (slot.boosterOverlay) {
      const layer = this.campaignLayer;
      const replaced = booster && usingCampaignLayer && layer && 'root' in layer && layer.hasReplacement(booster, color);
      slot.boosterOverlay.visible = !!booster && !replaced;
      if (booster) slot.boosterOverlay.texture = this.boosterTextures![booster];
    }
    const pose = lockPose(progress, this.reduced, this.art?.skin === 'bubbles');
    slot.lock.visible = locked && !usingCampaignLayer; slot.lock.alpha = pose.alpha;
    const breaking = this.session.blockerBreaks?.forId(id);
    const shell = breaking && breaking.age >= BLOCKER_STRESS_MS ? 0 : 1;
    slot.lock.alpha *= shell;
    slot.lock.width = slot.lock.height = LOCK_ICE_CANVAS * pose.scale * (breaking && breaking.age < BLOCKER_STRESS_MS && !this.reduced ? 1 - .025 * Math.sin(breaking.age / BLOCKER_STRESS_MS * Math.PI * 3) : 1);
    const impact = blockedAge === undefined ? undefined : blockedLinePose(blockedAge, this.reduced);
    const rim = this.bandit || this.art?.skin === 'bubbles' || progress < 1 ? 0 : .6;
    const flash = impact?.flash ?? Math.max(pose.flash, rim);
    slot.flash.visible = !usingCampaignLayer && locked && flash > 0; slot.flash.alpha = flash;
    slot.flash.tint = impact ? 0x2bc8f4 : rim > pose.flash ? this.art?.skin === 'soft-penguins' ? 0x78bbda : 0xb0e2f7 : 0xffffff;
    slot.flash.scale.set(impact ? 1.04 : pose.scale);
    const stressing = breaking && breaking.age < BLOCKER_STRESS_MS;
    const context = stressing ? this.breakFx.crackStages[Math.min(2,Math.floor(breaking.age / BLOCKER_STRESS_MS * 3))] : slot.edgeContext;
    if (slot.flash.context !== context) slot.flash.context = context;
    if (stressing) {
      slot.flash.visible = !usingCampaignLayer; slot.flash.alpha = .3 + .7 * breaking.age / BLOCKER_STRESS_MS;
      slot.flash.tint = 0xffffff; slot.flash.scale.set(1);
    } else slot.flash.alpha *= shell;
    for (let i = 0; i < slot.flecks.length; i++) {
      const fleck = slot.flecks[i];
      const alpha = impact?.flakes ?? pose.flecks;
      fleck.visible = locked && alpha > 0; fleck.alpha = alpha;
      fleck.tint = impact ? 0x81ddff : 0xffffff;
      if (impact) fleck.position.set((i % 2 ? 1 : -1) * impact.spread, impact.drop + (i < 2 ? -9 : 9));
      else fleck.position.set((i % 2 ? 1 : -1) * pose.spread / Math.SQRT2, (i < 2 ? -1 : 1) * pose.spread / Math.SQRT2);
      fleck.rotation = (i % 2 ? 1 : -1) * Math.PI / 4;
    }
  }
  private draw(delta = 0, skipHint = false): void {
    let current = this.session.frame;
    const attempt = this.guidedAttempt?.();
    const actionable = attempt && !skipHint && !this.arrivals?.root.visible && !current.preview && !current.transition &&
      !current.blocked && !(this.session instanceof CampaignPlayback && this.session.dragging);
    if (actionable) {
      if (attempt !== this.guidedState) { this.guidedState = attempt; this.guidedMove = selectCampaignHint(attempt); }
      if (this.guidedMove) current = { ...current, hint: { ...this.guidedMove, elapsed: 0 } };
    }
    const frame = current.hint && (skipHint || this.arrivals?.root.visible) ? { ...current, hint: undefined } : current;
    const impact = this.session.boardImpact.pose(this.reduced);
    const layout = this.boardLayout;
    const half = EDGE / 2, cosine = Math.cos(impact.rotation), sine = Math.sin(impact.rotation);
    // Recoil around the board center, keeping all tile/effect masks together.
    const fit = layout.width / EDGE;
    this.root.scale.set(fit * impact.scaleX, fit * impact.scaleY); this.root.rotation = impact.rotation;
    this.root.position.set(layout.x + fit * (half - half * (impact.scaleX * cosine - impact.scaleY * sine) + impact.x),
      layout.y + fit * (half - half * (impact.scaleX * sine + impact.scaleY * cosine) + impact.y));
    const offset = this.swipePointer === undefined ? undefined : this.swipeMotion?.offset;
    const preview = frame.preview;
    const potential = this.releasedSwipe === undefined ? frame.potentialMatches : undefined;
    const shownOffset = offset ?? preview?.offset;
    const depthFrame = preview && shownOffset !== undefined &&
      (shownOffset !== preview.offset || potential !== frame.potentialMatches) ? {
      ...frame, preview: { ...preview, offset: shownOffset },
      potentialMatches: Math.round(shownOffset) === Math.round(preview.offset) ? potential : undefined,
    } : frame;
    const reducedHint = frame.hint?.boardOnly ? this.motionPreference?.matches ?? this.reduced : this.reduced;
    const projectedTiles = projectTiles(depthFrame, reducedHint);
    let depthTiles = this.campaignLayer ? projectBaublePreview(projectedTiles, depthFrame, this.reduced) : projectedTiles;
    if (this.arrivals && this.campaignLayer) {
      depthTiles = this.arrivals.update(frame, depthTiles, this.root, this.campaignLayer.projection, this.reduced, delta);
    }
    this.glassFrame.deltaMS = delta;
    if (frame.preview || frame.transition) this.glassFrame.touchedId = undefined;
    const usingCampaignLayer = this.campaignLayer?.update(frame, depthTiles, this.parent.getGlobalTransform().a * this.app.renderer.resolution,
      this.reduced, this.scores.labels(), this.session.blockerBreaks, this.glassFrame) ?? false;
    const tiles = usingCampaignLayer ? depthTiles : depthFrame === frame ? projectedTiles : projectTiles(frame, reducedHint);
    this.applyProjection(usingCampaignLayer ? this.campaignLayer?.projection : undefined);
    this.boosterEffects?.update(frame, this.reduced, this.projection);
    if (this.campaignLayerView) {
      this.campaignLayerView.visible = usingCampaignLayer;
      if (this.arrivals) this.campaignLayerView.alpha = 1 - .43 * this.arrivals.emphasis;
      if (this.campaignForeground) {
        this.campaignForeground.visible = usingCampaignLayer;
        this.campaignForeground.alpha = this.campaignLayerView.alpha;
      }
    }
    this.scores.root.renderable = !usingCampaignLayer;
    this.matchBursts.root.visible = !usingCampaignLayer;
    if (!usingCampaignLayer) this.matchBursts.update(frame, this.reduced, this.projection);
    this.perfTiles = tiles.length;
    const hint = this.arrivals?.root.visible ? undefined : frame.hint;
    const guided = this.bandit && actionable && hint && !hint.boardOnly;
    if (guided && !this.guidedHand) {
      this.guidedHand = new GuidedSwipeHand();
      this.root.addChild(this.guidedHand.root);
    }
    if (!guided) this.guidedHand?.update(undefined, undefined, 0, reducedHint);
    this.hintArrow.visible = this.hintDestination.visible = !!hint;
    this.hintSource.visible = !!hint?.boardOnly || !!guided;
    this.hintTrail.visible = !!hint?.boardOnly || !!guided;
    this.hintShaft.visible = this.hintShaftHalo.visible = !(hint?.boardOnly || guided);
    if (hint) {
      const row = hint.shift.axis === 'row';
      const source = { x: (hint.source % 6 + .5) * CELL, y: (Math.floor(hint.source / 6) + .5) * CELL };
      const target = { x: (hint.destination % 6 + .5) * CELL, y: (Math.floor(hint.destination / 6) + .5) * CELL };
      const step = hint.shift.offset * CELL;
      const end = { x: source.x + (row ? step : 0), y: source.y + (row ? 0 : step) };
      const from = this.projection?.project(source.x, source.y) ?? source;
      const to = this.projection?.project(end.x, end.y) ?? end;
      const destination = this.projection?.project(target.x, target.y);
      if (guided) this.guidedHand!.update(from, to, delta, reducedHint, `${hint.piece}:${hint.shift.axis}:${hint.shift.offset}`);
      this.hintArrow.position.set(from.x, from.y);
      this.hintDestination.position.set(destination?.x ?? target.x, destination?.y ?? target.y);
      this.hintDestination.scale.set(destination?.scale ?? 1);
      const distance = Math.hypot(to.x - from.x, to.y - from.y);
      this.hintShaft.scale.x = this.hintShaftHalo.scale.x = distance; this.hintHead.x = this.hintHeadHalo.x = distance;
      this.hintArrow.rotation = Math.atan2(to.y - from.y, to.x - from.x);
      const hintColor = this.bandit ? 0xffe7a5 : potentialWingColor(this.art?.skin ?? 'penguins', frame.board.pieces[hint.piece].color);
      this.hintShaft.tint = this.hintHead.tint = this.hintRing.tint = hintColor;
      this.hintArrow.alpha = reducedHint || guided ? 1 : hint.boardOnly ? campaignHintAlpha(hint.elapsed)
        : .6 + .4 * (.5 - .5 * Math.cos(hint.elapsed / 850 * Math.PI * 2));
      this.hintDestination.alpha = this.hintArrow.alpha;
      if (hint.boardOnly || guided) {
        if (!this.hintSource.parent) this.root.addChild(this.hintSource);
        if (!this.hintTrail.parent) this.hintArrow.addChildAt(this.hintTrail, 3);
        this.hintHeadHalo.tint = this.hintRingHalo.tint = 0x104f49;
        this.hintHead.tint = this.hintRing.tint = 0xfff3dc;
        this.hintArrow.alpha = .84 + .16 * this.hintArrow.alpha;
        this.hintSource.position.set(from.x, from.y);
        this.hintSource.scale.set(this.projection?.project(source.x, source.y).scale ?? 1);
        this.hintSource.alpha = this.hintDestination.alpha = this.hintArrow.alpha;
        if (distance !== this.hintTrailDistance) {
          this.hintTrailDistance = distance;
          this.hintTrail.clear();
          // Start outside the source ring. Leave the destination head at the exact projected end.
          const end = distance - 8;
          for (let x = Math.min(24, distance * .38); x < end; x += 16) {
            this.hintTrail.moveTo(x, 0).lineTo(Math.min(x + 9, end), 0);
          }
          this.hintTrail.stroke({ color: 0x104f49, width: 5, cap: 'round' })
            .stroke({ color: 0xfff3dc, width: 2.8, cap: 'round' });
        }
      }
    }
    const mask = frame.terminal && frame.terminal.elapsed >= END_GAME_FALL_MS && !this.reduced ? null : this.mask;
    if ((this.tiles.mask ?? null) !== mask) this.tiles.mask = mask;
    this.mask.visible = this.burstMask.visible = this.blockerMask.visible = mask !== null;
    this.breakFx.update(this.projection);
    this.headline.update(frame.terminal?.elapsed);
    this.levelUp.update(frame.levelUp);
    this.frozenBubble.update(frame, this.projection, !this.bandit || !this.campaignLayer);
    if (tiles.length > TILE_POOL_SIZE) throw new Error('Board projection exceeded its bounded tile pool');
    for (let i = 0; i < this.pool.length; i++) {
      if (i < tiles.length) this.tile(this.pool[i], tiles[i], potential?.includes(tiles[i].id) === true, usingCampaignLayer); else this.pool[i].view.visible = false;
    }
    if (!skipHint) this.onFrame(this.projection, this.root, delta, tiles, hint);
    const overlayParent = this.parent.parent;
    if (this.campaignForeground && !this.scoreRenderLayer && overlayParent?.getChildByLabel('collection-hud-fx')) {
      const score = this.campaignForeground.getChildByLabel('baked-score-labels');
      const separation = this.campaignForeground.getChildByLabel('baked-score-separation');
      if (score && separation) {
        this.scoreRenderLayer = new RenderLayer();
        this.scoreRenderLayer.label = 'baked-score-foreground';
        this.scoreRenderLayer.eventMode = 'none';
        this.scoreRenderLayer.attach(separation, score);
        overlayParent.addChild(this.scoreRenderLayer);
      }
    }
    this.campaignLayer?.flush?.();
  }
  private updatePerf(): void {
    if (!this.perfText || this.perfElapsed < 500) return;
    const count = (node: Container): number => node.children.reduce((total, child) => total + 1 + (child instanceof Container ? count(child) : 0), 0);
    const fps = this.perfFrames * 1000 / this.perfElapsed;
    const draw = this.perfDrawMs / Math.max(1, this.perfFrames);
    const effects = [this.breakFx.front, this.levelUp.root, this.hintArrow, this.hintDestination].filter(node => node.visible).length;
    this.perfText.text = `DEV PERF\n${fps.toFixed(1)} fps  draw ${draw.toFixed(2)}ms\ntiles ${this.perfTiles}/${TILE_POOL_SIZE}  objects ${count(this.root)}\neffects ${effects}`;
    this.perfElapsed = 0; this.perfFrames = 0; this.perfDrawMs = 0;
  }
  cancelInput(): void {
    this.glassFrame.touchedId = undefined;
    this.finishSwipe();
    this.session.cancel();
  }

  refreshLayout(): void { this.draw(); }

  hideHint(): boolean {
    if (!this.hintArrow.visible) return false;
    // The ticker can stop immediately when the page is hidden. Put the baked
    // tiles back in their settled pose before the last render.
    this.draw(0, true);
    return true;
  }

  detachScores(): MatchScores {
    this.scoresDetached = true; this.unobserve(); this.scores.setProjection(undefined); this.scores.root.removeFromParent(); return this.scores;
  }
  destroy(): void {
    this.scoreRenderLayer?.detachAll();
    this.scoreRenderLayer?.destroy();
    globalThis.removeEventListener?.('blur', this.clearGlassTouch);
    this.app.canvas?.ownerDocument?.removeEventListener('visibilitychange', this.clearGlassTouch);
    this.app.canvas?.removeEventListener('pointercancel', this.cancel);
    this.arrivals?.cancel();
    if (this.arrivals && this.campaignLayerView) this.campaignLayerView.alpha = 1;
    this.unobserve(); if (!this.scoresDetached) this.scores.destroy();
    this.parent.off('pointerdowncapture', this.interaction); this.parent.off('pointerupcapture', this.interaction);
    this.parent.off('globalpointermove', this.pointerMotion);
    this.session.cancel(); this.app.ticker.remove(this.tick);
    for (const slot of this.pool) if (slot.flash.context !== slot.edgeContext) slot.flash.context = slot.edgeContext;
    this.breakFx.destroy();
    this.campaignForeground?.removeFromParent();
    this.campaignLayer?.detach();
    if (this.campaignLayer && 'root' in this.campaignLayer) this.campaignLayer.root.removeFromParent();
    if (!this.hintSource.parent) this.hintSource.destroy();
    if (!this.hintTrail.parent) this.hintTrail.destroy();
    this.root.removeAllListeners(); this.tiles.mask = null; this.matchBursts.root.mask = null; this.root.destroy({ children: true }); this.pool.length = 0;
    this.starArt.destroy();
    for (const grade of this.lockGrades) grade?.[0].destroy();
  }
}
