import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { BufferImageSource, Container, Graphics, Rectangle, Text, Texture, type FederatedPointerEvent } from 'pixi.js';
import type { CampaignAchievementView } from '../application/CampaignBoot';
import type { CampaignAchievementBookEntry } from '../application/CampaignProgress';
import { baubleAchievementIcon } from './BaubleAchievementIcon';
import { RewardCoinSparks } from './BaubleCampaignResult';
import { gameLocale } from '../localization/GameLocale';
import { fitText } from './LocaleText';
import { BANDIT_CREAM, BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import { LOGICAL_SCREEN } from './layout';
import type { BaublePopup } from './BaublePopup';
import { BaublePopupScroll } from './BaublePopupScroll';

const EDGE = 0xd9ab61, ROW_PAPER = 0xfffcf4, COMPLETE_PAPER = 0xf0f6e8;
const BRASS_INK = 0x805425;
const CHECK_GREEN = 0x256b50;

// Opaque two-stop ramps shared across every virtual row and orientation.
function ramp(top: number, bottom: number): Texture {
  const rgba = (color: number) => [color >> 16, (color >> 8) & 255, color & 255, 255];
  return new Texture({source:new BufferImageSource({resource:new Uint8Array([...rgba(top), ...rgba(bottom)]),
    width:1, height:2, format:'rgba8unorm', scaleMode:'linear'})});
}
const panelFill = {texture:ramp(0xfffcf3,0xfaeacf), textureSpace:'local'} as const;
const claimFill = {texture:ramp(0x2d8076,BANDIT_TEAL), textureSpace:'local'} as const;
const secondaryFill = {texture:ramp(0xfffbf1,0xf0dfc0), textureSpace:'local'} as const;

function pressFeedback(button: Container): void {
  const release = () => {button.tint = 0xffffff;};
  button.on('pointerdown', () => {button.tint = 0xe1cfb1;})
    .on('pointerout', release).on('pointerup', release).on('pointerupoutside', release).on('pointercancel', release);
}
const COLUMNS = 2, COLUMN_STEP = 176, ROW_STEP = 166, CARD_WIDTH = 169;
const LIST_TOP = 112, VISIBLE_ROWS = 3;

const rank = (entry: CampaignAchievementBookEntry) => entry.claimed ? 1 : entry.earned ? 0 : 2;
function compareEntries(a: CampaignAchievementBookEntry, b: CampaignAchievementBookEntry): number {
  return rank(a) - rank(b) || (a.earned ? 0 : b.progress / b.target - a.progress / a.target);
}
// Read the displayed goal, not the stable ID or rank. Older saves can have different targets.
function achievementTitle(title: string): string {
  const [name, tier] = title.replace('Cross Key', 'Cross').split(' · ');
  const label = gameLocale.text(name);
  return tier ? label + ' · ' + gameLocale.number(Number(tier.replaceAll(',', ''))) : label;
}

function achievementGoal(description: string): string {
  const goal = description.replace('Cross Keys', 'Crosses').replace('Cross Key', 'Cross');
  if (gameLocale.language === 'en') return goal;
  const steps = goal.match(/\d+\+(?:, \d+\+)+/)?.[0];
  if (steps) {
    const sizes = steps.split(', ').map(size => gameLocale.digits(parseInt(size)) + '+');
    return gameLocale.text(goal.replace(steps, '{steps}'), {steps: sizes.join(gameLocale.rtl ? '، ' : ', ')});
  }
  const count = goal.match(/\d+(?:,\d{3})*/)?.[0];
  return count ? gameLocale.text(goal.replace(count, '{n}'), {n:gameLocale.number(Number(count.replaceAll(',', '')))})
    : gameLocale.text(goal);
}

function singleLine(text: Text, width: number, height?: number): void {
  text.style.wordWrap = false;
  fitText(text, width, height);
}

type ClaimOrigin = { id: string; coins: number; x: number; y: number };
type FlyingCoin = { glyph: Container; shine: Graphics; x: number; y: number; bend: number; elapsed: number; value: number };

function appendWalletCoin(caption: Text, description?: string, width?: number): void {
  if (description) describeAmount(caption, description);
  const coin = walletCoin();
  const gap = 5;
  if (width !== undefined) {
    singleLine(caption, width - 16 - gap);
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
    private readonly reducedMotion = false, private readonly onClaim?: () => void, private readonly starTexture?: Texture) {
    if (starTexture) this.root.once('destroyed', () => starTexture.destroy());
    if (view.kind === 'button') {
      const button = menuActionY === undefined
        ? this.button(this.root, 'Achievements', 27, 112, 154, 36, view.open, false, 17, 18)
        : this.button(this.root, 'Achievements', 35, menuActionY, 320, 54, view.open, false, 23, 9);
      if (menuActionY === undefined) {
        button.hitArea = new Rectangle(0, -9, 154, 54);
        const plate = button.children[0] as Graphics;
        plate.clear().roundRect(0, 2, 154, 36, 16).fill({color:0x916533,alpha:.29})
          .roundRect(0, 0, 154, 36, 16).fill(secondaryFill).stroke({color:EDGE,width:1});
        const caption = button.children[1] as Text;
        caption.x = 94;
        caption.style.fontSize = 16;
        caption.style.fill = BANDIT_INK;
        singleLine(caption, 111, 29);
        button.addChild(medal(18, 15.5, .68));
      }
      if (view.count) {
        const badge = button.addChild(new Container({ label: 'achievement-badge', eventMode: 'none' }));
        badge.position.set(menuActionY === undefined ? 151 : 313, 2);
        badge.addChild(new Graphics().roundRect(-14,-11,28,22,10).fill(0x9b3443).stroke({color:0xffe6b2,width:1.6}));
        const n = gameLocale.digits(view.count);
        this.text(badge, n, 0, 0, 15, 0xffffff, 30, true, true).anchor.set(.5);
        button.accessibleTitle = gameLocale.text('Achievements, {n} unclaimed', {n});
      }
      if (view.toast && !view.toast.entry.claimed) {
        const {title, coins} = view.toast.entry;
        button.accessibleHint = button.accessibleTitle + '. ' + gameLocale.text('Achievement unlocked: {title}. {amount} to claim.',
          {title:achievementTitle(title), amount:spokenCoins(coins)});
        this.unlockToast(view.toast);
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
      this.page.addChild(new Graphics().roundRect(24, 50, 339, 60, 16).fill(ROW_PAPER));
      const previous = this.button(this.page, '‹', 24, 50, 60, 60, () => this.turnFilter(-1));
      const next = this.button(this.page, '›', 303, 50, 60, 60, () => this.turnFilter(1));
      this.unclaimed = this.text(this.page, '', 194, 93, 18, BRASS_INK, 200, true);
      this.unclaimed.anchor.set(.5);
      previous.accessibleTitle = gameLocale.text('Previous category');
      next.accessibleTitle = gameLocale.text('Next category');
      this.category = this.text(this.page, '', 194, 68, 20, BANDIT_INK, 219, true, true);
      this.category.anchor.set(.5);
    }
    this.scroll = new BaublePopupScroll(this.page, {label:'achievement', x:this.landscape ? 16 : 20,
      y:this.listTop, width:this.landscape ? 410 : 350, rowHeight:this.rowHeight, visibleRows:this.visibleRows,
      prominentScrollbar:this.landscape},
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
    page.addChild(new Graphics({label:'achievement-frame'}).roundRect(x,y+3,w,h,16).fill({color:0x745233,alpha:.55})
      .roundRect(x,y,w,h,16).fill(panelFill).stroke({color:EDGE,width:1.5})
      .roundRect(x+4,y+4,w-8,h-8,12).stroke({color:EDGE,width:.8,alpha:.55}));
    page.addChild(medal(wide ? 26 : 40,wide ? 26 : 27,.72));
    const heading = this.text(page,gameLocale.text('Achievements'),wide ? 46 : 61,wide ? 12 : 14,wide ? 25 : 22,BANDIT_INK,224,false,true);
    singleLine(heading,wide ? 224 : 169,31);
    const walletPlate = page.addChild(new Graphics({eventMode:'none'}));
    const wallet = page.addChild(new Container({label:'achievement-balance',eventMode:'none'}));
    wallet.tabIndex = -1;
    const balance = this.text(wallet,'',14,0,16,BRASS_INK,95,false,true);
    balance.label = 'coin-balance';
    balance.anchor.y = .5;
    wallet.addChild(walletCoin());
    const close = page.addChild(new Container({label:'control:Close',eventMode:'static'}));
    close.position.set(wide ? 417 : 35,wide ? 26 : 612);
    close.hitArea = wide ? new Rectangle(-24,-24,48,48) : new Rectangle(0,-4,320,60);
    close.accessibleTitle = gameLocale.text('Close');
    close.accessiblePointerEvents = 'none';
    close.cursor = 'pointer';
    if (wide) close.addChild(new Graphics().circle(0,0,15).fill(secondaryFill).stroke({color:EDGE,width:1})
      .moveTo(-5,-5).lineTo(5,5).moveTo(5,-5).lineTo(-5,5).stroke({color:BRASS_INK,width:2,cap:'round'}));
    else {
      close.addChild(new Graphics().roundRect(0,0,320,52,7).fill(secondaryFill).stroke({color:EDGE,width:1.3}));
      this.text(close,close.accessibleTitle,160,26,18,BANDIT_INK,260,true,true).anchor.set(.5);
    }
    pressFeedback(close);
    close.on('pointertap',()=>{ if (!this.book?.saving) this.book?.close(); });
    if (wide) {
      const picker = this.button(page,'All categories',16,52,166,40,()=>this.toggleDropdown(),false,16,8);
      picker.label = 'achievement-filter';
      picker.hitArea = new Rectangle(0,-3,166,46);
      this.category = picker.getChildByLabel('button-caption') as Text;
      this.category.anchor.x = 0;
      this.category.x = 10;
      this.category.style.wordWrapWidth = 134;
      this.category.style.fontSize = 16;
      picker.addChild(new Graphics().moveTo(145,18).lineTo(150,23).lineTo(155,18).stroke({color:BANDIT_INK,width:1.7,cap:'round'}));
      this.unclaimed = this.text(page,'',429,62,16,BRASS_INK,120,false,true);
      this.unclaimed.anchor.x = 1;
    }
    this.popup = {wallet, setBalance: value => {
      const amount = coinAmount(value);
      if (balance.text === amount) return;
      balance.text = amount;
      singleLine(balance,wide ? 50 : 88,24);
      const center = wide ? 351 : 305;
      const plateWidth = Math.max(70, balance.width + 47);
      walletPlate.clear().roundRect(center - plateWidth / 2,13,plateWidth,28,14)
        .fill(0xf4e4c4).stroke({color:EDGE,width:.7,alpha:.65});
      wallet.position.set(center - (balance.width + 6) / 2,27);
      describeAmount(wallet,gameLocale.text('Wallet balance, {amount}', {amount: spokenCoins(value)}));
    },setCloseEnabled: enabled => {
      close.accessible = enabled;
      close.eventMode = enabled ? 'static' : 'none';
      close.alpha = enabled ? 1 : .55;
    },layout: (_height, area) => {
      if (area) backdrop.clear().rect(area.x,area.y,area.width,area.height).fill({color:0x293f36,alpha:.62});
    }};
  }

  private filters(): string[] { return ['All', ...new Set(this.book!.entries.map(entry=>entry.category))]; }

  private toggleDropdown(): void {
    if (this.dropdown) { this.dropdown.destroy({children:true}); this.dropdown = undefined; return; }
    const menu = this.dropdown = this.page.addChild(new Container({label:'achievement-filter-menu',eventMode:'static'}));
    const dismiss = menu.addChild(new Graphics({eventMode:'static'}).rect(0,0,446,319).fill({color:0xffffff,alpha:.001}));
    dismiss.on('pointertap',()=>this.toggleDropdown());
    const filters = this.filters();
    menu.addChild(new Graphics().roundRect(16,92,338,Math.ceil(filters.length / 2)*48+6,9).fill(BANDIT_CREAM).stroke({color:EDGE,width:1.3}));
    this.dropdownIndex = filters.indexOf(this.filter);
    filters.forEach((name,i)=>{
      const option = this.button(menu,name === 'All' ? 'All categories' : name,20+(i%2)*166,95+Math.floor(i/2)*48,163,46,()=>this.chooseFilter(name),false,15,5);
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
    row.addChild(new Graphics().roundRect(1,2,407,49,5).fill(entry.earned && !entry.claimed ? COMPLETE_PAPER : ROW_PAPER)
      .stroke({color:EDGE,width:.8,alpha:entry.earned && !entry.claimed ? .85 : .48})
      .circle(23,26,16.5).fill(BANDIT_CREAM).stroke({color:EDGE,width:.8}));
    row.addChild(baubleAchievementIcon(entry.id,27,this.starTexture)).position.set(23,26);
    const title = this.text(row,entry.title,46,5,15,BANDIT_INK,198,false,true);
    singleLine(title,198,20);
    const description = this.text(row,entry.description,46,0,14.5,BANDIT_INK,197);
    // Let long goals use the space beneath the progress indicator before reducing type.
    const wideGoal = description.height + title.height > 46;
    if (wideGoal) {
      singleLine(title,181,20);
      description.style.wordWrapWidth = 263;
      description.style.lineHeight = 14.5;
    }
    while (description.height + title.height > 48 && Number(description.style.fontSize) > 10) {
      description.style.fontSize = Number(description.style.fontSize) - .5;
      description.style.lineHeight = Number(description.style.fontSize);
    }
    fitText(description,wideGoal ? 263 : 197,48 - title.height);
    const gap = wideGoal ? 1 : 2;
    title.y = (53 - title.height - description.height - gap) / 2;
    description.y = title.y + title.height + gap;
    const count = this.text(row,gameLocale.number(entry.progress)+'/'+gameLocale.number(entry.target),251,wideGoal ? 4 : 13,12,BANDIT_INK,60,false,true);
    count.style.wordWrap = false;
    count.scale.set(Math.min(1, 57 / count.width));
    if (wideGoal) count.x = 308 - count.width;
    const meterWidth = wideGoal ? Math.min(42,count.x - title.x - title.width - 10) : 57;
    const meterX = wideGoal ? count.x - meterWidth - 5 : 251, meterY = wideGoal ? 11 : 34;
    const meter = row.addChild(new Graphics({label:'achievement-progress'}).roundRect(meterX,meterY,meterWidth,4,2).fill(0xe6dac3));
    if (entry.progress) meter.roundRect(meterX,meterY,Math.max(3,meterWidth*entry.progress/entry.target),4,2).fill(BANDIT_TEAL);
    if (entry.earned && !entry.claimed) this.claimButton(row,entry,316,10,87,33);
    else if (entry.claimed) {
      row.addChild(new Graphics({label:'achievement-complete'}).moveTo(336,26).lineTo(340,30).lineTo(346,21)
        .stroke({width:2,color:CHECK_GREEN,cap:'round',join:'round'}));
      singleLine(this.text(row,gameLocale.text('Claimed'),350,18,13,CHECK_GREEN,53,false,true),53,21);
    } else appendWalletCoin(this.text(row,coinAmount(entry.coins),380,17,14,BRASS_INK,30,true,true));

  }

  private text(parent: Container, value: string, x: number, y: number, size: number, color = BANDIT_INK,
    width = 324, centered = false, bold = false): Text {
    const resolution = this.landscape ? Math.min(4, Math.max(2, this.resolution(), Math.ceil(2 * this.root.scale.x))) : Math.max(2, this.resolution());
    const text = new Text({ text: value, resolution, eventMode: 'none', roundPixels:this.landscape,
      style: { fontFamily: gameLocale.fonts(), fontSize: size, lineHeight: size * 1.12, fill: color,
        fontWeight: bold ? '700' : '500', wordWrap: true, wordWrapWidth: width, align: centered ? 'center' : gameLocale.rtl ? 'right' : 'left' } });
    text.anchor.set(centered ? .5 : 0, 0);
    text.position.set(x, y);
    return parent.addChild(text);
  }

  private button(parent: Container, title: string, x: number, y: number, width: number, height: number, act?: (event: FederatedPointerEvent) => void,
    claim = false, size = 17, radius = 7): Container {
    const button = parent.addChild(new Container({ label: 'control:' + title, eventMode: act ? 'static' : 'none' }));
    button.position.set(x, y);
    button.hitArea = new Rectangle(0, 0, width, height);
    button.addChild(new Graphics().roundRect(0, 2, width, height, radius).fill({ color: 0x8e673a, alpha: .27 })
      .roundRect(0, 0, width, height, radius).fill(claim ? claimFill : secondaryFill)
      .stroke({ color: claim ? 0x2b7064 : EDGE, width: 1.3 })
      .roundRect(3, 3, width - 6, height - 6, Math.max(2, radius - 2))
      .stroke({ color: 0xfff8e6, width: .85, alpha: claim ? .29 : .9 }));
    if (title === '‹' || title === '›') {
      const chevron = button.addChild(new Graphics({label:'category-chevron', eventMode:'none'})
        .moveTo(-3.5,-6).lineTo(3.5,0).lineTo(-3.5,6)
        .stroke({color:BANDIT_INK,width:4,cap:'round',join:'round'}));
      chevron.scale.x = title === '‹' ? -1 : 1;
      chevron.position.set(width / 2, height / 2);
    } else {
      const caption = this.text(button, claim ? title : gameLocale.text(title), width / 2, height / 2, size, claim ? BANDIT_CREAM : BANDIT_INK, width - 7, true);
      caption.label = 'button-caption';
      caption.style.fontWeight = claim ? '700' : '600';
      caption.anchor.set(.5);
      if (!claim) singleLine(caption, width - 12, height - 8);
    }
    if (act) {
      button.accessible = true;
      button.accessiblePointerEvents = 'none';
      button.accessibleTitle = claim ? title : gameLocale.text(title);
      button.cursor = 'pointer';
      pressFeedback(button);
      button.on('pointertap', act);
    } else button.alpha = .6;
    return button;
  }

  private unlockToast(toast: NonNullable<Extract<CampaignAchievementView, {kind: 'button'}>['toast']>): void {
    const root = this.root.addChild(new Container({ label: 'achievement-toast', eventMode: 'none' }));
    const title = this.text(root, achievementTitle(toast.entry.title), 46, 1, 18, BANDIT_INK, 200, false, true);
    singleLine(title,170,23);
    const reward = this.text(root, gameLocale.text('{n} to claim', {n:coinAmount(toast.entry.coins)}), 67, 25, 16, BRASS_INK);
    singleLine(reward,149,19);
    const width = Math.max(165, Math.ceil(56 + title.width), Math.ceil(77 + reward.width));
    root.addChildAt(new Graphics().roundRect(0,2,width,45,17).fill({color:0x84653b,alpha:.28})
      .roundRect(0,0,width,45,17).fill(panelFill).stroke({color:EDGE,width:1.4})
      .roundRect(3,3,width-6,39,14).stroke({color:0xfffdf3,width:1})
      .circle(22,22,16).fill(0xf4e5c4).stroke({color:EDGE,width:.8}),0);
    root.addChild(baubleAchievementIcon(toast.entry.id, 27, this.starTexture)).position.set(20,21);
    root.addChild(walletCoin()).position.set(54,35);
    root.addChild(new Graphics().circle(34,35,7).fill(CHECK_GREEN).stroke({color:0xfff5dc,width:1}));
    const tick = root.addChild(new Graphics({label:'achievement-check'}));
    tick.position.set(30,35);
    tick.scale.set(.65);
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
    toast.tick.clear().moveTo(0,0).lineTo(4 * first,4 * first);
    if (last > 0) toast.tick.lineTo(4 + 8 * last,4 - 10 * last);
    toast.tick.stroke({ width: 2.8, color: BANDIT_CREAM, cap: 'round', join: 'round' });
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
    this.unclaimed.text = gameLocale.text('{n} unclaimed', {n:gameLocale.digits(count)});
    singleLine(this.unclaimed, 200, 23);
    this.category.text = gameLocale.text(this.landscape && this.filter === 'All' ? 'All categories' : this.filter);
    singleLine(this.category, this.landscape ? 132 : 211, 26);
    if (this.landscape) this.category.parent!.accessibleTitle = gameLocale.text('Filter achievements: {category}', {category:this.category.text});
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

  private card(item: CampaignAchievementBookEntry, x: number, y: number, index: number): void {
    const entry = {...item, title:achievementTitle(item.title), description:achievementGoal(item.description)};
    const row = this.scroll!.content.addChildAt(new Container({ label: 'achievement:' + entry.id }), index);
    row.position.set(x,y);
    if (this.landscape) { this.landscapeCard(row, entry); return; }
    row.addChild(new Graphics().roundRect(1,1,CARD_WIDTH,ROW_STEP-9,14)
      .fill(entry.earned ? COMPLETE_PAPER : ROW_PAPER).stroke({color:EDGE,alpha:entry.earned ? .85 : .50,width:1}));
    const icon = row.addChild(baubleAchievementIcon(entry.id, 27, this.starTexture));
    icon.position.set(21, 21);
    const title = this.text(row, entry.title, 40, 7, 16, BANDIT_INK, 124, false, true);
    fitText(title,124,39);
    const description = this.text(row, entry.description, 9, Math.max(36, title.y + title.height + 2), 17.5, BANDIT_INK, 152);
    // Keep multi-line goals above the first control, including for previously earned tiers.
    const bottom = entry.earned && !entry.claimed ? 107 : 116;
    while (description.y + description.height > bottom && Number(description.style.fontSize) > 13) {
      description.style.fontSize = Number(description.style.fontSize) - .5;
      description.style.lineHeight = Number(description.style.fontSize) * 1.08;
    }
    fitText(description,152,bottom - description.y);
    if (!entry.earned) {
      const ratio = entry.progress / entry.target;
      const meter = row.addChild(new Graphics({label: 'achievement-progress'}).roundRect(11,119,148,5,2.5).fill(0xe6dac3));
      if (ratio > 0) meter.roundRect(11,119,Math.max(4,148 * ratio),5,2.5).fill(BANDIT_TEAL);
      singleLine(this.text(row, `${gameLocale.number(entry.progress)} / ${gameLocale.number(entry.target)}`, 11, 130, 14),102,24);
      appendWalletCoin(this.text(row, coinAmount(entry.coins), 139, 129, 15, BRASS_INK, 45, true, true),
        gameLocale.text('{title} reward, {amount}', {title:entry.title, amount:spokenCoins(entry.coins)}));
      return;
    }

    row.addChild(new Graphics({label:'achievement-complete', eventMode:'none'})
      .circle(22,132,10).fill(0x347756)
      .moveTo(17,132).lineTo(21,136).lineTo(28,128).stroke({width:2.6,color:0xfff4da,cap:'round',join:'round'}));
    if (entry.claimed) {
      singleLine(this.text(row, gameLocale.text('Claimed'), 39, 121, 16, CHECK_GREEN, 69, false, true),69,25);
      appendWalletCoin(this.text(row, coinAmount(entry.coins), 139, 121, 16, BRASS_INK, 43, true, true),
        gameLocale.text('Claimed {amount} for {title}', {title:entry.title, amount:spokenCoins(entry.coins)}));
      return;
    }

    this.claimButton(row, entry, 40, 110, 120, 43);
  }

  private claimButton(row: Container, entry: CampaignAchievementBookEntry, x: number, y: number, w: number, h: number): void {
    const book = this.book!;
    const failed = book.failed === entry.id;
    const saving = book.saving === entry.id;
    const enabled = !book.saving && (!book.failed || failed);
    const n = coinAmount(entry.coins);
    const button = this.button(row, gameLocale.text(saving ? 'Saving · {n}' : failed ? 'Retry claim' : 'Claim {n}', {n}),
      x, y, w, h, enabled ? event => {
        if (!this.scroll!.acceptsTap(event)) return;
        const coin = button.getChildByLabel('wallet-coin');
        const origin = coin ? this.root.toLocal({x:0,y:0}, coin) : this.root.toLocal({x:w/2,y:h/2}, button);
        const bottom = this.listTop + this.rowHeight * this.visibleRows;
        this.claimOrigin = {id:entry.id, coins:entry.coins, x:origin.x, y:Math.max(this.listTop, Math.min(bottom, origin.y))};
        book.claim(entry.id);
      } : undefined, true, this.landscape ? 15 : 18, this.landscape ? 9 : 11);
    button.label = 'claim:' + entry.id;
    if (!enabled) button.alpha = .82;
    button.hitArea = new Rectangle(0, this.landscape ? -7 : -9, w, this.landscape ? 47 : 60);
    const action = saving ? 'Saving {amount} for {title}' : failed ? 'Save failed. Retry claim of {amount} for {title}' : 'Claim {amount} for {title}';
    const description = gameLocale.text(action, {title:entry.title, amount:spokenCoins(entry.coins)});
    if (!enabled) describeAmount(button, description);
    else button.accessibleHint = description;
    button.accessibleTitle = description;
    const caption = button.getChildByLabel('button-caption') as Text;
    if (this.landscape && (failed || saving)) {
      caption.style.fontSize = 11;
      caption.style.wordWrap = false;
    }
    if (failed) {
      singleLine(caption,w - 12,h * .48);
      caption.y = h * .28;
      appendWalletCoin(this.text(button, gameLocale.text('Save failed · {n}', {n}), w/2, h * .54, this.landscape ? 9 : 12, BANDIT_CREAM, w - 6, true), undefined, w - 10);
    } else {
      appendWalletCoin(caption, undefined, w - 10);
    }
  }
}
