import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { Container, FillGradient, Graphics, Rectangle, Text, type Texture } from 'pixi.js';
import type { CampaignBoardControls, CampaignBoardView } from '../application/CampaignBoot';
import { WARDROBE_UNLOCK_LEVEL } from '../application/CampaignProgress';
import { campaignClearReward, FIRST_CLEAR_BASE_COINS } from '../application/CampaignReward';
import type { CampaignAttempt } from '../domain';
import { LAST_CAMPAIGN_LEVEL } from '../domain/campaignLevels';
import { BANDIT_INK } from './BaubleBanditLayout';
import { gameLocale } from '../localization/GameLocale';
import { fitText } from './LocaleText';
import { BaubleCampaignResultCat, resultCatTake } from './BaubleCampaignResultCat';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { CAT_WARDROBE_ENABLED } from '../application/campaignFeatures';
import { CampaignWinRibbon } from './CampaignWinRibbon';
import { LOGICAL_SCREEN, type LayoutRect } from './layout';
import { ChristmasResultCard, styleChristmasWinAction } from './ChristmasResultCard';
import { CHRISTMAS_REVEAL_MS, ChristmasRewardImpact } from './ChristmasWinPresentation';

const CENTER = LOGICAL_SCREEN.width / 2;
const CHAMPAGNE = 0xd9ab61;
const REWARD_X = 275;
const HERO_COIN_Y = 287;
const LOSS_CARD = { x: 28, y: 174, width: 334, height: 350 };
const COIN_ARRIVAL_MS = [665, 729, 793, 857, 921];
const COUNT_MS = COIN_ARRIVAL_MS[4];
const CELEBRATION_MS = 1430;
const RIBBON_DOCK_MS = 340;
const REDUCED_DISSOLVE_MS = 140;
const cardPaper = new FillGradient({
  start: { x: 0, y: 0 }, end: { x: 1, y: 1 }, textureSpace: 'local',
  colorStops: [{ offset: 0, color: 0xfffcf4 }, { offset: .48, color: 0xfff8ea }, { offset: 1, color: 0xf6e6cd }],
});

type ResultButton = (label: string, action: () => void, bounds: LayoutRect, parent: Container, secondary: boolean) => Container;

function fitResultText(text: Text, width: number, height?: number): void {
  // Headless geometry tests have no raster text context.
  if (typeof window !== 'undefined') fitText(text, width, height);
}

function heroCoin(x: number): Graphics {
  const medal = new Graphics().circle(0,1.3,8.7).fill(0xa56527).circle(0,0,8.7).fill(0xe4ac4e)
    .circle(0,-.25,8).fill(0xffda83).stroke({color:0xb97831,width:.7})
    .circle(0,-.3,6.65).fill(0xffdf8d).stroke({color:0xd19a48,width:.8})
    .poly([0,-4.8,1.45,-1.7,4.7,0,1.45,1.7,0,4.4,-1.5,1.7,-4.7,0,-1.5,-1.7]).fill(0xaf742d)
    .moveTo(-4.3,-5.7).quadraticCurveTo(0,-8,4.4,-5.7).stroke({color:0xfff0bc,width:.65,cap:'round'});
  medal.label = 'campaign-result-coin';
  medal.position.set(x, HERO_COIN_Y);
  medal.scale.set(3.75);
  return medal;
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
  private christmasCard?: ChristmasResultCard;
  private impact?: ChristmasRewardImpact;
  private levelText?: Text;
  private headline?: Text;
  private repeatText?: Text;
  private medal?: Graphics;
  private readonly divider = new Graphics({eventMode: 'none'});
  private readonly rowBack = new Graphics({eventMode: 'none'});
  private readonly rows: { label: Text; amount: Text; coin: Graphics }[] = [];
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
  private rewardX = gameLocale.rtl ? 2 * CENTER - REWARD_X : REWARD_X;
  private rewardY = HERO_COIN_Y;
  private elapsed = CELEBRATION_MS;
  private movingRibbon?: CampaignWinRibbon;
  private handoffAge = 0;
  private revealAge = CHRISTMAS_REVEAL_MS;

  constructor(attempt: CampaignAttempt, reward: CampaignBoardControls['clearReward'], reduced: boolean,
    private readonly resolution: number, portrait?: Promise<Texture | undefined>, equipped?: WardrobeLoadout,
    private onAward?: () => void, preparedImpact?: ChristmasRewardImpact, freshPresentation = !!reward?.fresh) {
    const { level, score, movesRemaining, outcome } = attempt;
    this.loss = outcome.status === 'retry';
    if (!this.loss && freshPresentation && !reduced) this.revealAge = 0;
    this.repeat = !this.loss && !reward;
    this.coins = reward?.coins ?? 0;
    if (!reward?.fresh) this.onAward = undefined;
    this.root.eventMode = 'static';
    this.root.hitArea = new Rectangle(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height);
    this.veil.eventMode = 'none';
    this.root.addChild(this.veil, this.paper);
    this.paper.addChild(this.card);
    if (!this.loss) {
      this.card.visible = false;
      this.christmasCard = new ChristmasResultCard();
      this.paper.addChild(this.christmasCard.root, this.divider);
      if (reward?.fresh && !reduced) {
        this.impact = preparedImpact ?? new ChristmasRewardImpact();
        this.root.addChildAt(this.impact.root, 1);
      }
    }
    this.drawCard();
    const levelCaption = gameLocale.text('Level {level}', { level: gameLocale.digits(level) }).toLocaleUpperCase();
    // Reserve room below the loss headline for the highest hat and the portrait's settle.
    const lossHeadwear = CAT_WARDROBE_ENABLED && !!equipped?.head;
    this.cat = this.loss ? new BaubleCampaignResultCat('loss', CENTER, 340,
      lossHeadwear ? 150 : 170, reduced, portrait, equipped)
      : new BaubleCampaignResultCat(resultCatTake(attempt), gameLocale.rtl ? 2 * CENTER - 83 : 83,
        this.repeat ? 362 : 320, 174, reduced, portrait, equipped);
    this.paper.addChild(this.cat.root);

    if (outcome.status === 'retry') {
      const levelText = this.text(levelCaption, CENTER, 198, 15, 700);
      fitResultText(levelText, 276, 22);
      const title = this.text(gameLocale.text('Try Again'), CENTER, 229, 35, 700);
      fitResultText(title, 294, 43);
      const reason = outcome.reason === 'out-of-moves' ? 'Out of moves' : 'No matches available';
      const reasonText = this.text(gameLocale.text(reason), CENTER, 441, 20, 600);
      reasonText.label = 'campaign-result-loss-reason';
      fitResultText(reasonText, 294, 27);
      this.paper.addChild(this.actions);
      return;
    }
    this.levelText = this.text(levelCaption, CENTER, 194, 15, 700, 0xf0cd88);
    this.headline = this.text(gameLocale.text('Level Clear!'), CENTER, 225, 40, 700, 0xffefc8);
    this.headline.label = 'campaign-win-headline';
    this.headline.style.stroke = { color: 0x9d672f, width: 1.6, join: 'round' };
    this.headline.style.dropShadow = { color: 0x59381e, alpha: .9, angle: Math.PI / 2, blur: 0, distance: 3 };
    fitResultText(this.levelText, 320, 22);
    fitResultText(this.headline, 320, 52);

    if (reward) {
      this.medal = heroCoin(this.rewardX);
      this.paper.addChild(this.medal);
      const formatted = coinAmount(reward.coins);
      const amountSize = Math.min(53, Math.floor(215 / (formatted.length + 1)));
      this.amount = this.text(`+${formatted}`, this.rewardX, 350, amountSize, 700, 0xffde81);
      fitResultText(this.amount, 176, 67);
      this.amount.label = 'campaign-result-award';
      this.amount.style.stroke = {color:0x9b6227,width:1.6,join:'round'};
      this.amount.style.dropShadow = {color:0x643a18,alpha:.9,angle:Math.PI/2,blur:0,distance:2};
      describeAmount(this.amount, gameLocale.text('Level reward, {amount}', { amount: spokenCoins(reward.coins) }));
      if (reward.fresh && !reduced) {
        this.elapsed = 0;
        this.sparks = this.paper.addChildAt(new RewardCoinSparks(), this.paper.getChildIndex(this.amount));
        this.glint = new Graphics({ label: 'campaign-result-rim-glint', eventMode: 'none' })
          .circle(0, 0, 5).fill({ color: 0xffe491, alpha: .58 })
          .poly([0,-12, 2.4,-2, 9.5,0, 2.4,1.8, 0,12, -1.9,2, -9.5,0, -2.4,-1.8]).fill(0xfffdef);
        this.glint.position.set(this.rewardX + (gameLocale.rtl ? -12 : 12), HERO_COIN_Y - 25);
        for (let i = 0; i < 5; i++) {
          const particle = walletCoin();
          this.particles.push(particle);
          this.paper.addChild(particle);
        }
        this.paper.addChild(this.glint);
      }
    } else {
      const message = this.repeatText = this.text(gameLocale.text('First-clear reward\nalready collected'), this.rewardX, 360, 20, 600, 0xffedc8);
      message.style.lineHeight = 24;
      fitResultText(message, 182, 63);
    }

    const breakdown = campaignClearReward(score, movesRemaining);
    if (reward?.coins === breakdown.coins) {
      // Restored first clears carry the same validated total. Repeat and legacy wins without a receipt have no payout rows.
      this.paper.addChild(this.details);
      this.details.addChild(this.rowBack);
      this.rewardRow('Level win', FIRST_CLEAR_BASE_COINS, 416);
      this.rewardRow('Final score', breakdown.scoreCoins, 440);
      this.rewardRow('Moves left', breakdown.moveCoins, 464);
    }
    this.root.addChild(this.actions);
    this.layoutWinContents();
    this.update(0, reduced);
  }

  mount(parent: Container, reduced: boolean, ribbon?: CampaignWinRibbon): void {
    parent.addChild(this.root);
    if (this.loss) return;
    const headerY = this.repeat ? 236 : 202;
    if (!ribbon) return;
    if (this.headline) this.headline.visible = false;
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
      this.layoutWinContents();
    }
    const card = this.cardBounds;
    const scale = landscape ? Math.min(this.loss ? 1.08 : 1.105, (height - 24) / card.height, (width - 24) / card.width)
      : Math.min(1, (sceneWidth - 24) / card.width, (height - 24) / card.height);
    const centerY = card.y + card.height / 2;
    const x = sceneWidth / 2 - CENTER * scale;
    const y = sceneHeight / 2 - centerY * scale + (!this.loss ? Math.min(landscape?15:34, (height - card.height*scale - 24)/2) : 0);
    this.root.position.set(x, y);
    this.root.scale.set(scale);
    const bounds = new Rectangle((sceneWidth / 2 - width / 2 - x) / scale,
      (sceneHeight / 2 - height / 2 - y) / scale, width / scale, height / scale);
    this.root.hitArea = bounds;
    this.veil.clear().rect(bounds.x, bounds.y, bounds.width, bounds.height).fill({ color: 0x153d39, alpha: this.loss ? .68 : .49 });
  }

  private get cardBounds(): LayoutRect {
    if (this.loss) return { ...LOSS_CARD, height: LOSS_CARD.height + (this.landscape ? 0 : 36) + (this.storageStatus ? 15 : 0) };
    const card = this.landscape ? { x: -29.5, y: 143, width: 449, height: this.repeat ? 325 : 344 }
      : { x: 17, y: 143, width: 356, height: this.repeat ? 354 : 421 };
    return { ...card, height: card.height + (this.storageStatus ? 27 : 0) };
  }

  private drawCard(): void {
    const { x, y, width, height } = this.cardBounds;
    if (!this.loss) { this.christmasCard?.draw(this.cardBounds); return; }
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
    const primary = this.loss ? { x: 63, y: 465, width: 264, height: this.landscape ? 44 : 60 } : this.winButtonBounds();
    const action = (label: string, run: () => void, bounds = primary) => {
      const control = button(label, run, bounds, this.actions, false);
      const localized = label === 'Continue to Level 6'
        ? gameLocale.text('Continue to Level {level}', { level: gameLocale.digits(6) }) : gameLocale.text(label);
      control.accessible = true;
      control.accessibleTitle = localized;
      control.accessiblePointerEvents = 'none';
      const caption = control.getChildByLabel('control-caption');
      if (caption instanceof Text) {
        caption.text = localized;
        caption.style.fontFamily = gameLocale.fonts();
        caption.style.fontSize = this.landscape ? 21 : 24;
        caption.style.fontWeight = '600';
        fitResultText(caption, bounds.width - (this.loss ? 26 : 58), bounds.height - 10);
      }
      if (!this.loss) styleChristmasWinAction(control, bounds, gameLocale.rtl, caption instanceof Text ? caption : undefined);
      else {
        const focus = control.addChild(new Graphics({ eventMode: 'none', visible: false })
          .roundRect(1.5, 1.5, bounds.width - 3, bounds.height - 3, 14)
          .stroke({ color: 0xffe6ad, width: 2.5 }));
        control.on('mouseover', () => { focus.visible = true; });
        control.on('mouseout', () => { focus.visible = false; });
      }
      return control;
    };
    if (message !== undefined) {
      const status = this.text(gameLocale.text(message), CENTER, primary.y + primary.height + 12, 14, 500,
        this.loss ? (controls.error ? 0x873547 : BANDIT_INK) : 0xffe6b2, this.actions);
      status.style.wordWrap = true;
      status.style.wordWrapWidth = primary.width;
      fitResultText(status, primary.width, 30);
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
    if (!this.loss && !this.movingRibbon) {
      this.revealAge = reduced ? CHRISTMAS_REVEAL_MS : Math.min(CHRISTMAS_REVEAL_MS, this.revealAge + milliseconds);
      const p = this.revealAge / CHRISTMAS_REVEAL_MS, t = p * p * (3 - 2 * p);
      this.paper.alpha = t;
      this.paper.y = (1 - t) * 9;
      this.veil.alpha = t;
    }
    this.sparks?.advance(milliseconds, reduced);
    if (!this.amount || (milliseconds > 0 && this.elapsed === CELEBRATION_MS)) return;
    const before = this.elapsed;
    const elapsed = this.elapsed = reduced ? CELEBRATION_MS : Math.min(this.elapsed + milliseconds, CELEBRATION_MS);
    const arrived = COIN_ARRIVAL_MS.filter(at => elapsed >= at).length;
    const amount = FIRST_CLEAR_BASE_COINS + Math.floor((this.coins - FIRST_CLEAR_BASE_COINS) * arrived / COIN_ARRIVAL_MS.length);
    const formatted = '+' + coinAmount(amount);
    if (this.amount.text !== formatted) this.amount.text = formatted;
    if (this.onAward && elapsed >= COUNT_MS) {
      this.onAward();
      this.onAward = undefined;
    }
    this.impact?.draw(elapsed - COUNT_MS, this.cardBounds, this.landscape, reduced || elapsed === CELEBRATION_MS);
    const pulse = elapsed >= COUNT_MS ? Math.max(0, 1 - (elapsed - COUNT_MS) / 220) : 0;
    this.medal?.scale.set((this.landscape ? 3.4 : 3.75) * (1 + pulse * .11));
    if (this.glint) {
      this.glint.visible = !reduced && pulse > 0;
      this.glint.alpha = pulse;
      this.glint.scale.set(.4 + .70 * pulse);
    }
    this.particles.forEach((particle, i) => {
      const end = COIN_ARRIVAL_MS[i], u = Math.max(0, Math.min(1, (elapsed - (end - 345)) / 345));
      particle.visible = !reduced && u > 0 && u < 1;
      if (!particle.visible) return;
      const q = u * u * (3 - 2 * u), side = (i - 2) * 9;
      const fromX = this.cat.root.x + side, fromY = this.cat.root.y + 18;
      particle.position.set(fromX + (this.rewardX - fromX) * q,
        fromY + (this.rewardY - fromY) * q - Math.sin(Math.PI * u) * (29 + i * 3));
      particle.scale.set((.50 + .50 * Math.abs(Math.cos(u * Math.PI * 3))) * 1.25, 1.25);
      particle.rotation = u * Math.PI * 3;
      particle.alpha = Math.min(1, u * 7);
      if (i < 2) this.sparks?.shed(particle.x, particle.y, this.rewardX - fromX, this.rewardY - fromY, before, elapsed, i * 14);
    });
  }

  private winButtonBounds(): LayoutRect {
    const card = this.cardBounds, extra = this.storageStatus ? 27 : 0;
    return this.landscape ? { x: 31, y: card.y + card.height - extra - 54, width: 328, height: 43 }
      : { x: 42, y: card.y + card.height - extra - 73, width: 306, height: 61 };
  }

  private layoutWinContents(): void {
    if (this.loss) return;
    const card = this.cardBounds, wide = this.landscape, rtl = gameLocale.rtl;
    const mirror = (x: number) => rtl ? 2 * CENTER - x : x;
    const y = card.y;
    this.rewardX = mirror(wide ? 291 : 270);
    this.rewardY = y + (wide ? 130 : 145);
    this.levelText?.position.set(CENTER, y + 44);
    this.headline?.position.set(CENTER, y + 72);
    if (this.headline) {
      this.headline.style.fontSize = wide ? 43 : 37;
      fitResultText(this.headline, wide ? 370 : 308, 55);
    }
    this.divider.clear().moveTo(card.x + card.width * .19, y + 99).lineTo(card.x + card.width * .81, y + 99)
      .stroke({ color: 0xc9a35a, alpha: .72, width: 1 });
    this.cat.root.position.set(mirror(wide ? 82 : 104), y + (this.repeat ? 191 : wide ? 195 : 188));
    const catScale = wide && !this.repeat ? 1.02 : .92;
    // Reflect the entire registered portrait (rest, expression, and attached
    // accessories) together, about its own centre; the coin and text stay upright.
    this.cat.root.scale.set(rtl ? catScale : -catScale, catScale);
    this.medal?.position.set(this.rewardX, this.rewardY);
    this.medal?.scale.set(wide ? 3.4 : 3.75);
    this.amount?.position.set(this.rewardX, this.rewardY + (wide ? 51 : 63));
    this.glint?.position.set(this.rewardX + (rtl ? -12 : 12), this.rewardY - 25);
    this.repeatText?.position.set(this.rewardX, y + 198);
    this.rowBack.clear();
    const left = wide ? 200 : 51, right = wide ? 376 : 339;
    const startY = y + (wide ? 220 : 273), gap = wide ? 22 : 25;
    const rowLeft = rtl ? 2 * CENTER - right : left, rowRight = rtl ? 2 * CENTER - left : right;
    this.rows.forEach((row, i) => {
      const yy = startY + i * gap, labelX = rtl ? rowRight : rowLeft, amountX = rtl ? rowLeft : rowRight;
      this.rowBack.roundRect(rowLeft - 8, yy - gap / 2, rowRight - rowLeft + 16, gap, 5)
        .fill({ color: 0x0b2a1e, alpha: i % 2 ? .15 : .37 });
      row.label.position.set(labelX, yy);
      row.amount.position.set(amountX, yy);
      row.label.style.fontSize = wide ? 17 : 19;
      row.amount.style.fontSize = wide ? 17 : 19;
      fitResultText(row.label, wide ? 127 : 210, gap + 1);
      fitResultText(row.amount, 68, gap + 1);
      const amountWidth = typeof window !== 'undefined' ? row.amount.width : row.amount.text.length * 10;
      row.coin.position.set(amountX + (rtl ? 1 : -1) * (amountWidth + 15), yy);
      row.coin.scale.set(.87);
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
    const rtl = gameLocale.rtl;
    const labelX = rtl ? 370 : 20, amountX = rtl ? 20 : 370;
    const translated = gameLocale.text(label);
    const labelText = this.text(translated, labelX, y, 20, 600, 0xffefd2, this.details);
    labelText.anchor.x = rtl ? 1 : 0;
    fitResultText(labelText, 240, 26);
    const amount = this.text(coinAmount(coins), amountX, y, 20, 700, 0xffd77e, this.details);
    amount.anchor.x = rtl ? 0 : 1;
    fitResultText(amount, 84, 26);
    describeAmount(amount, gameLocale.text('{label}, {amount}', { label: translated, amount: spokenCoins(coins) }));
    const amountWidth = typeof window !== 'undefined' ? amount.width : amount.text.length * 11;
    const coin=this.details.addChild(walletCoin());
    coin.position.set(amountX + (rtl ? 1 : -1) * (amountWidth + 18), y);
    this.rows.push({label:labelText,amount,coin});
  }

  private text(value: string, x: number, y: number, fontSize: number, fontWeight: 500 | 600 | 700,
    fill = BANDIT_INK, parent = this.paper): Text {
    const text = new Text({ text: value, resolution: this.resolution,
      style: { fontFamily: gameLocale.fonts(), fontSize, fontWeight: `${fontWeight}`, fill, align: 'center' } });
    text.eventMode = 'none';
    text.anchor.set(.5);
    text.position.set(x, y);
    parent.addChild(text);
    return text;
  }
}
