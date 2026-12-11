import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { CampaignAttempt } from '../domain';
import { PUBLIC_TITLE } from '../branding';
import { baubleGoalTexture } from './BaubleBanditArt';
import { BANDIT_FONT, banditVignette } from './BaubleBanditHud';
import { BANDIT_CREAM, BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import { caughtLightsBackground, caughtLightsGestureArt, caughtLightsStage, caughtLightsWinArt, LIGHTS_SCALE } from './BaubleCampaignEvergreen';
import { CampaignCatGestures, type CatActivity } from './CampaignCatGestures';
import { CAT_GESTURE_ART } from './catGestureFrames';
import { CaughtLightsWin } from './CaughtLightsWin';
import { caughtLightsBowTie } from './BaubleWardrobe';
import { CollectibleStarArt } from './CollectibleStarArt';
import { campaignUiPanel, campaignUiX } from './BaubleCampaignPerspective';
import type { BoardProjection } from './BaubleBoardPerspective';
import type { BrandArt } from './BrandArt';
import { PENGUIN_TEXTURES, type PolarArt } from './PolarArt';
import type { CampaignCatLayer } from './CampaignBoardLayer';

const pointsFormat = new Intl.NumberFormat('en');
const COMPLETE_GREEN = 0x286b38;
const CHECK_GAP = 5;
const GOAL_BAR = { x: 16, y: 157, width: 358, height: 43 } as const;
const PERSPECTIVE_LEVEL_WIDTH = 77;
const PERSPECTIVE_MOVES_WIDTH = 74;

function caption(value: string, x: number, y: number, fontSize: number, fill = BANDIT_INK): Text {
  const text = new Text({ text: value, style: { fontFamily: BANDIT_FONT, fontWeight: '600', fontSize, fill } });
  text.anchor.set(.5);
  text.position.set(x, y);
  return text;
}

function fitCaption(text: Text, font: number, available: number): number {
  text.style.fontSize = font;
  const width = text.bounds.width;
  if (width <= available) return width;
  text.style.fontSize = Math.max(13, font * available / width);
  return text.bounds.width;
}

export class BaubleCampaignHud {
  readonly root = new Container();
  private readonly meters = new Graphics({ label: 'campaign-meters' });
  private readonly bar = new Graphics({ label: 'campaign-goals-panel' });
  private readonly stage = caughtLightsStage();
  private readonly title?: Container;
  private readonly level: Text;
  private readonly moves: Text;
  private readonly collect?: Text;
  private projection?: BoardProjection;
  private readonly catFallback?: Sprite;
  private readonly cat3D?: Sprite;
  readonly gestures?: CampaignCatGestures;
  private win?: CaughtLightsWin;
  private readonly goalViews: {
    count: Text; check: Graphics; countX: number; pointsLabel?: Text; icon?: Container;
    iconX: number; iconWidth: number; iconScaleX: number; iconScaleY: number;
  }[];

  constructor(attempt: CampaignAttempt, art: PolarArt, brand?: BrandArt, private readonly mascot?: CampaignCatLayer, bowTieEquipped = false) {
    this.root.label = 'campaign-hud';
    this.root.eventMode = 'none';
    if (this.stage) {
      const bow = bowTieEquipped ? caughtLightsBowTie() : undefined;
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
          this.gestures = new CampaignCatGestures(art, bow, LIGHTS_SCALE);
          const sprite = this.gestures.sprite;
          sprite.position.set(CAT_GESTURE_ART.x * LIGHTS_SCALE.x, CAT_GESTURE_ART.y * LIGHTS_SCALE.y);
          sprite.scale.set(LIGHTS_SCALE.x * CAT_GESTURE_ART.width / CAT_GESTURE_ART.frameWidth,
            LIGHTS_SCALE.y * CAT_GESTURE_ART.height / CAT_GESTURE_ART.frameHeight);
          this.root.addChild(sprite);
        }
      }
      if (bow) this.root.addChild(bow);
    } else {
      const vignette = banditVignette(art);
      const cat = vignette.root;
      this.catFallback = vignette.cat;
      this.catFallback.label = 'campaign-cat-fallback';
      if (mascot) {
        this.cat3D = new Sprite({ texture: mascot.texture, label: 'campaign-cat-3d', eventMode: 'none', visible: false });
        this.cat3D.anchor.set(.5);
        this.cat3D.position.copyFrom(this.catFallback.position);
        this.cat3D.width = 203; this.cat3D.height = 165.4;
        cat.addChild(this.cat3D);
      }
      cat.scale.set(.74);
      cat.position.set(79, 3);
      this.title = brand?.logo('stacked', 101, 57, 159, 78) ?? caption(PUBLIC_TITLE.replace(' ', '\n'), 101, 57, 28);
      this.root.addChild(cat, this.title);
    }

    this.level = caption('Level ' + attempt.level, 57, 127.5, 17, BANDIT_CREAM);
    this.level.label = 'campaign-level';
    this.moves = caption('', 149.5, 127.5, 16);
    this.moves.label = 'campaign-moves';
    this.root.addChild(this.meters, this.level, this.moves, this.bar);
    if (!attempt.definitionRevision) this.collect = this.root.addChild(caption('Collect', 52, 179, 15));
    const starArt = attempt.goals.some(goal => goal.kind === 'stars') ? new CollectibleStarArt() : undefined;
    if (starArt) this.root.once('destroyed', () => starArt.destroy());
    this.goalViews = attempt.goals.map(({ color, kind }, index) => {
      const center = GOAL_BAR.x + (index + .5) * GOAL_BAR.width / attempt.goals.length;
      const itemX = attempt.definitionRevision ? center - 33 : 100 + 95 * index;
      const count = kind === 'points' ? caption('', center, 185, 16) : caption('', itemX + 38, 179, 19);
      const key = color ?? kind;
      count.label = 'campaign-goal:' + key;
      const check = new Graphics().moveTo(0, 0).lineTo(3.2, 3.2).lineTo(9.6, -4)
        .stroke({ color: COMPLETE_GREEN, width: 2.2, cap: 'round', join: 'round' });
      check.label = 'campaign-complete:' + key;
      let icon: Container | undefined, pointsLabel: Text | undefined;
      if (kind === 'points') {
        pointsLabel = this.root.addChild(caption('Points', center, 169, 12));
      } else {
        const texture = color && baubleGoalTexture(art, color);
        if (texture) {
          const sprite = new Sprite({ texture, anchor: .5, label: PENGUIN_TEXTURES[color], eventMode: 'none' });
          sprite.width = sprite.height = 33;
          this.root.once('destroyed', () => texture.destroy());
          icon = sprite;
        } else {
          icon = color ? art.sprite(PENGUIN_TEXTURES[color], 33) : starArt!.create(13);
        }
        icon.position.set(itemX, 178);
        this.root.addChild(icon);
      }
      this.root.addChild(count, check);
      return { count, check, countX: count.x, pointsLabel, icon, iconX: itemX, iconWidth: icon?.width ?? 0,
        iconScaleX: icon?.scale.x ?? 1, iconScaleY: icon?.scale.y ?? 1 };
    });
    this.drawPanels();
    this.update(attempt);
  }

  updateMascot(deltaMS: number, reduced: boolean, boardHealthy: boolean, activity: CatActivity = 'quiet', winAge?: number): void {
    this.gestures?.update(deltaMS, reduced, boardHealthy ? activity : 'interrupted', boardHealthy ? winAge : undefined);
    const acting = this.gestures?.sprite.visible ?? false;
    const visible = boardHealthy && (this.mascot?.update(deltaMS, reduced || acting) ?? false);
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
      // Keep the equipped bow tie and the live HUD above the changed expression.
      const foreground = this.root.getChildByLabel('campaign-cat-bow-tie') ?? this.meters;
      this.root.addChildAt(this.win.root, this.root.getChildIndex(foreground));
    }
    if (this.cat3D) this.cat3D.visible = false;
    this.win.update(age, reduced, this.gestures?.sprite.visible);
  }

  get checklistSlots() { return this.goalViews; }

  private drawPanels(): void {
    const projection = this.projection;
    if (this.stage) {
      this.level.position.set(153 * LIGHTS_SCALE.x, 311 * LIGHTS_SCALE.y);
      this.moves.position.set(329 * LIGHTS_SCALE.x, 311 * LIGHTS_SCALE.y);
      if (this.collect) this.collect.position.set(40 + this.collect.width / 2, 187);
      for (const { count, pointsLabel, icon } of this.goalViews) {
        count.y = pointsLabel ? 192 : 187;
        if (pointsLabel) pointsLabel.y = 175.5;
        if (icon) icon.y = 186.5;
      }
      return;
    }
    const levelY = this.level.y;
    const levelX = campaignUiX(projection, 16, levelY);
    // Keep room for Level 100 and double-digit moves on the narrow, far side of the tray.
    const scale = (campaignUiX(projection, 16 + 82, levelY) - levelX) / 82;
    const levelScreenWidth = projection ? PERSPECTIVE_LEVEL_WIDTH : 82, movesScreenWidth = projection ? PERSPECTIVE_MOVES_WIDTH : 87;
    const levelWidth = levelScreenWidth / scale, movesWidth = movesScreenWidth / scale;
    const meterX = 16 + levelWidth + (projection ? 7 : 8) / scale;
    campaignUiPanel(this.meters.clear(), { x: 16, y: 110, width: levelWidth, height: 35 }, 17.5, projection).fill(BANDIT_TEAL);
    campaignUiPanel(this.meters, { x: meterX, y: 110, width: movesWidth, height: 35 }, 17.5, projection)
      .fill(0xfff9ef).stroke({ color: 0xe2d1bd, width: 1.2 });
    if (this.title) this.title.x = projection ? levelX + 79.5 : 101;
    this.level.x = levelX + levelScreenWidth / 2;
    this.moves.x = campaignUiX(projection, meterX, levelY) + movesScreenWidth / 2;
    campaignUiPanel(this.bar.clear(), GOAL_BAR, 16, projection).fill(0xfff9ef).stroke({ color: 0xe2d1bd, width: 1.2 });
    if (this.collect) {
      this.collect.x = projection ? campaignUiX(projection, GOAL_BAR.x, this.collect.y) + 10 + this.collect.width / 2 : 52;
    }
  }

  update(attempt: CampaignAttempt, projection?: BoardProjection): void {
    if (this.projection !== projection) {
      this.projection = projection;
      this.drawPanels();
    }
    this.moves.text = attempt.movesRemaining === 1 ? '1 move' : attempt.movesRemaining + ' moves';
    fitCaption(this.level, this.stage ? 15.5 : 17, this.stage ? 64 : projection ? PERSPECTIVE_LEVEL_WIDTH - 10 : Infinity);
    fitCaption(this.moves, this.stage ? 15 : 16, this.stage ? 63 : projection ? PERSPECTIVE_MOVES_WIDTH - 10 : Infinity);
    attempt.goals.forEach(({ collected, target, kind }, index) => {
      const { count, check, countX, icon, iconX, iconWidth, iconScaleX, iconScaleY, pointsLabel } = this.goalViews[index];
      const numerator = Math.min(collected, target);
      const complete = collected >= target;
      count.text = kind === 'points' ? pointsFormat.format(numerator) + '/' + pointsFormat.format(target) : numerator + '/' + target;
      count.style.fill = complete ? COMPLETE_GREEN : BANDIT_INK;
      check.visible = complete;
      if (this.stage || projection) {
        const barLeft = this.stage ? 37 : campaignUiX(projection, GOAL_BAR.x, count.y);
        const start = this.collect ? this.collect.x + this.collect.width / 2 + 8 : barLeft;
        const end = this.stage ? 351 : campaignUiX(projection, GOAL_BAR.x + GOAL_BAR.width, count.y);
        const slot = (end - start) / attempt.goals.length;
        const left = start + index * slot;
        const center = left + slot / 2;
        const iconScale = this.collect && attempt.goals.length === 3 ? .65 : .84;
        const iconSize = iconWidth * iconScale;
        const iconSpace = icon ? iconSize + CHECK_GAP : 0;
        const checkSpace = complete ? check.width + CHECK_GAP : 0;
        const available = slot - 8 - iconSpace - checkSpace;
        const font = kind === 'points' ? 16 : 19;
        const countWidth = fitCaption(count, font, available);
        const startItem = this.collect && attempt.goals.length === 1 ? left : center - (iconSpace + countWidth + checkSpace) / 2;
        count.x = startItem + iconSpace + countWidth / 2;
        if (icon) {
          icon.scale.set(iconScaleX * iconScale, iconScaleY * iconScale);
          icon.x = startItem + iconSize / 2;
        }
        if (pointsLabel) pointsLabel.x = center;
      } else {
        count.style.fontSize = kind === 'points' ? 16 : 19;
        count.x = complete && kind === 'points' ? countX - (CHECK_GAP + check.width) / 2 : countX;
        if (icon) { icon.x = iconX; icon.scale.set(iconScaleX, iconScaleY); }
        if (pointsLabel) pointsLabel.x = countX;
      }
      if (complete) check.position.set(count.x + count.bounds.width / 2 + CHECK_GAP, count.y);
    });
  }
}
