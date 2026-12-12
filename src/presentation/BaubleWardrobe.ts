import { Container, Graphics } from 'pixi.js';
import { WARDROBE_CATALOG, WARDROBE_SLOTS, RED_BOW_TIE, wardrobeItem, type WardrobeItem, type WardrobeItemId, type WardrobeSlot } from '../application/CampaignWardrobeCatalog';
import type { CampaignAction, CampaignSession, CampaignSnapshot } from '../application/CampaignSession';
import type { CampaignWardrobeState } from '../application/CampaignProgress';
import { banditVignette } from './BaubleBanditHud';
import { createAccessoryThumbnail, createWardrobeAttachments } from './BaubleWardrobeAccessories';
import type { PolarArt } from './PolarArt';
import { WardrobeControl, wardrobeText } from './WardrobeControl';
import { wardrobeNewBadge } from './WardrobeEntry';

export const BAUBLE_WARDROBE_SIZE = { width: 390, height: 476 } as const;

const SLOT_LABEL = { head: 'Head', neck: 'Neck', glasses: 'Glasses', tail: 'Tail' } as const;

export function createWardrobeMenuCat(art: PolarArt) {
  const { root, cat } = banditVignette(art);
  root.label = 'wardrobe-menu-cat';
  const worn = createWardrobeAttachments('menu', {});
  root.addChild(worn.root);
  worn.fitToSprite(cat);
  return {
    root,
    setEquipped(wardrobe: CampaignWardrobeState) {
      worn.setEquipped(wardrobe.equipped);
      worn.fitToSprite(cat);
    },
  };
}

interface SaveCommand {
  run: () => Promise<CampaignAction>;
  confirmation: string;
  acknowledge?: boolean;
}

export class BaubleWardrobe {
  readonly root = new Container({ label: 'cat-wardrobe' });
  private readonly balance = wardrobeText('', 359, 26, 18, 0x613b19);
  private readonly look = wardrobeText('', 191, 107, 16, 0x245c50);
  private readonly wearing = wardrobeText('', 191, 142, 21);
  private readonly status = wardrobeText('', 195, 462, 15, 0x613b19);
  private readonly worn = createWardrobeAttachments('menu', {});
  private readonly slots = new Map<WardrobeSlot, WardrobeControl>();
  private readonly cards = new Map<WardrobeItem, WardrobeControl>();
  private readonly preview: WardrobeControl;
  private readonly primary: WardrobeControl;
  private readonly retry: WardrobeControl;
  private readonly visitNew: ReadonlySet<WardrobeItemId>;
  private readonly visitClearedThrough: number;
  private selected: WardrobeItem;
  private visitStarted = false;
  private previewing = false;
  private saving = false;
  private pending?: SaveCommand;
  private message = '';

  get savePending(): boolean { return this.saving || !!this.pending; }

  constructor(private readonly session: CampaignSession, art: PolarArt,
    private readonly onUpdate?: (snapshot: CampaignSnapshot) => void) {
    const { clearedThrough, wardrobe } = session.snapshot.progress;
    this.visitClearedThrough = clearedThrough;
    this.visitNew = new Set(wardrobe.unseen);
    this.selected = WARDROBE_CATALOG.find(item => this.visitNew.has(item.id)) ?? RED_BOW_TIE;
    const panel = new Graphics()
      .roundRect(1, 1, 388, 474, 22).fill(0xfff8eb).stroke({ color: 0xe4cead, width: 1.5 })
      .roundRect(14, 53, 362, 146, 16).fill(0xf9e4c9)
      .roundRect(245, 9, 130, 34, 17).fill(0xf6e5c4);
    const cat = art.sprite('companion_bandit', 168, 168 * 554 / 680);
    cat.position.set(99, 129);
    this.balance.anchor.x = 1;
    this.balance.label = 'coin-balance';
    this.look.label = 'outfit-mode';
    this.wearing.label = 'outfit-item';
    this.wearing.style.wordWrap = true;
    this.wearing.style.wordWrapWidth = 169;
    this.wearing.style.lineHeight = 23;
    this.status.anchor.x = .5;
    this.status.label = 'save-status';
    this.root.addChild(panel, wardrobeText('Cat Wardrobe', 17, 26, 26), this.balance, cat, this.worn.root,
      this.look, this.wearing);
    this.worn.fitToSprite(cat);

    WARDROBE_SLOTS.forEach((slot, index) => {
      const tab = new WardrobeControl('tab:' + slot, 14 + index * 92, 204, 86, 56, 18, () => {
        if (slot === this.selected.slot) return;
        const equipped = this.session.snapshot.progress.wardrobe.equipped[slot];
        this.select(equipped ? wardrobeItem(equipped)! : WARDROBE_CATALOG.find(item => item.slot === slot)!);
      });
      this.slots.set(slot, this.root.addChild(tab));
      if (WARDROBE_CATALOG.some(item => item.slot === slot && this.visitNew.has(item.id))) {
        tab.addChild(wardrobeNewBadge(68, 7));
      }
      WARDROBE_CATALOG.filter(item => item.slot === slot).forEach((item, i) => {
        const card = new WardrobeControl('item:' + item.id, 14 + i % 2 * 184, 265 + Math.floor(i / 2) * 64,
          178, 61, 17, () => this.select(item), createAccessoryThumbnail(item.id, 33));
        if (this.visitNew.has(item.id)) card.addChild(wardrobeNewBadge(155, 49));
        this.cards.set(item, this.root.addChild(card));
      });
    });
    this.preview = new WardrobeControl('preview', 14, 396, 155, 54, 18, () => {
      this.previewing = !this.previewing;
      this.message = '';
      this.refresh();
    });
    this.primary = new WardrobeControl('primary', 175, 396, 201, 54, 18, () => this.apply());
    this.retry = new WardrobeControl('retry', 175, 396, 201, 54, 18, () => {
      if (this.pending) void this.save(this.pending, true);
    });
    this.root.addChild(this.preview, this.primary, this.retry, this.status);
    this.refresh();
  }

  acknowledgeVisit(): void {
    if (this.visitStarted || !this.visitNew.size) return;
    this.visitStarted = true;
    void this.save({ run: () => this.session.acknowledgeWardrobeUnlocks(this.visitClearedThrough), confirmation: '', acknowledge: true });
  }

  private select(item: WardrobeItem): void {
    this.selected = item;
    this.previewing = false;
    this.message = '';
    this.refresh();
  }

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
    if (equipped || !unlocks.catWardrobe) this.previewing = false;
    const loadout = this.previewing ? { ...wardrobe.equipped, [item.slot]: item.id } : wardrobe.equipped;
    this.worn.setEquipped(loadout);
    this.look.text = this.previewing ? 'Previewing' : 'Saved outfit';
    const shown = loadout[item.slot];
    this.wearing.text = shown ? wardrobeItem(shown)!.label : SLOT_LABEL[item.slot] + ' slot empty';
    this.balance.text = coinBalance.toLocaleString('en') + (coinBalance === 1 ? ' coin' : ' coins');

    for (const [slot, tab] of this.slots) {
      tab.update({ caption: SLOT_LABEL[slot], selected: slot === item.slot, enabled: available,
        hint: tab.getChildByLabel('wardrobe-new') ? SLOT_LABEL[slot] + ', new items' : undefined });
    }
    for (const [entry, card] of this.cards) {
      card.visible = entry.slot === item.slot;
      if (!card.visible) { card.accessible = false; continue; }
      const price = entry.cost + ' coins';
      const deficit = entry.cost - coinBalance;
      const state = wardrobe.equipped[entry.slot] === entry.id ? 'Equipped' :
        wardrobe.owned.includes(entry.id) ? 'Owned' : clearedThrough < entry.unlockAfter ?
          'Clear Level ' + entry.unlockAfter : deficit > 0 ? 'Need ' + deficit : '';
      const detail = state ? price + ' · ' + state : price;
      const isNew = this.visitNew.has(entry.id);
      card.update({ caption: entry.label, detail, selected: entry === item, enabled: available,
        detailInset: isNew ? 36 : 0,
        hint: [entry.label, detail, isNew ? 'New' : '', entry === item ? 'Selected' : ''].filter(Boolean).join(', ') });
    }
    this.preview.update({ caption: this.previewing ? 'End preview' : 'Preview', enabled: available && !equipped,
      hint: (this.previewing ? 'End preview of ' : 'Preview ') + item.label });
    this.primary.visible = !this.pending;
    const caption = locked ? 'Clear Level ' + item.unlockAfter : !owned ? 'Buy · ' + item.cost + ' coins'
      : equipped ? 'Unequip' : current ? 'Swap' : 'Equip';
    const actionHint = owned && current && !equipped ? 'Swap ' + wardrobeItem(current)!.label + ' for ' + item.label :
      caption + ', ' + item.label;
    this.primary.update({ caption, primary: true, enabled: available && !locked && (owned || coinBalance >= item.cost), hint: actionHint });
    this.retry.visible = !!this.pending;
    this.retry.update({ caption: 'Retry save', primary: true, enabled: !this.saving });
    this.status.text = !unlocks.catWardrobe ? 'Clear Level 5 to open the Wardrobe.' : this.saving ? 'Saving…' : this.message;
    this.onUpdate?.(snapshot);
  }

  private apply(): void {
    const item = this.selected;
    const { wardrobe: { owned, equipped }, clearedThrough } = this.session.snapshot.progress;
    const wearing = equipped[item.slot] === item.id;
    const purchased = owned.includes(item.id);
    if (!purchased && clearedThrough < item.unlockAfter) return;
    const confirmation = !purchased ? 'Purchased ' : wearing ? 'Unequipped ' : equipped[item.slot] ? 'Swapped to ' : 'Equipped ';
    void this.save({
      run: () => purchased ? this.session.setWardrobeItemEquipped(item.id, !wearing) : this.session.buyWardrobeItem(item.id),
      confirmation: confirmation + item.label + '.',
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
          this.message = command.confirmation;
          this.previewing = false;
          break;
        case 'save-failed':
        case 'save-pending':
          this.offerRetry(command);
          break;
        case 'stale':
        case 'superseded':
          this.previewing = false;
          this.message = 'Outfit and wallet refreshed from another tab.';
          if (command.acknowledge && this.session.snapshot.progress.wardrobe.unseen.some(id => this.visitNew.has(id))) {
            this.offerRetry(command);
          }
          break;
        case 'insufficient-coins': this.message = 'You need more coins for this item.'; break;
        case 'wardrobe-item-locked': this.message = 'Clear Level ' + this.selected.unlockAfter + ' to buy this item.'; break;
        case 'busy':
          if (command.acknowledge) this.offerRetry(command);
          else this.message = 'A save is in progress. Try again shortly.';
          break;
        default: this.message = 'Outfit and wallet refreshed.';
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
    this.message = 'Save unconfirmed. Tap Retry save.';
  }
}

