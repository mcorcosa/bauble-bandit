import { CanvasTextMetrics, Container, Graphics, Rectangle, Text } from 'pixi.js';
import './pixi-filter-context';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CampaignBoardControls, CampaignBoardView } from '../src/application/CampaignBoot';
import { boosterTrayCenter, campaignBoosterTray } from '../src/presentation/BaubleBoosterTray';
import { BANDIT_TEAL, LANDSCAPE_CAMPAIGN, PORTRAIT_BOOSTER_TRAY } from '../src/presentation/BaubleBanditLayout';
import { gameLocale } from '../src/localization/GameLocale';
import { coinAmount, spokenCoins } from '../src/presentation/BaubleCurrency';

beforeEach(() => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => vi.mocked(CanvasTextMetrics.measureText).mockRestore());

function tray(balance: number, stock = 0, level = 8) {
  const root = new Container();
  const selectBooster = vi.fn();
  const view = { playback: { state: { level } }, selectBooster } as unknown as CampaignBoardView;
  const controls: CampaignBoardControls = { busy: false, unlocked: true, coinBalance: balance,
    stock: { bomb: 0, crossburst: stock, 'color-sweep': 0 } };
  campaignBoosterTray(root, view, controls, undefined, 1);
  return { root, button: root.getChildByLabel('control:Cross')!, selectBooster };
}

test.each(['es', 'fr', 'pt', 'hi', 'ar'] as const)('the %s tray retains IDs and prices while translating the displayed actions', language => {
  const preference = gameLocale.preference;
  gameLocale.select(language);
  try {
    const { root, button, selectBooster } = tray(300);
    expect((button.getChildByLabel('booster-name') as Text).text).toBe(gameLocale.text('Cross'));
    expect((button.getChildByLabel('booster-price') as Text).text).toBe(gameLocale.number(300));
    expect(button.accessibleHint).toBe(gameLocale.text('Buy {name} for {amount}. Place one on a random bauble.', {
      name: gameLocale.text('Cross'), amount: spokenCoins(300),
    }));
    expect(coinAmount(123456)).toBe(gameLocale.number(123456));
    button.emit('pointertap', {} as never);
    expect(selectBooster).toHaveBeenCalledWith('crossburst');
    root.destroy({ children: true });
  } finally { gameLocale.select(preference); }
});

test.each([299, 300])('the 300 price stays crisp and changes at exact affordability, balance %s', balance => {
  const { root, button, selectBooster } = tray(balance);
  const price = button.getChildByLabel('booster-price') as Text;
  expect(button.alpha).toBe(1);
  const badge = button.getChildByLabel('booster-buy-badge') as Graphics;
  expect(badge.context.instructions[1].data.style).toMatchObject({ color: balance < 300 ? 0xc42e43 : BANDIT_TEAL });
  expect(price.text).toBe('300');
  expect(price.style.fill).toBe(0xffffff);
  expect(price.style.trim).toBe(true);
  expect(price.anchor.y).toBe(.5);
  expect(price.y).toBe(PORTRAIT_BOOSTER_TRAY.height / 2 - 9.5);
  expect(price.y).toBeGreaterThan(button.getChildByLabel('booster-name')!.y);
  expect(button.accessibleHint?.includes('Insufficient funds')).toBe(balance < 300);
  button.emit('pointertap', {} as never);
  expect(selectBooster).toHaveBeenCalledWith('crossburst');
  root.destroy({ children: true });
});

test('owned and locked slots retain their distinct states at zero balance', () => {
  for (const [stock, level] of [[1, 8], [0, 1]]) {
    const { root, button } = tray(0, stock, level);
    expect(button.alpha).toBe(1);
    expect(button.getChildByLabel('booster-buy-badge')).toBeNull();
    expect(button.accessibleHint).toMatch(stock ? /^Use Cross/ : /Locked/);
    if (stock) expect((button.getChildByLabel('booster-stock') as Text).text).toBe('×1 owned');
    if (!stock) expect(button.getChildByLabel('booster-padlock')).toBeTruthy();
    root.destroy({ children: true });
  }
});

test('Bell, Cross and Lantern share ordered physical controls and arrival origins', () => {
  const { root } = tray(1000);
  const names = ['Blast Bell', 'Cross', 'Swirl Lantern'];
  const kinds = ['bomb', 'crossburst', 'color-sweep'] as const;
  const buttons = names.map(name => root.getChildByLabel('control:' + name)!);
  expect(root.children.filter(child => child.label?.startsWith('control:')).map(child => child.label))
    .toEqual(names.map(name => 'control:' + name));
  buttons.forEach((button, index) => {
    expect(button.x).toBe(boosterTrayCenter(kinds[index]).x);
    expect(boosterTrayCenter(kinds[index]).y).toBe(PORTRAIT_BOOSTER_TRAY.y + 15);
    if (index) {
      expect(button.x).toBeGreaterThan(buttons[index - 1].x);
      expect(button.x - buttons[index - 1].x).toBeCloseTo(PORTRAIT_BOOSTER_TRAY.width / 3);
    }
  });
  root.destroy({ children: true });
});

test.each([false, true])('readable tray text and badge remain inside independent hit targets, landscape %s', landscape => {
  const root = new Container();
  const selectBooster = vi.fn();
  const bounds = landscape ? LANDSCAPE_CAMPAIGN.tray : PORTRAIT_BOOSTER_TRAY;
  const view = { playback: { state: { level: 8 } }, selectBooster } as unknown as CampaignBoardView;
  campaignBoosterTray(root, view, { busy: false, unlocked: true, coinBalance: 0,
    stock: { bomb: 0, crossburst: 0, 'color-sweep': 0 } }, undefined, 1, bounds, landscape);
  const buttons = root.children.filter(n => n.label.startsWith('control:'));
  const screenScale = landscape ? 568 / 907 : 500 / 770;
  for (const [i, button] of buttons.entries()) {
    const hit = button.hitArea as Rectangle;
    const name = button.getChildByLabel('booster-name') as Text;
    const price = button.getChildByLabel('booster-price') as Text;
    expect(Number(name.style.fontSize)).toBeGreaterThanOrEqual(18);
    expect(Number(price.style.fontSize)).toBeGreaterThanOrEqual(18);
    const badge = button.getChildByLabel('booster-buy-badge') as Graphics;
    // Even the font's full nominal height must clear the capsule, rather than
    // relying on cream glyph holes to hide an overlap in the actual raster ink.
    expect(badge.getLocalBounds().y - (name.y + Number(name.style.fontSize) / 2)).toBeGreaterThan(0);
    expect(badge.getLocalBounds().x + badge.getLocalBounds().width / 2).toBeCloseTo(0);
    expect(hit.height * screenScale).toBeGreaterThanOrEqual(44);
    expect(hit.width * screenScale).toBeGreaterThanOrEqual(44);
    expect(hit.contains(0, bounds.height / 2 - (landscape ? 12 : 9) + 13)).toBe(true);
    if (i) expect(button.x + hit.x).toBeGreaterThanOrEqual(buttons[i - 1].x + hit.width / 2);
    button.emit('pointertap', {} as never);
  }
  expect(selectBooster.mock.calls.map(c => c[0])).toEqual(['bomb', 'crossburst', 'color-sweep']);
  root.destroy({ children: true });
});

test('compact square scale budgets names and prices in screen pixels and follows its supplied tray origin', () => {
  const root = new Container();
  root.scale.set(500 / 854);
  const bounds = { x: -40, y: 744, width: 470, height: 72 };
  campaignBoosterTray(root, { playback: { state: { level: 8 } } } as unknown as CampaignBoardView,
    { busy: false, unlocked: true, coinBalance: 1200, stock: { bomb: 0, crossburst: 0, 'color-sweep': 0 } },
    undefined, 1, bounds);
  const bell = root.getChildByLabel('control:Blast Bell')!;
  expect(bell.x).toBe(boosterTrayCenter('bomb', bounds).x);
  for (const label of ['booster-name', 'booster-price']) {
    expect(Number((bell.getChildByLabel(label) as Text).style.fontSize) * root.scale.x).toBeCloseTo(12);
  }
  root.destroy({ children: true });
});

test('initial detached footer rebudgets once on attachment without duplicate controls or taps', () => {
  const { root, selectBooster } = tray(1200);
  const host = new Container();
  host.scale.set(.6);
  host.addChild(root);
  const buttons = root.children.filter(n => n.label.startsWith('control:'));
  expect(buttons).toHaveLength(3);
  const cross = root.getChildByLabel('control:Cross')!;
  expect(Number((cross.getChildByLabel('booster-price') as Text).style.fontSize) * .6).toBeCloseTo(12);
  cross.emit('pointertap', {} as never);
  expect(selectBooster).toHaveBeenCalledExactlyOnceWith('crossburst');
  host.destroy({ children: true });
});
