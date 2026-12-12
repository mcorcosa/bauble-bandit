import { CanvasTextMetrics, Container, FillGradient, Graphics, Sprite, Text } from 'pixi.js';
import type { CampaignAttempt } from '../domain';
import { PUBLIC_TITLE } from '../branding';
import { baubleGoalTexture } from './BaubleBanditArt';
import { BANDIT_FONT, banditVignette } from './BaubleBanditHud';
import { BANDIT_CREAM, BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import { caughtLightsBackground, caughtLightsGestureArt, caughtLightsStage, caughtLightsWinArt, LIGHTS_SCALE } from './BaubleCampaignEvergreen';
import { CampaignCatGestures, type CatActivity } from './CampaignCatGestures';
import { CAT_GESTURE_ART } from './catGestureFrames';
import { CaughtLightsWin } from './CaughtLightsWin';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { createWardrobeAttachments } from './BaubleWardrobeAccessories';
import { CollectibleStarArt } from './CollectibleStarArt';
import { campaignUiPanel, campaignUiX } from './BaubleCampaignPerspective';
import type { BoardProjection } from './BaubleBoardPerspective';
import type { BrandArt } from './BrandArt';
import { PENGUIN_TEXTURES, type PolarArt } from './PolarArt';
import type { CampaignCatLayer } from './CampaignBoardLayer';

const pointsFormat = new Intl.NumberFormat('en');
const COMPLETE_GREEN = 0x286b38;
const GOAL_BAR = { x: 26, y: 166, width: 338, height: 41 } as const;
const GOAL_START = 84, GOAL_END = 306;
const GOAL_ICON_Y = 178, GOAL_COUNT_Y = 195, GOAL_FONT = 19, GOAL_GUTTER = 10;
const PLATE_INSET = 3;
const levelRibbon = new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0x29716b }, { offset: 1, color: 0x18574f }] });
const movesRibbon = new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0xffebc0 }, { offset: 1, color: 0xf0cd91 }] });
// Tint the existing gold ribbon so its fold, edge and highlight keep their shading.
const MOVE_TONES = [
  { tint: 0x982e48, ink: 0xfff5df, label: 0xfff5df }, // Last move and exhausted
  { tint: 0xbf4951, ink: 0xfff5df, label: 0xfff5df },
  { tint: 0xffb06c, ink: 0x512d1d, label: 0x512d1d },
  { tint: 0xffffff, ink: 0x68472c, label: 0x765030 },
] as const;

function caption(value: string, x: number, y: number, fontSize: number, fill = BANDIT_INK): Text {
  const text = new Text({ text: value, style: { fontFamily: BANDIT_FONT, fontWeight: '600', fontSize, fill } });
  text.anchor.set(.5);
  text.position.set(x, y);
  return text;
}

function pointsBadge(): Container {
  const badge = new Container({ label: 'campaign-points-badge', eventMode: 'none' });
  badge.addChild(new Graphics()
    .roundRect(-15, -9, 30, 18, 4).fill(0x205d56).stroke({ color: 0xd7b475, width: 1.15 })
    .moveTo(-10.5, -6.5).lineTo(10.5, -6.5).stroke({ color: 0xa2c2a8, width: .65 }),
  caption('PTS', 0, .4, 10.5, BANDIT_CREAM));
  return badge;
}

export class BaubleCampaignHud {
  readonly root = new Container();
  private readonly meters = new Graphics({ label: 'campaign-meters' });
  private readonly moveBadge = new Graphics({ label: 'campaign-move-ribbon' });
  private readonly bar = new Graphics({ label: 'campaign-goals-panel' });
  private readonly stage = caughtLightsStage();
  private readonly title?: Container;
  private readonly level: Text;
  private readonly moves: Text;
  private readonly movesLabel: Text;
  private remaining?: number;
  private pulseAge?: number;
  private projection?: BoardProjection;
  private readonly catFallback?: Sprite;
  private readonly cat3D?: Sprite;
  readonly gestures?: CampaignCatGestures;
  private win?: CaughtLightsWin;
  private readonly goalViews: {
    count: Text; check: Graphics; icon: Container; completePlate: Graphics; name: string;
  }[];

  constructor(attempt: CampaignAttempt, art: PolarArt, brand?: BrandArt, private readonly mascot?: CampaignCatLayer, equipped: WardrobeLoadout = {}) {
    this.root.label = 'campaign-hud';
    this.root.eventMode = 'none';
    if (this.stage) {
      const worn = createWardrobeAttachments('campaign', equipped);
      // The reference plate includes the resting pose. The animated crop registers
      // to that pose exactly, including its lit tail and the neighboring tree.
      if (!mascot) this.root.addChild(caughtLightsBackground(this.stage));
      if (mascot) {
        this.cat3D = new Sprite({ texture: mascot.texture, label: 'campaign-cat-idle', visible: false });
        this.cat3D.position.set(438 * LIGHTS_SCALE.x, 62 * LIGHTS_SCALE.y);
        this.cat3D.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
        this.root.addChild(this.cat3D);
        const art = caughtLightsGestureArt();
        if (art) {
          this.gestures = new CampaignCatGestures(art, undefined, LIGHTS_SCALE);
          this.gestures.wardrobe = worn;
          const sprite = this.gestures.root;
          sprite.position.set(CAT_GESTURE_ART.x * LIGHTS_SCALE.x, CAT_GESTURE_ART.y * LIGHTS_SCALE.y);
          sprite.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
          this.root.addChild(sprite);
        }
      }
      this.root.addChild(worn.root);
      this.title = brand?.logo('horizontal', 112, 72, 157, 67) ?? caption(PUBLIC_TITLE.replace(' ', '\n'), 112, 72, 26);
      this.root.addChild(this.title);
    } else {
      const vignette = banditVignette(art);
      const cat = vignette.root;
      this.catFallback = vignette.cat;
      this.catFallback.label = 'campaign-cat-fallback';
      if (Object.keys(equipped).length) {
        const worn = createWardrobeAttachments('menu', equipped);
        cat.addChild(worn.root);
        worn.fitToSprite(this.catFallback);
      } else if (mascot) {
        this.cat3D = new Sprite({ texture: mascot.texture, label: 'campaign-cat-3d', eventMode: 'none', visible: false });
        this.cat3D.anchor.set(.5);
        this.cat3D.position.copyFrom(this.catFallback.position);
        this.cat3D.width = 203; this.cat3D.height = 165.4;
        cat.addChild(this.cat3D);
      }
      cat.scale.set(.74);
      cat.position.set(79, 3);
      this.title = brand?.logo('horizontal', 101, 57, 159, 78) ?? caption(PUBLIC_TITLE.replace(' ', '\n'), 101, 57, 28);
      this.root.addChild(cat, this.title);
    }

    this.level = caption(String(attempt.level), 53.5, 191, 23, BANDIT_CREAM);
    this.level.label = 'campaign-level';
    this.moves = caption('', 336.5, 191, 23, 0x68472c);
    this.moves.label = 'campaign-moves';
    this.movesLabel = caption('Moves', 336.5, 174.5, 12.5, 0x765030);
    this.movesLabel.label = 'campaign-moves-label';
    this.root.addChild(this.bar, this.meters, this.moveBadge,
      caption('Level', 53.5, 174.5, 12.5, BANDIT_CREAM), this.movesLabel,
      this.level, this.moves);
    this.drawRibbon(this.meters, 26, this.stage ? levelRibbon : BANDIT_TEAL, 0x245a50, 0x8db6a3);
    this.drawRibbon(this.moveBadge, 309, this.stage ? movesRibbon : 0xf6d499, 0xc49b63, 0xffebbe);
    const starArt = attempt.goals.some(goal => goal.kind === 'stars') ? new CollectibleStarArt() : undefined;
    if (starArt) this.root.once('destroyed', () => starArt.destroy());
    const fields = attempt.goals.map(({ color, kind, target }) => {
      const count = caption('', 0, GOAL_COUNT_Y, GOAL_FONT);
      const key = color ?? kind;
      const name = color ? color.charAt(0).toUpperCase() + color.slice(1) + ' baubles' : kind === 'stars' ? 'Stars' : 'Points';
      count.label = 'campaign-goal:' + key;
      count.accessible = true;
      count.accessibleType = 'section';
      count.accessiblePointerEvents = 'none';
      count.tabIndex = -1;
      const completePlate = this.root.addChild(new Graphics({ label: 'campaign-complete-plate:' + key }));
      const check = new Graphics().circle(0, 0, 6.5).fill(COMPLETE_GREEN).stroke({ color: 0xfff9e9, width: 1 })
        .moveTo(-3.2, 0).lineTo(-.9, 2.4).lineTo(3.7, -2.7).stroke({ color: 0xffffff, width: 1.8, cap: 'round', join: 'round' });
      check.label = 'campaign-complete:' + key;
      let icon: Container;
      if (color) {
        const texture = baubleGoalTexture(art, color);
        if (texture) {
          const sprite = new Sprite({ texture, anchor: .5, label: PENGUIN_TEXTURES[color], eventMode: 'none' });
          sprite.width = sprite.height = 33;
          this.root.once('destroyed', () => texture.destroy());
          icon = sprite;
        } else {
          icon = art.sprite(PENGUIN_TEXTURES[color], 33);
        }
        icon.scale.set(icon.scale.x * .62, icon.scale.y * .62);
      } else if (kind === 'stars') {
        icon = starArt!.create(10);
        icon.label = 'campaign-star-badge';
      } else {
        icon = pointsBadge();
      }
      icon.y = GOAL_ICON_Y;
      this.root.addChild(icon, count, check);
      // Reserve the widest possible numeral in every numerator column, including grouped points.
      const digits = '0123456789'.split('');
      const widest = digits.reduce((a, b) => CanvasTextMetrics.measureText(a, count.style).width >=
        CanvasTextMetrics.measureText(b, count.style).width ? a : b);
      const denominator = kind === 'points' ? pointsFormat.format(target) : String(target);
      count.text = denominator.replace(/\d/g, widest) + '/' + denominator;
      return { count, check, icon, completePlate, name, measured: count.bounds.width };
    });
    const width = GOAL_END - GOAL_START;
    const equalWidth = width / fields.length;
    const weights = fields.map(({ measured, icon }) => Math.max(measured, icon.width + 14));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const equal = Math.max(...weights) + GOAL_GUTTER <= equalWidth;
    const fit = Math.min(1, (width - fields.length * GOAL_GUTTER) / total);
    const spare = (width - total * fit) / fields.length;
    let left = GOAL_START;
    this.goalViews = fields.map(({ count, check, icon, completePlate, name, measured }, index) => {
      const slotWidth = equal ? equalWidth : weights[index] * fit + spare;
      const center = left + slotWidth / 2;
      left += slotWidth;
      count.style.fontSize = GOAL_FONT * fit;
      count.x = icon.x = center;
      check.position.set(icon.x + icon.width / 2 + 1.5, icon.y - 3);
      const plateWidth = Math.min(slotWidth - 2, Math.max(measured * fit + 9, icon.width + 19));
      completePlate.roundRect(center - plateWidth / 2, GOAL_BAR.y + PLATE_INSET, plateWidth, GOAL_BAR.height - PLATE_INSET * 2, 8)
        .fill(0xe3f0d7).stroke({ color: 0x84a777, width: 1 });
      return { count, check, icon, completePlate, name };
    });
    this.drawPanel();
    this.update(attempt);
  }

  updateMascot(deltaMS: number, reduced: boolean, boardHealthy: boolean, activity: CatActivity = 'quiet', winAge?: number): void {
    this.gestures?.update(deltaMS, reduced, boardHealthy ? activity : 'interrupted', boardHealthy ? winAge : undefined);
    const acting = !!this.gestures;
    const visible = boardHealthy && !!this.cat3D && (this.mascot?.update(deltaMS, reduced || acting) ?? false);
    if (this.cat3D) this.cat3D.visible = visible && !acting;
    if (this.catFallback) this.catFallback.visible = !visible;
  }

  showTreeWin(age: number | undefined, level: number, reduced: boolean): void {
    if (age === undefined) {
      if (this.win) this.win.root.visible = false;
      return;
    }
    if (!this.win) {
      const art = caughtLightsWinArt();
      if (!art) return;
      this.win = new CaughtLightsWin(art, level % 10 === 0);
      // The tree lights stay behind accessories and HUD controls.
      const foreground = this.root.getChildByLabel('wardrobe-attachments') ?? this.meters;
      this.root.addChildAt(this.win.root, this.root.getChildIndex(foreground));
    }
    if (this.cat3D) this.cat3D.visible = false;
    this.win.update(age, reduced);
  }

  get checklistSlots() { return this.goalViews; }

  private drawRibbon(graphics: Graphics, x: number, face: number | FillGradient, edge: number, highlight: number): void {
    graphics.moveTo(x + 2, 163).lineTo(x + 53, 163).quadraticCurveTo(x + 55, 163, x + 55, 166)
      .lineTo(x + 55, 200).quadraticCurveTo(x + 55, 203, x + 52, 203.5)
      .lineTo(x + 27.5, 209).lineTo(x + 3, 203.5).quadraticCurveTo(x, 203, x, 200)
      .lineTo(x, 166).quadraticCurveTo(x, 163, x + 2, 163).closePath()
      .fill(face).stroke({ width: 1, color: edge })
      .moveTo(x + 5, 166).lineTo(x + 50, 166).stroke({ width: .9, color: highlight });
  }

  private drawPanel(): void {
    if (this.stage) return; // The cream panel and the crossing garland are painted on the campaign stage.
    campaignUiPanel(this.bar.clear(), GOAL_BAR, 16, this.projection).fill(0xfff9ef).stroke({ color: 0xe2d1bd, width: 1.2 });
    if (this.title) this.title.x = this.projection ? campaignUiX(this.projection, 16, 127.5) + 79.5 : 101;
  }

  update(attempt: CampaignAttempt, projection?: BoardProjection): void {
    if (this.projection !== projection) {
      this.projection = projection;
      this.drawPanel();
    }
    const remaining = attempt.movesRemaining;
    if (remaining !== this.remaining) {
      const tone = MOVE_TONES[Math.max(0, Math.min(3, remaining - 1))];
      this.moveBadge.tint = tone.tint;
      this.moves.style.fill = tone.ink;
      this.movesLabel.style.fill = tone.label;
      this.moves.text = String(remaining);
      this.moves.scale.set(1);
      this.pulseAge = this.remaining !== undefined && remaining < this.remaining && (remaining === 1 || remaining === 2)
        && attempt.outcome.status === 'playing' ? 0 : undefined;
      this.remaining = remaining;
    }
    attempt.goals.forEach(({ collected, target, kind }, index) => {
      const { count, check, completePlate, name } = this.goalViews[index];
      const numerator = Math.min(collected, target);
      const complete = collected >= target;
      count.text = kind === 'points' ? pointsFormat.format(numerator) + '/' + pointsFormat.format(target) : numerator + '/' + target;
      const description = name + ', ' + pointsFormat.format(numerator) + ' of ' + pointsFormat.format(target) + (complete ? ', complete' : '');
      if (count.accessibleHint !== description) {
        count.accessibleHint = description;
        count._accessibleDiv?.setAttribute('aria-label', description);
      }
      count.style.fill = complete ? COMPLETE_GREEN : BANDIT_INK;
      check.visible = complete;
      completePlate.visible = complete;
    });
  }

  advanceMovePulse(deltaMS: number, still: boolean): void {
    if (this.pulseAge === undefined) return;
    const duration = this.remaining === 1 ? 380 : 320;
    this.pulseAge += Math.max(0, deltaMS);
    if (still || this.pulseAge >= duration) {
      this.pulseAge = undefined;
      this.moves.scale.set(1);
      return;
    }
    const crest = Math.sin(Math.PI * this.pulseAge / duration) ** 2;
    this.moves.scale.set(1 + (this.remaining === 1 ? .23 : .16) * crest);
  }
}
