import { Assets, CanvasTextMetrics, Text, Texture, TextureSource } from 'pixi.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { decodeCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { WARDROBE_CATALOG, type WardrobeItemId } from '../src/application/CampaignWardrobeCatalog';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { BaubleWardrobe } from '../src/presentation/BaubleWardrobe';
import { PolarArt } from '../src/presentation/PolarArt';

const art = new PolarArt({ version: 1, nominalDensity: 2, assets: [
  { id: 'companion_bandit', file: '', width: 680, height: 554, anchor: [.5, .5] },
] }, { companion_bandit: Texture.EMPTY });
beforeEach(() => {
  vi.spyOn(Assets, 'load').mockResolvedValue({ source: new TextureSource({ width: 1280, height: 896 }) });
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => vi.restoreAllMocks());

async function fixture(clearedThrough: number, loseAcknowledgement = false) {
  let saved = decodeCampaignSave({ version: 2, levelDefinitionVersion: 1, revision: 320, clearedThrough, attempt: null,
    wardrobe: { bowTieOwned: true, bowTieEquipped: true }, attemptCosmeticWrites: 0 });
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
  const widget = (id: string) => view.root.getChildByLabel(id)!;
  const text = (id: string) => (widget(id) as Text).text;
  const tap = (id: string) => widget(id).emit('pointertap', {} as never);
  async function commit() {
    tap('primary');
    await vi.waitFor(() => expect(view.savePending).toBe(false));
  }
  function accessoryIds() {
    return widget('wardrobe-attachments').children.map(child => child.label.replace('wardrobe-accessory-', '')).sort();
  }
  return { session, store, view, widget, text, tap, commit, accessoryIds };
}

test('browses every tab and previews an unaffordable swap without changing the saved look or wallet', async () => {
  const f = await fixture(5);
  try {
    const before = f.session.snapshot;
    for (const entry of WARDROBE_CATALOG) {
      f.tap('tab:' + entry.slot);
      f.tap('item:' + entry.id);
      expect(f.widget('item:' + entry.id).accessibleTitle).toContain(entry.label);
      expect(f.widget('primary').accessible).toBe(entry.id === 'red-bow-tie');
    }
    f.tap('tab:neck');
    f.tap('item:evergreen-scarf');
    expect(f.widget('item:evergreen-scarf').accessibleTitle).toContain('Need 120');
    f.tap('preview');
    expect(f.accessoryIds()).toEqual(['evergreen-scarf']);
    f.tap('preview');
    expect(f.accessoryIds()).toEqual(['red-bow-tie']);
    expect(f.session.snapshot).toEqual(before);
    expect(f.store.commit).not.toHaveBeenCalled();
  } finally { f.view.root.destroy({ children: true }); }
});

test('recovers the purchase receipt, then equips, swaps, and reloads a four-slot outfit', async () => {
  const f = await fixture(50, true);
  try {
    f.tap('tab:head');
    f.tap('item:stocking-cap');
    f.tap('preview');
    expect(f.accessoryIds()).toEqual(['red-bow-tie', 'stocking-cap']);
    f.tap('primary');
    await vi.waitFor(() => expect(f.widget('retry').visible).toBe(true));
    expect(f.view.savePending).toBe(true);
    expect(f.widget('retry').accessibleHint).toBe('Retry save');
    f.tap('retry');
    await vi.waitFor(() => expect(f.text('save-status')).toBe('Purchased Stocking Cap.'));
    expect(f.text('coin-balance')).toBe('775 coins');
    expect(f.accessoryIds()).toEqual(['red-bow-tie']);
    await f.commit();
    const picks = ['lookout-specs', 'stolen-star', 'evergreen-scarf'] as const satisfies readonly WardrobeItemId[];
    for (const id of picks) {
      const item = WARDROBE_CATALOG.find(entry => entry.id === id)!;
      f.tap('tab:' + item.slot);
      f.tap('item:' + item.id);
      await f.commit();
      if (item.slot === 'neck') expect(f.widget('primary').accessibleHint).toBe('Swap Red Bow Tie for Evergreen Scarf');
      await f.commit();
    }
    const equipped = { head: 'stocking-cap', neck: 'evergreen-scarf', glasses: 'lookout-specs', tail: 'stolen-star' };
    expect(f.accessoryIds()).toEqual(Object.values(equipped).sort());
    const reopened = await CampaignSession.open(f.store);
    expect(reopened.snapshot.progress).toMatchObject({ coinBalance: 370, wardrobe: { equipped } });
    await f.commit();
    expect(f.text('save-status')).toBe('Unequipped Evergreen Scarf.');
    expect(f.text('coin-balance')).toBe('370 coins');
  } finally { f.view.root.destroy({ children: true }); }
});
