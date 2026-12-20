import './pixi-filter-context';
import { Container, Graphics } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignBoot, type CampaignShell } from '../src/application/CampaignBoot';
import { awardCampaignAchievements, decodeCampaignSave, emptyCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { createCampaignAttempt } from '../src/domain';
import { campaignAttemptRevision } from '../src/domain/campaignDifficulty';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { BAUBLE_PERSPECTIVE } from '../src/presentation/BaubleBoardPerspective';
import { campaignLayout } from '../src/presentation/BaubleBanditLayout';
import { projectTiles } from '../src/presentation/playProjection';
import { RetryGiftPresentation, retryGiftCaption } from '../src/presentation/RetryGiftPresentation';

test('only an acknowledged fresh Retry exposes the actual gift to presentation, never a restored or paid placement', async () => {
  const state = createCampaignAttempt(66);
  let saved = decodeCampaignSave(awardCampaignAchievements({ ...emptyCampaignSave(), clearedThrough: 65, revision: 100,
    levelDefinitionVersion: campaignAttemptRevision(state), attempt: { id: 100, state, shifts: [] } }));
  const store: CampaignStore = {
    read: async () => structuredClone(saved),
    commit: async (revision, _operationId, next) => {
      expect(revision).toBe(saved.revision);
      saved = decodeCampaignSave(structuredClone(next));
      return { status: 'committed', save: structuredClone(saved) };
    },
  };
  const session = await CampaignSession.open(store);
  for (let loss = 0; loss < 3; loss++) {
    for (const index of [2, 1]) expect(await session.shift({ axis: 'row', index, offset: 1 })).toMatchObject({ status: 'saved' });
    if (loss < 2) expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  }
  const shell = () => ({ loading: vi.fn(), error: vi.fn(), campaignBoard: vi.fn<CampaignShell['campaignBoard']>(),
    campaignPause: vi.fn<CampaignShell['campaignPause']>(), campaignMenu: vi.fn(), campaignWardrobe: vi.fn(), campaignEnd: vi.fn() });
  const view = shell();
  await new CampaignBoot(store, view).run();
  const lost = view.campaignBoard.mock.lastCall![0];
  expect(lost.freshRetryGift).toBeUndefined();
  const balance = lost.controls().coinBalance, stock = lost.controls().stock;
  lost.retryAttempt();
  await vi.waitFor(() => expect(view.campaignBoard.mock.lastCall![0].freshRetryGift).toBeDefined());
  const fresh = view.campaignBoard.mock.lastCall![0];
  expect(fresh.freshRetryGift).toEqual(saved.attempt!.openingGift);
  expect(fresh.controls()).toMatchObject({ busy: false, coinBalance: balance, stock, boosterArriving: false });
  const id = fresh.freshRetryGift!.id;
  expect(fresh.playback.state.board.pieces[id].booster).toBe(fresh.freshRetryGift!.kind);
  fresh.pause();
  view.campaignPause.mock.lastCall![0]();
  expect(view.campaignBoard.mock.lastCall![0].freshRetryGift).toBeUndefined();
  const reopened = shell();
  await new CampaignBoot(store, reopened).run();
  const restored = reopened.campaignBoard.mock.lastCall![0];
  expect(restored.freshRetryGift).toBeUndefined();
  expect(restored.playback.state.board.pieces[id].booster).toBe(saved.attempt!.openingGift!.kind);
  restored.selectBooster('bomb');
  await vi.waitFor(() => expect(reopened.campaignBoard.mock.lastCall![0].arrivingPlacement).toBeDefined());
  expect(reopened.campaignBoard.mock.lastCall![0].freshRetryGift).toBeUndefined();
  expect(reopened.campaignBoard.mock.lastCall![0].controls().coinBalance).toBe(balance - 150);
});

test.each([false, true])('gift art lands on its actual booster tile and rotates without relaunching (reduced: %s)', reduced => {
  const opening = createCampaignAttempt(8).board, id = opening.cells[22]!;
  const gift = { id, kind: 'color-sweep' } as const;
  const board = { ...opening, pieces: { ...opening.pieces, [id]: { ...opening.pieces[id], booster: gift.kind } } };
  const tiles = projectTiles({ board });
  const fx = new RetryGiftPresentation(gift);
  const stage = new Container(), boardView = stage.addChild(new Container()), mascot = stage.addChild(new Container());
  stage.addChild(fx.root);
  const react = vi.fn();
  let profile = campaignLayout(320, 568, false);
  const draw = (ms: number, enabled = true, intro = false) => fx.update(ms, reduced, enabled,
    { introActive: intro, lessonActive: false, noticeActive: false, logo: null }, profile, boardView,
    BAUBLE_PERSPECTIVE, mascot, tiles, react);
  draw(0, true, true);
  expect(react).not.toHaveBeenCalled();
  expect(fx.root.visible).toBe(false);
  draw(80);
  const comet = fx.root.getChildByLabel('campaign-retry-gift-comet') as Graphics;
  expect(comet.visible).toBe(!reduced);
  expect(fx.root.getChildByLabel('campaign-retry-gift-bauble')).toBeNull();
  expect(react).toHaveBeenCalledTimes(reduced ? 0 : 1);
  expect(retryGiftCaption(gift)).toBe('Free Swirl Lantern');
  profile = campaignLayout(568, 320, false);
  boardView.position.set(390, 8);
  boardView.scale.set(1.1);
  for (let i = 0; i < 7; i++) draw(80);
  const tile = tiles.find(tile => tile.id === id)!;
  const destination = boardView.toGlobal(BAUBLE_PERSPECTIVE.project((tile.x + .5) * 60, (tile.y + .5) * 60));
  const landing = fx.root.getChildByLabel('campaign-retry-gift-target')!;
  expect(landing.x).toBeCloseTo(destination.x);
  expect(landing.y).toBeCloseTo(destination.y);
  expect(comet.visible).toBe(false);
  expect(react).toHaveBeenCalledTimes(reduced ? 0 : 1);
  draw(16, false);
  draw(100);
  expect(fx.root.visible).toBe(false);
  stage.destroy({ children: true });
});

test('the caption waits for the intro, yields to a notice, and restores the logo when a guided gift ends', () => {
  const opening = createCampaignAttempt(8).board, id = opening.cells[22]!;
  const gift = { id, kind: 'color-sweep' } as const;
  const board = { ...opening, pieces: { ...opening.pieces, [id]: { ...opening.pieces[id], booster: gift.kind } } };
  const stage = new Container(), logo = stage.addChild(new Container({ x: 112, y: 72 }));
  const fx = new RetryGiftPresentation(gift);
  stage.addChild(fx.root);
  const profile = campaignLayout(320, 568, true), tiles = projectTiles({ board });
  const draw = (introActive: boolean, noticeActive: boolean) => fx.update(16, true, true,
    { introActive, lessonActive: true, noticeActive, logo }, profile, stage, BAUBLE_PERSPECTIVE, null, tiles, () => {});
  draw(true, false);
  expect(fx.root.visible).toBe(false);
  expect(logo.visible).toBe(true);
  draw(false, false);
  const chip = fx.root.getChildByLabel('campaign-retry-gift-chip')!;
  expect(chip.visible).toBe(true);
  expect(logo.visible).toBe(false);
  draw(false, true);
  expect(chip.visible).toBe(false);
  expect(logo.visible).toBe(true);
  draw(false, false);
  fx.cancel();
  expect(logo.visible).toBe(true);
  stage.destroy({ children: true });
});
