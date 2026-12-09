import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { WARDROBE_UNLOCK_LEVEL } from '../application/CampaignProgress';
import { campaignClearReward, FIRST_CLEAR_BASE_COINS } from '../application/CampaignReward';
import type { CampaignAttempt } from '../domain';
import { LAST_CAMPAIGN_LEVEL } from '../domain/campaignLevels';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK } from './BaubleBanditLayout';
import { LOGICAL_SCREEN, type LayoutRect } from './layout';

const CENTER = LOGICAL_SCREEN.width / 2;
const GOLD_INK = 0x784811;
const COUNT_MS = 460;
const CELEBRATION_MS = 660;
const numberFormat = new Intl.NumberFormat();

type ResultButton = (label: string, action: () => void, bounds: LayoutRect, parent: Container, secondary: boolean) => void;

function coin(radius: number): Graphics {
  return new Graphics().circle(0, 1, radius).fill(0xc38331)
    .circle(0, -1, radius - 1).fill(0xffdb7d).stroke({ color: 0xbb7a2c, width: 1.5 })
    .circle(0, -1, radius * .62).stroke({ color: 0xd89538, width: 1 });
}

export class BaubleCampaignResult {
  readonly root = new Container({ label: 'campaign-result' });
  private readonly actions = new Container({ label: 'campaign-result-actions' });
  private readonly details = new Container();
  private readonly amount?: Text;
  private readonly particles: Graphics[] = [];
  private readonly coins: number;
  private elapsed = CELEBRATION_MS;

  constructor(attempt: CampaignAttempt, reward: CampaignBoardControls['clearReward'], reduced: boolean, private readonly resolution: number) {
    const { level, score, movesRemaining } = attempt;
    this.coins = reward?.coins ?? 0;
    this.root.eventMode = 'static';
    this.root.hitArea = new Rectangle(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height);
    const card = new Graphics().rect(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height).fill({ color: 0x1e302d, alpha: .58 })
      .roundRect(21, 107, 348, 485, 29).fill({ color: 0x202c27, alpha: .38 })
      .roundRect(21, 100, 348, 485, 29).fill(0xfff9ef).stroke({ color: 0xe2d1bd, width: 1.5 });
    card.eventMode = 'none';
    this.root.addChild(card);
    this.text(`LEVEL ${level}`, CENTER, 135, 14, 700);
    this.text('Level Complete', CENTER, 174, 36, 700);
    this.root.addChild(new Graphics().roundRect(46, 211, 298, 121, 21)
      .fill(reward ? 0xffedc4 : 0xf6eee0).stroke({ color: reward ? 0xf1d18f : 0xe9dbc8, width: 1 }));

    if (reward) {
      const medallion = coin(17);
      medallion.position.set(CENTER, 238);
      const shine = new Graphics().poly([0, -7, 2, -2, 6, 0, 2, 2, 0, 7, -2, 2, -6, 0, -2, -2]).fill(0x9b5b13);
      shine.y = -1;
      medallion.addChild(shine);
      this.root.addChild(medallion);
      this.amount = this.text('', CENTER, 280, 43, 700, GOLD_INK);
      this.text('coins', CENTER, 313, 16, 600, GOLD_INK);
      if (reward.fresh && !reduced) {
        this.elapsed = 0;
        for (let i = 0; i < 8; i++) {
          const particle = coin(i % 2 === 0 ? 6 : 4);
          this.particles.push(particle);
          this.root.addChild(particle);
        }
      }
    } else {
      this.text('First-clear reward', CENTER, 256, 21, 700);
      this.text('already collected', CENTER, 286, 19, 500);
    }

    this.root.addChild(this.details);
    this.details.addChild(new Graphics().moveTo(CENTER, 351).lineTo(CENTER, reward ? 427 : 414)
      .stroke({ color: 0xe2d1bd, width: 1 }));
    this.text('Final score', 118, 359, 16, 600, BANDIT_INK, this.details);
    this.text('Moves left', 272, 359, 16, 600, BANDIT_INK, this.details);
    const scoreText = numberFormat.format(score);
    this.text(scoreText, 118, 390, scoreText.length > 10 ? 16 : 27, 700, BANDIT_INK, this.details);
    this.text(numberFormat.format(movesRemaining), 272, 390, 27, 700, BANDIT_INK, this.details);
    if (reward) {
      const { scoreCoins, moveCoins } = campaignClearReward(score, movesRemaining);
      const bonus = (coins: number) => `+${numberFormat.format(coins)} ${coins === 1 ? 'coin' : 'coins'}`;
      this.text(bonus(scoreCoins), 118, 419, 15, 600, GOLD_INK, this.details);
      this.text(bonus(moveCoins), 272, 419, 15, 600, GOLD_INK, this.details);
      this.text(`Includes ${FIRST_CLEAR_BASE_COINS} base coins`, CENTER, 449, 14, 500, GOLD_INK, this.details);
    }
    this.root.addChild(this.actions);
    this.update(0, reduced);
  }

  setActions(controls: CampaignBoardControls, view: CampaignBoardView, button: ResultButton): void {
    for (const child of this.actions.removeChildren()) child.destroy({ children: true });
    const primary = { x: 46, y: 475, width: 298, height: 50 };
    const message = controls.busy ? 'Saving campaign…' : controls.error;
    if (message !== undefined) {
      const status = this.text(message, CENTER, 546, 15, 500, BANDIT_INK, this.actions);
      status.style.wordWrap = true;
      status.style.wordWrapWidth = 283;
      if (!controls.busy) button('Retry save', view.retrySave, primary, this.actions, false);
      return;
    }
    const { level } = view.playback.state;
    const next = level === LAST_CAMPAIGN_LEVEL ? 'Campaign Results' : level === WARDROBE_UNLOCK_LEVEL ? 'Continue to Level 6' : 'Next Level';
    button(next, view.advance, primary, this.actions, false);
    button(controls.unlocked ? 'Cat Wardrobe' : 'Retry', controls.unlocked ? view.wardrobe : view.retryAttempt,
      { x: 46, y: 533, width: 298, height: 42 }, this.actions, true);
  }

  update(milliseconds: number, reduced: boolean): void {
    if (!this.amount || (milliseconds > 0 && this.elapsed === CELEBRATION_MS)) return;
    const elapsed = this.elapsed = reduced ? CELEBRATION_MS : Math.min(this.elapsed + milliseconds, CELEBRATION_MS);
    const count = Math.min(1, Math.max(0, (elapsed - 50) / COUNT_MS));
    const amount = FIRST_CLEAR_BASE_COINS + Math.floor((this.coins - FIRST_CLEAR_BASE_COINS) * (1 - (1 - count) ** 2));
    this.amount.text = `+${numberFormat.format(amount)}`;
    const reveal = Math.min(1, Math.max(0, (elapsed - 70) / 170));
    this.details.alpha = .6 + .4 * reveal;
    this.details.y = 5 * (1 - reveal);
    const drift = elapsed / CELEBRATION_MS;
    this.particles.forEach((particle, i) => {
      const direction = i % 2 ? 1 : -1;
      const lane = Math.floor(i / 2);
      particle.position.set(CENTER + direction * (20 + drift * (30 + lane * 16)), 238 + drift * (lane * 24 - 39));
      particle.scale.set(.85 + drift * .2);
      particle.alpha = Math.min(1, drift * 12) * (1 - drift) * .85;
      particle.visible = drift < 1;
    });
  }

  private text(value: string, x: number, y: number, fontSize: number, fontWeight: 500 | 600 | 700,
    fill = BANDIT_INK, parent = this.root): Text {
    const text = new Text({ text: value, resolution: this.resolution,
      style: { fontFamily: BANDIT_FONT, fontSize, fontWeight: `${fontWeight}`, fill, align: 'center' } });
    text.eventMode = 'none';
    text.anchor.set(.5);
    text.position.set(x, y);
    parent.addChild(text);
    return text;
  }
}
