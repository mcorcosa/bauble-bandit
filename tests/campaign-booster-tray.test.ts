import { CanvasTextMetrics, Container, Graphics, Text } from 'pixi.js';
import './pixi-filter-context';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CampaignBoardControls, CampaignBoardView } from '../src/application/CampaignBoot';
import { boosterTrayCenter, campaignBoosterTray } from '../src/presentation/BaubleBoosterTray';
import { BOUGH_GOLD, PORTRAIT_BOOSTER_TRAY } from '../src/presentation/BaubleBanditLayout';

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

test.each([299, 300])('the 300 price stays crisp and changes at exact affordability, balance %s', balance => {
  const { root, button, selectBooster } = tray(balance);
  const price = button.getChildByLabel('booster-price') as Text;
  expect(button.alpha).toBe(1);
  expect(button.children.filter(node => node instanceof Graphics).map(node => node.label)).toEqual(['wallet-coin']);
  expect(price.text).toBe('300');
  expect(price.style.fill).toBe(balance < 300 ? 0xff9998 : BOUGH_GOLD);
  expect(price.style.trim).toBe(true);
  expect(price.anchor.y).toBe(.5);
  expect(price.y).toBe(PORTRAIT_BOOSTER_TRAY.height / 2 - 9);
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
    if (index) {
      expect(button.x).toBeGreaterThan(buttons[index - 1].x);
      expect(button.x - buttons[index - 1].x).toBeCloseTo(PORTRAIT_BOOSTER_TRAY.width / 3);
    }
  });
  root.destroy({ children: true });
});
