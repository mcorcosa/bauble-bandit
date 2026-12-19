import { CanvasTextMetrics, Container, Graphics, Sprite, Text } from 'pixi.js';
import type { CampaignAttempt } from '../domain';
import { PUBLIC_TITLE } from '../branding';
import { baubleGoalTexture } from './BaubleBanditArt';
import { banditVignette } from './BaubleBanditHud';
import { BANDIT_CREAM, BOUGH_FONT, BOUGH_GOLD, BOUGH_INK, LANDSCAPE_CAMPAIGN } from './BaubleBanditLayout';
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

const pointsFormat = new Intl.NumberFormat('en');
const COMPLETE_GREEN = 0x396849;
const COMPLETE_INK = 0xcce7b9;
const GOAL_FONT = 22;

export function campaignRailPanel(panel: Graphics, x: number, y: number, width: number, height: number, radius: number): void {
  panel.roundRect(x, y, width, height, radius)
    .fill({ color: 0x12392b, alpha: .82 }).stroke({ color: BOUGH_GOLD, alpha: .72, width: 1 });
}
// Tint the existing gold ribbon so its fold, edge and highlight keep their shading.
const MOVE_TONES = [
  { tint: 0x982e48, ink: 0xfff5df, label: 0xfff5df }, // Last move and exhausted
  { tint: 0xbf4951, ink: 0xfff5df, label: 0xfff5df },
  { tint: 0xffb06c, ink: BOUGH_INK, label: BOUGH_INK },
  { tint: 0xffffff, ink: BOUGH_INK, label: BOUGH_INK },
] as const;

function caption(value: string, x: number, y: number, fontSize: number, fill = BOUGH_INK): Text {
  const text = new Text({ text: value, style: { fontFamily: BOUGH_FONT, fontWeight: '600', fontSize, fill } });
  text.anchor.set(.5);
  text.position.set(x, y);
  return text;
}

function pointsBadge(): Container {
  const badge = new Container({ label: 'campaign-points-badge', eventMode: 'none' });
  badge.addChild(new Graphics()
    .roundRect(-15, -9, 30, 18, 4).fill(0x205d56).stroke({ color: 0xd7b475, width: 1.15 })
    .moveTo(-10.5, -6.5).lineTo(10.5, -6.5).stroke({ color: 0xa2c2a8, width: .65 }),
  caption('PTS', 0, .4, 15, BANDIT_CREAM));
  return badge;
}

export class BaubleCampaignHud {
  readonly root = new Container();
  private readonly meters = new Graphics({ label: 'campaign-meters' });
  private readonly moveBadge = new Graphics({ label: 'campaign-move-ribbon' });
  private readonly movesExhausted = new Graphics({ label: 'campaign-out-of-moves-cue', visible: false, eventMode: 'none' });
  private readonly bar = new Graphics({ label: 'campaign-goals-panel' });
  private readonly mascot?: Container;
  private readonly mascotPaint?: Sprite;
  private mascotMask?: Sprite;
  private readonly portraitBackground?: Container;
  private readonly stage = caughtLightsStage();
  private readonly title?: Container;
  private readonly level: Text;
  private readonly levelLabel: Text;
  private readonly moves: Text;
  private readonly movesLabel: Text;
  private readonly collect: Text;
  private remaining?: number;
  private pulseAge?: number;
  private readonly milestone: boolean;
  private landscape = false;
  private landscapeGuide?: boolean;
  readonly gestures?: CampaignCatGestures;
  private win?: CaughtLightsWin;
  private readonly goalViews: {
    count: Text; check: Graphics; icon: Container; completePlate: Graphics; name: string;
    measured: number; iconScaleX: number; iconScaleY: number;
  }[];

  constructor(attempt: CampaignAttempt, art: PolarArt, brand?: BrandArt, stageMounted = false, equipped: WardrobeLoadout = {}) {
    this.milestone = attempt.level % 10 === 0;
    this.root.label = 'campaign-hud';
    this.root.eventMode = 'none';
    const mascot = stageMounted ? undefined : this.mascot = new Container({ label: 'campaign-mascot' });
    if (!mascot) {
      // The visible Bough cat has its own motion. Keep the existing cue clock
      // and its interruption/reaction callbacks without a legacy portrait.
      this.gestures = new CampaignCatGestures();
    } else if (this.stage) {
      const worn = CAT_WARDROBE_ENABLED ? createWardrobeAttachments('campaign', equipped) : undefined;
      // The reference plate includes the resting pose. The animated crop registers
      // to that pose exactly, including its lit tail and the neighboring tree.
      this.portraitBackground = this.root.addChild(caughtLightsBackground(this.stage));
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
      this.title = brand?.logo('horizontal', 112, 72, 157, 67) ?? caption(PUBLIC_TITLE.replace(' ', '\n'), 112, 72, 26);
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
      this.title = brand?.logo('horizontal', 101, 57, 159, 78) ?? caption(PUBLIC_TITLE.replace(' ', '\n'), 101, 57, 28);
      mascot.addChild(cat);
      this.root.addChild(mascot, this.title);
    }
    this.level = caption(String(attempt.level), 100, 147, 23);
    this.level.label = 'campaign-level';
    this.moves = caption('', 281, 147, 23);
    this.moves.label = 'campaign-moves';
    this.movesLabel = caption('moves', 333, 147, 18);
    this.movesLabel.label = 'campaign-moves-label';
    this.levelLabel = Object.assign(caption('Level', 43, 147, 18, BOUGH_GOLD), { label: 'campaign-level-label' });
    this.collect = Object.assign(caption(attempt.goals[0].kind === 'points' ? 'Score' : 'Collect', 52, 181, 24),
      { label: 'campaign-collect-label', visible: attempt.goals.length === 1 });
    this.collect.style.fontStyle = 'italic';
    this.root.addChild(this.bar, this.meters, this.moveBadge, this.movesExhausted,
      this.levelLabel, this.movesLabel, this.level, this.moves, this.collect);
    this.moveBadge.roundRect(-21, -16, 42, 32, 7).fill(0xffffff);
    this.movesExhausted.roundRect(-23, -18, 46, 36, 8).fill(0x85283e).stroke({ color: BOUGH_GOLD, width: 1.4 });
    const starArt = attempt.goals.some(goal => goal.kind === 'stars') ? new CollectibleStarArt() : undefined;
    if (starArt) this.root.once('destroyed', () => starArt.destroy());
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
      icon.y = 181;
      this.root.addChild(icon, count, check);
      // Reserve the widest possible numeral in every numerator column, including grouped points.
      const digits = '0123456789'.split('');
      const widest = digits.reduce((a, b) => CanvasTextMetrics.measureText(a, count.style).width >=
        CanvasTextMetrics.measureText(b, count.style).width ? a : b);
      const denominator = kind === 'points' ? pointsFormat.format(target) : String(target);
      count.text = denominator.replace(/\d/g, widest) + '/' + denominator;
      return { count, check, icon, completePlate, name, measured: count.bounds.width,
        iconScaleX: icon.scale.x, iconScaleY: icon.scale.y };
    });
    this.layoutPortraitGoals();
    this.positionStatus(false);
    this.update(attempt);
  }

  private layoutPortraitGoals(): void {
    this.layoutGoalRow(18, 163, 354, 36, false);
  }

  private layoutGoalRow(x: number, y: number, width: number, height: number, landscape: boolean): void {
    const fields = this.goalViews;
    const single = fields.length === 1;
    const maxFont = landscape ? (single ? 33 : 25) : (single ? 26 : 20);
    const gap = 6;
    const iconFactor = landscape ? (single ? 1.65 : 1.3) : (single ? 1.3 : 1.05);
    for (const { icon, iconScaleX, iconScaleY } of fields) icon.scale.set(iconScaleX * iconFactor, iconScaleY * iconFactor);
    const captionWidth = single ? (landscape ? 123 : 93) : 0;
    const available = width - captionWidth - gap * (fields.length - 1);


    const fontFit = Math.min(1, (available - fields.reduce((sum, { icon }) => sum + icon.width + 20, 0)) /
      fields.reduce((sum, { measured }) => sum + measured * maxFont / GOAL_FONT, 0));
    const widths = fields.map(({ measured, icon }) => icon.width + 20 + measured * maxFont / GOAL_FONT * fontFit);
    const used = widths.reduce((sum, w) => sum + w, 0);
    const spare = single ? 0 : (available - used) / fields.length;
    let left = x + captionWidth;
    this.bar.clear();
    this.collect.position.set(x + (landscape ? 55 : 44), y + height / 2);
    this.collect.style.fontSize = landscape ? 30 : 23;
    fields.forEach(({ count, check, icon, completePlate, measured }, index) => {
      const slotWidth = widths[index] + spare;
      const textWidth = measured * maxFont / GOAL_FONT * fontFit;
      const contentWidth = icon.width + 8 + textWidth;
      const start = left + (slotWidth - contentWidth) / 2;
      count.style.fontSize = maxFont * fontFit;
      icon.position.set(start + icon.width / 2, y + height / 2);
      count.position.set(start + icon.width + 8 + textWidth / 2, y + height / 2);
      check.position.set(icon.x + icon.width / 2 - 2, y + 7);
      if (!single) campaignRailPanel(this.bar, left, y, slotWidth, height, 7);
      completePlate.clear().roundRect(left + 1, y + 1, slotWidth - 2, height - 2, 7)
        .fill({ color: COMPLETE_GREEN, alpha: .9 }).stroke({ color: 0x9ebd8a, width: 1 });
      left += slotWidth + gap;
    });
  }

  private positionStatus(landscape: boolean): void {
    const levelY = landscape ? 274 : 146;
    const movesY = landscape ? 366 : 146;
    this.levelLabel.style.fontSize = this.level.style.fontSize = landscape ? 25 : 21;
    this.levelLabel.position.set(20 + this.levelLabel.width / 2, levelY);
    this.level.position.set(20 + this.levelLabel.width + 7 + this.level.width / 2, levelY);
    this.moves.y = this.movesLabel.y = movesY;
    this.moves.style.fontSize = this.movesLabel.style.fontSize = landscape ? 23 : 21;
    this.positionMoves(landscape);
    this.meters.clear();
    if (landscape) this.meters.moveTo(20, 345).lineTo(452, 345).stroke({ color: BOUGH_GOLD, alpha: .55, width: 1 });
  }

  private positionMoves(landscape: boolean): void {
    if (landscape) {
      this.moves.x = 20 + this.moves.width / 2;
      this.movesLabel.x = this.moves.x + this.moves.width / 2 + 7 + this.movesLabel.width / 2;
    } else {
      this.movesLabel.x = 370 - this.movesLabel.width / 2;
      this.moves.x = this.movesLabel.x - this.movesLabel.width / 2 - 7 - this.moves.width / 2;
    }
    this.moveBadge.position.copyFrom(this.moves.position);
    this.movesExhausted.position.copyFrom(this.moves.position);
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
        this.layoutGoalRow(status.x, goalsY, status.width, 45, true);
      } else this.layoutPortraitGoals();
    }
    if (!mascot) return;
    if (landscape) {
      const { art } = LANDSCAPE_CAMPAIGN;
      this.title?.position.set(art.x, guided ? art.logoY : art.dismissedLogoY);
      const y = guided ? art.mascotY : art.dismissedMascotY;
      if (this.mascotPaint && this.mascotMask) {
        const scaleX = 204 / (LANDSCAPE_MASCOT_CROP.width * LIGHTS_SCALE.x);
        const scaleY = 140 / (LANDSCAPE_MASCOT_CROP.height * LIGHTS_SCALE.y);
        mascot.scale.set(scaleX, scaleY);
        mascot.position.set(art.x - 102 - this.mascotMask.x * scaleX, y - this.mascotMask.y * scaleY);
      } else {
        const bounds = mascot.getLocalBounds();
        const scale = Math.min(204 / bounds.width, 140 / bounds.height);
        mascot.scale.set(scale);
        mascot.position.set(art.x - (bounds.x + bounds.width / 2) * scale, y - bounds.y * scale);
      }
    } else {
      this.title?.position.set(this.stage ? 112 : 101, this.stage ? 72 : 57);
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

  update(attempt: CampaignAttempt, _projection?: BoardProjection): void {
    const remaining = attempt.movesRemaining;
    if (remaining !== this.remaining) {
      const tone = MOVE_TONES[Math.max(0, Math.min(3, remaining - 1))];
      this.moveBadge.tint = tone.tint;
      this.moveBadge.alpha = .45;
      this.moveBadge.visible = remaining <= 3;
      this.moves.style.fill = tone.ink;
      this.movesLabel.style.fill = tone.label;
      this.moves.text = String(remaining);
      this.movesLabel.text = remaining === 1 ? 'move' : 'moves';
      this.moves.scale.set(1);
      this.positionMoves(this.landscape);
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
      count.style.fill = complete ? COMPLETE_INK : BOUGH_INK;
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
