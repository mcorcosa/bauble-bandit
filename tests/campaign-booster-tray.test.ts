import { Container, Graphics, Text } from 'pixi.js';
import './pixi-filter-context';
import { expect, test, vi } from 'vitest';
import type { CampaignBoardControls, CampaignBoardView } from '../src/application/CampaignBoot';
import { campaignBoosterTray } from '../src/presentation/BaubleBoosterTray';
import { BANDIT_TEAL } from '../src/presentation/BaubleBanditLayout';

function tray(balance: number, stock = 0, level = 8) {
  const root = new Container();
  const selectBooster = vi.fn();
  const view = { playback: { state: { level } }, selectBooster } as unknown as CampaignBoardView;
  const controls: CampaignBoardControls = { busy: false, unlocked: true, coinBalance: balance,
    stock: { bomb: 0, crossburst: stock, 'color-sweep': 0 } };
  campaignBoosterTray(root, view, controls, undefined, 1);
  return { root, button: root.getChildByLabel('control:Cross Key')!, selectBooster };
}

test.each([149, 150])('the 150 price stays crisp and changes at exact affordability, balance %s', balance => {
  const { root, button, selectBooster } = tray(balance);
  const badge = button.getChildByLabel('booster-buy-badge') as Graphics;
  const price = button.getChildByLabel('booster-price') as Text;
  expect(button.alpha).toBe(1);
  const fill = badge.context.instructions[0].data.style as { color: number };
  expect(fill.color).toBe(balance < 150 ? 0xc52c3b : BANDIT_TEAL);
  expect(price.text).toBe('150');
  expect(price.style.fill).toBe(0xffffff);
  expect(price.style.trim).toBe(true);
  expect(price.anchor.y).toBe(.5);
  expect(price.y).toBe(3.5);
  expect(button.accessibleHint?.includes('Insufficient funds')).toBe(balance < 150);
  button.emit('pointertap', {} as never);
  expect(selectBooster).toHaveBeenCalledWith('crossburst');
  root.destroy({ children: true });
});

test('owned and locked slots retain their distinct states at zero balance', () => {
  for (const [stock, level] of [[1, 8], [0, 1]]) {
    const { root, button } = tray(0, stock, level);
    expect(button.alpha).toBe(1);
    expect(button.getChildByLabel('booster-buy-badge')).toBeNull();
    expect(button.accessibleHint).toMatch(stock ? /^Use Cross Key/ : /Locked/);
    if (!stock) expect(button.getChildByLabel('booster-padlock')).toBeTruthy();
    root.destroy({ children: true });
  }
});
