import './pixi-filter-context';
import { Application, CanvasTextMetrics, Container, Rectangle, Sprite, Text, type FederatedPointerEvent } from 'pixi.js';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { campaignProgress, emptyCampaignSave } from '../src/application/CampaignProgress';
import { PUBLIC_TITLE } from '../src/branding';
import { BANDIT_INK, BANDIT_PAPER } from '../src/presentation/BaubleBanditLayout';
import { brandFixture } from './brand-fixture';
import type { BrandArt } from '../src/presentation/BrandArt';
import { PixiShell } from '../src/presentation/PixiShell';

beforeEach(() => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: String(text).length * Number(style.fontSize) * .55, height: Number(style.fontSize) * 1.15,
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => { vi.mocked(CanvasTextMetrics.measureText).mockRestore(); vi.unstubAllGlobals(); });

function fixture(brand?: BrandArt) {
  const stage = new Container(), screen = { width: 821, height: 462 };
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const canvas = { style: { setProperty: vi.fn() } };
  const accessibility = { isActive: false, div: { style: { setProperty: vi.fn() } },
    setAccessibilityEnabled: vi.fn((enabled: boolean) => { accessibility.isActive = enabled; }) };
  const renderer = Object.assign(new EventEmitter(), { resolution: 1, background: { color: 0 }, accessibility });
  const render = vi.fn();
  const app = { stage, screen, renderer, ticker, canvas, render } as unknown as Application;
  const shell = new PixiShell(app, undefined, undefined, undefined, undefined, brand, 'bauble-bandit',
    undefined, undefined, async () => () => undefined);
  const get = (label: string) => stage.getChildByLabel(label, true)!;
  const resize = (width: number, height: number) => { screen.width = width; screen.height = height; renderer.emit('resize'); };
  return { shell, screen, stage, get, resize, renderer, ticker, canvas, accessibility, render };
}

test('pause controls and the independent achievement entry stay aligned and tappable after rotation', () => {
  const f = fixture(), resume = vi.fn(), retry = vi.fn(), menu = vi.fn(), open = vi.fn();
  try {
    f.shell.campaignPause(resume, retry, menu);
    f.shell.campaignAchievements({ kind: 'button', count: 8, open });
    expect(f.render).toHaveBeenCalledOnce();
    for (const [width, height] of [[821, 462], [390, 844], [320, 568], [568, 320], [500, 500], [821, 462]]) {
      f.resize(width, height);
      const buttons = ['Resume', 'Retry attempt', 'Back to menu', 'Achievements'].map(label => f.get('control:' + label));
      const bounds = buttons.map(button => button.getBounds());
      for (let i = 0; i < bounds.length; i++) {
        const b = bounds[i];
        expect(b.minX).toBeGreaterThan(0);
        expect(b.maxX).toBeLessThan(width);
        expect(b.minY).toBeGreaterThan(0);
        expect(b.maxY).toBeLessThan(height);
        if (i) expect(b.minY).toBeGreaterThan(bounds[i - 1].maxY);
        expect(buttons[i].accessibleTitle).toBeTruthy();
        const hit = buttons[i].hitArea as Rectangle;
        expect(hit.height * buttons[i].worldTransform.d).toBeGreaterThanOrEqual(43.99);
      }
      for (const button of buttons.slice(1)) expect(button.x).toBe(buttons[0].x);
      expect(buttons[0].getGlobalPosition().x).toBeCloseTo(buttons[3].getGlobalPosition().x);
      if (width > height) {
        expect((bounds[0].minX + bounds[0].maxX) / 2).toBeGreaterThan(width / 2);
        if (width >= 821) expect(bounds[0].minX).toBeGreaterThan(width / 2);
      }
      expect(f.stage.getChildByLabel('control:Cat Wardrobe', true)).toBeNull();
    }
    for (const [label, action] of [['Resume', resume], ['Retry attempt', retry], ['Back to menu', menu], ['Achievements', open]] as const) {
      f.get('control:' + label).emit('pointertap', {} as FederatedPointerEvent);
      expect(action).toHaveBeenCalledOnce();
    }
  } finally { f.shell.destroy(); }
});

test('campaign book suppresses native tap highlight while keeping focusable controls and the paused route', () => {
  const f = fixture(), close = vi.fn(), resume = vi.fn();
  try {
    f.shell.campaignPause(resume, vi.fn(), vi.fn());
    f.shell.campaignAchievements({ kind: 'book', entries: [], balance: 0, claim: vi.fn(), close });
    expect(f.render).toHaveBeenCalledOnce();
    expect(f.canvas.style.setProperty).toHaveBeenCalledWith('-webkit-tap-highlight-color', 'transparent');
    expect(f.accessibility.div.style.setProperty).toHaveBeenCalledWith('-webkit-tap-highlight-color', 'transparent');
    expect(f.accessibility.setAccessibilityEnabled).toHaveBeenCalledWith(true);
    expect(f.get('control:Close').accessible).toBe(true);
    expect(f.get('control:Close').accessibleTitle).toBe('Close');
    f.resize(320, 568);
    f.shell.setViewportInsets({ top: 16, right: 6, bottom: 12, left: 8 });
    const b = f.get('control:Close').getBounds();
    expect(b.minX).toBeGreaterThan(8);
    expect(b.maxY).toBeLessThan(556);
    f.get('control:Close').emit('pointertap', {} as FederatedPointerEvent);
    expect(close).toHaveBeenCalledOnce();
    f.shell.campaignAchievements({ kind: 'button', count: 0, open: vi.fn() });
    expect(f.accessibility.setAccessibilityEnabled).toHaveBeenLastCalledWith(false);
    f.get('control:Resume').emit('pointertap', {} as FederatedPointerEvent);
    expect(resume).toHaveBeenCalledOnce();
  } finally { f.shell.destroy(); }
});

test('campaign shell preserves the full accessible brand, static reduced-motion loading and real route callbacks', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const brand = brandFixture(), f = fixture(brand), next = vi.fn(), retry = vi.fn();
  try {
    f.shell.loading('Preparing ' + PUBLIC_TITLE + '…');
    expect(f.renderer.background.color).toBe(BANDIT_PAPER);
    const loadingLogo = f.get('public-logo:horizontal') as Sprite;
    expect(loadingLogo.accessibleTitle).toBe(PUBLIC_TITLE);
    expect(loadingLogo.texture).toBe(brand.textures.horizontal);
    expect((f.get('loading-status') as Text).style.fill).toBe(BANDIT_INK);
    expect(f.ticker.add).not.toHaveBeenCalled();
    f.shell.campaignMenu(campaignProgress(emptyCampaignSave()), next);
    const menuLogo = f.get('public-logo:horizontal') as Sprite;
    expect(menuLogo.accessibleTitle).toBe(PUBLIC_TITLE);
    expect(menuLogo.texture).toBe(brand.textures.horizontal);
    expect((f.get('campaign-menu-wallet') as Text).text).toBe('0');
    f.get('control:Continue').emit('pointertap', {} as FederatedPointerEvent);
    expect(next).toHaveBeenCalledOnce();
    f.shell.error('Campaign storage is unavailable.', retry);
    const error = f.get('control:Retry');
    expect(error.accessibleTitle).toBe('Retry');
    error.emit('pointertap', {} as FederatedPointerEvent);
    expect(retry).toHaveBeenCalledOnce();
    f.shell.campaignEnd(next);
    f.get('control:Back to menu').emit('pointertap', {} as FederatedPointerEvent);
    expect(next).toHaveBeenCalledTimes(2);
  } finally { f.shell.destroy(); }
});
