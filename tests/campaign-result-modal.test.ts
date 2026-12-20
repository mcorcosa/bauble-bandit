import './pixi-filter-context';
import { Assets, Container, EventBoundary, FederatedPointerEvent, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';

vi.mock('../src/application/campaignFeatures', () => ({ CAT_WARDROBE_ENABLED: true }));
import type { CampaignBoardControls, CampaignBoardView } from '../src/application/CampaignBoot';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { createCampaignAttempt, type CampaignAttempt } from '../src/domain';
import { LAST_CAMPAIGN_LEVEL } from '../src/domain/campaignLevels';
import { BaubleCampaignResult, RewardCoinSparks } from '../src/presentation/BaubleCampaignResult';
import { BaubleCampaignResultCat, loadCampaignResultPortraits, resultCatTake, RESULT_CAT_DURATION } from '../src/presentation/BaubleCampaignResultCat';
import { LOGICAL_SCREEN, type LayoutRect } from '../src/presentation/layout';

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

function makeButton(label: string, run: () => void, bounds: LayoutRect, parent: Container): Container {
  const control = parent.addChild(new Container({ label, eventMode: 'static' }));
  control.position.set(bounds.x, bounds.y);
  control.hitArea = new Rectangle(0, 0, bounds.width, bounds.height);
  return control.on('pointertap', run);
}
const tap = new FederatedPointerEvent(new EventBoundary());

test.each([
  [1, false, 'Next Level'], [5, true, 'Continue to Level 6'], [10, true, 'Next Level'], [11, true, 'Next Level'],
  [LAST_CAMPAIGN_LEVEL, true, 'Campaign Results'],
] as const)('uses the enlarged progression action for a Level %s win', (level, unlocked, label) => {
  const attempt = { ...createCampaignAttempt(level), outcome: { status: 'won' as const } };
  const result = new BaubleCampaignResult(attempt, undefined, true, 1);
  const view = viewFor(attempt);
  const actions = result.root.getChildByLabel('campaign-result-actions', true)!;
  result.setActions({ ...controls, unlocked }, view, makeButton);
  expect(actions.children.map(child => child.label)).toEqual([label]);
  const [advance] = actions.children;
  const area = advance.hitArea as Rectangle;
  const phoneScale = Math.min(320 / LOGICAL_SCREEN.width, 568 / LOGICAL_SCREEN.height);
  expect(area.height * phoneScale).toBeGreaterThanOrEqual(44);
  expect(area.width).toBeGreaterThan(266);
  advance.emit('pointertap', tap);
  expect(view.advance).toHaveBeenCalledOnce();
  result.setActions({ ...controls, unlocked, error: 'Could not save' }, view, makeButton);
  expect(actions.children.some(child => child.label === label)).toBe(false);
  actions.getChildByLabel('Retry save')!.emit('pointertap', tap);
  expect(view.retrySave).toHaveBeenCalledOnce();
  expect(view.retryAttempt).not.toHaveBeenCalled();
  result.root.destroy({ children: true });
});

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

test.each(['won', 'retry'] as const)('keeps the %s result action touch-sized after rotating to a narrow phone', status => {
  const attempt = { ...createCampaignAttempt(1), outcome: status === 'won'
    ? { status } : { status, reason: 'out-of-moves' as const } };
  const result = new BaubleCampaignResult(attempt, undefined, true, 1);
  const view = viewFor(attempt);
  const action = status === 'won' ? 'Next Level' : 'Retry';
  const narrowScale = 568 / 770;
  result.layout(907, 510, 907, 510, true);
  result.setActions(controls, view, makeButton);
  result.layout(320 / narrowScale, 770, 390, 770, false);
  result.setActions(controls, view, makeButton);
  const button = result.root.getChildByLabel(action, true)!;
  expect((button.hitArea as Rectangle).height * result.root.scale.y * narrowScale).toBeGreaterThanOrEqual(44);
  button.emit('pointertap', tap);
  expect(status === 'won' ? view.advance : view.retryAttempt).toHaveBeenCalledOnce();
  result.root.destroy({ children: true });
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
  for (const result of [won, lost]) {
    const face = portrait(result);
    const rest = face.texture;
    result.update(180, false);
    expect(face.texture).not.toBe(rest);
    expect([face.x, face.y, face.rotation]).toEqual([0, 0, 0]);
    result.update(1, true);
    const held = face.texture;
    expect(held.frame.x).toBeCloseTo(held.frame.width * 4);
    expect(held.frame.y).toBeCloseTo(held.frame.height * 4);
    result.update(160, true);
    expect(face.texture).toBe(held);
  }
  won.root.destroy({ children: true });
  lost.root.destroy({ children: true });
});

test('the three win portraits rotate by level and losses always use the loss portrait', () => {
  const win = { status: 'won' } as const;
  expect(([1,2,3,4] as const).map(level => resultCatTake({ level, outcome: win })))
    .toEqual(['win', 'tee-hee-nod', 'tee-hee-tilt', 'win']);
  expect(resultCatTake({ level: 2, outcome: { status: 'retry', reason: 'out-of-moves' } })).toBe('loss');
});

test('loads the four original registered result expression sheets', async () => {
  const load = vi.spyOn(Assets, 'load').mockResolvedValue({});
  try {
    await Promise.all(Object.values(loadCampaignResultPortraits()));
    expect(load.mock.calls.map(([url]) => url)).toEqual([
      expect.stringMatching(/caught-lights\/results\/win\.webp$/),
      expect.stringMatching(/caught-lights\/results\/loss\.webp$/),
      expect.stringMatching(/caught-lights\/results\/tee-hee-nod\.webp$/),
      expect.stringMatching(/caught-lights\/results\/tee-hee-tilt\.webp$/),
    ]);
  } finally { load.mockRestore(); }
});

test.each(['tee-hee-nod', 'tee-hee-tilt'] as const)('%s moves its dressed head together and settles once', async take => {
  const cat = new BaubleCampaignResultCat(take, 20, 25, 140, false, Promise.resolve(Texture.WHITE),
    { head: 'stocking-cap', glasses: 'frost-frames' });
  await Promise.resolve();
  const face = cat.root.getChildByLabel('campaign-result-cat-portrait', true) as Sprite;
  const head = face.parent!;
  const worn = cat.root.getChildByLabel('wardrobe-attachments', true)!;
  expect(worn.parent).toBe(head);
  const restY = head.y;
  cat.update(275, false);
  expect(Math.abs(head.rotation)).toBeGreaterThan(.02);
  expect(face.renderable).toBe(true);
  cat.update(RESULT_CAT_DURATION[take], false);
  expect([head.x, head.y, head.rotation]).toEqual([0,restY,0]);
  const held = face.texture;
  cat.update(1000, false);
  expect(face.texture).toBe(held);
  const reduced = new BaubleCampaignResultCat(take, 20, 25, 140, true, Promise.resolve(Texture.WHITE));
  await Promise.resolve();
  const still = reduced.root.getChildByLabel('campaign-result-cat-portrait', true) as Sprite;
  reduced.update(275, true);
  expect(still.texture.frame).toEqual(held.frame);
  expect([still.parent!.x, still.parent!.y, still.parent!.rotation]).toEqual([0,restY,0]);
  cat.root.destroy({children: true});
  reduced.root.destroy({children: true});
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
  const onAward = vi.fn();
  const animated = new BaubleCampaignResult(attempt, { coins: 26, fresh: true }, false, 1, undefined, undefined, onAward);
  animated.update(140, false);
  const sparks = animated.root.getChildByLabel('reward-coin-sparks', true)!;
  expect(sparks.children.some(coin => coin.visible)).toBe(true);
  animated.update(350, false);
  expect(onAward).not.toHaveBeenCalled();
  animated.update(20, false);
  expect(onAward).toHaveBeenCalledOnce();
  expect(sparks.children.filter(coin => coin.visible)).toHaveLength(5);
  expect((animated.root.getChildByLabel('campaign-result-award', true) as Text).text).toBe('+26');
  animated.update(16, true);
  expect(sparks.children.every(coin => !coin.visible)).toBe(true);
  for (const [fresh, reduced] of [[false, false], [true, true]]) {
    onAward.mockClear();
    const still = new BaubleCampaignResult(attempt, { coins: 26, fresh }, reduced, 1, undefined, undefined, onAward);
    still.update(1000, reduced);
    expect(onAward).toHaveBeenCalledTimes(fresh ? 1 : 0);
    expect(still.root.getChildByLabel('reward-coin-sparks', true)).toBeNull();
    still.root.destroy({ children: true });
  }
  animated.root.destroy({ children: true });
});
