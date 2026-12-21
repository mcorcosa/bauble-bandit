import { CanvasTextMetrics, FillGradient, Graphics, Text, Texture, TextureSource } from 'pixi.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { attemptCampaignShift, createCampaignAttempt, retryCampaignAttempt, type CampaignLevelId, type Shift } from '../src/domain';
import { CAMPAIGN_BOOSTERS_REVISION, REVISED_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import { BaubleCampaignHud } from '../src/presentation/BaubleCampaignHud';
import { gameLocale } from '../src/localization/GameLocale';
import { STACKED_TITLE } from '../src/branding';
import { CampaignObjectiveIntro } from '../src/presentation/CampaignObjectiveIntro';
import { BANDIT_INK, LANDSCAPE_CAMPAIGN } from '../src/presentation/BaubleBanditLayout';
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

test.each(['es', 'fr', 'pt', 'hi', 'ar'] as const)('the %s goal HUD retains awarded counts and localizes the fraction and labels', language => {
  const preference = gameLocale.preference;
  gameLocale.select(language);
  try {
    const attempt = createCampaignAttempt(172);
    const hud = new BaubleCampaignHud(attempt, art);
    const [stars, points] = hud.checklistSlots;
    expect(stars.count.text).toBe(gameLocale.digits(0) + '/' + gameLocale.digits(attempt.goals[0].target));
    expect(points.count.text).toBe(gameLocale.number(0) + '/' + gameLocale.number(attempt.goals[1].target));
    expect((hud.root.getChildByLabel('campaign-level-label') as Text).text).toBe(gameLocale.text('Level'));
    expect((hud.root.getChildByLabel('campaign-moves') as Text).text).toBe(gameLocale.digits(attempt.movesRemaining));
    hud.update({ ...attempt, goals: attempt.goals.map(goal => ({ ...goal, collected: goal.target + 1 })) });
    expect(points.count.text).toBe(gameLocale.number(attempt.goals[1].target) + '/' + gameLocale.number(attempt.goals[1].target));
    expect(stars.check.visible && points.check.visible).toBe(true);
    hud.root.destroy({ children: true });
  } finally { gameLocale.select(preference); }
});

test('a mounted cream stage carries the mascot and goals while leaving the paper to its backdrop', () => {
  const hud = new BaubleCampaignHud(createCampaignAttempt(1), art, undefined, true);
  try {
    expect(hud.root.getChildByLabel('campaign-mascot', true)).not.toBeNull();
    expect(hud.root.getChildByLabel('campaign-cat-fallback', true)).not.toBeNull();
    expect(hud.root.getChildByLabel('campaign-paper-frame', true)).toBeNull();
    expect(hud.checklistSlots).toHaveLength(1);
    hud.layout(true, false);
    hud.showTreeWin(500, 1, false);
    expect(hud.root.getChildByLabel('campaign-tree-win', true)).toBeNull();
  } finally { hud.root.destroy({ children: true }); }
});

test('landscape mirrors the whole mascot footprint and its paw anchor, with portrait restored', () => {
  const hud = new BaubleCampaignHud(createCampaignAttempt(8), art, undefined, true);
  const mascot = hud.root.getChildByLabel('campaign-mascot')!;
  const title = hud.root.children.find(child => child instanceof Text && child.text === STACKED_TITLE)!;
  const bounds = mascot.getLocalBounds();
  const localCenter = bounds.x + bounds.width / 2;
  const paw = { x: 208, y: 125 };
  const portraitPaw = mascot.toGlobal(paw);
  hud.layout(true, true);
  const scale = mascot.scale.y;
  expect(mascot.scale.x).toBe(-scale);
  expect(mascot.toGlobal({ x: bounds.x, y: bounds.y }).x).toBeCloseTo(322 + bounds.width * scale / 2);
  expect(mascot.toGlobal({ x: bounds.maxX, y: bounds.y }).x).toBeCloseTo(322 - bounds.width * scale / 2);
  expect(mascot.toGlobal(paw).x).toBeCloseTo(322 - (paw.x - localCenter) * scale);
  expect(title.scale.x).toBeGreaterThan(0);
  hud.layout(true, false);
  expect(mascot.scale.x).toBe(-scale);
  hud.layout(false, false);
  expect([mascot.x, mascot.y, mascot.scale.x, mascot.scale.y]).toEqual([0, 0, 1, 1]);
  expect(mascot.toGlobal(paw).x).toBeCloseTo(portraitPaw.x);
  expect(mascot.toGlobal(paw).y).toBeCloseTo(portraitPaw.y);
  hud.root.destroy({ children: true });
});

test.each([1, 8, 40, 172, 200] as const)('portrait Level %i has one bounded status strip and clear ribbon text', level => {
  const hud = new BaubleCampaignHud(createCampaignAttempt(level), art, undefined, true);
  const panel = hud.root.getChildByLabel('campaign-goals-panel') as Graphics;
  const bounds = panel.getLocalBounds();
  for (const slot of hud.checklistSlots) {
    expect(slot.icon.y - slot.icon.height / 2).toBeGreaterThan(bounds.minY);
    expect(slot.icon.y + slot.icon.height / 2).toBeLessThan(slot.count.y - Number(slot.count.style.fontSize) * .36);
    expect(slot.count.y + slot.count.height / 2).toBeLessThan(bounds.maxY);
  }
  for (const [ribbonLabel, valueLabel, captionLabel] of [
    ['campaign-meters', 'campaign-level', 'campaign-level-label'],
    ['campaign-move-ribbon', 'campaign-moves', 'campaign-moves-label'],
  ]) {
    const ribbon = hud.root.getChildByLabel(ribbonLabel) as Graphics;
    const value = hud.root.getChildByLabel(valueLabel) as Text;
    const caption = hud.root.getChildByLabel(captionLabel) as Text;
    const ribbonBounds = ribbon.getLocalBounds();
    expect(ribbonBounds.minX).toBeGreaterThan(bounds.minX);
    expect(ribbonBounds.maxX).toBeLessThan(bounds.maxX);
    expect(ribbonBounds.minY).toBeGreaterThan(bounds.minY);
    expect(ribbonBounds.maxY).toBeLessThan(bounds.maxY);
    expect(value.y - caption.y).toBeGreaterThanOrEqual(18);
    expect(Number(value.style.fontSize)).toBe(valueLabel === 'campaign-level' ? (level >= 100 ? 22 : 25) : 24);
    expect(ribbon.context.instructions.filter(instruction => instruction.action === 'stroke')).toHaveLength(1);
  }
  hud.layout(true, false);
  expect((hud.root.getChildByLabel('campaign-move-ribbon') as Graphics).context.instructions.filter(instruction => instruction.action === 'stroke')).toHaveLength(2);
  hud.root.destroy({ children: true });
});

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

test('the moves ribbon warms at three and two and gives one quiet pulse on the final move', () => {
  const attempt = createCampaignAttempt(1);
  const hud = new BaubleCampaignHud({ ...attempt, movesRemaining: 4 }, art);
  const badge = hud.root.getChildByLabel('campaign-move-ribbon') as Graphics;
  const count = hud.root.getChildByLabel('campaign-moves') as Text;
  const label = hud.root.getChildByLabel('campaign-moves-label') as Text;
  expect(badge.tint).toBe(0xffffff);
  for (const [remaining, tint, peak] of [[3, 0xffb06c, 1], [2, 0xbf4951, 1], [1, 0x982e48, 1.12]]) {
    const state = { ...attempt, movesRemaining: remaining };
    hud.update(state);
    hud.advanceMovePulse(165, false);
    expect(count.text).toBe(String(remaining));
    expect(label.text).toBe(remaining === 1 ? 'Move' : 'Moves');
    expect(badge.tint).toBe(tint);
    expect(count.style.fill).toBe(label.style.fill);
    expect(count.scale.x).toBeCloseTo(peak);
    expect(label.scale.x).toBe(1);
    expect(hud.root.scale.x).toBe(1);
    hud.update({ ...state }, BAUBLE_PERSPECTIVE);
    hud.advanceMovePulse(400, false);
    hud.update(state);
    hud.advanceMovePulse(160, false);
    expect(count.scale.x).toBe(1);
  }
  hud.root.destroy({ children: true });
});

test('low saves, reduced motion and a settled result keep the warning still', () => {
  const { opening, won } = play(1);
  const hud = new BaubleCampaignHud({ ...opening, movesRemaining: 2 }, art);
  const badge = hud.root.getChildByLabel('campaign-move-ribbon') as Graphics;
  const count = hud.root.getChildByLabel('campaign-moves') as Text;
  hud.advanceMovePulse(160, false);
  expect(count.scale.x).toBe(1);
  expect(badge.tint).toBe(0xbf4951);
  hud.update({ ...opening, movesRemaining: 1 });
  hud.advanceMovePulse(190, true);
  hud.advanceMovePulse(100, false);
  expect(count.scale.x).toBe(1);
  expect(badge.tint).toBe(0x982e48);
  hud.update(opening);
  hud.update({ ...won, movesRemaining: 1 });
  hud.advanceMovePulse(190, false);
  expect(count.scale.x).toBe(1);
  hud.root.destroy({ children: true });
});

test('completed goals briefly illuminate and bounce their checks independently without moving their counts', () => {
  const opening = createCampaignAttempt(40);
  const hud = new BaubleCampaignHud(opening, art);
  const [first, second, third] = hud.checklistSlots;
  const one = { ...opening, goals: opening.goals.map((goal, i) => ({ ...goal, collected: i === 0 ? goal.target : 0 })) };
  const two = { ...one, goals: one.goals.map((goal, i) => ({ ...goal, collected: i === 1 ? goal.target : goal.collected })) };
  hud.update(one);
  hud.advanceGoalFeedback(110, false);
  expect(first.check.visible).toBe(true);
  expect(first.check.scale.x).toBeCloseTo(1.16);
  expect(first.completionLight.visible && first.completionSparkle.visible).toBe(true);
  expect(second.completionLight.visible || third.completionSparkle.visible).toBe(false);
  expect(hud.checklistSlots.map(slot => slot.count.scale.x)).toEqual([1, 1, 1]);
  hud.layout(true, false);
  expect(first.check.scale.x).toBeCloseTo(1.16);
  expect(first.completePlate.getLocalBounds().containsPoint(first.completionSparkle.x, first.completionSparkle.y)).toBe(true);
  hud.update(one, BAUBLE_PERSPECTIVE);
  hud.advanceGoalFeedback(110, false);
  expect(first.check.scale.x).toBe(1);
  hud.update(two);
  hud.advanceGoalFeedback(90, false);
  expect(first.check.scale.x).toBe(1);
  expect(second.check.scale.x).toBeGreaterThan(1.12);
  expect(second.completionSparkle.visible).toBe(true);
  expect(third.check.visible).toBe(false);
  hud.advanceGoalFeedback(400, false);
  hud.update(two);
  hud.layout(false, false);
  hud.advanceGoalFeedback(110, false);
  for (const slot of hud.checklistSlots) {
    expect(slot.check.scale.x).toBe(1);
    expect(slot.completionLight.visible || slot.completionSparkle.visible).toBe(false);
  }
  hud.root.destroy({ children: true });
});

test('restored or reduced-motion completions settle immediately and a retry clears an active beat', () => {
  const { opening, won } = play(1);
  const hud = new BaubleCampaignHud(won, art);
  const [slot] = hud.checklistSlots;
  hud.advanceGoalFeedback(110, false);
  expect(slot.check.visible).toBe(true);
  expect(slot.check.scale.x).toBe(1);
  expect(slot.completionLight.visible || slot.completionSparkle.visible).toBe(false);
  hud.update(opening);
  hud.update(won);
  hud.advanceGoalFeedback(16, true);
  hud.advanceGoalFeedback(110, false);
  expect(slot.check.visible).toBe(true);
  expect(slot.check.scale.x).toBe(1);
  expect(slot.completionLight.visible || slot.completionSparkle.visible).toBe(false);
  hud.update(opening);
  hud.update(won);
  hud.advanceGoalFeedback(110, false);
  expect(slot.check.scale.x).toBeCloseTo(1.16);
  hud.update(opening);
  expect(slot.check.visible).toBe(false);
  expect(slot.check.scale.x).toBe(1);
  expect(slot.completionLight.visible || slot.completionSparkle.visible).toBe(false);
  hud.update(won);
  hud.advanceGoalFeedback(110, false);
  expect(slot.check.scale.x).toBeCloseTo(1.16);
  hud.advanceGoalFeedback(16, true);
  hud.advanceGoalFeedback(110, false);
  expect(slot.check.scale.x).toBe(1);
  expect(slot.completionLight.visible || slot.completionSparkle.visible).toBe(false);
  hud.root.destroy({ children: true });
});

test('a simultaneous star and grouped-score completion keeps both fractions at their reserved widths', () => {
  const { opening, won } = play(172);
  const hud = new BaubleCampaignHud(opening, art);
  const centers = hud.checklistSlots.map(slot => [slot.count.x, slot.count.y, slot.count.style.fontSize]);
  hud.update(won);
  hud.advanceGoalFeedback(110, false);
  for (const [i, slot] of hud.checklistSlots.entries()) {
    expect(slot.check.visible && slot.completionSparkle.visible).toBe(true);
    expect(slot.check.scale.x).toBeCloseTo(1.16);
    expect(slot.count.scale.x).toBe(1);
    expect([slot.count.x, slot.count.y, slot.count.style.fontSize]).toEqual(centers[i]);
    expect(slot.completePlate.getLocalBounds().containsPoint(slot.completionSparkle.x, slot.completionSparkle.y)).toBe(true);
  }
  hud.advanceGoalFeedback(330, false);
  expect(hud.checklistSlots.every(slot => slot.check.scale.x === 1 && !slot.completionLight.visible && !slot.completionSparkle.visible)).toBe(true);
  hud.root.destroy({ children: true });
});

test.each([1, 7, 49, 103, 172, 199] as const)('the Level %i reveal flies the actual goals and restores the original HUD order', level => {
  const hud = new BaubleCampaignHud(createCampaignAttempt(level), art);
  const before = hud.root.children.slice();
  const intro = new CampaignObjectiveIntro(hud, level);
  const rows = intro.root.getChildrenByLabel('campaign-intro-goal');
  expect(rows).toHaveLength(hud.checklistSlots.length);
  for (const [i, slot] of hud.checklistSlots.entries()) {
    expect(slot.count.parent!.parent).toBe(rows[i]);
    expect(slot.icon.parent!.parent).toBe(rows[i]);
    expect(slot.count.parent!.scale.x).toBeGreaterThan(0);
    expect(slot.count.width * slot.count.parent!.scale.x).toBeLessThanOrEqual(112.01);
  }
  intro.advance(800);
  const first = hud.checklistSlots[0].count.parent!;
  const heldY = first.y, lastY = hud.checklistSlots.at(-1)!.count.parent!.y;
  intro.advance(65);
  expect(first.y).toBeLessThan(heldY);
  if (rows[1]) expect(hud.checklistSlots.at(-1)!.count.parent!.y).toBe(lastY);
  intro.advance(600);
  expect(intro.root.destroyed).toBe(true);
  intro.finish();
  expect(hud.root.children).toEqual(before);
  new CampaignObjectiveIntro(hud, level).finish();
  expect(hud.root.children).toEqual(before);
  hud.root.destroy({children:true});
});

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
    expect((check as Graphics).context.instructions.at(-1)).toMatchObject({ action: 'stroke', data: { style: { color: 0xffffff } } });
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
    expect(hud.root.getChildByLabel('campaign-complete-plate:' + key)?.visible).toBe(done);
    expect(count.style.fill === BANDIT_INK).toBe(!done);
    const text = { stars: done ? '2/2' : '1/2', gray: done ? '19/19' : '18/19',
      points: done ? '7,400/7,400' : '7,399/7,400' };
    expect(count.text).toBe(text[key]);
  }
  hud.update(retryCampaignAttempt(partial));
  expect(keys.map(key => readGoal(hud, key).count.text)).toEqual(['0/2', '0/19', '0/7,400']);
  expect(pointsCount.x).toBe(pointsX);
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
  expect(goals.map(({ count }) => count.text)).toEqual(['0/10', '0/19,750']);
  hud.update(won);
  expect(goals.map(({ count }) => count.text)).toEqual(['10/10', '19,750/19,750']);
  expect(goals.every(({ count, check }) => count.style.fill !== BANDIT_INK && check?.visible)).toBe(true);
  hud.root.destroy({ children: true });
});

test('a current Level 129 board shows both color quotas, and revision 8 still shows its score goal', () => {
  const { opening, won } = play(129);
  const hud = new BaubleCampaignHud(opening, art);
  const colors = ['cyan', 'gray'].map(key => readGoal(hud, key));
  expect(colors.map(({ count }) => count.text)).toEqual(['0/23', '0/23']);
  expect(hud.root.getChildByLabel('campaign-goal:points', true)).toBeNull();
  hud.update(won);
  expect(colors.map(({ count }) => count.text)).toEqual(['23/23', '23/23']);
  expect(colors.every(({ check }) => check?.visible)).toBe(true);
  hud.update(retryCampaignAttempt(won));
  expect(colors.map(({ count }) => count.text)).toEqual(['0/23', '0/23']);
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
  hud.root.destroy({ children: true });
});

test('campaign objectives remain upright and spaced independently of board projection', () => {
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
  expect(flatBar.width).toBe(flatWidth);
  for (const [i, { count, check }] of goals.entries()) {
    expect(count.rotation).toBe(0);
    expect(count.skew.x).toBe(0);
    if (i < goals.length - 1) expect(count.x + count.width / 2).toBeLessThan(goals[i + 1].count.x - goals[i + 1].count.width / 2);
    expect(count.x - count.width / 2).toBeGreaterThan(18);
    expect(check!.x + check!.width / 2).toBeLessThan(372);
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
  expect(level.text).toBe('100');
  expect(moves.text).toBe(String(attempt.movesRemaining));
  expect(level.x + level.width / 2 + 10).toBeLessThan(moves.x - moves.width / 2);
  expect(Number(level.style.fontSize)).toBeGreaterThanOrEqual(13);
  expect(Number(moves.style.fontSize)).toBeGreaterThanOrEqual(13);
  hud.root.destroy({ children: true });
});

test.each([[172, undefined, '21,750'], [200, undefined, '24,250'], [199, CAMPAIGN_BOOSTERS_REVISION, '20,750']] as const)(
  'reserves the entire grouped points fraction on Level %i revision %s', (level, revision, target) => {
    const attempt = createCampaignAttempt(level, revision);
    const hud = new BaubleCampaignHud(attempt, art);
    const { count } = readGoal(hud, 'points');
    const font = count.style.fontSize, center = count.x;
    expect(count.text).toBe('0/' + target);
    hud.update({ ...attempt, goals: attempt.goals.map(goal => ({ ...goal, collected: goal.target })) });
    expect(count.text).toBe(target + '/' + target);
    expect(count.style.fontSize).toBe(font);
    expect(Number(font)).toBeGreaterThanOrEqual(14);
    expect(count.x).toBe(center);
    expect(center - count.width / 2).toBeGreaterThan(18);
    expect(center + count.width / 2).toBeLessThan(372);
    hud.root.destroy({ children: true });
  });

test.each([1, 10, 49, 103, 172] as const)('fixes the Level %i fraction fields and check positions before the first collection', level => {
  const { opening, won } = play(level, level === 49 ? 'mixed' : undefined);
  const hud = new BaubleCampaignHud(opening, art);
  const layout = () => hud.checklistSlots.map(({ count, icon, check }) =>
    [count.x, count.y, count.style.fontSize, count.scale.x, count.scale.y, icon?.x, icon?.y, check.x, check.y]);
  const initial = layout();
  const slots = hud.checklistSlots;
  expect(new Set(slots.map(slot => slot.count.style.fontSize)).size).toBe(1);
  expect(new Set(slots.map(slot => slot.count.y)).size).toBe(1);
  expect(new Set(slots.map(slot => slot.icon.y)).size).toBe(1);
  for (const { icon, count, check } of slots) {
    expect(count.x).toBe(icon.x);
    expect(count.anchor.x).toBe(.5);
    expect(count.y).toBeGreaterThan(icon.y);
    expect(check.x).toBeGreaterThan(icon.x);
    expect(check.y).toBeLessThan(icon.y);
  }
  hud.update({ ...opening, goals: opening.goals.map((goal, i) => ({ ...goal, collected: i ? 9 : goal.target })) });
  expect(layout()).toEqual(initial);
  hud.update(won, BAUBLE_PERSPECTIVE);
  expect(layout()).toEqual(initial);
  expect(hud.checklistSlots.every(slot => slot.check.visible && slot.completePlate.visible)).toBe(true);
  hud.root.destroy({ children: true });
});

test('labels the collected star and points badge with their current progress', () => {
  const { opening, won } = play(172);
  const hud = new BaubleCampaignHud(opening, art);
  const [stars, points] = hud.checklistSlots;
  expect(stars.icon.label).toBe('campaign-star-badge');
  expect(points.icon.label).toBe('campaign-points-badge');
  expect(points.icon.children.some(node => node instanceof Text && node.text === 'PTS')).toBe(true);
  expect(stars.count.accessibleHint).toBe('Stars, 0 of 13');
  expect(points.count.accessibleHint).toBe('Points, 0 of 21,750');
  hud.update(won);
  expect(stars.count.accessibleHint).toBe('Stars, 13 of 13, complete');
  expect(points.count.accessibleHint).toBe('Points, 21,750 of 21,750, complete');
  hud.root.destroy({ children: true });
});

test.each([1, 40, 103, 172] as const)('insets every completed plate and its stroke on Level %i', level => {
  const { opening, won } = play(level);
  const hud = new BaubleCampaignHud(opening, art);
  for (const projection of [undefined, BAUBLE_PERSPECTIVE]) {
    hud.update(won, projection);
    const plateBounds = hud.checklistSlots.map(({ completePlate }) => completePlate.getLocalBounds());
    for (const [i, bounds] of plateBounds.entries()) {
      expect(bounds.minY).toBeGreaterThanOrEqual(157);
      expect(bounds.maxY).toBeLessThanOrEqual(203);
      expect(bounds.minX).toBeGreaterThan(18);
      expect(bounds.maxX).toBeLessThan(372);
      if (i > 0) expect(bounds.minX).toBeGreaterThan(plateBounds[i - 1].maxX);
      const { check, icon, count } = hud.checklistSlots[i];
      expect(check.y - check.height / 2).toBeGreaterThan(bounds.minY);
      expect(icon.y - icon.height / 2).toBeGreaterThan(bounds.minY);
      expect(count.y + count.height / 2).toBeLessThanOrEqual(bounds.maxY);
    }
  }
  hud.root.destroy({ children: true });
});

test.each([
  [35, [299]],
  [39, [299, 299]],
  [40, [299, 299, 299]],
  [5, [299, 299, 299]],
] as const)('the Level %i landscape HUD leaves room for the wallet and restores portrait positions', (level, goalYs) => {
  vi.spyOn(FillGradient.prototype, 'buildGradient').mockImplementation(function(this: FillGradient) {
    this.texture ??= new Texture({ source: new TextureSource({ width: 256, height: 1 }) });
  });
  const opening = createCampaignAttempt(level);
  const attempt = { ...opening, goals: opening.goals.map(goal => ({ ...goal, collected: goal.kind === 'stars' ? goal.target : 0 })) };
  const hud = new BaubleCampaignHud(attempt, art);
  const levelLabel = hud.root.getChildByLabel('campaign-level-label')!;
  const movesLabel = hud.root.getChildByLabel('campaign-moves-label')!;
  const panel = hud.root.getChildByLabel('campaign-goals-panel')!;
  const positions = () => hud.checklistSlots.map(({ count, icon, check }) => [count.y, icon.y, check.y]);
  const portrait = positions();
  try {
    hud.layout(true, false);
    // Include the panel shadow and reserve room for the wallet coin above its center.
    expect(panel.getLocalBounds().maxY + 13.5 + 8).toBeLessThan(LANDSCAPE_CAMPAIGN.wallet.y);
    for (const { completePlate } of hud.checklistSlots) {
      expect(completePlate.getLocalBounds().maxY + 13.5 + 8).toBeLessThan(LANDSCAPE_CAMPAIGN.wallet.y);
      expect(completePlate.getLocalBounds().minY).toBeGreaterThan(LANDSCAPE_CAMPAIGN.achievements.y + 42);
    }
    expect([levelLabel.y, movesLabel.y]).toEqual([273.5, 273.5]);
    expect(hud.checklistSlots.map(({ count }) => count.y)).toEqual(goalYs);
    if (level === 40) {
      const { count, check, completePlate, icon } = hud.checklistSlots[2];
      const plate = completePlate.getLocalBounds();
      expect(count.text).toBe('8/8');
      expect(check.visible && completePlate.visible).toBe(true);
      expect(icon.y).toBeLessThan(count.y);
      expect(plate.containsPoint(count.x, count.y)).toBe(true);
      expect(plate.containsPoint(check.x, check.y)).toBe(true);
    }

    hud.layout(false, false);
    expect([levelLabel.y, movesLabel.y]).toEqual([167, 167]);
    expect(positions()).toEqual(portrait);
    hud.layout(true, false);
    expect(hud.checklistSlots.map(({ count }) => count.y)).toEqual(goalYs);
  } finally {
    hud.root.destroy({ children: true });
  }
});

test.each([45, 56, 110, 135] as const)('Level %i restores portrait objective positions after landscape icon scaling', level => {
  vi.spyOn(FillGradient.prototype, 'buildGradient').mockImplementation(function(this: FillGradient) {
    this.texture ??= new Texture({ source: new TextureSource({ width: 256, height: 1 }) });
  });
  const hud = new BaubleCampaignHud(createCampaignAttempt(level), art);
  const portraitSlots = () => hud.checklistSlots.map(({ count, icon, check }) => ({
    count: [count.x, count.y, count.style.fontSize],
    icon: [icon.x, icon.y, icon.scale.x, icon.scale.y],
    check: [check.x, check.y],
  }));
  const initial = portraitSlots();
  try {
    for (let i = 0; i < 2; i++) {
      hud.layout(true, false);
      hud.layout(false, false);
      expect(portraitSlots()).toEqual(initial);
    }
  } finally {
    hud.root.destroy({ children: true });
  }
});
