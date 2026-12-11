import { Container, FillGradient, Graphics, Rectangle, Text } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { WARDROBE_UNLOCK_LEVEL } from '../application/CampaignProgress';
import { campaignClearReward, FIRST_CLEAR_BASE_COINS } from '../application/CampaignReward';
import type { CampaignAttempt } from '../domain';
import { LAST_CAMPAIGN_LEVEL } from '../domain/campaignLevels';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK } from './BaubleBanditLayout';
import { CampaignWinRibbon } from './CampaignWinRibbon';
import { LOGICAL_SCREEN, type LayoutRect } from './layout';

const CENTER = LOGICAL_SCREEN.width / 2;
const GOLD_INK = 0x75420e;
const HERO_COIN_Y = 278;
const CARD = { x: 44, y: 151, width: 302, height: 427 };
const PRIMARY_ACTION = { x: 62, y: 473, width: 266, height: 42 };
const SECONDARY_ACTION = { x: 62, y: 524, width: 266, height: 37 };
const COUNT_MS = 460;
const CELEBRATION_MS = 660;
const RIBBON_DOCK_MS = 340;
const REDUCED_DISSOLVE_MS = 140;
const numberFormat = new Intl.NumberFormat();
const cardPaper = new FillGradient({
  start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: 'local',
  colorStops: [{ offset: 0, color: 0xfbf0de }, { offset: .48, color: 0xfff8ec }, { offset: 1, color: 0xfcf1df }],
});
const goldRim = new FillGradient({
  start: { x: .28, y: 0 }, end: { x: .72, y: 1 }, textureSpace: 'local',
  colorStops: [
    { offset: 0, color: 0xfff09d }, { offset: .36, color: 0xffcb45 },
    { offset: .68, color: 0xffdb63 }, { offset: 1, color: 0xe9a31d },
  ],
});
const goldFace = new FillGradient({
  start: { x: .2, y: 0 }, end: { x: .8, y: 1 }, textureSpace: 'local',
  colorStops: [{ offset: 0, color: 0xffe26e }, { offset: .65, color: 0xffc442 }, { offset: 1, color: 0xffe16f }],
});

type ResultButton = (label: string, action: () => void, bounds: LayoutRect, parent: Container, secondary: boolean) => void;

function flyingCoin(radius: number): Graphics {
  return new Graphics().circle(0, 1, radius).fill(0xc38331)
    .circle(0, -1, radius - 1).fill(0xffdb7d).stroke({ color: 0xbb7a2c, width: 1.5 })
    .circle(0, -1, radius * .62).stroke({ color: 0xd89538, width: 1 });
}

function heroCoin(): Graphics {
  const medal = new Graphics({ label: 'campaign-result-coin' })
    .ellipse(1, 21, 28, 12).fill({ color: 0x9e661d, alpha: .09 })
    .ellipse(1, 24, 24, 10).fill({ color: 0x9e661d, alpha: .13 })
    .circle(0, 3, 31).fill(0xc78218).stroke({ color: 0xcd8c21, width: .9 })
    .circle(0, 0, 30).fill(goldRim).stroke({ color: 0xf4b840, width: 1 })
    .circle(0, 0, 28).stroke({ color: 0xffeea6, width: 1.15 })
    .circle(0, 0, 22.5).fill(0xd38b16)
    .circle(0, .6, 20.7).fill(goldFace).stroke({ color: 0xffe88f, width: 1.1 })
    .moveTo(-22, -15).arc(0, 0, 27, -2.57, -1.17).stroke({ color: 0xfff5ba, width: 1.05, cap: 'round' })
    .moveTo(0, -12).quadraticCurveTo(2.4, -12, 3.8, -6.5)
    .quadraticCurveTo(5, -4, 10.1, -2.5).quadraticCurveTo(14, 0, 10.1, 2.5)
    .quadraticCurveTo(5, 4, 3.8, 6.5).quadraticCurveTo(2.4, 12, 0, 12)
    .quadraticCurveTo(-2.4, 12, -3.8, 6.5).quadraticCurveTo(-5, 4, -10.1, 2.5)
    .quadraticCurveTo(-14, 0, -10.1, -2.5).quadraticCurveTo(-5, -4, -3.8, -6.5)
    .quadraticCurveTo(-2.4, -12, 0, -12).closePath()
    .fill(0xc88716).stroke({ color: 0xffe48a, width: 1.15 });
  medal.position.set(CENTER, HERO_COIN_Y);
  medal.scale.set(.84);
  medal.eventMode = 'none';
  return medal;
}

function coinGlints(): Graphics {
  const glints = new Graphics({ label: 'campaign-result-glints' });
  for (const [x, y, radius] of [[-48, -19, 3], [-61, 0, 3.7], [-71, 20, 2.5], [50, -18, 2.7], [63, -2, 2.8], [72, 17, 2.4]]) {
    glints.circle(x, y, radius + 1.8).fill({ color: 0xffcc48, alpha: .21 })
      .circle(x, y, radius).fill(0xffed9b).stroke({ color: 0xf6c84c, width: .65 })
      .circle(x - .4, y - .5, radius * .48).fill(0xfff6cf);
  }
  glints.position.set(CENTER, HERO_COIN_Y);
  glints.scale.set(.84);
  glints.eventMode = 'none';
  return glints;
}

export class BaubleCampaignResult {
  readonly root = new Container({ label: 'campaign-result' });
  private readonly paper = new Container();
  private readonly veil = new Graphics().rect(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height)
    .fill({ color: 0x0d3935, alpha: .72 });
  private readonly actions = new Container({ label: 'campaign-result-actions' });
  private readonly details = new Container({ label: 'campaign-result-stats' });
  private readonly amount?: Text;
  private readonly particles: Graphics[] = [];
  private readonly glint?: Graphics;
  private readonly coins: number;
  private readonly milestone: boolean;
  private elapsed = CELEBRATION_MS;
  private movingRibbon?: CampaignWinRibbon;
  private handoffAge = 0;

  constructor(attempt: CampaignAttempt, reward: CampaignBoardControls['clearReward'], reduced: boolean, private readonly resolution: number) {
    const { level, score, movesRemaining } = attempt;
    this.coins = reward?.coins ?? 0;
    this.milestone = level % 10 === 0;
    this.root.eventMode = 'static';
    this.root.hitArea = new Rectangle(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height);
    const { x, y, width, height } = CARD;
    const card = new Graphics({ label: 'campaign-result-card' })
      .roundRect(x - 2, y + 6, width + 4, height, 31).fill({ color: 0x152b27, alpha: .15 })
      .roundRect(x, y + 4, width, height, 30).fill({ color: 0x22302a, alpha: .27 })
      .roundRect(x, y, width, height, 30).fill(0xffe6ad).stroke({ color: 0xd4a15b, width: 1 })
      .roundRect(x + 2.5, y + 2.5, width - 5, height - 5, 27.5).fill(cardPaper)
      .stroke({ color: 0xfffbef, width: 1.6 });
    this.veil.eventMode = 'none';
    card.eventMode = 'none';
    this.root.addChild(this.veil, this.paper);
    this.paper.addChild(card);
    this.text(`LEVEL ${level}`, CENTER, 180, 15, 700);

    if (reward) {
      this.paper.addChild(coinGlints(), heroCoin());
      const amountSize = numberFormat.format(reward.coins).length > 8 ? 35 : 47;
      this.amount = this.text('', CENTER, 324, amountSize, 700, GOLD_INK);
      this.amount.label = 'campaign-result-award';
      this.text('coins', CENTER, 351, 22, 700, GOLD_INK);
      if (reward.fresh && !reduced) {
        this.elapsed = 0;
        this.glint = new Graphics({ label: 'campaign-result-rim-glint', eventMode: 'none' })
          .circle(0, 0, 5).fill({ color: 0xffe491, alpha: .58 })
          .poly([0,-12, 2.4,-2, 9.5,0, 2.4,1.8, 0,12, -1.9,2, -9.5,0, -2.4,-1.8]).fill(0xfffdef);
        this.glint.position.set(CENTER + 12, HERO_COIN_Y - 25);
        for (let i = 0; i < 8; i++) {
          const particle = flyingCoin(i % 2 === 0 ? 6 : 4);
          this.particles.push(particle);
          this.paper.addChild(particle);
        }
        this.paper.addChild(this.glint);
      }
    } else {
      this.text('First-clear reward', CENTER, 284, 23, 700);
      this.text('already collected', CENTER, 315, 20, 500);
    }

    this.paper.addChild(this.details);
    this.details.addChild(new Graphics().moveTo(68, 370).lineTo(322, 370)
      .moveTo(CENTER, 382).lineTo(CENTER, reward ? 440 : 425)
      .stroke({ color: 0xe6cda8, width: 1, cap: 'round' }));
    this.text('Final score', 128, 387, 16, 600, BANDIT_INK, this.details);
    this.text('Moves left', 262, 387, 16, 600, BANDIT_INK, this.details);
    const scoreText = numberFormat.format(score);
    this.text(scoreText, 128, 411, scoreText.length > 8 ? 16 : 29, 700, BANDIT_INK, this.details);
    this.text(numberFormat.format(movesRemaining), 262, 411, 29, 700, BANDIT_INK, this.details);
    if (reward) {
      const { scoreCoins, moveCoins } = campaignClearReward(score, movesRemaining);
      const bonus = (coins: number) => `+${numberFormat.format(coins)} ${coins === 1 ? 'coin' : 'coins'}`;
      this.text(bonus(scoreCoins), 128, 433, 15, 600, GOLD_INK, this.details);
      this.text(bonus(moveCoins), 262, 433, 15, 600, GOLD_INK, this.details);
      this.text(`Includes ${FIRST_CLEAR_BASE_COINS} base coins`, CENTER, 454, 14, 600, GOLD_INK, this.details);
    }
    this.paper.addChild(this.actions);
    this.update(0, reduced);
  }

  mount(parent: Container, reduced: boolean, ribbon?: CampaignWinRibbon): void {
    parent.addChild(this.root);
    if (!ribbon) {
      this.root.addChild(new CampaignWinRibbon(this.milestone, this.resolution)).showHeader();
      return;
    }
    // The result container has not rendered yet. Compute both poses from current local transforms.
    const pose = ribbon.getGlobalTransform();
    this.root.addChild(ribbon);
    ribbon.setFromMatrix(pose.prepend(this.root.getGlobalTransform().invert()));
    ribbon.startHandoff();
    this.movingRibbon = ribbon;
    this.updateHandoff(0, reduced);
  }

  setActions(controls: CampaignBoardControls, view: CampaignBoardView, button: ResultButton): void {
    for (const child of this.actions.removeChildren()) child.destroy({ children: true });
    const message = controls.busy ? 'Saving campaign…' : controls.error;
    if (message !== undefined) {
      const status = this.text(message, CENTER, 543, 15, 500, BANDIT_INK, this.actions);
      status.style.wordWrap = true;
      status.style.wordWrapWidth = PRIMARY_ACTION.width;
      if (!controls.busy) button('Retry save', view.retrySave, PRIMARY_ACTION, this.actions, false);
      return;
    }
    const { level } = view.playback.state;
    const next = level === LAST_CAMPAIGN_LEVEL ? 'Campaign Results' : level === WARDROBE_UNLOCK_LEVEL ? 'Continue to Level 6' : 'Next Level';
    button(next, view.advance, PRIMARY_ACTION, this.actions, false);
    button(controls.unlocked ? 'Cat Wardrobe' : 'Retry', controls.unlocked ? view.wardrobe : view.retryAttempt,
      SECONDARY_ACTION, this.actions, true);
  }

  update(milliseconds: number, reduced: boolean): void {
    this.updateHandoff(milliseconds, reduced);
    if (!this.amount || (milliseconds > 0 && this.elapsed === CELEBRATION_MS)) return;
    const elapsed = this.elapsed = reduced ? CELEBRATION_MS : Math.min(this.elapsed + milliseconds, CELEBRATION_MS);
    const count = Math.min(1, Math.max(0, (elapsed - 50) / COUNT_MS));
    const amount = FIRST_CLEAR_BASE_COINS + Math.floor((this.coins - FIRST_CLEAR_BASE_COINS) * (1 - (1 - count) ** 2));
    this.amount.text = `+${numberFormat.format(amount)}`;
    const reveal = Math.min(1, Math.max(0, (elapsed - 70) / 170));
    this.details.alpha = .6 + .4 * reveal;
    this.details.y = 5 * (1 - reveal);
    if (this.glint) {
      const phase = Math.max(0, Math.min(1, (elapsed - 90) / 290));
      this.glint.visible = phase > 0 && phase < 1;
      this.glint.alpha = Math.sin(Math.PI * phase);
      this.glint.scale.set(.4 + .95 * this.glint.alpha);
    }
    const drift = elapsed / CELEBRATION_MS;
    this.particles.forEach((particle, i) => {
      const direction = i % 2 ? 1 : -1;
      const lane = Math.floor(i / 2);
      particle.position.set(CENTER + direction * (20 + drift * (30 + lane * 16)), HERO_COIN_Y + drift * (lane * 24 - 39));
      particle.scale.set(.85 + drift * .2);
      particle.alpha = Math.min(1, drift * 12) * (1 - drift) * .85;
      particle.visible = drift < 1;
    });
  }

  private updateHandoff(milliseconds: number, reduced: boolean): void {
    const ribbon = this.movingRibbon;
    if (!ribbon) return;
    this.handoffAge += milliseconds;
    const duration = reduced ? REDUCED_DISSOLVE_MS : RIBBON_DOCK_MS;
    const t = Math.min(1, this.handoffAge / duration);
    this.veil.alpha = Math.min(1, t * 1.85);
    this.paper.alpha = Math.min(1, t * 1.25);
    if (!reduced) ribbon.dock(t);
    if (t === 1) {
      ribbon.showHeader();
      this.movingRibbon = undefined;
    }
  }

  private text(value: string, x: number, y: number, fontSize: number, fontWeight: 500 | 600 | 700,
    fill = BANDIT_INK, parent = this.paper): Text {
    const text = new Text({ text: value, resolution: this.resolution,
      style: { fontFamily: BANDIT_FONT, fontSize, fontWeight: `${fontWeight}`, fill, align: 'center' } });
    text.eventMode = 'none';
    text.anchor.set(.5);
    text.position.set(x, y);
    parent.addChild(text);
    return text;
  }
}
