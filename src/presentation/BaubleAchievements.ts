import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { Container, Graphics, Rectangle, Text, type FederatedPointerEvent } from 'pixi.js';
import type { CampaignAchievementView } from '../application/CampaignBoot';
import type { CampaignAchievementBookEntry } from '../application/CampaignProgress';
import { baubleAchievementIcon } from './BaubleAchievementIcon';
import { RewardCoinSparks } from './BaubleCampaignResult';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import { LOGICAL_SCREEN } from './layout';
import { BaublePopup } from './BaublePopup';
import { BaublePopupScroll } from './BaublePopupScroll';

const PAPER = 0xfff8e9, EDGE = 0xd8bc90, GOLD = 0x86551b;
const COLUMNS = 2, COLUMN_STEP = 176, ROW_STEP = 166, CARD_WIDTH = 169;
const LIST_TOP = 112, VISIBLE_ROWS = 3;
const COMPLETE_EDGE = 0x80a888, COMPLETE_PAPER = 0xe9f3df, CHECK_GREEN = 0x247449;
const rank = (entry: CampaignAchievementBookEntry) => entry.claimed ? 1 : entry.earned ? 0 : 2;
function compareEntries(a: CampaignAchievementBookEntry, b: CampaignAchievementBookEntry): number {
  return rank(a) - rank(b) || (a.earned ? 0 : b.progress / b.target - a.progress / a.target);
}
const number = new Intl.NumberFormat('en');
type ClaimOrigin = { id: string; coins: number; x: number; y: number };
type FlyingCoin = { glyph: Container; shine: Graphics; x: number; y: number; bend: number; elapsed: number; value: number };

function appendWalletCoin(caption: Text, description?: string): void {
  if (description) describeAmount(caption, description);
  const coin = walletCoin();
  const gap = 5;
  caption.x -= (16 + gap) * caption.anchor.x;
  coin.position.set(caption.x + caption.width * (1 - caption.anchor.x) + gap + 8,
    caption.y + caption.height * (.5 - caption.anchor.y));
  caption.parent!.addChild(coin);
}

function medal(x: number, y: number, size: number): Graphics {
  const art = new Graphics({ eventMode: 'none' })
    .poly([-11,4, -14,20, -7,17, -3,22, 0,7]).fill(0x26796e)
    .poly([1,7, 5,22, 9,17, 15,19, 11,3]).fill(0x195d54)
    .circle(0,0,14).fill(0xffda73).stroke({ width: 1.5, color: 0xb77b2d })
    .circle(0,0,10.5).stroke({ width: 1.2, color: 0xc89239 })
    .poly([0,-7, 2.4,-2, 7,0, 2.4,2, 0,7, -2.4,2, -7,0, -2.4,-2]).fill(0xb88123);
  art.position.set(x, y);
  art.scale.set(size);
  return art;
}

/** The current campaign route remains mounted beneath the book. */
export class BaubleAchievements {
  readonly root = new Container({ label: 'campaign-achievements' });

  private popup?: BaublePopup;
  private scroll?: BaublePopupScroll;
  private unclaimed!: Text;
  private category!: Text;
  private rows: readonly CampaignAchievementBookEntry[] = [];
  private filter = 'All';
  private firstVisible = -1;
  private visibleRows = VISIBLE_ROWS;
  private book?: Extract<CampaignAchievementView, { kind: 'book' }>;
  private claimOrigin?: ClaimOrigin;
  private collectionLayer!: Container;
  private readonly collectionSparks?: RewardCoinSparks;
  private readonly flights: FlyingCoin[] = [];
  private bounceLeft = 0;
  private toast?: { root: Container; tick: Graphics; finished: () => void; clock: { elapsed: number } };

  constructor(view: CampaignAchievementView, private readonly resolution: () => number, menuActionY?: number,
    private readonly reducedMotion = false) {
    if (view.kind === 'button') {
      const button = menuActionY === undefined
        ? this.button(this.root, 'Achievements', 27, 112, 154, 36, view.open, false, 17, 18)
        : this.button(this.root, 'Achievements', 35, menuActionY, 320, 54, view.open);
      if (menuActionY === undefined) {
        button.hitArea = new Rectangle(0, -9, 154, 54);
        button.children[1].x = 86;
        button.addChild(medal(18, 15.5, .68));
      }
      if (view.count) {
        const badge = button.addChild(new Container({ label: 'achievement-badge', eventMode: 'none' }));
        badge.position.set(menuActionY === undefined ? 151 : 313, 2);
        badge.addChild(new Graphics().roundRect(-14,-11,28,22,10).fill(0xa03735).stroke({color:PAPER,width:1.6}));
        this.text(badge, String(view.count), 0, 0, 15, 0xffffff, 30, true, true).anchor.set(.5);
        button.accessibleTitle = `Achievements, ${view.count} unclaimed`;
      }
      if (view.toast) {
        button.accessibleHint = `${button.accessibleTitle}. Achievement unlocked: ${view.toast.entry.title}.`;
        const x = menuActionY === undefined ? button.x + 159 : button.x + 262;
        const y = menuActionY === undefined ? button.y + 2
          : menuActionY + 94 <= LOGICAL_SCREEN.height ? menuActionY + 60 : menuActionY - 38;
        this.unlockToast(view.toast, x, y);
      }
    } else {
      this.popup = new BaublePopup(this.root, 'Achievements', this.resolution(), 'achievement-balance', () => this.book?.close());
      this.unclaimed = this.text(this.root, '', 24, 43, 12, GOLD);
      this.root.addChild(new Graphics().roundRect(24, 58, 339, 50, 16).fill(0xf5dfb9));
      const previous = this.button(this.root, '‹', 24, 58, 54, 50, () => this.turnFilter(-1));
      const next = this.button(this.root, '›', 309, 58, 54, 50, () => this.turnFilter(1));
      previous.accessibleTitle = 'Previous category';
      next.accessibleTitle = 'Next category';
      this.category = this.text(this.root, '', 194, 83, 19, BANDIT_INK, 219, true, true);
      this.category.anchor.set(.5);
      this.scroll = new BaublePopupScroll(this.root, {
        label: 'achievement', x: 20, y: LIST_TOP, width: 350, rowHeight: ROW_STEP, visibleRows: VISIBLE_ROWS,
      }, this.reducedMotion, first => this.showRows(first));
      if (!this.reducedMotion) this.collectionSparks = this.root.addChild(new RewardCoinSparks());
      this.collectionLayer = this.root.addChild(new Container({ label: 'achievement-coin-flight', eventMode: 'none' }));
      this.updateBook(view);
      globalThis.addEventListener?.('keydown', this.keyDown);
      this.root.once('destroyed', () => globalThis.removeEventListener?.('keydown', this.keyDown));
    }
  }

  static frameHeight(landscape: boolean): number {
    return landscape ? LIST_TOP + ROW_STEP + 76 : LOGICAL_SCREEN.height;
  }

  layout(landscape: boolean, viewport: Rectangle): void {
    if (!this.popup || !this.scroll) return;
    const rows = landscape ? 1 : VISIBLE_ROWS;
    if (rows !== this.visibleRows) {
      this.visibleRows = rows;
      this.firstVisible = -1;
      for (const card of this.scroll.content.removeChildren()) card.destroy({ children: true });
      this.scroll.setVisibleRows(rows);
    }
    this.popup.layout(BaubleAchievements.frameHeight(landscape), viewport);
  }

  private text(parent: Container, value: string, x: number, y: number, size: number, color = BANDIT_INK,
    width = 324, centered = false, bold = false): Text {
    const text = new Text({ text: value, resolution: this.resolution(), eventMode: 'none',
      style: { fontFamily: BANDIT_FONT, fontSize: size, lineHeight: size * 1.12, fill: color,
        fontWeight: bold ? '700' : '500', wordWrap: true, wordWrapWidth: width, align: centered ? 'center' : 'left' } });
    text.anchor.set(centered ? .5 : 0, 0);
    text.position.set(x, y);
    return parent.addChild(text);
  }

  private button(parent: Container, title: string, x: number, y: number, width: number, height: number, act?: (event: FederatedPointerEvent) => void,
    primary = false, size = 17, radius = 14): Container {
    const button = parent.addChild(new Container({ label: 'control:' + title, eventMode: act ? 'static' : 'none' }));
    button.position.set(x, y);
    button.hitArea = new Rectangle(0, 0, width, height);
    button.addChild(new Graphics().roundRect(0, 2, width, height, radius).fill({ color: 0x614936, alpha: .15 })
      .roundRect(0, 0, width, height, radius).fill(primary ? BANDIT_TEAL : PAPER)
      .stroke({ color: primary ? BANDIT_TEAL : EDGE, width: 1.3 }));
    if (title === '‹' || title === '›') {
      const chevron = button.addChild(new Graphics({label:'category-chevron', eventMode:'none'})
        .moveTo(-3.5,-6).lineTo(3.5,0).lineTo(-3.5,6)
        .stroke({color:BANDIT_INK,width:4,cap:'round',join:'round'}));
      chevron.scale.x = title === '‹' ? -1 : 1;
      chevron.position.set(width / 2, height / 2);
    } else {
      const caption = this.text(button, title, width / 2, height / 2, size, primary ? PAPER : BANDIT_INK, width - 7, true);
      caption.label = 'button-caption';
      caption.style.fontWeight = '600';
      caption.anchor.set(.5);
    }
    if (act) {
      button.accessible = true;
      button.accessibleTitle = title;
      button.cursor = 'pointer';
      button.on('pointertap', act);
    } else button.alpha = .6;
    return button;
  }

  private unlockToast(toast: NonNullable<Extract<CampaignAchievementView, {kind: 'button'}>['toast']>, x: number, y: number): void {
    const root = this.root.addChild(new Container({ label: 'achievement-toast', eventMode: 'none' }));
    root.position.set(x, y);
    root.addChild(new Graphics().roundRect(0, 2, 56, 32, 14).fill({color:0x123e36,alpha:.22})
      .roundRect(0,0,56,32,14).fill(PAPER).stroke({ color: EDGE, width: 1.4 }));
    const icon = root.addChild(baubleAchievementIcon(toast.entry.id, 27));
    icon.position.set(17, 16);
    const tick = root.addChild(new Graphics({label:'achievement-check'}));
    this.toast = {root, tick, clock: toast.clock, finished: toast.finished};
    this.update(0);
  }

  update(ms: number): void {
    this.scroll?.update(ms);
    this.collectionSparks?.advance(ms);
    if (this.flights.length || this.bounceLeft > 0) this.advanceCollection(ms);
    const toast = this.toast;
    if (!toast) return;
    const elapsed = toast.clock.elapsed += ms;
    const t = this.reducedMotion ? 1 : Math.min(1, elapsed / 240);
    const first = Math.min(1, t * 3);
    const last = Math.max(0, (t * 3 - 1) / 2);
    toast.tick.clear().moveTo(35,16).lineTo(35 + 4 * first,16 + 4 * first);
    if (last > 0) toast.tick.lineTo(39 + 9 * last,20 - 12 * last);
    toast.tick.stroke({ width: 3.4, color: 0x247449, cap: 'round', join: 'round' });
    toast.root.alpha = this.reducedMotion ? 1 : Math.max(0, Math.min(1, .6 + t, (1550 - elapsed) / 160));
    if (elapsed >= 1550) {
      this.toast = undefined;
      toast.finished();
    }
  }

  private startCollection(origin: ClaimOrigin): void {
    const count = Math.min(6, origin.coins);
    for (let i = 0; i < count; i++) {
      const glyph = this.collectionLayer.addChild(new Container({ eventMode:'none' }));
      glyph.addChild(walletCoin());
      glyph.position.set(origin.x, origin.y);
      glyph.visible = i === 0;
      const shine = glyph.addChild(new Graphics().moveTo(-5,-3).lineTo(-3,-5).lineTo(-1,-5.7)
        .stroke({color:0xfffae0,width:1.6,cap:'round'}));
      const value = Math.floor((i + 1) * origin.coins / count) - Math.floor(i * origin.coins / count);
      this.flights.push({glyph, shine, x:origin.x, y:origin.y, bend:(i % 2 ? -1 : 1) * (18 + i * 5),
        elapsed:-i * 38, value});
    }
  }

  private advanceCollection(ms: number): void {
    const wallet = this.popup!.wallet;
    this.bounceLeft = Math.max(0, this.bounceLeft - ms);
    let arrived = false;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const flight = this.flights[i];
      const before = flight.elapsed;
      flight.elapsed += ms;
      if (flight.elapsed < 0) continue;
      if (flight.elapsed >= 510) {
        this.flights.splice(i, 1);
        flight.glyph.destroy({children:true});
        this.bounceLeft = Math.max(this.bounceLeft, 165 - (flight.elapsed - 510));
        if (flight.elapsed < 610) this.collectionSparks?.contact(wallet.x, wallet.y,
          wallet.x - flight.x - 4 * flight.bend, wallet.y - flight.y + 112);
        arrived = true;
        continue;
      }
      const progress = flight.elapsed / 510;
      const t = progress * (.55 + .45 * progress);
      const arc = 4 * t * (1 - t);
      flight.glyph.visible = true;
      flight.glyph.position.set(flight.x + (wallet.x - flight.x) * t + flight.bend * arc,
        flight.y + (wallet.y - flight.y) * t - 28 * arc);
      flight.glyph.scale.set(1 + .26 * arc - .12 * t);
      flight.shine.alpha = .25 + .75 * arc;
      this.collectionSparks?.shed(flight.glyph.x, flight.glyph.y, wallet.x - flight.x + 4 * (1 - 2 * t) * flight.bend,
        wallet.y - flight.y - 112 * (1 - 2 * t), before, flight.elapsed);
    }
    if (arrived) this.refreshBalance();
    wallet.scale.set(1 + .12 * Math.sin(Math.PI * this.bounceLeft / 165));
  }

  private refreshBalance(): void {
    const travelling = this.flights.reduce((sum, flight) => sum + flight.value, 0);
    const displayed = Math.max(0, this.book!.balance - travelling);
    this.popup!.setBalance(displayed);
  }

  updateBook(book: Extract<CampaignAchievementView, {kind: 'book'}>, resetScroll = false): void {
    if (this.claimOrigin && book.collectedId === this.claimOrigin.id && !this.reducedMotion) {
      this.startCollection(this.claimOrigin);
    } else if (this.book && book.balance !== this.book.balance) {
      // Reconcile an external wallet change immediately, including any older flights.
      for (const flight of this.flights.splice(0)) flight.glyph.destroy({children:true});
      this.collectionSparks?.clear();
      this.bounceLeft = 0;
    }
    if (!book.saving) this.claimOrigin = undefined;
    this.book = book;
    this.popup!.setCloseEnabled(!book.saving);
    this.refreshBalance();
    const count = book.entries.filter(entry => entry.earned && !entry.claimed).length;
    this.unclaimed.text = count + ' unclaimed';
    this.category.text = this.filter;
    this.rows = book.entries.filter(entry => this.filter === 'All' || entry.category === this.filter).sort(compareEntries);
    this.firstVisible = -1;
    for (const card of this.scroll!.content.removeChildren()) card.destroy({ children: true });
    this.scroll!.setRows(Math.ceil(this.rows.length / COLUMNS), resetScroll);
  }

  private turnFilter(step: number): void {
    const filters = ['All', ...new Set(this.book!.entries.map(entry => entry.category))];
    this.filter = filters[(filters.indexOf(this.filter) + step + filters.length) % filters.length];
    this.updateBook(this.book!, true);
  }

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || !this.book) return;
    if (event.key === 'ArrowLeft') this.turnFilter(-1);
    else if (event.key === 'ArrowRight') this.turnFilter(1);
    else if (!this.scroll!.handleKey(event.key)) return;
    event.preventDefault();
  };

  private showRows(firstRow: number): void {
    const first = firstRow * COLUMNS;
    const cards = this.scroll!.content;
    if (first !== this.firstVisible) {
      const previous = Math.max(0, this.firstVisible);
      const previousEnd = previous + cards.children.length;
      const end = Math.min(this.rows.length, first + (this.visibleRows + 1) * COLUMNS);
      for (let i = previousEnd - 1; i >= previous; i--) {
        if (i < first || i >= end) cards.children[i - previous].destroy({children:true});
      }
      for (let i = first; i < end; i++) {
        if (i >= previous && i < previousEnd) continue;
        this.card(this.rows[i], i % COLUMNS * COLUMN_STEP, Math.floor(i / COLUMNS) * ROW_STEP, i - first);
      }
      this.firstVisible = first;
    }
  }

  private card(entry: CampaignAchievementBookEntry, x: number, y: number, index: number): void {
    const row = this.scroll!.content.addChildAt(new Container({ label: 'achievement:' + entry.id }), index);
    row.position.set(x,y);
    row.addChild(new Graphics().roundRect(1,1,CARD_WIDTH,ROW_STEP-9,14)
      .fill(entry.earned ? COMPLETE_PAPER : PAPER).stroke({color:entry.earned ? COMPLETE_EDGE : EDGE,width:1.2}));
    const icon = row.addChild(baubleAchievementIcon(entry.id, 27));
    icon.position.set(21, 21);
    const title = this.text(row, entry.title, 40, 7, 16, BANDIT_INK, 124, false, true);
    this.text(row, entry.description, 10, Math.max(39, title.y + title.height + 3), 14.5, BANDIT_INK, 151);
    if (!entry.earned) {
      const ratio = entry.progress / entry.target;
      const meter = row.addChild(new Graphics({label: 'achievement-progress'}).roundRect(11,119,148,5,2.5).fill(0xe1d6c6));
      if (ratio > 0) meter.roundRect(11,119,Math.max(4,148 * ratio),5,2.5).fill(BANDIT_TEAL);
      this.text(row, `${number.format(entry.progress)} / ${number.format(entry.target)}`, 11, 130, 14);
      appendWalletCoin(this.text(row, coinAmount(entry.coins), 139, 129, 15, GOLD, 45, true, true), `${entry.title} reward, ${spokenCoins(entry.coins)}`);
      return;
    }

    row.addChild(new Graphics({label:'achievement-complete', eventMode:'none'})
      .circle(22,132,10).fill(CHECK_GREEN)
      .moveTo(17,132).lineTo(21,136).lineTo(28,128).stroke({width:2.6,color:PAPER,cap:'round',join:'round'}));
    if (entry.claimed) {
      this.text(row, 'Claimed', 39, 121, 16, CHECK_GREEN, 69, false, true);
      appendWalletCoin(this.text(row, coinAmount(entry.coins), 139, 121, 16, GOLD, 43, true, true), `Claimed ${spokenCoins(entry.coins)} for ${entry.title}`);
      return;
    }

    const book = this.book!;
    const failed = book.failed === entry.id;
    const saving = book.saving === entry.id;
    const enabled = !book.saving && (!book.failed || failed);
    const button = this.button(row, saving ? `Saving · ${coinAmount(entry.coins)}` : failed ? 'Retry claim' : `Claim ${coinAmount(entry.coins)}`,
      40, 110, 120, 43, enabled ? event => {
        if (!this.scroll!.acceptsTap(event)) return;
        const coin = button.getChildByLabel('wallet-coin');
        const origin = coin ? this.root.toLocal({x:0,y:0}, coin) : this.root.toLocal({x:60,y:21.5}, button);
        const bottom = LIST_TOP + ROW_STEP * this.visibleRows;
        this.claimOrigin = {id:entry.id, coins:entry.coins, x:origin.x, y:Math.max(LIST_TOP, Math.min(bottom, origin.y))};
        book.claim(entry.id);
      } : undefined, true, 16);
    button.label = 'claim:' + entry.id;
    button.hitArea = new Rectangle(0, -6, 120, 54);
    const action = saving ? 'Saving' : failed ? 'Save failed. Retry claim of' : 'Claim';
    const description = `${action} ${spokenCoins(entry.coins)} for ${entry.title}`;
    if (!enabled) describeAmount(button, description);
    else button.accessibleHint = description;
    button.accessibleTitle = description;
    const caption = button.getChildByLabel('button-caption') as Text;
    if (failed) {
      caption.y = 12;
      appendWalletCoin(this.text(button, `Save failed · ${coinAmount(entry.coins)}`, 60, 23, 12, PAPER, 113, true));
    } else {
      appendWalletCoin(caption);
    }
  }
}
