import './pixi-filter-context';
import { Container, EventBoundary, FederatedPointerEvent, Sprite, Text, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import type { CampaignBoardControls, CampaignBoardView } from '../src/application/CampaignBoot';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { createCampaignAttempt, type CampaignAttempt } from '../src/domain';
import { BaubleCampaignResult, RewardCoinSparks } from '../src/presentation/BaubleCampaignResult';

const controls: CampaignBoardControls = {
  busy: false, unlocked: false, coinBalance: 0, stock: { bomb: 0, crossburst: 0, 'color-sweep': 0 },
};

function viewFor(attempt: CampaignAttempt): CampaignBoardView {
  return {
    playback: new CampaignPlayback(attempt, () => true, vi.fn()), bowTieEquipped: false,
    controls: () => controls, retryAttempt: vi.fn(), retrySave: vi.fn(), advance: vi.fn(), wardrobe: vi.fn(),
    pause: vi.fn(), selectBooster: vi.fn(),
  };
}

function makeButton(label: string, run: () => void, _bounds: unknown, parent: Container): Container {
  const control = parent.addChild(new Container({ label, eventMode: 'static' }));
  return control.on('pointertap', run);
}
const tap = new FederatedPointerEvent(new EventBoundary());

test.each([
  ['out-of-moves', 'Out of moves'], ['no-legal-shifts', 'No matches available'],
] as const)('presents %s in the loss card and routes attempt retry and save recovery separately', (reason, copy) => {
  const attempt = { ...createCampaignAttempt(1), outcome: { status: 'retry' as const, reason } };
  const view = viewFor(attempt);
  const result = new BaubleCampaignResult(attempt, undefined, true, 1);
  const host = new Container();
  result.mount(host, true);
  expect((result.root.getChildByLabel('campaign-result-loss-reason', true) as Text).text).toBe(copy);
  expect(result.root.getChildByLabel('campaign-result-award', true)).toBeNull();
  expect(result.root.getChildByLabel('campaign-win-ribbon')).toBeNull();
  const actions = result.root.getChildByLabel('campaign-result-actions', true)!;
  result.setActions(controls, view, makeButton);
  expect(actions.children.map(child => child.label)).toEqual(['Retry']);
  expect(actions.children[0].accessibleTitle).toBe('Retry');
  actions.children[0].emit('pointertap', tap);
  expect(view.retryAttempt).toHaveBeenCalledOnce();

  result.setActions({ ...controls, busy: true }, view, makeButton);
  expect(actions.getChildByLabel('Retry')).toBeNull();
  expect(actions.getChildByLabel('Retry save')).toBeNull();
  result.setActions({ ...controls, error: 'Could not save' }, view, makeButton);
  actions.getChildByLabel('Retry save')!.emit('pointertap', tap);
  expect(view.retrySave).toHaveBeenCalledOnce();
  expect(view.retryAttempt).toHaveBeenCalledOnce();
  host.destroy({ children: true });
});

test('both portraits settle into their static expression and reduced motion skips the pose', async () => {
  const level = createCampaignAttempt(1);
  const won = new BaubleCampaignResult({ ...level, score: 300, movesRemaining: 3, outcome: { status: 'won' } },
    { coins: 26, fresh: true }, false, 1,
    Promise.resolve(Texture.WHITE));
  const lost = new BaubleCampaignResult({ ...level, outcome: { status: 'retry', reason: 'out-of-moves' } },
    undefined, false, 1, Promise.resolve(Texture.WHITE));
  await Promise.resolve();
  const portrait = (result: BaubleCampaignResult) => result.root.getChildByLabel('campaign-result-cat-portrait', true) as Sprite;
  expect(portrait(won).visible).toBe(true);
  expect(portrait(lost).visible).toBe(true);
  won.update(180, false);
  lost.update(180, false);
  expect(portrait(won).y).toBeLessThan(0);
  expect(portrait(lost).y).toBeGreaterThan(0);
  won.update(1, true);
  lost.update(1, true);
  expect(portrait(won).y).toBe(0);
  expect(portrait(lost).y).toBe(0);
  expect(portrait(won).rotation).toBe(0);
  expect(portrait(lost).rotation).toBe(0);
  won.root.destroy({ children: true });
  lost.root.destroy({ children: true });
});

test.each([true, false])('lists the 74-coin payout in order for a win with fresh receipt %s', fresh => {
  const attempt = { ...createCampaignAttempt(11), score: 27_041, movesRemaining: 0, outcome: { status: 'won' as const } };
  const result = new BaubleCampaignResult(attempt, { coins: 74, fresh }, false, 1);
  result.update(700, false);
  const details = result.root.getChildByLabel('campaign-result-stats', true)!;
  const rows = details.children.filter(child => child instanceof Text);
  expect(rows.map(text => text.text)).toEqual(['Level win', '20', 'Final score', '54', 'Moves left', '0']);
  expect(details.children.filter(child => child.label === 'wallet-coin')).toHaveLength(3);
  expect(rows.filter(text => text.accessible).map(text => text.accessibleHint)).toEqual([
    'Level win, 20 coins', 'Final score, 54 coins', 'Moves left, 0 coins',
  ]);
  expect(rows.map(text => text.anchor.x)).toEqual([0, 1, 0, 1, 0, 1]);
  expect((result.root.getChildByLabel('campaign-result-award', true) as Text).text).toBe('+74');
  result.root.destroy({ children: true });
});

test('uses singular coin copy and only lists contributions backed by the receipt', () => {
  const attempt = { ...createCampaignAttempt(1), score: 500, movesRemaining: 0, outcome: { status: 'won' as const } };
  const paid = new BaubleCampaignResult(attempt, { coins: 21, fresh: false }, true, 1);
  const details = paid.root.getChildByLabel('campaign-result-stats', true)!;
  expect(details.children.filter(child => child instanceof Text).map(text => text.accessibleHint)).toContain('Final score, 1 coin');
  const historical = new BaubleCampaignResult(attempt, undefined, true, 1);
  expect(historical.root.getChildByLabel('campaign-result-stats', true)).toBeNull();
  expect(historical.root.getChildByLabel('campaign-result-award', true)).toBeNull();
  const unmatched = new BaubleCampaignResult(attempt, { coins: 20, fresh: false }, true, 1);
  expect(unmatched.root.getChildByLabel('campaign-result-stats', true)).toBeNull();
  expect((unmatched.root.getChildByLabel('campaign-result-award', true) as Text).text).toBe('+20');
  for (const result of [paid, historical, unmatched]) result.root.destroy({ children: true });
});

test('adding and reusing reward sparks preserves Pixi child events and stays bounded', () => {
  const sparks = new RewardCoinSparks();
  const added = vi.fn();
  sparks.on('childAdded', added);
  for (let i = 0; i < 12; i++) sparks.contact(0, 0, 1, 0);
  expect(sparks.children).toHaveLength(36);
  expect(added).toHaveBeenCalledTimes(36);
  sparks.advance(70);
  expect(sparks.children.every(coin => coin.x > 0 && coin.alpha < 1)).toBe(true);
  sparks.advance(250);
  expect(sparks.children.every(coin => !coin.visible)).toBe(true);
  sparks.shed(0, 0, 1, 0, 70, 100);
  expect(sparks.children[0].scale.x * 16 * 320 / 390).toBeGreaterThan(9);
  sparks.advance(70);
  expect(sparks.children.filter(coin => coin.visible).map(coin => Math.sign(coin.x))).toEqual([-1, -1]);
  expect(added).toHaveBeenCalledTimes(36);
  sparks.destroy({ children: true });
});

test('first-clear sparks follow the flying coins and settle without affecting the award', () => {
  const attempt = { ...createCampaignAttempt(1), score: 300, movesRemaining: 3, outcome: { status: 'won' as const } };
  const animated = new BaubleCampaignResult(attempt, { coins: 26, fresh: true }, false, 1);
  animated.update(140, false);
  const sparks = animated.root.getChildByLabel('reward-coin-sparks', true)!;
  expect(sparks.children.some(coin => coin.visible)).toBe(true);
  animated.update(350, false);
  animated.update(20, false);
  expect(sparks.children.filter(coin => coin.visible)).toHaveLength(5);
  expect((animated.root.getChildByLabel('campaign-result-award', true) as Text).text).toBe('+26');
  animated.update(16, true);
  expect(sparks.children.every(coin => !coin.visible)).toBe(true);
  for (const [fresh, reduced] of [[false, false], [true, true]]) {
    const still = new BaubleCampaignResult(attempt, { coins: 26, fresh }, reduced, 1);
    expect(still.root.getChildByLabel('reward-coin-sparks', true)).toBeNull();
    still.root.destroy({ children: true });
  }
  animated.root.destroy({ children: true });
});
