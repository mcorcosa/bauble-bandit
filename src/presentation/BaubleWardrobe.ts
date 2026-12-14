import { Container, Graphics, type FederatedPointerEvent } from 'pixi.js';
import { WARDROBE_CATALOG, WARDROBE_SLOTS, RED_BOW_TIE, wardrobeItem, type WardrobeItem, type WardrobeItemId, type WardrobeSlot } from '../application/CampaignWardrobeCatalog';
import type { CampaignAction, CampaignSession, CampaignSnapshot } from '../application/CampaignSession';
import type { CampaignWardrobeState } from '../application/CampaignProgress';
import { CAT_WARDROBE_ENABLED } from '../application/campaignFeatures';
import { banditVignette } from './BaubleBanditHud';
import { coinAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { createAccessoryThumbnail, createWardrobeAttachments } from './BaubleWardrobeAccessories';
import type { PolarArt } from './PolarArt';
import { WardrobeControl, wardrobeText } from './WardrobeControl';
import { wardrobeNewBadge } from './WardrobeEntry';
import { BaublePopup } from './BaublePopup';
import { BaublePopupScroll } from './BaublePopupScroll';

const SLOT_LABEL = { head: 'Head', neck: 'Neck', glasses: 'Glasses', tail: 'Tail' } as const;
const WARDROBE_ROW_HEIGHT = 86;
const VISIBLE_ROWS = 3;

export function createWardrobeMenuCat(art: PolarArt) {
  const { root, cat } = banditVignette(art);
  root.label = 'wardrobe-menu-cat';
  const worn = CAT_WARDROBE_ENABLED ? createWardrobeAttachments('menu', {}) : undefined;
  if (worn) {
    root.addChild(worn.root);
    worn.fitToSprite(cat);
  }
  return {
    root,
    setEquipped(wardrobe: CampaignWardrobeState) {
      if (!worn) return;
      worn.setEquipped(wardrobe.equipped);
      worn.fitToSprite(cat);
    },
  };
}

interface SaveCommand {
  run: () => Promise<CampaignAction>;
  confirmation: string;
  spent?: number;
  acknowledge?: boolean;
}

export class BaubleWardrobe {
  readonly root = new Container({ label: 'cat-wardrobe' });
  private readonly popup: BaublePopup;
  private readonly scroll: BaublePopupScroll;
  private readonly wearing = wardrobeText('', 191, 146, 20);
  private readonly category = wardrobeText('', 195, 231, 21, 0x245c50);
  private readonly status = wardrobeText('', 195, 596, 15, 0x613b19);
  private readonly statusCoin = walletCoin();
  private readonly worn = createWardrobeAttachments('menu', {});
  private readonly cards = new Map<WardrobeItem, { control: WardrobeControl; row: number }>();
  private readonly previous: WardrobeControl;
  private readonly next: WardrobeControl;
  private readonly primary: WardrobeControl;
  private readonly retry: WardrobeControl;
  private readonly visitNew: ReadonlySet<WardrobeItemId>;
  private readonly visitClearedThrough: number;
  private selected: WardrobeItem;
  private visitStarted = false;
  private saving = false;
  private pending?: SaveCommand;
  private message?: { text: string; coins?: number; spoken?: string };

  get savePending(): boolean { return this.saving || !!this.pending; }

  constructor(private readonly session: CampaignSession, art: PolarArt,
    private readonly onUpdate?: (snapshot: CampaignSnapshot, pending: boolean) => void, close: () => void = () => {},
    reducedMotion = false, resolution = 2) {
    const { clearedThrough, wardrobe } = session.snapshot.progress;
    this.visitClearedThrough = clearedThrough;
    this.visitNew = new Set(wardrobe.unseen);
    this.selected = WARDROBE_CATALOG.find(item => this.visitNew.has(item.id)) ??
      wardrobeItem(wardrobe.equipped.neck) ?? RED_BOW_TIE;
    this.popup = new BaublePopup(this.root, 'Cat Wardrobe', resolution, 'wardrobe-wallet', close);
    const panel = new Graphics()
      .roundRect(20, 58, 350, 140, 16).fill(0xf9e4c9)
      .roundRect(20, 205, 350, 52, 16).fill(0xf5dfb9);
    const cat = art.sprite('companion_bandit', 168, 168 * 554 / 680);
    cat.position.set(103, 133);
    this.category.label = 'wardrobe-category';
    this.category.anchor.x = .5;
    this.category.accessibleType = 'section';
    this.category.accessiblePointerEvents = 'none';
    this.category.accessible = true;
    this.category.tabIndex = -1;
    this.wearing.label = 'outfit-item';
    this.wearing.style.wordWrap = true;
    this.wearing.style.wordWrapWidth = 169;
    this.wearing.style.lineHeight = 23;
    this.status.anchor.x = .5;
    this.status.label = 'save-status';
    this.status.accessibleType = 'section';
    this.status.accessiblePointerEvents = 'none';
    this.status.tabIndex = -1;
    this.statusCoin.scale.set(.82);
    this.root.addChild(panel, cat, this.worn.root,
      wardrobeText('Saved outfit', 191, 109, 16, 0x245c50), this.wearing, this.category);
    this.worn.fitToSprite(cat);

    this.previous = this.root.addChild(new WardrobeControl('category-previous', 20, 205, 56, 52, 31, () => this.turnCategory(-1)));
    this.next = this.root.addChild(new WardrobeControl('category-next', 314, 205, 56, 52, 31, () => this.turnCategory(1)));
    this.scroll = new BaublePopupScroll(this.root, {
      label: 'wardrobe', x: 20, y: 265, width: 350, rowHeight: WARDROBE_ROW_HEIGHT, visibleRows: VISIBLE_ROWS,
    }, reducedMotion, () => this.updateCardAccessibility());
    WARDROBE_SLOTS.forEach(slot => {
      WARDROBE_CATALOG.filter(item => item.slot === slot).forEach((item, row) => {
        const card = new WardrobeControl('item:' + item.id, 0, row * WARDROBE_ROW_HEIGHT,
          350, WARDROBE_ROW_HEIGHT - 8, 19, event => this.activateCard(item, event), createAccessoryThumbnail(item.id, 36));
        if (this.visitNew.has(item.id)) {
          const badge = card.addChild(wardrobeNewBadge(103, 65, 35));
          badge.scale.set(.8);
        }
        this.cards.set(item, { control: this.scroll.content.addChild(card), row });
      });
    });
    this.primary = new WardrobeControl('primary', 20, 531, 350, 52, 18, () => this.apply());
    this.retry = new WardrobeControl('retry', 20, 531, 350, 52, 18, () => {
      if (this.pending) void this.save(this.pending, true);
    });
    this.root.addChild(this.primary, this.retry, this.statusCoin, this.status);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.keyDown);
      this.root.once('destroyed', () => window.removeEventListener('keydown', this.keyDown));
    }
    this.refresh();
    this.updateRows();
  }

  update(ms: number): void { this.scroll.update(ms); }

  acknowledgeVisit(): void {
    if (this.visitStarted || !this.visitNew.size) return;
    this.visitStarted = true;
    void this.save({ run: () => this.session.acknowledgeWardrobeUnlocks(this.visitClearedThrough), confirmation: '', acknowledge: true });
  }

  private select(item: WardrobeItem): void {
    const categoryChanged = this.selected.slot !== item.slot;
    this.selected = item;
    this.message = undefined;
    this.refresh();
    if (categoryChanged) this.updateRows();
  }

  private activateCard(item: WardrobeItem, event: FederatedPointerEvent): void {
    if (!this.scroll.acceptsTap(event) || this.savePending) return;
    this.select(item);
    if (this.session.snapshot.progress.wardrobe.equipped[item.slot] === item.id) this.apply();
  }

  private updateRows(): void {
    this.scroll.setRows(WARDROBE_CATALOG.filter(item => item.slot === this.selected.slot).length, true);
  }

  private updateCardAccessibility(): void {
    for (const { control, row } of this.cards.values()) {
      control.accessible = control.visible && control.eventMode === 'static' && this.scroll.isRowVisible(row);
    }
  }

  private categoryAt(step: number): WardrobeSlot {
    return WARDROBE_SLOTS[(WARDROBE_SLOTS.indexOf(this.selected.slot) + step + WARDROBE_SLOTS.length) % WARDROBE_SLOTS.length];
  }

  private turnCategory(step: number): void {
    if (this.savePending) return;
    const slot = this.categoryAt(step);
    const equipped = this.session.snapshot.progress.wardrobe.equipped[slot];
    this.select(wardrobeItem(equipped) ?? WARDROBE_CATALOG.find(item => item.slot === slot)!);
  }

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || this.savePending) return;
    if (event.key === 'ArrowLeft') this.turnCategory(-1);
    else if (event.key === 'ArrowRight') this.turnCategory(1);
    else if (!this.scroll.handleKey(event.key)) return;
    event.preventDefault();
  };

  refresh(): void {
    if (this.root.destroyed) return;
    const snapshot = this.session.snapshot;
    const { wardrobe, coinBalance, unlocks, clearedThrough } = snapshot.progress;
    const item = this.selected;
    const owned = wardrobe.owned.includes(item.id);
    const locked = !owned && clearedThrough < item.unlockAfter;
    const current = wardrobe.equipped[item.slot];
    const equipped = current === item.id;
    const available = unlocks.catWardrobe && !this.savePending;
    this.worn.setEquipped(wardrobe.equipped);
    this.wearing.text = current ? wardrobeItem(current)!.label : SLOT_LABEL[item.slot] + ' slot empty';
    this.popup.setBalance(coinBalance);
    this.popup.setCloseEnabled(!this.savePending);

    this.category.text = SLOT_LABEL[item.slot];
    this.category.accessibleHint = this.category.text + ' category';
    this.category._accessibleDiv?.setAttribute('aria-label', this.category.accessibleHint);
    this.previous.update({ caption: '‹', enabled: available, hint: 'Previous category, ' + SLOT_LABEL[this.categoryAt(-1)] });
    this.next.update({ caption: '›', enabled: available, hint: 'Next category, ' + SLOT_LABEL[this.categoryAt(1)] });
    for (const [entry, { control: card }] of this.cards) {
      card.visible = entry.slot === item.slot;
      if (!card.visible) { card.accessible = false; continue; }
      const state = wardrobe.equipped[entry.slot] === entry.id ? 'Equipped' :
        wardrobe.owned.includes(entry.id) ? 'Bought' : clearedThrough < entry.unlockAfter ? 'Locked' : 'Unlocked';
      const amount = state === 'Unlocked' ? entry.cost : undefined;
      const isNew = this.visitNew.has(entry.id);
      card.update({ caption: entry.label, itemState: state, amount, selected: entry === item, enabled: available,
        hint: [entry.label, state, amount !== undefined ? spokenCoins(amount) : '',
          isNew ? 'New' : '', entry === item ? 'Selected' : '', state === 'Equipped' ? 'Activate to unequip' : ''].filter(Boolean).join(', ') });
    }
    this.updateCardAccessibility();
    this.primary.visible = !this.pending && !equipped;
    const caption = locked ? '' : !owned ? 'Buy and equip'
      : current ? 'Swap' : 'Equip';
    const cost = !locked && !owned ? item.cost : undefined;
    const actionHint = locked ? item.label + ', Locked' :
      owned && current && !equipped ? 'Swap ' + wardrobeItem(current)!.label + ' for ' + item.label :
        caption + ', ' + item.label + (cost === undefined ? '' : ', ' + spokenCoins(cost));
    this.primary.update({ caption, amount: cost, locked, primary: true, enabled: available && !equipped && !locked && (owned || coinBalance >= item.cost),
      hint: actionHint });
    this.retry.visible = !!this.pending;
    this.retry.update({ caption: 'Retry save', primary: true, enabled: !this.saving });
    const shortfall = cost === undefined ? 0 : Math.max(0, cost - coinBalance);
    this.showStatus(this.saving ? { text: 'Saving…' } : this.message ??
      (shortfall ? this.shortfall(shortfall) : undefined));
    this.onUpdate?.(snapshot, this.savePending);
  }

  private shortfall(coins: number) {
    return { text: coinAmount(coins) + ' more needed', coins, spoken: spokenCoins(coins) + ' more needed' };
  }

  private showStatus(status: BaubleWardrobe['message']): void {
    const showCoin = status?.coins !== undefined;
    this.status.text = status?.text ?? '';
    this.status.accessible = !!status;
    this.status.accessibleHint = status?.spoken ?? this.status.text;
    this.status._accessibleDiv?.setAttribute('aria-label', this.status.accessibleHint);
    this.status.scale.set(1);
    if (this.status.width > 330) this.status.scale.set(330 / this.status.width);
    this.status.x = 195 + (showCoin ? 10 : 0);
    this.statusCoin.visible = showCoin;
    this.statusCoin.position.set(this.status.x - this.status.width / 2 - 11, this.status.y);
  }

  private apply(): void {
    const item = this.selected;
    const { wardrobe: { owned, equipped }, clearedThrough } = this.session.snapshot.progress;
    const wearing = equipped[item.slot] === item.id;
    const purchased = owned.includes(item.id);
    if (!purchased && clearedThrough < item.unlockAfter) return;
    const confirmation = wearing ? 'Unequipped ' : purchased && equipped[item.slot] ? 'Swapped to ' : 'Equipped ';
    void this.save({
      run: () => purchased ? this.session.setWardrobeItemEquipped(item.id, !wearing) : this.session.buyWardrobeItem(item.id),
      confirmation: confirmation + item.label + '.',
      spent: purchased ? undefined : item.cost,
    });
  }

  private async save(command: SaveCommand, retry = false): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    this.refresh();
    try {
      let result = retry ? await this.session.retryPendingSave() : await command.run();
      if (retry && result.status === 'not-applicable') result = await command.run();
      this.pending = undefined;
      switch (result.status) {
        case 'saved':
          this.message = command.acknowledge ? undefined : command.spent === undefined ? { text: command.confirmation } : {
            text: coinAmount(command.spent) + ' spent · ' + command.confirmation,
            coins: command.spent,
            spoken: spokenCoins(command.spent) + ' spent. ' + command.confirmation,
          };
          break;
        case 'save-failed':
        case 'save-pending':
          this.offerRetry(command);
          break;
        case 'stale':
        case 'superseded':
          this.message = { text: 'Outfit and wallet refreshed from another tab.' };
          if (command.acknowledge && this.session.snapshot.progress.wardrobe.unseen.some(id => this.visitNew.has(id))) {
            this.offerRetry(command);
          }
          break;
        case 'insufficient-coins':
          this.message = this.shortfall(this.selected.cost - this.session.snapshot.progress.coinBalance);
          break;
        case 'wardrobe-item-locked': this.message = undefined; break;
        case 'busy':
          if (command.acknowledge) this.offerRetry(command);
          else this.message = { text: 'A save is in progress. Try again shortly.' };
          break;
        default: this.message = { text: 'Outfit and wallet refreshed.' };
      }
    } catch {
      this.offerRetry(command);
    } finally {
      this.saving = false;
      this.refresh();
    }
  }

  private offerRetry(command: SaveCommand): void {
    this.pending = command;
    this.message = { text: 'Save unconfirmed. Tap Retry save.' };
  }
}

