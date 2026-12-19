import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { BufferImageSource, Container, Graphics, Rectangle, Text, Texture, type FederatedPointerEvent } from 'pixi.js';
import type { CampaignAchievementView } from '../application/CampaignBoot';
import type { CampaignAchievementBookEntry } from '../application/CampaignProgress';
import { baubleAchievementIcon } from './BaubleAchievementIcon';
import { RewardCoinSparks } from './BaubleCampaignResult';
import { BOUGH_FONT, BOUGH_GOLD, BOUGH_INK, BOUGH_PINE } from './BaubleBanditLayout';
import { LOGICAL_SCREEN } from './layout';
import type { BaublePopup } from './BaublePopup';
import { BaublePopupScroll } from './BaublePopupScroll';

const EDGE = 0xb49158, ROW_PINE = 0x123428, COMPLETE_PINE = 0x234533;
const CHECK_GREEN = 0xb9dda7;

// Opaque two-stop ramps shared across every virtual row and orientation.
function ramp(top: number, bottom: number): Texture {
  const rgba = (color: number) => [color >> 16, (color >> 8) & 255, color & 255, 255];
  return new Texture({source:new BufferImageSource({resource:new Uint8Array([...rgba(top), ...rgba(bottom)]),
    width:1, height:2, format:'rgba8unorm', scaleMode:'linear'})});
}
const panelFill = {texture:ramp(0x103629,0x061d16), textureSpace:'local'} as const;
const claimFill = {texture:ramp(0xffdf8f,0xd3a34e), textureSpace:'local'} as const;
const secondaryFill = {texture:ramp(0x173b2b,0x09251a), textureSpace:'local'} as const;

function pressFeedback(button: Container): void {
  const release = () => {button.tint = 0xffffff;};
  button.on('pointerdown', () => {button.tint = 0xb7c9b0;})
    .on('pointerout', release).on('pointerup', release).on('pointerupoutside', release).on('pointercancel', release);
}
const COLUMNS = 2, COLUMN_STEP = 176, ROW_STEP = 166, CARD_WIDTH = 169;
const LIST_TOP = 112, VISIBLE_ROWS = 3;

const rank = (entry: CampaignAchievementBookEntry) => entry.claimed ? 1 : entry.earned ? 0 : 2;
function compareEntries(a: CampaignAchievementBookEntry, b: CampaignAchievementBookEntry): number {
  return rank(a) - rank(b) || (a.earned ? 0 : b.progress / b.target - a.progress / a.target);
}
const number = new Intl.NumberFormat('en');
type ClaimOrigin = { id: string; coins: number; x: number; y: number };
type FlyingCoin = { glyph: Container; shine: Graphics; x: number; y: number; bend: number; elapsed: number; value: number };

function appendWalletCoin(caption: Text, description?: string, width?: number): void {
  if (description) describeAmount(caption, description);
  const coin = walletCoin();
  const gap = 5;
  if (width !== undefined) {
    caption.style.wordWrap = false;
    caption.scale.set(Math.min(1, (width - 16 - gap) / Math.max(1, caption.width)));
  }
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

  private page!: Container;
  private popup?: Pick<BaublePopup, 'wallet' | 'setBalance' | 'setCloseEnabled' | 'layout'>;
  private landscape = false;
  private dropdown?: Container;
  private dropdownIndex = 0;
  private get columns(): number { return this.landscape ? 1 : COLUMNS; }
  private get rowHeight(): number { return this.landscape ? 53 : ROW_STEP; }
  private get listTop(): number { return this.landscape ? 97 : LIST_TOP; }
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
    private readonly reducedMotion = false, private readonly onClaim?: () => void) {
    if (view.kind === 'button') {
      const button = menuActionY === undefined
        ? this.button(this.root, 'Achievements', 27, 112, 154, 36, view.open, false, 17, 18)
        : this.button(this.root, 'Achievements', 35, menuActionY, 320, 54, view.open, false, 23, 9);
      if (menuActionY === undefined) {
        button.hitArea = new Rectangle(0, -9, 154, 54);
        const plate = button.children[0] as Graphics;
        plate.clear().roundRect(0, 0, 154, 36, 15).fill({ color: BOUGH_PINE, alpha: .9 })
          .stroke({ color: BOUGH_GOLD, width: 1 });
        const caption = button.children[1] as Text;
        caption.x = 94;
        caption.style.fontFamily = BOUGH_FONT;
        caption.style.fontSize = 16;
        caption.style.fill = BOUGH_INK;
        button.addChild(medal(18, 15.5, .68));
      }
      if (view.count) {
        const badge = button.addChild(new Container({ label: 'achievement-badge', eventMode: 'none' }));
        badge.position.set(menuActionY === undefined ? 151 : 313, 2);
        badge.addChild(new Graphics().roundRect(-14,-11,28,22,10).fill(0x953b37).stroke({color:BOUGH_GOLD,width:1.6}));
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
      this.mountPage();
      if (!this.reducedMotion) this.collectionSparks = this.root.addChild(new RewardCoinSparks());
      this.collectionLayer = this.root.addChild(new Container({ label: 'achievement-coin-flight', eventMode: 'none' }));
      this.updateBook(view);
      globalThis.addEventListener?.('keydown', this.keyDown);
      this.root.once('destroyed', () => globalThis.removeEventListener?.('keydown', this.keyDown));
    }
  }

  private mountPage(): void {
    this.page = this.root.addChildAt(new Container(), 0);
    this.mountFrame();
    if (!this.landscape) {
      this.unclaimed = this.text(this.page, '', 24, 43, 12, BOUGH_GOLD);
      this.page.addChild(new Graphics().roundRect(24, 58, 339, 50, 16).fill(ROW_PINE));
      const previous = this.button(this.page, '‹', 24, 58, 54, 50, () => this.turnFilter(-1));
      const next = this.button(this.page, '›', 309, 58, 54, 50, () => this.turnFilter(1));
      previous.accessibleTitle = 'Previous category';
      next.accessibleTitle = 'Next category';
      this.category = this.text(this.page, '', 194, 83, 19, BOUGH_INK, 219, true, true);
      this.category.anchor.set(.5);
    }
    this.scroll = new BaublePopupScroll(this.page, {label:'achievement', x:this.landscape ? 16 : 20,
      y:this.listTop, width:this.landscape ? 410 : 350, rowHeight:this.rowHeight, visibleRows:this.visibleRows,
      prominentScrollbar:this.landscape, bough:true},
      this.reducedMotion, first => this.showRows(first));
  }

  static frameHeight(landscape: boolean): number {
    return landscape ? 319 : LOGICAL_SCREEN.height;
  }

  layout(landscape: boolean, viewport: Rectangle): void {
    if (!this.book) return;
    if (landscape !== this.landscape) {
      const firstEntry = Math.round(-this.scroll!.content.y / this.rowHeight) * this.columns;
      this.dropdown = undefined;
      this.page.destroy({children:true});
      this.landscape = landscape;
      this.visibleRows = landscape ? 4 : VISIBLE_ROWS;
      this.mountPage();
      this.updateBook(this.book);
      this.scroll!.goToRow(Math.floor(firstEntry / this.columns));
    }
    this.root.hitArea = viewport;
    this.popup!.layout(BaubleAchievements.frameHeight(landscape), viewport);
  }
  private mountFrame(): void {
    const page = this.page;
    const backdrop = page.addChild(new Graphics({eventMode:'none'}));
    const wide = this.landscape;
    const x = wide ? 0 : 8, y = wide ? 0 : 9, w = wide ? 446 : 374, h = wide ? 319 : 662;
    page.addChild(new Graphics({label:'achievement-frame'}).roundRect(x,y+3,w,h,10).fill(0x04140e)
      .roundRect(x,y,w,h,10).fill(panelFill).stroke({color:EDGE,width:1.5})
      .roundRect(x+4,y+4,w-8,h-8,7).stroke({color:BOUGH_GOLD,width:.8,alpha:.5}));
    page.addChild(medal(wide ? 26 : 40,wide ? 26 : 27,.72));
    this.text(page,'Achievements',wide ? 46 : 61,wide ? 12 : 14,wide ? 25 : 22,BOUGH_INK,224,false,true);
    const wallet = page.addChild(new Container({label:'achievement-balance',eventMode:'none'}));
    wallet.tabIndex = -1;
    const balance = this.text(wallet,'',14,0,16,BOUGH_GOLD,95,false,true);
    balance.label = 'coin-balance';
    balance.anchor.y = .5;
    wallet.addChild(walletCoin());
    const close = page.addChild(new Container({label:'control:Close',eventMode:'static'}));
    close.position.set(wide ? 417 : 35,wide ? 26 : 612);
    close.hitArea = wide ? new Rectangle(-22,-22,44,44) : new Rectangle(0,0,320,52);
    close.accessibleTitle = 'Close';
    close.accessiblePointerEvents = 'none';
    close.cursor = 'pointer';
    if (wide) close.addChild(new Graphics().circle(0,0,15).fill(secondaryFill).stroke({color:EDGE,width:1})
      .moveTo(-5,-5).lineTo(5,5).moveTo(5,-5).lineTo(-5,5).stroke({color:BOUGH_GOLD,width:2,cap:'round'}));
    else {
      close.addChild(new Graphics().roundRect(0,0,320,52,7).fill(secondaryFill).stroke({color:EDGE,width:1.3}));
      this.text(close,'Close',160,26,18,BOUGH_INK,260,true,true).anchor.set(.5);
    }
    pressFeedback(close);
    close.on('pointertap',()=>{ if (!this.book?.saving) this.book?.close(); });
    if (wide) {
      const picker = this.button(page,'All categories',16,56,137,31,()=>this.toggleDropdown(),false,13,8);
      picker.label = 'achievement-filter';
      this.category = picker.getChildByLabel('button-caption') as Text;
      this.category.anchor.x = 0;
      this.category.x = 10;
      this.category.style.wordWrapWidth = 105;
      this.category.style.fontSize = 13.5;
      picker.addChild(new Graphics().moveTo(115,13).lineTo(120,18).lineTo(125,13).stroke({color:BOUGH_INK,width:1.7,cap:'round'}));
      this.unclaimed = this.text(page,'',429,62,13,BOUGH_GOLD,120,false,true);
      this.unclaimed.anchor.x = 1;
    }
    this.popup = {wallet, setBalance: value => {
      balance.text = coinAmount(value);
      wallet.position.set((wide ? 351 : 305) - (balance.width + 6) / 2,27);
      describeAmount(wallet,'Wallet balance, ' + spokenCoins(value));
    },setCloseEnabled: enabled => {
      close.accessible = enabled;
      close.eventMode = enabled ? 'static' : 'none';
      close.alpha = enabled ? 1 : .55;
    },layout: (_height, area) => {
      if (area) backdrop.clear().rect(area.x,area.y,area.width,area.height).fill({color:0x03170f,alpha:.72});
    }};
  }

  private filters(): string[] { return ['All', ...new Set(this.book!.entries.map(entry=>entry.category))]; }

  private toggleDropdown(): void {
    if (this.dropdown) { this.dropdown.destroy({children:true}); this.dropdown = undefined; return; }
    const menu = this.dropdown = this.page.addChild(new Container({label:'achievement-filter-menu',eventMode:'static'}));
    const dismiss = menu.addChild(new Graphics({eventMode:'static'}).rect(0,0,446,319).fill({color:0xffffff,alpha:.001}));
    dismiss.on('pointertap',()=>this.toggleDropdown());
    const filters = this.filters();
    menu.addChild(new Graphics().roundRect(16,87,166,filters.length*27+6,9).fill(BOUGH_PINE).stroke({color:EDGE,width:1.3}));
    this.dropdownIndex = filters.indexOf(this.filter);
    filters.forEach((name,i)=>{
      const option = this.button(menu,name === 'All' ? 'All categories' : name,20,90+i*27,158,27,()=>this.chooseFilter(name),false,13,5);
      option.label = 'category-option:' + name;
      option.getChildAt(0).alpha = name === this.filter ? 1 : .15;
    });
  }

  private chooseFilter(name: string): void {
    this.toggleDropdown();
    this.filter = name;
    this.updateBook(this.book!,true);
  }

  private landscapeCard(row: Container, entry: CampaignAchievementBookEntry): void {
    row.addChild(new Graphics().roundRect(1,2,407,49,5).fill(entry.earned && !entry.claimed ? COMPLETE_PINE : ROW_PINE)
      .stroke({color:EDGE,width:.8,alpha:entry.earned && !entry.claimed ? .85 : .48})
      .circle(23,26,16.5).fill(BOUGH_PINE).stroke({color:EDGE,width:.8}));
    row.addChild(baubleAchievementIcon(entry.id,27)).position.set(23,26);
    const title = this.text(row,entry.title,46,5,15,BOUGH_INK,198,false,true);
    const description = this.text(row,entry.description,46,0,12.5,BOUGH_INK,197);
    while (description.height + title.height > 46 && Number(description.style.fontSize) > 10) {
      description.style.fontSize = Number(description.style.fontSize) - .5;
      description.style.lineHeight = Number(description.style.fontSize) * 1.08;
    }
    title.y = Math.max(1,(53-title.height-description.height-2)/2);
    description.y = title.y + title.height + 2;
    const count = this.text(row,number.format(entry.progress)+'/'+number.format(entry.target),251,13,12,BOUGH_INK,60,false,true);
    if (count.width > 57 || count.height > 18) { count.style.wordWrap = false; count.scale.set(Math.min(1,57/count.width)); }
    const meter = row.addChild(new Graphics({label:'achievement-progress'}).roundRect(251,34,57,4,2).fill(0x3e5541));
    if (entry.progress) meter.roundRect(251,34,Math.max(3,57*entry.progress/entry.target),4,2).fill(BOUGH_GOLD);
    if (entry.earned && !entry.claimed) this.claimButton(row,entry,316,10,87,33);
    else if (entry.claimed) {
      row.addChild(new Graphics({label:'achievement-complete'}).moveTo(336,26).lineTo(340,30).lineTo(346,21)
        .stroke({width:2,color:CHECK_GREEN,cap:'round',join:'round'}));
      this.text(row,'Claimed',350,18,13,CHECK_GREEN,53,false,true);
    } else appendWalletCoin(this.text(row,coinAmount(entry.coins),380,17,14,BOUGH_GOLD,30,true,true));

  }

  private text(parent: Container, value: string, x: number, y: number, size: number, color = BOUGH_INK,
    width = 324, centered = false, bold = false): Text {
    const resolution = this.landscape ? Math.min(4, Math.max(2, this.resolution(), Math.ceil(2 * this.root.scale.x))) : Math.max(2, this.resolution());
    const text = new Text({ text: value.replace(/\bCross Keys?\b/g, match => match.endsWith('s') ? 'Crosses' : 'Cross'), resolution, eventMode: 'none', roundPixels:this.landscape,
      style: { fontFamily: BOUGH_FONT, fontSize: size, lineHeight: size * 1.12, fill: color,
        fontWeight: bold ? '700' : '500', wordWrap: true, wordWrapWidth: width, align: centered ? 'center' : 'left' } });
    text.anchor.set(centered ? .5 : 0, 0);
    text.position.set(x, y);
    return parent.addChild(text);
  }

  private button(parent: Container, title: string, x: number, y: number, width: number, height: number, act?: (event: FederatedPointerEvent) => void,
    claim = false, size = 17, radius = 7): Container {
    const button = parent.addChild(new Container({ label: 'control:' + title, eventMode: act ? 'static' : 'none' }));
    button.position.set(x, y);
    button.hitArea = new Rectangle(0, 0, width, height);
    button.addChild(new Graphics().roundRect(0, 2, width, height, radius).fill({ color: 0x03130a, alpha: .42 })
      .roundRect(0, 0, width, height, radius).fill(claim ? claimFill : secondaryFill)
      .stroke({ color: claim ? BOUGH_GOLD : EDGE, width: 1.3 })
      .roundRect(3, 3, width - 6, height - 6, Math.max(2, radius - 2))
      .stroke({ color: BOUGH_GOLD, width: .7, alpha: .22 }));
    if (title === '‹' || title === '›') {
      const chevron = button.addChild(new Graphics({label:'category-chevron', eventMode:'none'})
        .moveTo(-3.5,-6).lineTo(3.5,0).lineTo(-3.5,6)
        .stroke({color:BOUGH_INK,width:4,cap:'round',join:'round'}));
      chevron.scale.x = title === '‹' ? -1 : 1;
      chevron.position.set(width / 2, height / 2);
    } else {
      const caption = this.text(button, title, width / 2, height / 2, size, claim ? BOUGH_PINE : BOUGH_INK, width - 7, true);
      caption.label = 'button-caption';
      caption.style.fontWeight = '700';
      caption.anchor.set(.5);
    }
    if (act) {
      button.accessible = true;
      button.accessiblePointerEvents = 'none';
      button.accessibleTitle = title;
      button.cursor = 'pointer';
      pressFeedback(button);
      button.on('pointertap', act);
    } else button.alpha = .6;
    return button;
  }

  private unlockToast(toast: NonNullable<Extract<CampaignAchievementView, {kind: 'button'}>['toast']>, x: number, y: number): void {
    const root = this.root.addChild(new Container({ label: 'achievement-toast', eventMode: 'none' }));
    root.position.set(x, y);
    root.addChild(new Graphics().roundRect(0, 2, 56, 32, 14).fill({color:0x123e36,alpha:.22})
      .roundRect(0,0,56,32,14).fill(BOUGH_PINE).stroke({ color: EDGE, width: 1.4 }));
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
    toast.tick.stroke({ width: 3.4, color: CHECK_GREEN, cap: 'round', join: 'round' });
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
    if (this.claimOrigin && book.collectedId === this.claimOrigin.id && !book.saving) {
      this.onClaim?.();
      if (!this.reducedMotion) this.startCollection(this.claimOrigin);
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
    this.category.text = this.landscape && this.filter === 'All' ? 'All categories' : this.filter;
    if (this.landscape) this.category.parent!.accessibleTitle = 'Filter achievements: ' + this.category.text;
    this.rows = book.entries.filter(entry => this.filter === 'All' || entry.category === this.filter).sort(compareEntries);
    this.firstVisible = -1;
    for (const card of this.scroll!.content.removeChildren()) card.destroy({ children: true });
    this.scroll!.setRows(Math.ceil(this.rows.length / this.columns), resetScroll);
  }

  private turnFilter(step: number): void {
    const filters = this.filters();
    this.filter = filters[(filters.indexOf(this.filter) + step + filters.length) % filters.length];
    this.updateBook(this.book!, true);
  }

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || !this.book) return;
    if (this.dropdown) {
      const filters = this.filters();
      if (event.key === 'Escape') this.toggleDropdown();
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        this.dropdownIndex = (this.dropdownIndex + (event.key === 'ArrowDown' ? 1 : -1) + filters.length) % filters.length;
        filters.forEach((name,i)=>{this.dropdown!.getChildByLabel('category-option:'+name)!.getChildAt(0).alpha = i === this.dropdownIndex ? 1 : .15;});
      } else if (event.key === 'Enter') this.chooseFilter(filters[this.dropdownIndex]);
      else return;
      event.preventDefault();
      return;
    }
    if (event.key === 'Escape') { if (!this.book.saving) this.book.close(); event.preventDefault(); return; }
    if (event.key === 'ArrowLeft') this.turnFilter(-1);
    else if (event.key === 'ArrowRight') this.turnFilter(1);
    else if (!this.scroll!.handleKey(event.key)) return;
    event.preventDefault();
  };

  private showRows(firstRow: number): void {
    const first = firstRow * this.columns;
    const cards = this.scroll!.content;
    if (first !== this.firstVisible) {
      const previous = Math.max(0, this.firstVisible);
      const previousEnd = previous + cards.children.length;
      const end = Math.min(this.rows.length, first + (this.visibleRows + 1) * this.columns);
      for (let i = previousEnd - 1; i >= previous; i--) {
        if (i < first || i >= end) cards.children[i - previous].destroy({children:true});
      }
      for (let i = first; i < end; i++) {
        if (i >= previous && i < previousEnd) continue;
        this.card(this.rows[i], i % this.columns * COLUMN_STEP, Math.floor(i / this.columns) * this.rowHeight, i - first);
      }
      this.firstVisible = first;
    }
  }

  private card(entry: CampaignAchievementBookEntry, x: number, y: number, index: number): void {
    const row = this.scroll!.content.addChildAt(new Container({ label: 'achievement:' + entry.id }), index);
    row.position.set(x,y);
    if (this.landscape) { this.landscapeCard(row, entry); return; }
    row.addChild(new Graphics().roundRect(1,1,CARD_WIDTH,ROW_STEP-9,14)
      .fill(entry.earned ? COMPLETE_PINE : ROW_PINE).stroke({color:EDGE,alpha:entry.earned ? .85 : .50,width:1}));
    const icon = row.addChild(baubleAchievementIcon(entry.id, 27));
    icon.position.set(21, 21);
    const title = this.text(row, entry.title, 40, 7, 16, BOUGH_INK, 124, false, true);
    this.text(row, entry.description, 10, Math.max(39, title.y + title.height + 3), 14.5, BOUGH_INK, 151);
    if (!entry.earned) {
      const ratio = entry.progress / entry.target;
      const meter = row.addChild(new Graphics({label: 'achievement-progress'}).roundRect(11,119,148,5,2.5).fill(0x3e5541));
      if (ratio > 0) meter.roundRect(11,119,Math.max(4,148 * ratio),5,2.5).fill(BOUGH_GOLD);
      this.text(row, `${number.format(entry.progress)} / ${number.format(entry.target)}`, 11, 130, 14);
      appendWalletCoin(this.text(row, coinAmount(entry.coins), 139, 129, 15, BOUGH_GOLD, 45, true, true), `${entry.title} reward, ${spokenCoins(entry.coins)}`);
      return;
    }

    row.addChild(new Graphics({label:'achievement-complete', eventMode:'none'})
      .circle(22,132,10).fill(0x346342)
      .moveTo(17,132).lineTo(21,136).lineTo(28,128).stroke({width:2.6,color:BOUGH_GOLD,cap:'round',join:'round'}));
    if (entry.claimed) {
      this.text(row, 'Claimed', 39, 121, 16, CHECK_GREEN, 69, false, true);
      appendWalletCoin(this.text(row, coinAmount(entry.coins), 139, 121, 16, BOUGH_GOLD, 43, true, true), `Claimed ${spokenCoins(entry.coins)} for ${entry.title}`);
      return;
    }

    this.claimButton(row, entry, 40, 110, 120, 43);
  }

  private claimButton(row: Container, entry: CampaignAchievementBookEntry, x: number, y: number, w: number, h: number): void {
    const book = this.book!;
    const failed = book.failed === entry.id;
    const saving = book.saving === entry.id;
    const enabled = !book.saving && (!book.failed || failed);
    const button = this.button(row, saving ? `Saving · ${coinAmount(entry.coins)}` : failed ? 'Retry claim' : `Claim ${coinAmount(entry.coins)}`,
      x, y, w, h, enabled ? event => {
        if (!this.scroll!.acceptsTap(event)) return;
        const coin = button.getChildByLabel('wallet-coin');
        const origin = coin ? this.root.toLocal({x:0,y:0}, coin) : this.root.toLocal({x:w/2,y:h/2}, button);
        const bottom = this.listTop + this.rowHeight * this.visibleRows;
        this.claimOrigin = {id:entry.id, coins:entry.coins, x:origin.x, y:Math.max(this.listTop, Math.min(bottom, origin.y))};
        book.claim(entry.id);
      } : undefined, true, this.landscape ? 13 : 16, this.landscape ? 5 : 8);
    button.label = 'claim:' + entry.id;
    if (!enabled) button.alpha = .82;
    button.hitArea = new Rectangle(0, this.landscape ? -4 : -6, w, this.landscape ? h + 8 : 54);
    const action = saving ? 'Saving' : failed ? 'Save failed. Retry claim of' : 'Claim';
    const description = `${action} ${spokenCoins(entry.coins)} for ${entry.title}`;
    if (!enabled) describeAmount(button, description);
    else button.accessibleHint = description;
    button.accessibleTitle = description;
    const caption = button.getChildByLabel('button-caption') as Text;
    if (this.landscape && (failed || saving)) {
      caption.style.fontSize = 11;
      caption.style.wordWrap = false;
    }
    if (failed) {
      caption.scale.set(Math.min(1, (w - 12) / caption.width));
      caption.y = h * .28;
      appendWalletCoin(this.text(button, `Save failed · ${coinAmount(entry.coins)}`, w/2, h * .54, this.landscape ? 9 : 12, BOUGH_PINE, w - 6, true), undefined, w - 10);
    } else {
      appendWalletCoin(caption, undefined, w - 10);
    }
  }
}
