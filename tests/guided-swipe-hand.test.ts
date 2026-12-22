import './pixi-filter-context';
import { expect, test } from 'vitest';
import { GuidedSwipeHand, guidedHandPose } from '../src/presentation/GuidedSwipeHand';
import { Application, Container, Texture, TextureSource, type Ticker } from 'pixi.js';
import { vi } from 'vitest';
import { createCampaignAttempt } from '../src/domain';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { PolarArt, PENGUIN_TEXTURES } from '../src/presentation/PolarArt';
import { PixiBoard } from '../src/presentation/PixiBoard';

test('demonstration presses at source, travels once, holds destination and resets only while invisible', () => {
  expect(guidedHandPose(0)).toEqual({ travel: 0, alpha: 1, press: 0 });
  expect(guidedHandPose(330).travel).toBe(0);
  expect(guidedHandPose(1400).travel).toBe(1);
  expect(guidedHandPose(1750).alpha).toBe(1);
  for (let t = 0, prior = 0; t < 2600; t += 10) {
    const pose = guidedHandPose(t);
    expect(pose.travel).toBeGreaterThanOrEqual(prior);
    prior = pose.travel;
    if (t >= 2040) expect(pose.alpha).toBe(0);
  }
  expect(guidedHandPose(2600).travel).toBe(0);
});

test.each([[240, 150, 120, 150], [90, 60, 90, 180], [300, 240, 300, 120]])('finger follows exact signed projected path %s,%s to %s,%s', (x, y, tx, ty) => {
  const hand = new GuidedSwipeHand();
  hand.update({ x, y }, { x: tx, y: ty }, 500, false, 'one');
  expect([hand.root.x, hand.root.y]).toEqual([x, y]);
  hand.update({ x, y }, { x: tx, y: ty }, 1400, false, 'one');
  expect([hand.root.x, hand.root.y]).toEqual([tx, ty]);
  hand.update({ x: 180, y: 180 }, { x: 240, y: 180 }, 1000, false, 'changed');
  expect([hand.root.x, hand.root.y]).toEqual([180, 180]);
  hand.update(undefined, undefined, 0, false);
  expect(hand.root.visible).toBe(false);
  expect(hand.root.eventMode).toBe('none');
  hand.root.destroy({ children: true });
});

test('reduced mode remains still at the source while the board arrow supplies direction', () => {
  const hand = new GuidedSwipeHand();
  for (const delta of [0, 1000, 5000]) {
    hand.update({ x: 180, y: 300 }, { x: 300, y: 300 }, delta, true);
    expect([hand.root.x, hand.root.y, hand.root.alpha]).toEqual([180, 300, 1]);
  }
  hand.root.destroy({ children: true });
});

test('real campaign is guided immediately, hides on input/completion and does not change idle attempt state', () => {
  const attempt = createCampaignAttempt(2);
  const playback = new CampaignPlayback(attempt, () => true, () => {});
  const ids = [...Object.values(PENGUIN_TEXTURES), 'tile_shadow_soft', 'lock_overlay_ice'];
  const art = new PolarArt({ version: 1, nominalDensity: 2, assets: ids.map(id => ({ id, file: '', width: 128, height: 128, anchor: [.5, .5] })) },
    Object.fromEntries(ids.map(id => [id, new Texture({ source: new TextureSource({ width: 128, height: 128 }) })])), 'bauble-bandit');
  const ticker = { add: vi.fn(), remove: vi.fn() }, parent = new Container();
  let enabled = false;
  const view = new PixiBoard({ ticker } as unknown as Application, parent, playback, undefined, art,
    undefined, undefined, undefined, undefined, undefined, () => enabled ? playback.state : undefined);
  const tick = ticker.add.mock.calls[0][0] as (ticker: Ticker) => void;
  expect(parent.getChildByLabel('guided-swipe-hand', true)).toBeNull();
  enabled = true; tick({ deltaMS: 0 } as Ticker);
  const hand = parent.getChildByLabel('guided-swipe-hand', true)!;
  expect(hand.visible).toBe(true);
  tick({ deltaMS: 2000 } as Ticker);
  expect(playback.state).toBe(attempt);
  playback.begin(1, 2.5, .5); tick({ deltaMS: 16 } as Ticker);
  expect(hand.visible).toBe(false);
  playback.cancel(); tick({ deltaMS: 16 } as Ticker);
  expect(hand.visible).toBe(true);
  enabled = false; tick({ deltaMS: 16 } as Ticker);
  expect(hand.visible).toBe(false);
  expect(playback.state).toBe(attempt);
  view.destroy();
});
