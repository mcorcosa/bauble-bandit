import { CanvasTextMetrics, Container, FillGradient, Graphics, Sprite, Text } from 'pixi.js';
import type { CampaignAttempt } from '../domain';
import { gameLocale } from '../localization/GameLocale';
import { STACKED_TITLE } from '../branding';
import { baubleGoalTexture } from './BaubleBanditArt';
import { banditVignette } from './BaubleBanditHud';
import { fitText } from './LocaleText';
import { BANDIT_CREAM, BANDIT_INK, LANDSCAPE_CAMPAIGN } from './BaubleBanditLayout';
import {
  CampaignEvergreen, caughtLightsBackground, caughtLightsGestureArt, caughtLightsStage, caughtLightsWinArt,
  landscapeMascotMask, LANDSCAPE_MASCOT_CROP, LIGHTS_SCALE,
} from './BaubleCampaignEvergreen';
import { CampaignCatGestures, type CatActivity } from './CampaignCatGestures';
import { CAT_GESTURE_ART } from './catGestureFrames';
import { CaughtLightsWin } from './CaughtLightsWin';
import { OUT_OF_MOVES_HOLD_MS } from '../application/CampaignPlayback';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { CAT_WARDROBE_ENABLED } from '../application/campaignFeatures';
import { createWardrobeAttachments } from './BaubleWardrobeAccessories';
import { CollectibleStarArt } from './CollectibleStarArt';
import type { BoardProjection } from './BaubleBoardPerspective';
import type { BrandArt } from './BrandArt';
import { PENGUIN_TEXTURES, type PolarArt } from './PolarArt';

const COMPLETE_GREEN = 0x286b38;
const GOAL_FONT = 19;
const GOAL_COMPLETE_MS = 330;
const CHECK_POP_MS = 220;
const FINAL_MOVE_MS = 330;
const supportsCanvasGradients = typeof CanvasRenderingContext2D !== 'undefined';
const levelRibbon = !supportsCanvasGradients ? 0x17645f : new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0x307b6f }, { offset: 1, color: 0x18574f }] });
const movesRibbon = !supportsCanvasGradients ? 0xf6d499 : new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0xffebc0 }, { offset: 1, color: 0xf0cd91 }] });
const paper = !supportsCanvasGradients ? 0xfff9ef : new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0xfff9ef }, { offset: 1, color: 0xf9edda }] });

export function campaignRailPanel(panel: Graphics, x: number, y: number, width: number, height: number, radius: number): void {
  panel.roundRect(x, y + 2, width, height, radius).fill({ color: 0x775029, alpha: .12 })
    .roundRect(x, y, width, height, radius).fill(paper).stroke({ color: 0xd9ab61, width: 1.1 });
}
// Tint the existing gold ribbon so its fold, edge and highlight keep their shading.
const MOVE_TONES = [
  { tint: 0x982e48, ink: 0xfff5df, label: 0xfff5df }, // Last move and exhausted
  { tint: 0xbf4951, ink: 0xfff5df, label: 0xfff5df },
  { tint: 0xffb06c, ink: 0x512d1d, label: 0x512d1d },
  { tint: 0xffffff, ink: 0x68472c, label: 0x765030 },
] as const;

function caption(value: string, x: number, y: number, fontSize: number, fill = BANDIT_INK): Text {
  const text = new Text({ text: value, style: { fontFamily: gameLocale.fonts(), fontWeight: '600', fontSize, fill } });
  text.anchor.set(.5);
  text.position.set(x, y);
  return text;
}

function pointsBadge(): Container {
  const badge = new Container({ label: 'campaign-points-badge', eventMode: 'none' });
  badge.addChild(new Graphics()
    .roundRect(-15, -9, 30, 18, 4).fill(0x205d56).stroke({ color: 0xd7b475, width: 1.15 })
    .moveTo(-10.5, -6.5).lineTo(10.5, -6.5).stroke({ color: 0xa2c2a8, width: .65 }),
  caption(gameLocale.text('PTS'), 0, .4, 10.5, BANDIT_CREAM));
  if (gameLocale.language !== 'en') fitText(badge.children[1] as Text, 26, 15);
  return badge;
}

interface GoalView {
  count: Text;
  check: Graphics;
  icon: Container;
  completePlate: Graphics;
  completionLight: Graphics;
  completionSparkle: Graphics;
  name: string;
  measured: number;
  iconScaleX: number;
  iconScaleY: number;
  completed?: boolean;
  completionAge?: number;
}

export class BaubleCampaignHud {
  readonly root = new Container();
  private readonly meters = new Graphics({ label: 'campaign-meters' });
  private readonly moveBadge = new Graphics({ label: 'campaign-move-ribbon' });
  private readonly movesExhausted = new Graphics({ label: 'campaign-out-of-moves-cue', visible: false, eventMode: 'none' });
  private readonly bar = new Graphics({ label: 'campaign-goals-panel' });
  private readonly mascot = new Container({ label: 'campaign-mascot' });
  private readonly mascotPaint?: Sprite;
  private mascotMask?: Sprite;
  private readonly portraitBackground?: Container;
  private readonly stage = caughtLightsStage();
  private readonly title?: Container;
  private readonly titleScale: number;
  private readonly level: Text;
  private readonly levelLabel: Text;
  private readonly moves: Text;
  private readonly movesLabel: Text;
  private remaining?: number;
  private pulseAge?: number;
  private readonly milestone: boolean;
  private landscape = false;
  private landscapeGuide?: boolean;
  readonly gestures?: CampaignCatGestures;
  private win?: CaughtLightsWin;
  private readonly goalViews: GoalView[];

  constructor(attempt: CampaignAttempt, art: PolarArt, brand?: BrandArt, stageMounted = false, equipped: WardrobeLoadout = {}) {
    this.milestone = attempt.level % 10 === 0;
    this.root.label = 'campaign-hud';
    this.root.eventMode = 'none';
    const mascot = this.mascot;
    if (this.stage) {
      const worn = CAT_WARDROBE_ENABLED ? createWardrobeAttachments('campaign', equipped) : undefined;
      // The reference plate includes the resting pose. The animated crop registers
      // to that pose exactly, including its lit tail and the neighboring tree.
      if (!stageMounted) this.portraitBackground = this.root.addChild(caughtLightsBackground(this.stage));
      this.mascotPaint = mascot.addChild(new Sprite({ texture: this.stage, visible: false }));
      this.mascotPaint.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
      const art = caughtLightsGestureArt();
      if (art) {
        this.gestures = new CampaignCatGestures(art);
        this.gestures.wardrobe = worn;
        const expression = this.gestures.root;
        expression.position.set(CAT_GESTURE_ART.x * LIGHTS_SCALE.x, CAT_GESTURE_ART.y * LIGHTS_SCALE.y);
        expression.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
        mascot.addChild(expression);
      }
      if (worn) mascot.addChild(worn.root);
      this.root.addChild(mascot);
      this.title = brand?.logo('horizontal', 104, 65, 120, 80) ?? caption(STACKED_TITLE, 104, 65, 26);
      this.root.addChild(this.title);
    } else {
      const vignette = banditVignette(art);
      const cat = vignette.root;
      vignette.cat.label = 'campaign-cat-fallback';
      if (CAT_WARDROBE_ENABLED && Object.keys(equipped).length) {
        const worn = createWardrobeAttachments('menu', equipped);
        cat.addChild(worn.root);
        worn.fitToSprite(vignette.cat);
      }
      cat.scale.set(.74);
      cat.position.set(79, 3);
      this.title = brand?.logo('horizontal', 101, 57, 120, 80) ?? caption(STACKED_TITLE, 101, 57, 28);
      mascot.addChild(cat);
      this.root.addChild(mascot, this.title);
    }
    this.titleScale = this.title!.scale.x;
    this.level = caption(gameLocale.digits(attempt.level), 53.5, 191, 23, BANDIT_CREAM);
    this.level.label = 'campaign-level';
    this.moves = caption('', 336.5, 191, 23, 0x68472c);
    this.moves.label = 'campaign-moves';
    this.movesLabel = caption(gameLocale.text('Moves'), 336.5, 174.5, 15, 0x765030);
    this.movesLabel.label = 'campaign-moves-label';
    this.levelLabel = Object.assign(caption(gameLocale.text('Level'), 53.5, 174.5, 15, BANDIT_CREAM), { label: 'campaign-level-label' });
    this.root.addChild(this.bar, this.meters, this.moveBadge, this.movesExhausted,
      this.levelLabel, this.movesLabel, this.level, this.moves);
    this.goalViews = attempt.goals.map(({ color, kind, target }) => {
      const count = caption('', 0, 181, GOAL_FONT);
      const key = color ?? kind;
      const name = color ? color.charAt(0).toUpperCase() + color.slice(1) + ' baubles' : kind === 'stars' ? 'Stars' : 'Points';
      count.label = 'campaign-goal:' + key;
      count.accessible = true;
      count.accessibleType = 'section';
      count.accessiblePointerEvents = 'none';
      count.tabIndex = -1;
      const completePlate = this.root.addChild(new Graphics({ label: 'campaign-complete-plate:' + key }));
      const completionLight = this.root.addChild(new Graphics({ label: 'campaign-complete-light:' + key,
        eventMode: 'none', visible: false }));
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
        const texture = baubleGoalTexture(art, 'stars');
        if (texture) {
          icon = new Sprite({ texture, anchor: .5, eventMode: 'none' });
          icon.width = icon.height = 21;
          this.root.once('destroyed', () => texture.destroy());
        } else {
          const fallback = new CollectibleStarArt();
          this.root.once('destroyed', () => fallback.destroy());
          icon = fallback.create();
        }
        icon.label = 'campaign-star-badge';
      } else {
        icon = pointsBadge();
      }
      icon.y = 181;
      const completionSparkle = new Graphics({ label: 'campaign-complete-sparkle:' + key, eventMode: 'none', visible: false })
        .poly([0, -4.1, 1, -1.1, 3.8, 0, 1, 1.1, 0, 4.1, -1, 1.1, -3.8, 0, -1, -1.1])
        .fill(0xfff1bc).stroke({ color: 0xc28c38, width: .75, join: 'round' });
      this.root.addChild(icon, count, check, completionSparkle);
      // Reserve the widest possible numeral in every numerator column, including grouped points.
      const digits = Array.from({ length: 10 }, (_, n) => gameLocale.digits(n));
      const widest = digits.reduce((a, b) => CanvasTextMetrics.measureText(a, count.style).width >=
        CanvasTextMetrics.measureText(b, count.style).width ? a : b);
      const denominator = kind === 'points' ? gameLocale.number(target) : gameLocale.digits(target);
      count.text = denominator.replace(/\p{Nd}/gu, widest) + '/' + denominator;
      return { count, check, icon, completePlate, completionLight, completionSparkle, name, measured: count.bounds.width,
        iconScaleX: icon.scale.x, iconScaleY: icon.scale.y };
    });
    this.layoutPortraitGoals();
    this.positionStatus(false);
    this.update(attempt);
  }

  private layoutPortraitGoals(): void {
    this.layoutGoalRow(84, 156, 222, 47, false);
  }

  private layoutGoalRow(x: number, y: number, width: number, height: number, landscape: boolean): void {
    const fields = this.goalViews;
    const maxFont = landscape ? 25 : fields.length === 1 ? 24 : 23;
    const iconFactor = landscape ? 1.3 : .9;
    for (const { icon, iconScaleX, iconScaleY } of fields) icon.scale.set(iconScaleX * iconFactor, iconScaleY * iconFactor);
    const weights = fields.map(({ measured, icon }) => Math.max(measured * maxFont / GOAL_FONT, icon.width + 14));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const equalWidth = width / fields.length;
    const equal = Math.max(...weights) + 10 <= equalWidth;
    const fit = Math.min(1, (width - fields.length * 10) / total);
    const spare = (width - total * fit) / fields.length;
    let left = x;
    this.bar.clear();
    if (landscape) {
      const { status } = LANDSCAPE_CAMPAIGN;
      campaignRailPanel(this.bar, status.x, status.y, status.width, status.height, 12);
    }
    else campaignRailPanel(this.bar, 16, y, 358, height, 9);
    fields.forEach(({ count, check, icon, completePlate, completionLight, completionSparkle, measured }, index) => {
      const slotWidth = equal ? equalWidth : weights[index] * fit + spare;
      const center = left + slotWidth / 2;
      count.style.fontSize = maxFont * fit;
      icon.position.set(center, y + (landscape ? 18 : 11.5));
      count.position.set(center, y + (landscape ? 47 : 31.5));
      const badgeY = icon.y - (landscape ? 2 : .5);
      check.position.set(icon.x + icon.width / 2 + 1.5, badgeY);
      const plateWidth = Math.min(slotWidth - 2, Math.max(measured * maxFont / GOAL_FONT * fit + 12, icon.width + 19));
      const plateY = y + (landscape ? 3 : 1.5);
      const plateHeight = height - (landscape ? 6 : 2.5);
      completePlate.clear().roundRect(center - plateWidth / 2, plateY, plateWidth, plateHeight, 8)
        .fill(0xe3f0d7).stroke({ color: 0x84a777, width: 1 });
      completionLight.clear().roundRect(center - plateWidth / 2 + 1.5, plateY + 1.5, plateWidth - 3, plateHeight - 3, 6)
        .fill(0xffe6a3).stroke({ color: 0xd9ab61, width: 1.2 });
      completionSparkle.position.set(Math.max(center - plateWidth / 2 + 5, icon.x - icon.width / 2 - 6), badgeY);
      left += slotWidth;
    });
  }

  private positionStatus(landscape: boolean): void {
    const levelX = landscape ? 66 : 53.5;
    const movesX = landscape ? 406 : 336.5;
    const top = landscape ? LANDSCAPE_CAMPAIGN.status.y + 10 : 159;
    const width = landscape ? 61 : 58;
    this.levelLabel.position.set(levelX, top + (landscape ? 11.5 : 8));
    this.level.position.set(levelX, top + (landscape ? 28 : 26.5));
    this.movesLabel.position.set(movesX, this.levelLabel.y);
    this.moves.position.set(movesX, this.level.y);
    this.levelLabel.style.fontSize = this.movesLabel.style.fontSize = landscape ? 19 : 17;
    this.level.style.fontSize = landscape ? 26 : this.level.text.length >= 3 ? 22 : 25;
    this.moves.style.fontSize = landscape ? 26 : 24;
    if (gameLocale.language !== 'en') {
      fitText(this.levelLabel, width - 5, 23);
      fitText(this.movesLabel, width - 5, 23);
    }
    this.meters.clear();
    const height = landscape ? 46 : 41;
    this.drawRibbon(this.meters, levelX - width / 2, top, width, levelRibbon, 0x245a50, landscape ? 0x8db6a3 : undefined, height);
    this.drawRibbon(this.moveBadge.clear(), movesX - width / 2, top, width, movesRibbon, 0xc49b63, landscape ? 0xffebbe : undefined, height);
    this.drawRibbon(this.movesExhausted.clear(), movesX - width / 2, top, width, 0x85283e, 0xffdb9c, landscape ? 0xf4a771 : undefined, height);
  }

  private drawRibbon(graphics: Graphics, x: number, y: number, width: number,
    face: number | FillGradient, edge: number, highlight: number | undefined, height: number): void {
    const bottom = y + height;
    graphics.moveTo(x + 2, y).lineTo(x + width - 2, y).quadraticCurveTo(x + width, y, x + width, y + 3)
      .lineTo(x + width, bottom - 9).quadraticCurveTo(x + width, bottom - 6, x + width - 3, bottom - 5.5)
      .lineTo(x + width / 2, bottom).lineTo(x + 3, bottom - 5.5).quadraticCurveTo(x, bottom - 6, x, bottom - 9)
      .lineTo(x, y + 3).quadraticCurveTo(x, y, x + 2, y).closePath().fill(face).stroke({ width: 1, color: edge });
    if (highlight !== undefined) graphics.moveTo(x + 5, y + 3).lineTo(x + width - 5, y + 3).stroke({ width: .9, color: highlight });
  }

  layout(landscape: boolean, guided: boolean): void {
    if (this.landscape === landscape && (!landscape || this.landscapeGuide === guided)) return;
    const orientationChanged = this.landscape !== landscape;
    this.landscape = landscape;
    this.landscapeGuide = guided;
    const mascot = this.mascot;
    if (orientationChanged) {
      if (this.portraitBackground && !(this.portraitBackground instanceof CampaignEvergreen)) this.portraitBackground.visible = !landscape;
      if (this.mascotPaint && mascot) {
        this.mascotPaint.visible = landscape;
        if (landscape) {
          const mask = this.mascotMask ??= landscapeMascotMask();
          mascot.addChild(mask);
          mascot.mask = mask;
        } else {
          mascot.mask = null;
          if (this.mascotMask) this.mascotMask.renderable = false;
        }
      }
      this.positionStatus(landscape);
      if (landscape) {
        const { status, goalsY } = LANDSCAPE_CAMPAIGN;
        this.layoutGoalRow(status.x + 80, goalsY, status.width - 160, status.height, true);
      } else this.layoutPortraitGoals();
    }
    if (!mascot) return;
    if (landscape) {
      const { art } = LANDSCAPE_CAMPAIGN;
      this.title?.position.set(art.x, guided ? art.logoY : art.dismissedLogoY);
      this.title?.scale.set(this.titleScale * (this.title instanceof Sprite ? 1.45 : 1.22));
      const y = guided ? art.mascotY : art.dismissedMascotY;
      const bounds = this.mascotPaint && this.mascotMask ? {
        x: this.mascotMask.x, y: this.mascotMask.y,
        width: LANDSCAPE_MASCOT_CROP.width * LIGHTS_SCALE.x, height: LANDSCAPE_MASCOT_CROP.height * LIGHTS_SCALE.y,
      } : mascot.getLocalBounds();
      const scale = Math.min(258 / bounds.width, 212 / bounds.height);
      // Reflect the entire registered scene around its existing landscape center.
      // Mask, expression, lights and paw-local gift origin share this transform.
      mascot.scale.set(-scale, scale);
      mascot.position.set(322 + (bounds.x + bounds.width / 2) * scale, y - bounds.y * scale);
    } else {
      this.title?.position.set(this.stage ? 104 : 101, this.stage ? 65 : 57);
      this.title?.scale.set(this.titleScale);
      mascot.position.set(0);
      mascot.scale.set(1);
    }
  }
  updateMascot(deltaMS: number, reduced: boolean, boardHealthy: boolean, activity: CatActivity = 'quiet', winAge?: number): void {
    this.gestures?.update(deltaMS, reduced, boardHealthy ? activity : 'interrupted', boardHealthy ? winAge : undefined, this.milestone);
  }

  showTreeWin(age: number | undefined, level: number, reduced: boolean): void {
    const mascot = this.mascot;
    if (!mascot) return;
    if (age === undefined) {
      if (this.win) this.win.root.visible = false;
      return;
    }
    if (!this.win) {
      const art = caughtLightsWinArt();
      if (!art) return;
      this.win = new CaughtLightsWin(art, level % 10 === 0);
      // The tree lights stay behind accessories and HUD controls.
      const foreground = mascot.getChildByLabel('wardrobe-attachments') ?? this.mascotMask;
      if (foreground) mascot.addChildAt(this.win.root, mascot.getChildIndex(foreground));
      else mascot.addChild(this.win.root);
    }
    this.win.update(age, reduced);
  }

  get checklistSlots() { return this.goalViews; }

  setAchievementToastVisible(visible: boolean): void {
    // Retry gifts control the title's visible flag independently.
    if (this.title) this.title.renderable = !visible;
  }

  update(attempt: CampaignAttempt, _projection?: BoardProjection): void {
    const remaining = attempt.movesRemaining;
    if (remaining !== this.remaining) {
      const tone = MOVE_TONES[Math.max(0, Math.min(3, remaining - 1))];
      this.moveBadge.tint = tone.tint;
      this.moveBadge.alpha = 1;
      this.moveBadge.visible = true;
      this.moves.style.fill = tone.ink;
      this.movesLabel.style.fill = tone.label;
      this.moves.text = gameLocale.digits(remaining);
      this.movesLabel.text = gameLocale.text(remaining === 1 ? 'Move' : 'Moves');
      if (gameLocale.language !== 'en') fitText(this.movesLabel, (this.landscape ? 61 : 58) - 5, 23);
      this.moves.scale.set(1);
      this.pulseAge = this.remaining !== undefined && remaining < this.remaining && remaining === 1
        && attempt.outcome.status === 'playing' ? 0 : undefined;
      this.remaining = remaining;
    }
    attempt.goals.forEach(({ collected, target, kind }, index) => {
      const slot = this.goalViews[index];
      const { count, check, completePlate, name } = slot;
      const numerator = Math.min(collected, target);
      const complete = collected >= target;
      const format = (value: number) => kind === 'points' ? gameLocale.number(value) : gameLocale.digits(value);
      count.text = format(numerator) + '/' + format(target);
      const description = gameLocale.text(complete ? '{name}, {count} of {target}, complete' : '{name}, {count} of {target}', {
        name: gameLocale.text(name), count: gameLocale.number(numerator), target: gameLocale.number(target),
      });
      if (count.accessibleHint !== description) {
        count.accessibleHint = description;
        count._accessibleDiv?.setAttribute('aria-label', description);
      }
      count.style.fill = complete ? COMPLETE_GREEN : BANDIT_INK;
      check.visible = complete;
      completePlate.visible = complete;
      if (complete !== slot.completed) {
        if (complete && slot.completed === false) slot.completionAge = 0;
        else this.resetGoalFeedback(slot);
        slot.completed = complete;
      }
    });
  }

  /** A completion beat belongs to the displayed clear edge, including the final arrival of a winning move. */
  advanceGoalFeedback(deltaMS: number, reduced: boolean): void {
    for (const slot of this.goalViews) {
      if (slot.completionAge === undefined) continue;
      slot.completionAge += Math.max(0, deltaMS);
      const age = slot.completionAge;
      if (reduced || age >= GOAL_COMPLETE_MS) {
        this.resetGoalFeedback(slot);
        continue;
      }
      const { check, completionLight, completionSparkle } = slot;
      const bounce = Math.sin(Math.PI * Math.min(1, age / CHECK_POP_MS)) ** 2;
      const progress = age / GOAL_COMPLETE_MS;
      check.scale.set(1 + .16 * bounce);
      completionLight.visible = true;
      completionLight.alpha = .33 * (1 - progress) ** 1.5;
      const glint = Math.min(1, age / 65, (GOAL_COMPLETE_MS - age) / 125);
      completionSparkle.visible = glint > 0;
      completionSparkle.alpha = glint;
      completionSparkle.scale.set(.55 + .45 * glint);
    }
  }

  private resetGoalFeedback(slot: GoalView): void {
    slot.completionAge = undefined;
    slot.check.scale.set(1);
    slot.completionLight.visible = false;
    slot.completionLight.alpha = 0;
    slot.completionSparkle.visible = false;
    slot.completionSparkle.alpha = 0;
    slot.completionSparkle.scale.set(1);
  }

  advanceMovePulse(deltaMS: number, still: boolean): void {
    if (this.pulseAge === undefined) return;
    this.pulseAge += Math.max(0, deltaMS);
    if (still || this.pulseAge >= FINAL_MOVE_MS) {
      this.pulseAge = undefined;
      this.moves.scale.set(1);
      return;
    }
    const crest = Math.sin(Math.PI * this.pulseAge / FINAL_MOVE_MS) ** 2;
    this.moves.scale.set(1 + .12 * crest);
  }

  showOutOfMoves(age: number | undefined, reduced: boolean): void {
    if (age === undefined || this.remaining !== 0) {
      if (this.movesExhausted.visible) {
        this.movesExhausted.visible = false;
        this.moves.scale.set(1);
      }
      return;
    }
    this.movesExhausted.visible = true;
    const progress = Math.min(1, age / (OUT_OF_MOVES_HOLD_MS * .75));
    const crest = reduced ? 0 : Math.sin(Math.PI * progress) ** 2;
    this.moves.scale.set(1.19 + .18 * crest);
  }
}
