import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { Container, FillGradient, Graphics, Rectangle, Text, type Texture } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { WARDROBE_UNLOCK_LEVEL } from '../application/CampaignProgress';
import { campaignClearReward, FIRST_CLEAR_BASE_COINS } from '../application/CampaignReward';
import type { CampaignAttempt } from '../domain';
import { LAST_CAMPAIGN_LEVEL } from '../domain/campaignLevels';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK } from './BaubleBanditLayout';
import { BaubleCampaignResultCat, resultCatTake } from './BaubleCampaignResultCat';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { CAT_WARDROBE_ENABLED } from '../application/campaignFeatures';
import { CampaignWinRibbon } from './CampaignWinRibbon';
import { LOGICAL_SCREEN, type LayoutRect } from './layout';

const CENTER = LOGICAL_SCREEN.width / 2;
const GOLD_INK = 0x80501e;
const CHAMPAGNE = 0xd9ab61;
const REWARD_X = 275;
const HERO_COIN_Y = 287;
const CARD = { x: -25, y: 142, width: 440, height: 406 };
const REPEAT_CARD = { x: -25, y: 175, width: 440, height: 334 };
const LOSS_CARD = { x: 28, y: 174, width: 334, height: 350 };
const COUNT_MS = 460;
const CELEBRATION_MS = 660;
const RIBBON_DOCK_MS = 340;
const REDUCED_DISSOLVE_MS = 140;
const cardPaper = new FillGradient({
  start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: 'local',
  colorStops: [{ offset: 0, color: 0xfffcf4 }, { offset: .48, color: 0xfff8ea }, { offset: 1, color: 0xf6e6cd }],
});

type ResultButton = (label: string, action: () => void, bounds: LayoutRect, parent: Container, secondary: boolean) => Container;

function heroCoin(): Graphics {
  const medal = walletCoin();
  medal.label = 'campaign-result-coin';
  medal.position.set(REWARD_X, HERO_COIN_Y);
  medal.scale.set(3.75);
  return medal;
}

function coinGlints(): Graphics {
  const glints = new Graphics({ label: 'campaign-result-glints' });
  glints.ellipse(0, 0, 72, 65).fill({ color: 0xe9b45c, alpha: .06 })
    .ellipse(0, 0, 54, 49).fill({ color: 0xf9d687, alpha: .10 });
  for (const [x, y, radius] of [[-60, -26, 4], [54, -44, 5], [72, 4, 6]]) {
    glints.circle(x, y, radius + 4).fill({ color: 0xffd173, alpha: .18 })
      .poly([x, y-radius, x+radius*.28,y-radius*.28, x+radius,y, x+radius*.28,y+radius*.28,
        x,y+radius, x-radius*.28,y+radius*.28, x-radius,y, x-radius*.28,y-radius*.28])
      .fill(0xc59338);
  }
  glints.position.set(REWARD_X, HERO_COIN_Y);
  glints.scale.set(.84);
  glints.eventMode = 'none';
  return glints;
}

const MAX_COIN_SPARKS = 36;
const SHED_INTERVAL_MS = 94;
type CoinSpark = { glyph: Graphics; age: number; life: number; x: number; y: number; vx: number; vy: number; size: number; spin: number };

/** Use the wallet mark at every scale. The effect owns no payout or destination state. */
export class RewardCoinSparks extends Container {
  private readonly pool: CoinSpark[] = [];

  constructor() { super({ label: 'reward-coin-sparks', eventMode: 'none' }); }

  shed(x: number, y: number, dx: number, dy: number, before: number, age: number, phase = 0): void {
    if (age < 70 || Math.floor((before + phase) / SHED_INTERVAL_MS) === Math.floor((age + phase) / SHED_INTERVAL_MS)) return;
    const back = Math.atan2(-dy, -dx);
    this.spawnCoin(x, y, back - .28, 67, .77, 220);
    this.spawnCoin(x, y, back + .46, 83, .45, 180);
  }

  contact(x: number, y: number, dx: number, dy: number): void {
    const direction = Math.atan2(dy, dx);
    for (const lane of [0, -1, 1, -2, 2]) {
      const spread = Math.abs(lane);
      this.spawnCoin(x, y, direction + lane * .56, 125 - 16 * spread, .78 - .19 * spread, 240 - 24 * spread);
    }
  }

  advance(ms: number, reduced = false): void {
    for (const spark of this.pool) {
      if (!spark.glyph.visible) continue;
      spark.age += ms;
      const t = spark.age / spark.life;
      if (reduced || t >= 1) { spark.glyph.visible = false; continue; }
      const seconds = spark.age / 1000;
      const travel = seconds * (1 - .33 * t);
      spark.glyph.position.set(spark.x + spark.vx * travel, spark.y + spark.vy * travel + 65 * seconds ** 2);
      spark.glyph.rotation = spark.spin * t;
      spark.glyph.scale.set(spark.size * (1 - .48 * t));
      spark.glyph.alpha = 1 - t ** 1.65;
    }
  }

  clear(): void { for (const spark of this.pool) spark.glyph.visible = false; }

  private spawnCoin(x: number, y: number, direction: number, speed: number, size: number, life: number): void {
    let spark = this.pool.find(entry => !entry.glyph.visible);
    if (!spark) {
      if (this.pool.length >= MAX_COIN_SPARKS) return;
      const glyph = this.addChild(walletCoin());
      glyph.label = 'reward-coin-spark';
      spark = { glyph, age: 0, life: 0, x: 0, y: 0, vx: 0, vy: 0, size: 0, spin: 0 };
      this.pool.push(spark);
    }
    Object.assign(spark, { age: 0, life, x, y, vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed,
      size, spin: Math.sin(direction) * 1.3 });
    spark.glyph.position.set(x, y);
    spark.glyph.rotation = 0;
    spark.glyph.scale.set(size);
    spark.glyph.alpha = 1;
    spark.glyph.visible = true;
  }
}

export class BaubleCampaignResult {
  readonly root = new Container({ label: 'campaign-result' });
  private readonly paper = new Container();
  private readonly veil = new Graphics().rect(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height)
    .fill({ color: 0x153d39, alpha: .68 });
  private readonly card = new Graphics({ label: 'campaign-result-card', eventMode: 'none' });
  private readonly actions = new Container({ label: 'campaign-result-actions' });
  private readonly details = new Container({ label: 'campaign-result-stats' });
  private readonly amount?: Text;
  private readonly particles: Graphics[] = [];
  private readonly sparks?: RewardCoinSparks;
  private readonly cat: BaubleCampaignResultCat;
  private readonly loss: boolean;
  private readonly repeat: boolean;
  private landscape = false;
  private storageStatus = false;
  private readonly glint?: Graphics;
  private readonly coins: number;
  private readonly milestone: boolean;
  private elapsed = CELEBRATION_MS;
  private movingRibbon?: CampaignWinRibbon;
  private handoffAge = 0;

  constructor(attempt: CampaignAttempt, reward: CampaignBoardControls['clearReward'], reduced: boolean,
    private readonly resolution: number, portrait?: Promise<Texture | undefined>, equipped?: WardrobeLoadout,
    private onAward?: () => void) {
    const { level, score, movesRemaining, outcome } = attempt;
    this.loss = outcome.status === 'retry';
    this.repeat = !this.loss && !reward;
    this.coins = reward?.coins ?? 0;
    if (!reward?.fresh) this.onAward = undefined;
    this.milestone = level % 10 === 0;
    this.root.eventMode = 'static';
    this.root.hitArea = new Rectangle(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height);
    this.veil.eventMode = 'none';
    this.root.addChild(this.veil, this.paper);
    this.paper.addChild(this.card);
    this.drawCard();
    // Reserve room below the loss headline for the highest hat and the portrait's settle.
    const lossHeadwear = CAT_WARDROBE_ENABLED && !!equipped?.head;
    this.cat = this.loss ? new BaubleCampaignResultCat('loss', CENTER, 340,
      lossHeadwear ? 150 : 170, reduced, portrait, equipped)
      : new BaubleCampaignResultCat(resultCatTake(attempt), 83, this.repeat ? 362 : 320, 174, reduced, portrait, equipped);
    this.paper.addChild(this.cat.root);

    if (outcome.status === 'retry') {
      this.text(`LEVEL ${level}`, CENTER, 198, 15, 700);
      this.text('Try Again', CENTER, 229, 35, 700);
      const reason = outcome.reason === 'out-of-moves' ? 'Out of moves' : 'No matches available';
      this.text(reason, CENTER, 441, 20, 600).label = 'campaign-result-loss-reason';
      this.paper.addChild(this.actions);
      return;
    }
    this.text(`LEVEL ${level}`, CENTER, this.repeat ? 194 : 160, 15, 700);

    if (reward) {
      this.paper.addChild(coinGlints(), heroCoin());
      const amountSize = Math.min(53, Math.floor(215 / (coinAmount(reward.coins).length + 1)));
      this.amount = this.text('', REWARD_X, 350, amountSize, 700, GOLD_INK);
      this.amount.label = 'campaign-result-award';
      describeAmount(this.amount, `Level reward, ${spokenCoins(reward.coins)}`);
      if (reward.fresh && !reduced) {
        this.elapsed = 0;
        this.sparks = this.paper.addChildAt(new RewardCoinSparks(), this.paper.getChildIndex(this.amount));
        this.glint = new Graphics({ label: 'campaign-result-rim-glint', eventMode: 'none' })
          .circle(0, 0, 5).fill({ color: 0xffe491, alpha: .58 })
          .poly([0,-12, 2.4,-2, 9.5,0, 2.4,1.8, 0,12, -1.9,2, -9.5,0, -2.4,-1.8]).fill(0xfffdef);
        this.glint.position.set(REWARD_X + 12, HERO_COIN_Y - 25);
        for (let i = 0; i < 8; i++) {
          const particle = walletCoin();
          this.particles.push(particle);
          this.paper.addChild(particle);
        }
        this.paper.addChild(this.glint);
      }
    } else {
      this.text('First-clear reward', REWARD_X, 346, 21, 600);
      this.text('already collected', REWARD_X, 374, 19, 500);
    }

    const breakdown = campaignClearReward(score, movesRemaining);
    if (reward?.coins === breakdown.coins) {
      // Restored first clears carry the same validated total. Repeat and legacy wins without a receipt have no payout rows.
      this.paper.addChild(this.details);
      this.details.addChild(new Graphics().roundRect(5, 399, 380, 82, 12).fill({ color: 0xe6c591, alpha: .13 })
        .moveTo(15, 399).lineTo(375, 399).stroke({ color: CHAMPAGNE, alpha: .65, width: 1, cap: 'round' }));
      this.rewardRow('Level win', FIRST_CLEAR_BASE_COINS, 416);
      this.rewardRow('Final score', breakdown.scoreCoins, 440);
      this.rewardRow('Moves left', breakdown.moveCoins, 464);
    }
    this.paper.addChild(this.actions);
    this.update(0, reduced);
  }

  mount(parent: Container, reduced: boolean, ribbon?: CampaignWinRibbon): void {
    parent.addChild(this.root);
    if (this.loss) return;
    const headerY = this.repeat ? 236 : 202;
    if (!ribbon) {
      this.root.addChild(new CampaignWinRibbon(this.milestone, this.resolution)).showHeader(headerY);
      return;
    }
    // The result container has not rendered yet. Compute both poses from current local transforms.
    const pose = ribbon.getGlobalTransform();
    this.root.addChild(ribbon);
    ribbon.setFromMatrix(pose.prepend(this.root.getGlobalTransform().invert()));
    ribbon.startHandoff(headerY);
    this.movingRibbon = ribbon;
    this.updateHandoff(0, reduced);
  }

  layout(width: number, height: number, sceneWidth: number, sceneHeight: number, landscape: boolean): void {
    if (landscape !== this.landscape) {
      this.landscape = landscape;
      this.drawCard();
    }
    const card = this.cardBounds;
    const scale = landscape ? Math.min(1.08, (height - 24) / card.height, (width - 24) / card.width)
      : Math.min(1, (sceneWidth - 24) / card.width, (height - 24) / card.height);
    const centerY = card.y + card.height / 2;
    const x = sceneWidth / 2 - CENTER * scale;
    const y = sceneHeight / 2 - centerY * scale;
    this.root.position.set(x, y);
    this.root.scale.set(scale);
    const bounds = new Rectangle((sceneWidth / 2 - width / 2 - x) / scale,
      (sceneHeight / 2 - height / 2 - y) / scale, width / scale, height / scale);
    this.root.hitArea = bounds;
    this.veil.clear().rect(bounds.x, bounds.y, bounds.width, bounds.height).fill({ color: 0x153d39, alpha: .68 });
  }

  private get cardBounds(): LayoutRect {
    const card = this.loss ? LOSS_CARD : this.repeat ? REPEAT_CARD : CARD;
    return { ...card, height: card.height + (this.landscape ? 0 : 36) + (this.storageStatus ? 15 : 0) };
  }

  private drawCard(): void {
    const { x, y, width, height } = this.cardBounds;
    this.card.clear().roundRect(x - 4, y + 9, width + 8, height + 1, 29).fill({ color: 0x4f321e, alpha: .13 })
      .roundRect(x - 1, y + 4, width + 2, height + 1, 27).fill({ color: 0x714d2b, alpha: .21 })
      .roundRect(x, y, width, height, 26).fill(cardPaper).stroke({ color: CHAMPAGNE, width: 1.5 })
      .roundRect(x + 3, y + 3, width - 6, height - 6, 23).stroke({ color: 0xfffcf4, width: 1.5 })
      .roundRect(x + 7, y + 7, width - 14, height - 14, 19).stroke({ color: CHAMPAGNE, alpha: .32, width: .8 });
  }

  setActions(controls: CampaignBoardControls, view: CampaignBoardView, button: ResultButton): void {
    for (const child of this.actions.removeChildren()) child.destroy({ children: true });
    const message = controls.busy ? 'Saving campaign…' : controls.error;
    if (this.storageStatus !== (message !== undefined)) {
      this.storageStatus = message !== undefined;
      this.drawCard();
    }
    const primary = this.loss ? { x: 63, y: 465, width: 264, height: this.landscape ? 44 : 60 }
      : { x: 4, y: this.repeat ? 451 : 492, width: 382, height: this.landscape ? 44 : 74 };
    const action = (label: string, run: () => void, bounds = primary) => {
      const control = button(label, run, bounds, this.actions, false);
      control.accessible = true;
      control.accessibleTitle = label;
      control.accessiblePointerEvents = 'none';
      const caption = control.getChildByLabel('control-caption');
      if (caption instanceof Text) {
        caption.style.fontFamily = BANDIT_FONT;
        caption.style.fontSize = this.landscape ? 21 : 24;
        caption.style.fontWeight = '600';
      }
      const focus = control.addChild(new Graphics({ eventMode: 'none', visible: false })
        .roundRect(1.5, 1.5, bounds.width - 3, bounds.height - 3, 14)
        .stroke({ color: 0xffe6ad, width: 2.5 }));
      control.on('mouseover', () => { focus.visible = true; });
      control.on('mouseout', () => { focus.visible = false; });
      return control;
    };
    if (message !== undefined) {
      const status = this.text(message, CENTER, primary.y + primary.height + 12, 14, 500,
        controls.error ? 0x873547 : BANDIT_INK, this.actions);
      status.style.wordWrap = true;
      status.style.wordWrapWidth = primary.width;
      if (!controls.busy) action('Retry save', view.retrySave);
      return;
    }
    if (this.loss) {
      action('Retry', view.retryAttempt);
      return;
    }
    const { level } = view.playback.state;
    const next = level === LAST_CAMPAIGN_LEVEL ? 'Campaign Results' : level === WARDROBE_UNLOCK_LEVEL ? 'Continue to Level 6' : 'Next Level';
    action(next, view.advance);
  }

  update(milliseconds: number, reduced: boolean): void {
    this.cat.update(milliseconds, reduced);
    this.updateHandoff(milliseconds, reduced);
    this.sparks?.advance(milliseconds, reduced);
    if (!this.amount || (milliseconds > 0 && this.elapsed === CELEBRATION_MS)) return;
    const before = this.elapsed;
    const elapsed = this.elapsed = reduced ? CELEBRATION_MS : Math.min(this.elapsed + milliseconds, CELEBRATION_MS);
    const count = Math.min(1, Math.max(0, (elapsed - 50) / COUNT_MS));
    const amount = FIRST_CLEAR_BASE_COINS + Math.floor((this.coins - FIRST_CLEAR_BASE_COINS) * (1 - (1 - count) ** 2));
    this.amount.text = `+${coinAmount(amount)}`;
    if (this.onAward && elapsed >= COUNT_MS + 50) {
      this.onAward();
      this.onAward = undefined;
    }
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
    if (!reduced && before < COUNT_MS + 50 && elapsed >= COUNT_MS + 50 && elapsed < COUNT_MS + 150) {
      this.sparks?.contact(REWARD_X + 19, HERO_COIN_Y - 10, 1, -.65);
    }
    this.particles.forEach((particle, i) => {
      const direction = i % 2 ? 1 : -1;
      const lane = Math.floor(i / 2);
      particle.position.set(REWARD_X + direction * (20 + drift * (30 + lane * 16)), HERO_COIN_Y + drift * (lane * 24 - 39));
      particle.scale.set((i % 2 === 0 ? .75 : .5) * (.85 + drift * .2));
      particle.alpha = Math.min(1, drift * 12) * (1 - drift) * .85;
      particle.visible = drift < 1;
      if (!reduced && i % 4 < 2 && elapsed < 480) this.sparks?.shed(particle.x, particle.y,
        direction * (30 + lane * 16), lane * 24 - 39, before, elapsed, lane * 17);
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

  private rewardRow(label: string, coins: number, y: number): void {
    this.text(label, 20, y, 20, 600, BANDIT_INK, this.details).anchor.x = 0;
    const amount = this.text(coinAmount(coins), 370, y, 20, 700, GOLD_INK, this.details);
    amount.anchor.x = 1;
    describeAmount(amount, `${label}, ${spokenCoins(coins)}`);
    this.details.addChild(walletCoin()).position.set(370 - amount.text.length * 11 - 18, y);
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
