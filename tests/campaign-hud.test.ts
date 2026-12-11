import { CanvasTextMetrics, Graphics, Text, Texture } from 'pixi.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { attemptCampaignShift, createCampaignAttempt, retryCampaignAttempt, type CampaignLevelId, type Shift } from '../src/domain';
import { CAMPAIGN_BOOSTERS_REVISION, REVISED_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import { BaubleCampaignHud } from '../src/presentation/BaubleCampaignHud';
import { BANDIT_INK } from '../src/presentation/BaubleBanditLayout';
import { BAUBLE_PERSPECTIVE } from '../src/presentation/BaubleBoardPerspective';
import { campaignUiCorners, campaignUiX } from '../src/presentation/BaubleCampaignPerspective';
import { PENGUIN_TEXTURES, PolarArt, type AssetSpec } from '../src/presentation/PolarArt';
import replays from './domain/campaign-winning-replays.json';
import { preBoostersProof } from './domain/campaign-proof-history';
import archivedMixed from './domain/campaign-mixed-revision-2.json';

const assets = ['bandit_tree', 'tile_shadow_soft', 'companion_bandit', ...Object.values(PENGUIN_TEXTURES)]
  .map(id => ({ id, file: '', width: 1, height: 1, anchor: [.5, .5] }) satisfies AssetSpec);
const art = new PolarArt({ version: 1, nominalDensity: 1, assets },
  Object.fromEntries(assets.map(({ id }) => [id, Texture.WHITE])));

beforeEach(() => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55,
    height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => vi.restoreAllMocks());

function play(level: CampaignLevelId, archive?: 'mixed' | 'legacy') {
  const opening = createCampaignAttempt(level, archive === 'mixed' ? REVISED_CAMPAIGN_REVISION : archive === 'legacy' ? 1 : undefined);
  const proof = archive === 'mixed' ? archivedMixed.find(entry => entry.level === level)!
    : archive === 'legacy' ? preBoostersProof(level) : replays[level - 1];
  const won = (proof.moves as Shift[]).reduce((state, shift) => {
    const turn = attemptCampaignShift(state, shift);
    if (!turn.accepted) throw new Error('Rejected campaign HUD replay move');
    return turn.state;
  }, opening);
  return { opening, won };
}

function readGoal(hud: BaubleCampaignHud, key: string) {
  const count = hud.root.getChildByLabel('campaign-goal:' + key, true);
  const check = hud.root.getChildByLabel('campaign-complete:' + key, true);
  if (!(count instanceof Text)) throw new Error('Missing campaign goal ' + key);
  return { count, check };
}

test('caps the archived Level 49 three-goal HUD while retaining raw progress', () => {
  const { opening, won } = play(49, 'mixed');
  const hud = new BaubleCampaignHud(opening, art);
  hud.update(won);
  const goals = ['stars', 'gray', 'points'].map(key => readGoal(hud, key));
  expect(won.goals.map(goal => goal.collected)).toEqual([3, 21, 10938]);
  expect(goals.map(({ count }) => count.text)).toEqual(['2/2', '19/19', '7,400/7,400']);
  for (const { count, check } of goals) {
    expect(count.style.fill).not.toBe(BANDIT_INK);
    expect(check).toBeInstanceOf(Graphics);
    expect(check?.visible).toBe(true);
    expect((check as Graphics).context.instructions).toMatchObject([{ action: 'stroke', data: { style: { color: count.style.fill } } }]);
  }
  hud.root.destroy({ children: true });
});

test.each(['stars', 'gray', 'points'] as const)('shows exact target completion for %s while other goals remain open', completed => {
  const opening = createCampaignAttempt(49, REVISED_CAMPAIGN_REVISION);
  const partial = {
    ...opening,
    goals: opening.goals.map(goal => ({ ...goal, collected: (goal.color ?? goal.kind) === completed ? goal.target : goal.target - 1 })),
  };
  const hud = new BaubleCampaignHud(partial, art);
  const keys = ['stars', 'gray', 'points'] as const;
  const { count: pointsCount } = readGoal(hud, 'points');
  const pointsX = pointsCount.x;
  expect(partial.outcome.status).toBe('playing');
  for (const key of keys) {
    const { count, check } = readGoal(hud, key);
    const done = key === completed;
    expect(check?.visible).toBe(done);
    expect(count.style.fill === BANDIT_INK).toBe(!done);
    const text = { stars: done ? '2/2' : '1/2', gray: done ? '19/19' : '18/19',
      points: done ? '7,400/7,400' : '7,399/7,400' };
    expect(count.text).toBe(text[key]);
  }
  hud.update(retryCampaignAttempt(partial));
  expect(keys.map(key => readGoal(hud, key).count.text)).toEqual(['0/2', '0/19', '0/7,400']);
  if (completed === 'points') expect(pointsCount.x).toBeGreaterThan(pointsX);
  else expect(pointsCount.x).toBe(pointsX);
  for (const key of keys) {
    const { count, check } = readGoal(hud, key);
    expect(check?.visible).toBe(false);
    expect(count.style.fill).toBe(BANDIT_INK);
  }
  hud.root.destroy({ children: true });
});

test('a current Level 49 board displays stars and points with the same per-goal completion styling', () => {
  const { opening, won } = play(49);
  const hud = new BaubleCampaignHud(opening, art);
  expect(hud.root.getChildByLabel('campaign-goal:gray', true)).toBeNull();
  const goals = ['stars', 'points'].map(key => readGoal(hud, key));
  expect(goals.map(({ count }) => count.text)).toEqual(['0/6', '0/12,500']);
  hud.update(won);
  expect(goals.map(({ count }) => count.text)).toEqual(['6/6', '12,500/12,500']);
  expect(goals.every(({ count, check }) => count.style.fill !== BANDIT_INK && check?.visible)).toBe(true);
  hud.root.destroy({ children: true });
});

test('a current Level 129 board shows both color quotas, and revision 8 still shows its score goal', () => {
  const { opening, won } = play(129);
  const hud = new BaubleCampaignHud(opening, art);
  const colors = ['cyan', 'gray'].map(key => readGoal(hud, key));
  expect(colors.map(({ count }) => count.text)).toEqual(['0/19', '0/19']);
  expect(hud.root.getChildByLabel('campaign-goal:points', true)).toBeNull();
  hud.update(won);
  expect(colors.map(({ count }) => count.text)).toEqual(['19/19', '19/19']);
  expect(colors.every(({ check }) => check?.visible)).toBe(true);
  hud.update(retryCampaignAttempt(won));
  expect(colors.map(({ count }) => count.text)).toEqual(['0/19', '0/19']);
  expect(colors.every(({ check }) => !check?.visible)).toBe(true);
  hud.root.destroy({ children: true });

  const old = new BaubleCampaignHud(createCampaignAttempt(129, CAMPAIGN_BOOSTERS_REVISION), art);
  expect(readGoal(old, 'points').count.text).toBe('0/16,900');
  expect(old.root.getChildByLabel('campaign-goal:cyan', true)).toBeNull();
  old.root.destroy({ children: true });
});

test('a rebuilt legacy HUD shows the original three goals with individual green completion marks', () => {
  const { won } = play(7, 'legacy');
  const hud = new BaubleCampaignHud(structuredClone(won), art);
  const goals = ['orange', 'red', 'purple'].map(key => readGoal(hud, key));
  expect(goals.map(({ count }) => count.text)).toEqual(['13/13', '14/14', '12/12']);
  expect(goals.every(({ count, check }) => count.style.fill !== BANDIT_INK && check?.visible)).toBe(true);
  expect(hud.root.children.some(child => child instanceof Text && child.text === 'Collect')).toBe(true);
  hud.root.destroy({ children: true });
});

test('campaign panels follow the tray rails with upright, spaced goals and restore their flat layout on fallback', () => {
  const { opening, won } = play(49, 'mixed');
  const hud = new BaubleCampaignHud(opening, art);
  const flatX = readGoal(hud, 'stars').count.x;
  const flatBar = hud.root.getChildByLabel('campaign-goals-panel')!;
  const flatWidth = flatBar.width;
  const corners = campaignUiCorners(BAUBLE_PERSPECTIVE, { x: 16, y: 157, width: 358, height: 43 });
  expect(corners[1].x - corners[0].x).toBeLessThan(corners[2].x - corners[3].x);
  expect(campaignUiX(BAUBLE_PERSPECTIVE, 16, 179)).toBeGreaterThan(campaignUiX(BAUBLE_PERSPECTIVE, 16, 608));
  hud.update(won, BAUBLE_PERSPECTIVE);
  const goals = ['stars', 'gray', 'points'].map(key => readGoal(hud, key));
  expect(goals.map(({ count }) => count.text)).toEqual(['2/2', '19/19', '7,400/7,400']);
  expect(flatBar.width).toBeLessThan(flatWidth);
  for (const [i, { count, check }] of goals.entries()) {
    expect(count.rotation).toBe(0);
    expect(count.skew.x).toBe(0);
    if (i < goals.length - 1) expect(check!.x + check!.width).toBeLessThan(goals[i + 1].count.x - goals[i + 1].count.width / 2);
  }
  hud.update(opening);
  expect(readGoal(hud, 'stars').count.x).toBe(flatX);
  expect(flatBar.width).toBe(flatWidth);
  hud.root.destroy({ children: true });
});

test('a late campaign level and its move count fit the narrowed header badges', () => {
  const attempt = createCampaignAttempt(100);
  const hud = new BaubleCampaignHud(attempt, art);
  hud.update(attempt, BAUBLE_PERSPECTIVE);
  const level = hud.root.getChildByLabel('campaign-level') as Text;
  const moves = hud.root.getChildByLabel('campaign-moves') as Text;
  expect(level.text).toBe('Level 100');
  expect(level.x + level.width / 2 + 10).toBeLessThan(moves.x - moves.width / 2);
  expect(Number(level.style.fontSize)).toBeGreaterThanOrEqual(13);
  expect(Number(moves.style.fontSize)).toBeGreaterThanOrEqual(13);
  hud.root.destroy({ children: true });
});

test('lays out the HUD at rest sizes while another objective has a bouncing number', () => {
  const { opening, won } = play(49, 'mixed');
  const otherGoalJustCompleted = {
    ...won, goals: won.goals.map(goal => ({ ...goal, collected: goal.kind === 'points' ? goal.target - 300 : goal.collected })),
  };
  const reference = new BaubleCampaignHud(opening, art);
  const hud = new BaubleCampaignHud(opening, art);
  hud.update(otherGoalJustCompleted, BAUBLE_PERSPECTIVE);
  const { count } = readGoal(hud, 'gray');
  count.scale.set(1.16, 1.18);

  hud.update(won, BAUBLE_PERSPECTIVE);
  reference.update(won, BAUBLE_PERSPECTIVE);
  expect([count.scale.x, count.scale.y]).toEqual([1.16, 1.18]);
  expect(hud.checklistSlots.map(({ count, icon, check }) => [count.x, count.style.fontSize, icon?.x, check.x]))
    .toEqual(reference.checklistSlots.map(({ count, icon, check }) => [count.x, count.style.fontSize, icon?.x, check.x]));
  reference.root.destroy({ children: true });
  hud.root.destroy({ children: true });
});
