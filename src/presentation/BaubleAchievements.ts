import { Container, Graphics, Rectangle, Text, type FederatedPointerEvent, type FederatedWheelEvent } from 'pixi.js';
import type { CampaignAchievementView } from '../application/CampaignBoot';
import type { CampaignAchievementBookEntry } from '../application/CampaignProgress';
import { baubleAchievementIcon } from './BaubleAchievementIcon';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import { LOGICAL_SCREEN } from './layout';

const PAPER = 0xfff8e9, EDGE = 0xd8bc90, GOLD = 0x86551b;
const LIST_TOP = 158, LIST_HEIGHT = 499;
const COLUMNS = 2, COLUMN_STEP = 176, ROW_STEP = 166, CARD_WIDTH = 169;
const COMPLETE_EDGE = 0x80a888, COMPLETE_PAPER = 0xe9f3df, CHECK_GREEN = 0x247449;
const rank = (entry: CampaignAchievementBookEntry) => entry.claimed ? 1 : entry.earned ? 0 : 2;
function compareEntries(a: CampaignAchievementBookEntry, b: CampaignAchievementBookEntry): number {
  return rank(a) - rank(b) || (a.earned ? 0 : b.progress / b.target - a.progress / a.target);
}
const number = new Intl.NumberFormat('en');
type ClaimOrigin = { id: string; coins: number; x: number; y: number };
type FlyingCoin = { glyph: Container; shine: Graphics; x: number; y: number; bend: number; elapsed: number; value: number };

function walletCoin(): Graphics {
  return new Graphics({ label: 'wallet-coin', eventMode: 'none' })
    .circle(0, .6, 8).fill(0xc38331)
    .circle(0, -.5, 7.6).fill(0xffdb7d).stroke({ color: 0xbb7a2c, width: 1 })
    .circle(0, -.5, 5.5).stroke({ color: 0xd89538, width: .9 })
    .poly([0,-4.5, 1.4,-1.7, 4,-.5, 1.4,.8, 0,3.5, -1.4,.8, -4,-.5, -1.4,-1.7]).fill(0xb77b2d);
}

function appendWalletCoin(caption: Text): void {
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

/** A sibling of the current route, so the board and any shop or Wardrobe preview remain mounted. */
export class BaubleAchievements {
  readonly root = new Container({ label: 'campaign-achievements' });

  private viewport!: Container;
  private cards!: Container;
  private thumb!: Graphics;
  private rows: readonly CampaignAchievementBookEntry[] = [];
  private filter = 'All';
  private scrollY = 0;
  private firstVisible = -1;
  private drag?: { pointer: number; x: number; y: number; offset: number };
  private dragged = false;
  private book?: Extract<CampaignAchievementView, { kind: 'book' }>;
  private claimOrigin?: ClaimOrigin;
  private collectionLayer!: Container;
  private readonly flights: FlyingCoin[] = [];
  private wallet!: Container;
  private balanceText!: Text;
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
      this.root.eventMode = 'static';
      this.root.hitArea = new Rectangle(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height);
      this.viewport = new Container({ label: 'achievement-scroll', eventMode: 'static' });
      this.cards = new Container();
      this.thumb = new Graphics({ eventMode: 'none' });
      this.collectionLayer = new Container({ label: 'achievement-coin-flight', eventMode: 'none' });
      this.updateBook(view);
      globalThis.addEventListener?.('keydown', this.keyDown);
      this.root.once('destroyed', () => globalThis.removeEventListener?.('keydown', this.keyDown));
    }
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

  private button(parent: Container, title: string, x: number, y: number, width: number, height: number, act?: () => void,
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
    this.bounceLeft = Math.max(0, this.bounceLeft - ms);
    let arrived = false;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const flight = this.flights[i];
      flight.elapsed += ms;
      if (flight.elapsed < 0) continue;
      if (flight.elapsed >= 510) {
        this.flights.splice(i, 1);
        flight.glyph.destroy({children:true});
        this.bounceLeft = Math.max(this.bounceLeft, 165 - (flight.elapsed - 510));
        arrived = true;
        continue;
      }
      const progress = flight.elapsed / 510;
      const t = progress * (.55 + .45 * progress);
      const arc = 4 * t * (1 - t);
      flight.glyph.visible = true;
      flight.glyph.position.set(flight.x + (this.wallet.x - flight.x) * t + flight.bend * arc,
        flight.y + (this.wallet.y - flight.y) * t - 28 * arc);
      flight.glyph.scale.set(1 + .26 * arc - .12 * t);
      flight.shine.alpha = .25 + .75 * arc;
    }
    if (arrived) this.refreshBalance();
    this.wallet.scale.set(1 + .12 * Math.sin(Math.PI * this.bounceLeft / 165));
  }

  private refreshBalance(): void {
    const travelling = this.flights.reduce((sum, flight) => sum + flight.value, 0);
    this.balanceText.text = number.format(Math.max(0, this.book!.balance - travelling));
  }

  updateBook(book: Extract<CampaignAchievementView, {kind: 'book'}>): void {
    this.collectionLayer.removeFromParent();
    if (this.claimOrigin && book.collectedId === this.claimOrigin.id && !this.reducedMotion) {
      this.startCollection(this.claimOrigin);
    } else if (this.book && book.balance !== this.book.balance) {
      // Reconcile an external wallet change immediately, including any older flights.
      for (const flight of this.flights.splice(0)) flight.glyph.destroy({children:true});
      this.bounceLeft = 0;
    }
    if (!book.saving) this.claimOrigin = undefined;
    this.book = book;
    this.viewport.removeFromParent();
    this.cards.removeFromParent();
    this.thumb.removeFromParent();
    this.viewport.mask = null;
    this.viewport.removeAllListeners();
    for (const child of this.root.removeChildren()) child.destroy({children:true});
    this.root.addChild(new Graphics().rect(0,0,390,680).fill({color:0x113c36,alpha:.78})
      .roundRect(8,10,374,660,23).fill(0xffefd7).stroke({color:EDGE,width:1.5}));
    this.text(this.root, 'Achievements', 23, 24, 27, BANDIT_INK, 242, false, true);
    const count = book.entries.filter(entry => entry.earned && !entry.claimed).length;
    const countLabel = this.text(this.root, `${count} unclaimed  ·`, 24, 61, 16, GOLD, 180);
    this.wallet = this.root.addChild(new Container({ label:'achievement-balance', eventMode:'none' }));
    this.balanceText = this.text(this.wallet, number.format(book.balance), -13, 0, 16, GOLD);
    this.balanceText.anchor.set(1,.5);
    this.wallet.position.set(countLabel.x + countLabel.width + 6 + this.balanceText.width + 13, countLabel.y + countLabel.height / 2);
    this.wallet.addChild(walletCoin());
    this.refreshBalance();
    this.button(this.root, 'Close', 282, 24, 79, 54, book.saving ? undefined : book.close);
    this.root.addChild(new Graphics().roundRect(24,93,339,54,18).fill(0xf5dfb9));
    const previous = this.button(this.root, '‹', 24, 93, 54, 54, () => this.turnFilter(-1));
    const next = this.button(this.root, '›', 309, 93, 54, 54, () => this.turnFilter(1));
    previous.accessibleTitle = 'Previous category';
    next.accessibleTitle = 'Next category';
    this.text(this.root, this.filter, 194, 120, 19, BANDIT_INK, 219, true, true).anchor.set(.5);
    this.rows = book.entries.filter(entry => this.filter === 'All' || entry.category === this.filter).sort(compareEntries);
    this.viewport.position.set(20, LIST_TOP);
    this.viewport.hitArea = new Rectangle(0, 0, 350, LIST_HEIGHT);
    this.root.addChild(this.viewport);
    this.viewport.addChild(this.cards);
    const clip = this.root.addChild(new Graphics().rect(20,LIST_TOP,350,LIST_HEIGHT).fill(0xffffff));
    this.viewport.mask = clip;
    this.root.addChild(this.thumb);
    this.root.addChild(this.collectionLayer);
    this.viewport.on('wheel', (event: FederatedWheelEvent) => {
      const units = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? LIST_HEIGHT : 1 / this.root.scale.y;
      this.scrollTo(this.scrollY + event.deltaY * units);
    });
    this.viewport.on('pointerdowncapture', (event: FederatedPointerEvent) => {
      const p = this.viewport.toLocal(event.global);
      this.dragged = false;
      this.drag = {pointer:event.pointerId, x:p.x, y:p.y, offset:this.scrollY};
    });
    this.viewport.on('globalpointermove', (event: FederatedPointerEvent) => {
      const drag = this.drag;
      if (!drag || drag.pointer !== event.pointerId) return;
      const p = this.viewport.toLocal(event.global);
      if (Math.hypot(p.y - drag.y, p.x - drag.x) > 5) this.dragged = true;
      if (this.dragged) this.scrollTo(drag.offset + drag.y - p.y);
    });
    const release = (event: FederatedPointerEvent) => { if (this.drag?.pointer === event.pointerId) this.drag = undefined; };
    this.viewport.on('pointerup', release).on('pointerupoutside', release).on('pointercancel', release);
    this.firstVisible = -1;
    this.scrollTo(this.scrollY);
  }

  private turnFilter(step: number): void {
    const filters = ['All', ...new Set(this.book!.entries.map(entry => entry.category))];
    this.filter = filters[(filters.indexOf(this.filter) + step + filters.length) % filters.length];
    this.scrollY = 0;
    this.updateBook(this.book!);
  }

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || !this.book) return;
    switch (event.key) {
      case 'ArrowDown': this.scrollTo(this.scrollY + 45); break;
      case 'ArrowUp': this.scrollTo(this.scrollY - 45); break;
      case 'PageDown': this.scrollTo(this.scrollY + LIST_HEIGHT - 30); break;
      case 'PageUp': this.scrollTo(this.scrollY - LIST_HEIGHT + 30); break;
      case 'Home': this.scrollTo(0); break;
      case 'End': this.scrollTo(Infinity); break;
      case 'ArrowLeft': this.turnFilter(-1); break;
      case 'ArrowRight': this.turnFilter(1); break;
      case 'Escape': this.book.close(); break;
      default: return;
    }
    event.preventDefault();
  };

  private scrollTo(offset: number): void {
    const height = Math.max(LIST_HEIGHT, Math.ceil(this.rows.length / COLUMNS) * ROW_STEP - 8);
    this.scrollY = Math.max(0, Math.min(height - LIST_HEIGHT, offset));
    const first = Math.floor(this.scrollY / ROW_STEP) * COLUMNS;
    this.cards.y = -this.scrollY;
    if (first !== this.firstVisible) {
      this.firstVisible = first;
      for (const child of this.cards.removeChildren()) child.destroy({children:true});
      const end = Math.min(this.rows.length, first + (Math.ceil(LIST_HEIGHT / ROW_STEP) + 1) * COLUMNS);
      for (let i = first; i < end; i++) this.card(this.rows[i], i % COLUMNS * COLUMN_STEP, Math.floor(i / COLUMNS) * ROW_STEP);
    }
    this.thumb.clear();
    if (height > LIST_HEIGHT) {
      const length = Math.max(24, LIST_HEIGHT * LIST_HEIGHT / height);
      this.thumb.roundRect(372, LIST_TOP, 3, LIST_HEIGHT, 1.5).fill(0xe4ccaa)
        .roundRect(372, LIST_TOP + (LIST_HEIGHT - length) * this.scrollY / (height - LIST_HEIGHT), 3, length, 1.5).fill(0x937956);
    }
  }

  private card(entry: CampaignAchievementBookEntry, x: number, y: number): void {
    const row = this.cards.addChild(new Container({ label: 'achievement:' + entry.id }));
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
      appendWalletCoin(this.text(row, number.format(entry.coins), 139, 129, 15, GOLD, 45, true, true));
      return;
    }

    row.addChild(new Graphics({label:'achievement-complete', eventMode:'none'})
      .circle(22,132,10).fill(CHECK_GREEN)
      .moveTo(17,132).lineTo(21,136).lineTo(28,128).stroke({width:2.6,color:PAPER,cap:'round',join:'round'}));
    if (entry.claimed) {
      this.text(row, 'Claimed', 39, 121, 16, CHECK_GREEN, 69, false, true);
      appendWalletCoin(this.text(row, number.format(entry.coins), 139, 121, 16, GOLD, 43, true, true));
      return;
    }

    const book = this.book!;
    const failed = book.failed === entry.id;
    const saving = book.saving === entry.id;
    const enabled = !book.saving && (!book.failed || failed);
    const button = this.button(row, saving ? `Saving · ${entry.coins}` : failed ? 'Retry claim' : `Claim ${entry.coins}`,
      40, 110, 120, 43, enabled ? () => {
        if (this.dragged) return;
        const coin = button.getChildByLabel('wallet-coin');
        const origin = coin ? this.root.toLocal({x:0,y:0}, coin) : this.root.toLocal({x:60,y:21.5}, button);
        this.claimOrigin = {id:entry.id, coins:entry.coins, x:origin.x, y:Math.max(LIST_TOP, Math.min(LIST_TOP + LIST_HEIGHT, origin.y))};
        book.claim(entry.id);
      } : undefined, true, 16);
    button.label = 'claim:' + entry.id;
    button.hitArea = new Rectangle(0, -6, 120, 54);
    button.accessibleTitle = `${failed ? 'Retry' : 'Claim'} ${entry.coins} coins for ${entry.title}`;
    const caption = button.getChildByLabel('button-caption') as Text;
    if (failed) {
      caption.y = 12;
      appendWalletCoin(this.text(button, `Save failed · ${entry.coins}`, 60, 23, 12, PAPER, 113, true));
    } else {
      appendWalletCoin(caption);
    }
  }
}
