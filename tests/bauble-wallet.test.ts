import './pixi-filter-context';
import { CanvasTextMetrics, Text } from 'pixi.js';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WALLET_ROLL_MS, WalletCounter, WalletMotion } from '../src/presentation/BaubleWallet';
import { gameLocale } from '../src/localization/GameLocale';

beforeEach(() => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: Array.from(text).length * Number(style.fontSize) * .55, height: Number(style.fontSize) * 1.15,
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => vi.restoreAllMocks());

test.each([[1140, 990], [1000000, 999850], [99, 100]] as const)('odometer preserves right edge, plate and sign across %i → %i', (from, to) => {
  const previous = gameLocale.preference;
  try {
    for (const language of ['en', 'fr', 'ar'] as const) {
      gameLocale.select(language);
      const state = new WalletMotion(from);
      const wallet = new WalletCounter(state, { label:'wallet', size:22, maxAmountWidth:120, resolution:1 });
      try {
        wallet.place(172, 365);
        expect(wallet.getChildByLabel('wallet-delta')!.visible).toBe(false);
        wallet.setBalance(to, false);
        const plate = wallet.getChildByLabel('wallet-plate')!;
        const digits = wallet.getChildByLabel('wallet-odometer')!;
        const delta = wallet.getChildByLabel('wallet-delta') as Text;
        const right = wallet.amount.getBounds().maxX;
        expect(delta.text).toBe((to >= from ? '+' : '−') + gameLocale.number(Math.abs(to - from)));
        expect(delta.visible && digits.visible).toBe(true);
        expect(wallet.amount.renderable).toBe(false);
        wallet.advance(120, false);
        expect(digits.getBounds().maxX).toBeLessThan(plate.getBounds().maxX);
        expect(digits.getBounds().maxX).toBeLessThan(delta.getBounds().minX);
        wallet.advance(130, false);
        expect(wallet.amount.renderable).toBe(false);
        const midTravel = digits.children.filter(glyph => glyph.visible).map(glyph => glyph.y);
        wallet.advance(200, false);
        expect(digits.children.filter(glyph => glyph.visible).map(glyph => glyph.y)).not.toEqual(midTravel);
        expect(wallet.amount.renderable).toBe(false);
        wallet.advance(WALLET_ROLL_MS - 450, false);
        expect(wallet.amount.getBounds().maxX).toBeCloseTo(right);
        expect(wallet.amount.text).toBe(gameLocale.number(to));
        expect(wallet.amount.renderable).toBe(true);
        expect(digits.visible).toBe(false);
        expect(delta.visible).toBe(true);
        wallet.setBalance(to, false);
        expect(state.age).toBe(WALLET_ROLL_MS);
        wallet.advance(1649 - WALLET_ROLL_MS, false);
        expect(delta.visible).toBe(true);
        wallet.advance(1, false);
        expect(delta.visible).toBe(false);
      } finally { wallet.destroy({ children:true }); }
    }
  } finally { gameLocale.select(previous); }
});

test('reduced motion presents the committed balance and signed feedback without rolling; silent sync has no flash', () => {
  const state = new WalletMotion(150);
  const wallet = new WalletCounter(state, { label:'wallet', size:22, maxAmountWidth:120, resolution:1 });
  try {
    wallet.setBalance(0, true);
    expect(wallet.amount.renderable).toBe(true);
    expect(wallet.getChildByLabel('wallet-odometer')!.visible).toBe(false);
    expect(wallet.getChildByLabel('wallet-delta')!.visible).toBe(true);
    wallet.setBalance(2, false, false);
    expect(state.active).toBe(false);
    expect(wallet.getChildByLabel('wallet-delta')!.visible).toBe(false);
  } finally { wallet.destroy({children:true}); }
});

test('menu delta reserves clear vertical space and returns to the usual wallet center', () => {
  const wallet = new WalletCounter(new WalletMotion(4160), { label:'wallet', size:23, maxAmountWidth:105,
    resolution:1, deltaBelow:true, activeLift:13 });
  try {
    wallet.place(115, 163);
    wallet.setBalance(4229, false);
    const plate = wallet.getChildByLabel('wallet-plate')!.getBounds();
    const delta = wallet.getChildByLabel('wallet-delta-plate')!.getBounds();
    expect(delta.minY - plate.maxY).toBeGreaterThan(2);
    expect(delta.maxY).toBeLessThan(192);
    wallet.advance(1800, false);
    expect(wallet.y).toBe(163);
  } finally { wallet.destroy({children:true}); }
});

test.each([[389, 40, 27, 269], [369, 55, 32, 229]])('book header reserves a left-hand signed change at right edge %i', (right, maxAmountWidth, maxDeltaWidth, left) => {
  const wallet = new WalletCounter(new WalletMotion(999999), { label:'wallet', size:16, maxAmountWidth,
    maxDeltaWidth, resolution:1, deltaLeft:true });
  try {
    wallet.place(right, 27);
    wallet.setBalance(1000009, false);
    const plate = wallet.getChildByLabel('wallet-plate')!.getBounds();
    const delta = wallet.getChildByLabel('wallet-delta-plate')!.getBounds();
    expect(delta.maxX).toBeLessThan(plate.minX);
    expect(delta.minX).toBeGreaterThan(left);
    expect(delta.maxY).toBeLessThan(45);
  } finally { wallet.destroy({children:true}); }
});
