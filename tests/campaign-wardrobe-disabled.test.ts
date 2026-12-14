import { Assets, CanvasTextMetrics, Sprite, Texture, TextureSource } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignBoot, type CampaignShell } from '../src/application/CampaignBoot';
import { decodeCampaignSave, emptyCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { CAT_WARDROBE_ENABLED } from '../src/application/campaignFeatures';
import { createCampaignAttempt, type Shift } from '../src/domain';
import { campaignAttemptRevision } from '../src/domain/campaignDifficulty';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { BaubleCampaignHud } from '../src/presentation/BaubleCampaignHud';
import { BaubleCampaignResultCat } from '../src/presentation/BaubleCampaignResultCat';
import { createWardrobeMenuCat } from '../src/presentation/BaubleWardrobe';
import { PolarArt, PENGUIN_TEXTURES, type AssetSpec } from '../src/presentation/PolarArt';
import { CatAnimationPreview } from '../scripts/cat-animations';
import { createPracticeCampaign } from '../scripts/dev-level-picker';
import replays from './domain/campaign-winning-replays.json';

function equippedSave() {
  const state = createCampaignAttempt(8);
  const migrated = decodeCampaignSave({ version: 2, levelDefinitionVersion: campaignAttemptRevision(state),
    revision: 320, clearedThrough: 7, attempt: { id: 320, state, shifts: [] },
    wardrobe: { bowTieOwned: true, bowTieEquipped: true }, attemptCosmeticWrites: 0 });
  return { ...migrated, wardrobe: { ...migrated.wardrobe, seenThrough: 5 } };
}

function fixture(initial: ReturnType<typeof emptyCampaignSave>) {
  let saved = initial;
  const store = {
    read: async () => structuredClone(saved),
    commit: vi.fn<CampaignStore['commit']>(async (_, _id, next) => {
      saved = decodeCampaignSave(structuredClone(next));
      return { status: 'committed', save: structuredClone(saved) };
    }),
  };
  const shell = {
    loading: vi.fn(), error: vi.fn(), campaignEnd: vi.fn(), campaignAchievements: vi.fn(),
    campaignWardrobe: vi.fn<CampaignShell['campaignWardrobe']>(), campaignMenu: vi.fn<CampaignShell['campaignMenu']>(),
    campaignBoard: vi.fn<CampaignShell['campaignBoard']>(), campaignPause: vi.fn<CampaignShell['campaignPause']>(),
  };
  return { store, shell, boot: new CampaignBoot(store, shell, true), board: () => shell.campaignBoard.mock.lastCall![0] };
}

test('default-off routes and direct actions preserve the wallet, outfit and unseen watermark', async () => {
  expect(CAT_WARDROBE_ENABLED).toBe(false);
  const original = equippedSave();
  const f = fixture(original);
  const session = await CampaignSession.open(f.store);
  const before = session.snapshot;
  for (const action of [
    () => session.buyWardrobeItem('paper-party-crown'), () => session.setWardrobeItemEquipped('red-bow-tie', false),
    () => session.acknowledgeWardrobeUnlocks(), () => session.buyBowTie(), () => session.setBowTieEquipped(false),
  ]) expect(await action()).toEqual({ status: 'wardrobe-locked' });
  expect(session.snapshot).toEqual(before);
  expect(before.progress.wardrobe).toMatchObject({ equipped: { neck: 'red-bow-tie' }, unseen: ['paper-party-crown'] });

  await f.boot.run();
  expect(f.board().playback.state).toEqual(original.attempt!.state);
  expect(f.board().equipped).toBeUndefined();
  expect(f.board().controls()).toMatchObject({ unlocked: true, wardrobeAvailable: false, wardrobeNew: false,
    coinBalance: before.progress.coinBalance });
  f.board().wardrobe();
  f.board().pause();
  const [, , menu, pauseWardrobe] = f.shell.campaignPause.mock.lastCall!;
  expect(pauseWardrobe).toBeUndefined();
  menu!();
  const [progress, resume, menuWardrobe] = f.shell.campaignMenu.mock.lastCall!;
  expect(menuWardrobe).toBeUndefined();
  expect(progress).toEqual(before.progress);
  resume();
  expect(f.board().playback.state).toEqual(original.attempt!.state);
  expect(f.shell.campaignWardrobe).not.toHaveBeenCalled();
  expect(f.shell.campaignAchievements).toHaveBeenCalled();
  expect(f.store.commit).not.toHaveBeenCalled();
  expect(await f.store.read()).toEqual(original);
});

test('a Level 5 clear pays the first-clear reward and continues into Level 6 with Wardrobe off', async () => {
  const state = createCampaignAttempt(5);
  const f = fixture(decodeCampaignSave({ ...emptyCampaignSave(), clearedThrough: 4, revision: 80,
    levelDefinitionVersion: campaignAttemptRevision(state), attempt: { id: 80, state, shifts: [] } }));
  await f.boot.run();
  const plays = replays[4].moves as Shift[];
  for (const shift of plays) {
    const playback = f.board().playback;
    const x = shift.axis === 'column' ? shift.index + .5 : 2.5;
    const y = shift.axis === 'row' ? shift.index + .5 : 2.5;
    expect(playback.begin(1, x, y)).toBe(true);
    playback.move(1, x + (shift.axis === 'row' ? shift.offset : 0), y + (shift.axis === 'column' ? shift.offset : 0));
    playback.end(1);
    await vi.waitFor(() => expect(playback.replaying).toBe(true));
    playback.update(20_000);
  }
  await vi.waitFor(() => expect(f.board().controls()).toMatchObject({ unlocked: true, wardrobeAvailable: false }));
  const won = f.board();
  expect(won.controls().clearReward!.coins).toBeGreaterThanOrEqual(20);
  won.wardrobe();
  won.advance();
  await vi.waitFor(() => expect(f.board().playback.state.level).toBe(6));
  expect(f.shell.campaignWardrobe).not.toHaveBeenCalled();
});

test('the Level Picker inherits disabled Wardrobe and still opens the requested practice board', async () => {
  const { shell } = fixture(emptyCampaignSave());
  const onBoard = vi.fn();
  await createPracticeCampaign(11, shell, true, () => true, onBoard).run();
  const board = shell.campaignBoard.mock.lastCall![0];
  expect(onBoard).toHaveBeenCalledWith(11);
  expect(board.controls()).toMatchObject({ unlocked: true, wardrobeAvailable: false, wardrobeNew: false });
  board.wardrobe();
  expect(shell.campaignWardrobe).not.toHaveBeenCalled();
});

test('equipped data creates no accessories or atlas requests in campaign, menu, result, and inspector', async () => {
  const load = vi.spyOn(Assets, 'load');
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const ids = ['bandit_tree', 'companion_bandit', ...Object.values(PENGUIN_TEXTURES)];
  const assets = ids.map(id => ({ id, file: '', width: 1, height: 1, anchor: [.5, .5] }) satisfies AssetSpec);
  const art = new PolarArt({ version: 1, nominalDensity: 1, assets }, Object.fromEntries(ids.map(id => [id, Texture.WHITE])));
  const { wardrobe } = (await CampaignSession.open(fixture(equippedSave()).store)).snapshot.progress;
  const menu = createWardrobeMenuCat(art);
  menu.setEquipped(wardrobe);
  const hud = new BaubleCampaignHud(createCampaignAttempt(8), art, undefined, false, wardrobe.equipped);
  const sheet = new Texture({ source: new TextureSource({ width: 1280, height: 1280 }) });
  const resultSheet = Promise.resolve(sheet);
  const results = { win: resultSheet, loss: resultSheet, 'tee-hee-nod': resultSheet, 'tee-hee-tilt': resultSheet };
  const win = new BaubleCampaignResultCat('win', 0, 0, 140, false, results.win, wardrobe.equipped);
  const loss = new BaubleCampaignResultCat('loss', 0, 0, 132, false, results.loss, wardrobe.equipped);
  const gestureSheet = new Texture({ source: new TextureSource({ width: 760, height: 610 }) });
  const gestures = { blink: gestureSheet, pocket: gestureSheet, bulb: gestureSheet, doze: gestureSheet, 'pounce-left': gestureSheet,
    pounce: gestureSheet, 'pounce-right': gestureSheet, clamp: gestureSheet, innocent: gestureSheet, milestone: gestureSheet };
  const inspector = new CatAnimationPreview(new Sprite(Texture.WHITE), gestures, { halo: Texture.WHITE, topper: Texture.WHITE }, results);
  const views = [menu, hud, win, loss, inspector];
  try {
    await resultSheet;
    for (const result of [win, loss]) {
      const cat = result.root.getChildByLabel('campaign-result-cat-portrait', true) as Sprite;
      const initial = cat.texture.frame.x;
      result.update(250, false);
      expect(cat.texture.frame.x).toBeGreaterThan(initial);
    }
    inspector.restart('innocent', false, wardrobe.equipped);
    inspector.seek(150);
    expect(inspector.root.getChildByLabel('campaign-tree-win', true)).toBeTruthy();
    for (const view of views) expect(view.root.getChildByLabel('wardrobe-attachments', true)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  } finally {
    views.forEach(view => view.root.destroy({ children: true }));
    load.mockRestore();
    measure.mockRestore();
  }
});
