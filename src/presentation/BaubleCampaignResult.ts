import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { Container, FillGradient, Graphics, Rectangle, Text, type Texture } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { WARDROBE_UNLOCK_LEVEL } from '../application/CampaignProgress';
import { campaignClearReward, FIRST_CLEAR_BASE_COINS } from '../application/CampaignReward';
import type { CampaignAttempt } from '../domain';
import { LAST_CAMPAIGN_LEVEL } from '../domain/campaignLevels';
import { BOUGH_FONT, BOUGH_GOLD, BOUGH_INK } from './BaubleBanditLayout';
import { BaubleCampaignResultCat, resultCatTake } from './BaubleCampaignResultCat';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { CAT_WARDROBE_ENABLED } from '../application/campaignFeatures';
import { CampaignWinRibbon } from './CampaignWinRibbon';
import { LOGICAL_SCREEN, type LayoutRect } from './layout';

const CENTER = LOGICAL_SCREEN.width / 2;
const REWARD_X = 275;
const HERO_COIN_Y = 280;
const CARD = { x: -25, y: 151, width: 440, height: 385 };
const REPEAT_CARD = { x: -25, y: 193, width: 440, height: 300 };
const LOSS_CARD = { x: 40, y: 190, width: 310, height: 320 };
const COUNT_MS = 460;
const CELEBRATION_MS = 660;
const RIBBON_DOCK_MS = 340;
const REDUCED_DISSOLVE_MS = 140;
const cardPaper = new FillGradient({
  start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: 'local',
  colorStops: [{ offset: 0, color: 0x103629 }, { offset: 1, color: 0x061d16 }],
});

type ResultButton = (label: string, action: () => void, bounds: LayoutRect, parent: Container, secondary: boolean) => Container;

function heroCoin(): Graphics {
  const medal = walletCoin();
  medal.label = 'campaign-result-coin';
  medal.position.set(REWARD_X, HERO_COIN_Y);
  medal.scale.set(3.4);
  return medal;
}

function coinGlints(): Graphics {
  const glints = new Graphics({ label: 'campaign-result-glints' });
  for (const [x, y, radius] of [[50, -48, 4], [83, -5, 7], [1, 47, 4]]) {
    glints.circle(x, y, radius + 4).fill({ color: 0xffcc48, alpha: .10 })
      .poly([x, y-radius, x+radius*.28,y-radius*.28, x+radius,y, x+radius*.28,y+radius*.28,
        x,y+radius, x-radius*.28,y+radius*.28, x-radius,y, x-radius*.28,y-radius*.28])
      .fill(0xffe6a3);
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
    .fill({ color: 0x03110d, alpha: .76 });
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
    this.cat = this.loss ? new BaubleCampaignResultCat('loss', CENTER, 342,
      lossHeadwear ? 132 : 142, reduced, portrait, equipped)
      : new BaubleCampaignResultCat(resultCatTake(attempt), 75, this.repeat ? 343 : 301, 148, reduced, portrait, equipped);
    this.paper.addChild(this.cat.root);

    if (outcome.status === 'retry') {
      this.text(`Level ${level}`, CENTER, 216, 15, 700, BOUGH_GOLD);
      this.text('Try Again', CENTER, 242, 33, 700);
      const reason = outcome.reason === 'out-of-moves' ? 'Out of moves' : 'No matches available';
      this.text(reason, CENTER, 434, 18, 600).label = 'campaign-result-loss-reason';
      this.paper.addChild(this.actions);
      return;
    }
    this.text(`Level ${level}`, CENTER, this.repeat ? 219 : 178, 15, 700, BOUGH_GOLD);

    if (reward) {
      this.paper.addChild(coinGlints(), heroCoin());
      const amountSize = Math.min(48, Math.floor(215 / (coinAmount(reward.coins).length + 1)));
      this.amount = this.text('', REWARD_X, 338, amountSize, 700, BOUGH_GOLD);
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
      this.text('First-clear reward', REWARD_X, 332, 19, 600);
      this.text('already collected', REWARD_X, 355, 19, 500);
    }

    const breakdown = campaignClearReward(score, movesRemaining);
    if (reward?.coins === breakdown.coins) {
      // Restored first clears carry the same validated total. Repeat and legacy wins without a receipt have no payout rows.
      this.paper.addChild(this.details);
      this.details.addChild(new Graphics().moveTo(4, 385).lineTo(386, 385)
        .stroke({ color: 0xb18a50, alpha: .72, width: 1, cap: 'round' }));
      this.rewardRow('Level win', FIRST_CLEAR_BASE_COINS, 404);
      this.rewardRow('Final score', breakdown.scoreCoins, 426);
      this.rewardRow('Moves left', breakdown.moveCoins, 448);
    }
    this.paper.addChild(this.actions);
    this.update(0, reduced);
  }

  mount(parent: Container, reduced: boolean, ribbon?: CampaignWinRibbon): void {
    parent.addChild(this.root);
    if (this.loss) return;
    const headerY = this.repeat ? 252 : 211;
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
    this.veil.clear().rect(bounds.x, bounds.y, bounds.width, bounds.height).fill({ color: 0x03110d, alpha: .76 });
  }

  private get cardBounds(): LayoutRect {
    const card = this.loss ? LOSS_CARD : this.repeat ? REPEAT_CARD : CARD;
    return { ...card, height: card.height + (this.landscape ? 0 : 36) + (this.storageStatus ? 15 : 0) };
  }

  private drawCard(): void {
    const { x, y, width, height } = this.cardBounds;
    this.card.clear().roundRect(x - 2, y + 4, width + 4, height, 15).fill({ color: 0x020e0a, alpha: .65 })
      .roundRect(x, y, width, height, 13).fill(cardPaper).stroke({ color: 0xae864c, width: 1.2 })
      .roundRect(x + 4, y + 4, width - 8, height - 8, 10).stroke({ color: 0x95703b, alpha: .75, width: 1 })
      .roundRect(x + 8, y + 8, width - 16, height - 16, 8).stroke({ color: 0xc49b58, alpha: .27, width: .8 });
  }

  setActions(controls: CampaignBoardControls, view: CampaignBoardView, button: ResultButton): void {
    for (const child of this.actions.removeChildren()) child.destroy({ children: true });
    const message = controls.busy ? 'Saving campaign…' : controls.error;
    if (this.storageStatus !== (message !== undefined)) {
      this.storageStatus = message !== undefined;
      this.drawCard();
    }
    const primary = this.loss ? { x: 78, y: 456, width: 234, height: this.landscape ? 42 : 60 }
      : { x: 3, y: this.repeat ? 435 : 470, width: 384, height: this.landscape ? 42 : 74 };
    const action = (label: string, run: () => void, bounds = primary) => {
      const control = button(label, run, bounds, this.actions, false);
      control.accessible = true;
      control.accessibleTitle = label;
      control.accessiblePointerEvents = 'none';
      const focus = control.addChild(new Graphics({ eventMode: 'none', visible: false })
        .roundRect(1.5, 1.5, bounds.width - 3, bounds.height - 3, 7)
        .stroke({ color: 0xffe6ad, width: 2.5 }));
      control.on('mouseover', () => { focus.visible = true; });
      control.on('mouseout', () => { focus.visible = false; });
      return control;
    };
    if (message !== undefined) {
      const status = this.text(message, CENTER, primary.y + primary.height + 12, 14, 500, BOUGH_GOLD, this.actions);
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
    const advance = action(next, view.advance);
    const caption = advance.getChildByLabel('control-caption');
    if (caption instanceof Text) {
      caption.style.fontSize = this.landscape ? 18 : 24;
      caption.style.fontWeight = '700';
    }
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
    this.text(label, 10, y, 20, 500, BOUGH_INK, this.details).anchor.x = 0;
    const amount = this.text(coinAmount(coins), 380, y, 20, 700, BOUGH_GOLD, this.details);
    amount.anchor.x = 1;
    describeAmount(amount, `${label}, ${spokenCoins(coins)}`);
    this.details.addChild(walletCoin()).position.set(380 - amount.text.length * 11 - 18, y);
  }

  private text(value: string, x: number, y: number, fontSize: number, fontWeight: 500 | 600 | 700,
    fill = BOUGH_INK, parent = this.paper): Text {
    const text = new Text({ text: value, resolution: this.resolution,
      style: { fontFamily: BOUGH_FONT, fontSize, fontWeight: `${fontWeight}`, fill, align: 'center' } });
    text.eventMode = 'none';
    text.anchor.set(.5);
    text.position.set(x, y);
    parent.addChild(text);
    return text;
  }
}
