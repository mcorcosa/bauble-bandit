import { Assets, CanvasTextMetrics, Container, FillGradient, Rectangle, Text, Texture, TextureSource } from 'pixi.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../src/application/campaignFeatures', () => ({ CAT_WARDROBE_ENABLED: true }));
import { decodeCampaignSave, type CampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { WARDROBE_CATALOG, type WardrobeItemId, type WardrobeSlot } from '../src/application/CampaignWardrobeCatalog';
import { createCampaignAttempt, type CampaignLevelId } from '../src/domain';
import { campaignAttemptRevision } from '../src/domain/campaignDifficulty';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { BaubleWardrobe } from '../src/presentation/BaubleWardrobe';
import { PolarArt } from '../src/presentation/PolarArt';
import { campaignTopControls } from '../src/presentation/BaubleBoosterTray';
import { BaublePopupScroll } from '../src/presentation/BaublePopupScroll';

const art = new PolarArt({ version: 1, nominalDensity: 2, assets: [
  { id: 'companion_bandit', file: '', width: 680, height: 554, anchor: [.5, .5] },
] }, { companion_bandit: Texture.EMPTY });
beforeEach(() => {
  vi.spyOn(Assets, 'load').mockResolvedValue({ width: 1280, height: 1344, source: new TextureSource({ width: 1280, height: 1344 }) });
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => vi.restoreAllMocks());

async function fixture(clearedThrough: number, loseAcknowledgement = false, seenThrough = 5, bonusCoins = 0) {
  const state = createCampaignAttempt((clearedThrough + 1) as CampaignLevelId);
  const migrated = decodeCampaignSave({ version: 2, levelDefinitionVersion: campaignAttemptRevision(state),
    revision: 320, clearedThrough, attempt: { id: 320, state, shifts: [] },
    wardrobe: { bowTieOwned: true, bowTieEquipped: true }, attemptCosmeticWrites: 0 });
  let saved: CampaignSave = { ...migrated, bonusCoins, wardrobe: { ...migrated.wardrobe, seenThrough } };
  let receipt = '';
  const store: CampaignStore = {
    read: async () => structuredClone(saved),
    commit: vi.fn(async (revision, id, next) => {
      if (revision === saved.revision) {
        saved = decodeCampaignSave(structuredClone(next));
        receipt = id;
        if (loseAcknowledgement) { loseAcknowledgement = false; throw Error('Acknowledgement lost'); }
      }
      return { status: id === receipt ? 'committed' as const : 'stale' as const, save: saved };
    }),
  };
  const session = await CampaignSession.open(store);
  const view = new BaubleWardrobe(session, art);
  const widget = (id: string) => view.root.getChildByLabel(id, true)!;
  const text = (id: string) => (widget(id) as Text).text;
  const tap = (id: string) => widget(id).emit('pointertap', {} as never);
  const category = () => text('wardrobe-category').toLowerCase();
  function openCategory(slot: WardrobeSlot) {
    for (let i = 0; i < 4 && category() !== slot; i++) tap('category-next');
    expect(category()).toBe(slot);
  }
  async function commit() {
    tap('primary');
    await vi.waitFor(() => expect(view.savePending).toBe(false));
  }
  function accessoryIds() {
    return widget('wardrobe-attachments').children.map(child => child.label.replace('wardrobe-accessory-', '')).sort();
  }
  return { session, store, view, widget, text, tap, commit, accessoryIds, category, openCategory };
}

test('wraps the category selector and keeps the actual outfit while browsing a locked card', async () => {
  const f = await fixture(5);
  try {
    const before = f.session.snapshot;
    f.openCategory('head');
    f.tap('category-previous');
    expect(f.category()).toBe('tail');
    f.tap('category-next');
    expect(f.category()).toBe('head');
    for (const entry of WARDROBE_CATALOG) {
      f.openCategory(entry.slot);
      const card = f.widget('item:' + entry.id);
      expect(card.accessibleTitle).toContain(entry.label);
      expect(card.accessibleTitle).toContain(entry.id === 'red-bow-tie' ? 'Equipped' : 'Locked');
      expect(card.getChildByLabel('coin-amount')?.visible).toBe(false);
    }
    f.openCategory('neck');
    f.tap('item:evergreen-scarf');
    const locked = f.widget('item:evergreen-scarf');
    expect(locked.accessibleTitle).toContain('Evergreen Scarf, Locked');
    expect(locked.accessibleTitle).not.toContain('48');
    expect(locked.getChildByLabel('wardrobe-padlock')?.visible).toBe(true);
    expect(locked.getChildByLabel('item-state')?.visible).toBe(false);
    expect(locked.getChildByLabel('equip-tick')?.visible).toBe(false);
    const action = f.widget('primary');
    expect(action.accessibleTitle).toBe('Evergreen Scarf, Locked');
    expect(action.eventMode).toBe('none');
    expect(action.getChildByLabel('wardrobe-padlock')?.visible).toBe(true);
    expect((action.getChildByLabel('caption') as Text).text).toBe('');
    expect(f.view.root.getChildByLabel('preview')).toBeNull();
    expect(f.accessoryIds()).toEqual(['red-bow-tie']);
    expect(f.session.snapshot).toEqual(before);
    expect(f.store.commit).not.toHaveBeenCalled();
  } finally { f.view.root.destroy({ children: true }); }
});

test('recovers the buy-and-equip receipt, then swaps and reloads a four-slot outfit', async () => {
  const f = await fixture(100, true);
  try {
    f.openCategory('head');
    f.tap('item:stocking-cap');
    expect(f.accessoryIds()).toEqual(['red-bow-tie']);
    const newCap = f.widget('item:stocking-cap');
    expect(newCap.accessibleTitle).toContain('Unlocked, 125 coins');
    expect(newCap.getChildByLabel('wallet-coin')?.visible).toBe(true);
    f.tap('primary');
    await vi.waitFor(() => expect(f.widget('retry').visible).toBe(true));
    expect(f.view.savePending).toBe(true);
    expect(f.widget('retry').accessibleHint).toBe('Retry save');
    f.tap('retry');
    await vi.waitFor(() => expect(f.text('save-status')).toBe('125 spent · Equipped Stocking Cap.'));
    expect(f.text('coin-balance')).toBe('1,775');
    expect(f.accessoryIds()).toEqual(['red-bow-tie', 'stocking-cap']);
    expect(newCap.getChildByLabel('wallet-coin')?.visible).toBe(false);
    const picks = ['lookout-specs', 'stolen-star', 'evergreen-scarf'] as const satisfies readonly WardrobeItemId[];
    for (const id of picks) {
      const item = WARDROBE_CATALOG.find(entry => entry.id === id)!;
      f.openCategory(item.slot);
      f.tap('item:' + item.id);
      await f.commit();
      expect(f.widget('primary').visible).toBe(false);
      expect(f.widget('item:' + id).accessibleTitle).toContain('Activate to unequip');
    }
    const bow = f.widget('item:red-bow-tie');
    expect(bow.accessibleTitle).toContain('Bought');
    expect(bow.getChildByLabel('wallet-coin')?.visible).toBe(false);
    const equipped = { head: 'stocking-cap', neck: 'evergreen-scarf', glasses: 'lookout-specs', tail: 'stolen-star' };
    expect(f.accessoryIds()).toEqual(Object.values(equipped).sort());
    const reopened = await CampaignSession.open(f.store);
    expect(reopened.snapshot.progress).toMatchObject({ coinBalance: 1370, wardrobe: { equipped } });
    const revision = reopened.snapshot.revision;
    f.tap('item:evergreen-scarf');
    await vi.waitFor(() => expect(f.view.savePending).toBe(false));
    expect(f.text('save-status')).toBe('Unequipped Evergreen Scarf.');
    expect(f.text('coin-balance')).toBe('1,370');
    expect(f.session.snapshot.revision).toBe(revision + 1);
    expect(f.session.snapshot.progress.wardrobe.equipped).toEqual({ head: 'stocking-cap', glasses: 'lookout-specs', tail: 'stolen-star' });
    expect((await CampaignSession.open(f.store)).snapshot).toEqual(f.session.snapshot);
  } finally { f.view.root.destroy({ children: true }); }
});

test('retries an unconfirmed visit once and keeps its badges while blocking an affordable locked purchase', async () => {
  const f = await fixture(18, true);
  try {
    const before = f.session.snapshot;
    const acknowledge = vi.spyOn(f.session, 'acknowledgeWardrobeUnlocks');
    const paperBadge = f.widget('item:paper-party-crown').getChildByLabel('wardrobe-new');
    expect(paperBadge).toBeTruthy();
    f.view.acknowledgeVisit();
    expect(f.view.savePending).toBe(true);
    f.view.acknowledgeVisit();
    await vi.waitFor(() => expect(f.widget('retry').visible).toBe(true));
    expect(f.widget('category-next').eventMode).toBe('none');
    expect(f.session.snapshot).toEqual(before);
    f.tap('retry');
    await vi.waitFor(() => expect(f.view.savePending).toBe(false));
    expect(acknowledge.mock.calls).toEqual([[18]]);
    expect(f.store.commit).toHaveBeenCalledTimes(2);
    expect(f.widget('item:paper-party-crown').getChildByLabel('wardrobe-new')).toBe(paperBadge);
    const after = await CampaignSession.open(f.store);
    expect(after.snapshot.progress.wardrobe.unseen).toEqual([]);
    expect(after.snapshot.progress.coinBalance).toBe(before.progress.coinBalance);
    f.openCategory('neck');
    f.tap('item:evergreen-scarf');
    expect(before.progress.coinBalance).toBeGreaterThan(120);
    expect(f.widget('primary').getChildByLabel('wardrobe-padlock')?.visible).toBe(true);
    f.tap('primary');
    expect(f.store.commit).toHaveBeenCalledTimes(2);
  } finally { f.view.root.destroy({ children: true }); }
});

test('scrolls the Wardrobe with row snapping and a drag never unequips the item under the finger', async () => {
  const f = await fixture(48);
  try {
    f.openCategory('neck');
    const viewport = f.widget('wardrobe-scroll');
    const cards = viewport.children[0];
    const last = f.widget('item:jingle-collar');
    expect(last.accessible).toBe(false);
    const touch = (type: 'pointerdowncapture' | 'globalpointermove' | 'pointerup', y: number, timeStamp: number) =>
      viewport.emit(type, { type, pointerId: 1, timeStamp, global: viewport.toGlobal({ x: 70, y }) } as never);
    touch('pointerdowncapture', 210, 0);
    touch('globalpointermove', 150, 100);
    expect(cards.y).toBe(-60);
    touch('pointerup', 150, 110);
    f.tap('item:red-bow-tie');
    expect(f.store.commit).not.toHaveBeenCalled();
    f.view.update(500);
    expect(cards.y).toBe(-86);
    expect(last.accessible).toBe(true);
    touch('pointerdowncapture', 125, 800);
    touch('pointerup', 125, 820);
    f.tap('item:red-bow-tie');
    await vi.waitFor(() => expect(f.session.snapshot.progress.wardrobe.equipped.neck).toBeUndefined());
    expect(f.store.commit).toHaveBeenCalledOnce();
    f.openCategory('head');
    expect(cards.y).toBeCloseTo(0);
    expect(f.widget('control:Close').y).toBeGreaterThan(viewport.y);
    expect(f.widget('wardrobe-wallet').x).toBeGreaterThan(195);
  } finally { f.view.root.destroy({ children: true }); }
});

test.each([
  [8, 'glasses', 'bandit-eye-mask', 'Black Bandit Mask', 90, 'frost-frames'],
  [12, 'head', 'black-beanie', 'Black Beanie', 95, 'bauble-crown'],
] as const)('Level %i shows a new offer and makes all four %s rows reachable', async (level, slot, id, label, price, lastId) => {
  const f = await fixture(level, false, level - 1, 50);
  try {
    expect(f.category()).toBe(slot);
    const newCard = f.widget('item:' + id);
    const last = f.widget('item:' + lastId);
    const viewport = f.widget('wardrobe-scroll');
    const cards = viewport.children[0];
    expect(cards.children.filter(card => card.visible)).toHaveLength(4);
    expect(newCard.accessible).toBe(true);
    expect(newCard.accessibleTitle).toBe(`${label}, Unlocked, ${price} coins, New, Selected`);
    expect(newCard.getChildByLabel('wardrobe-new')?.visible).toBe(true);
    expect(last.accessible).toBe(false);
    viewport.emit('wheel', { deltaY: 100, deltaMode: 0 } as never);
    expect(cards.y).toBe(-86);
    expect(last.accessible).toBe(true);
    f.tap('item:' + lastId);
    expect(last.accessibleTitle).toContain('Locked, Selected');
    viewport.emit('wheel', { deltaY: -100, deltaMode: 0 } as never);
    f.tap('item:' + id);
    f.view.acknowledgeVisit();
    await vi.waitFor(() => expect(f.view.savePending).toBe(false));
    expect(f.session.snapshot.progress.wardrobe.unseen).toEqual([]);
    expect(newCard.getChildByLabel('wardrobe-new')?.visible).toBe(true);
    const balance = f.session.snapshot.progress.coinBalance;
    await f.commit();
    expect(f.session.snapshot.progress.coinBalance).toBe(balance - price);
    expect(newCard.accessibleTitle).toContain('Equipped');
    const reloaded = await CampaignSession.open(f.store);
    expect(reloaded.snapshot.progress.wardrobe.equipped[slot]).toBe(id);
    expect(reloaded.snapshot.progress.wardrobe.unseen).toEqual([]);
  } finally { f.view.root.destroy({ children: true }); }
});

test('normalizes pixel wheel deltas by popup scale and handles a detached viewport', () => {
  const root = new Container();
  root.scale.set(.5);
  const scroll = new BaublePopupScroll(root, { label: 'test', x: 0, y: 0, width: 100, rowHeight: 86, visibleRows: 3 }, true);
  scroll.setRows(5);
  const viewport = root.getChildByLabel('test-scroll')!;
  try {
    viewport.emit('wheel', { deltaY: 18, deltaMode: 0 } as never);
    expect(scroll.content.y).toBe(-36);
    viewport.removeFromParent();
    viewport.emit('wheel', { deltaY: 18, deltaMode: 0 } as never);
    expect(scroll.content.y).toBe(-54);
  } finally {
    viewport.destroy({ children: true });
    root.destroy({ children: true });
  }
});

test('puts Wardrobe beside Pause and Sound with three independent phone-width targets', () => {
  vi.spyOn(FillGradient.prototype, 'buildGradient').mockImplementation(function(this: FillGradient) {
    this.texture ??= new Texture({ source: new TextureSource({ width: 256, height: 1 }) });
  });
  const root = new Container();
  const pause = vi.fn(), toggle = vi.fn(), open = vi.fn();
  try {
    campaignTopControls(root, pause, () => true, toggle, true, { hasNew: true, open });
    const utilities = root.getChildByLabel('campaign-utilities')!;
    const buttons = ['Pause', 'Sound on', 'Wardrobe'].map(name => utilities.getChildByLabel('control:' + name)!);
    const rects = buttons.map(button => {
      button.emit('pointertap', {} as never);
      const hit = button.hitArea as Rectangle;
      const topLeft = root.toLocal({ x: hit.left, y: hit.top }, button);
      const bottomRight = root.toLocal({ x: hit.right, y: hit.bottom }, button);
      return { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y };
    });
    expect(rects).toEqual([213, 267, 321].map(x => ({ x, y: 0, width: 54, height: 54 })));
    for (const { width, height } of rects) {
      expect(Math.min(width, height) * 320 / 390).toBeGreaterThan(44);
    }
    expect(buttons[2].getChildByLabel('wardrobe-new')).toBeTruthy();
    for (const callback of [pause, toggle, open]) expect(callback).toHaveBeenCalledOnce();
  } finally { root.destroy({ children: true }); }
});
