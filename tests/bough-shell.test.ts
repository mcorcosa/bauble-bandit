import './pixi-filter-context';
import { Application, CanvasTextMetrics, Container, Graphics, Rectangle, Sprite, Text, Texture, type FederatedPointerEvent } from 'pixi.js';
import { achievementBook } from '../src/application/CampaignAchievements';
import * as campaignArt from '../src/presentation/BaubleBanditArt';
import { PENGUIN_TEXTURES, PolarArt, type AssetSpec } from '../src/presentation/PolarArt';
import { BaubleCampaignHud } from '../src/presentation/BaubleCampaignHud';
import { createCampaignAttempt } from '../src/domain';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { campaignProgress, emptyCampaignSave } from '../src/application/CampaignProgress';
import { PUBLIC_TITLE } from '../src/branding';
import { BANDIT_INK, BANDIT_PAPER, campaignLayout, fitViewport, LANDSCAPE_CAMPAIGN } from '../src/presentation/BaubleBanditLayout';
import { brandFixture } from './brand-fixture';
import type { BrandArt } from '../src/presentation/BrandArt';
import { PixiShell } from '../src/presentation/PixiShell';
import { gameLocale } from '../src/localization/GameLocale';

beforeEach(() => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: String(text).length * Number(style.fontSize) * .55, height: Number(style.fontSize) * 1.15,
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => { vi.mocked(CanvasTextMetrics.measureText).mockRestore(); vi.unstubAllGlobals(); });

function fixture(brand?: BrandArt, art?: PolarArt) {
  const stage = new Container(), screen = { width: 821, height: 462 };
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const canvas = { style: { setProperty: vi.fn() } };
  const accessibility = { isActive: false, div: { style: { setProperty: vi.fn() } },
    setAccessibilityEnabled: vi.fn((enabled: boolean) => { accessibility.isActive = enabled; }) };
  const renderer = Object.assign(new EventEmitter(), { resolution: 1, background: { color: 0 }, accessibility });
  const render = vi.fn();
  const app = { stage, screen, renderer, ticker, canvas, render } as unknown as Application;
  const shell = new PixiShell(app, art, undefined, undefined, undefined, brand, 'bauble-bandit',
    undefined, undefined, async () => () => undefined);
  const get = (label: string) => stage.getChildByLabel(label, true)!;
  const resize = (width: number, height: number) => { screen.width = width; screen.height = height; renderer.emit('resize'); };
  return { shell, screen, stage, get, resize, renderer, ticker, canvas, accessibility, render };
}

test('only an achievement toast needs the collectible texture on the idle button route', () => {
  const art = {} as PolarArt;
  const f = fixture(undefined, art);
  const texture = new Texture({ source: Texture.WHITE.source });
  const lookup = vi.spyOn(campaignArt, 'baubleGoalTexture').mockReturnValue(texture);
  const entry = { ...achievementBook({}, 0, []).find(row => row.id.startsWith('stars-'))!, earned: true, claimed: false };
  const button = { kind: 'button' as const, count: 1, open: vi.fn() };
  try {
    f.shell.campaignAchievements(button);
    expect(lookup).not.toHaveBeenCalled();
    f.shell.campaignAchievements({ ...button, toast: { entry, sound: false, clock: { elapsed: 0 }, finished: vi.fn() } });
    expect(lookup).toHaveBeenCalledWith(art, 'stars');
    const icon = f.get('achievement-icon:' + entry.id).children[0] as Graphics;
    expect(icon.context.instructions.some(step => step.action === 'texture' && step.data.image === texture)).toBe(true);
    f.shell.campaignAchievements(button);
    expect(lookup).toHaveBeenCalledOnce();
    expect(texture.destroyed).toBe(true);
  } finally { lookup.mockRestore(); f.shell.destroy(); }
});

test.each(['ice-1', 'baubles-20000'])('campaign toast aligns beside or above the entry and badge for %s', id => {
  const f = fixture();
  const previous = gameLocale.preference;
  try {
    gameLocale.select('en');
    // Use the real overlay and viewport reflow without constructing the unrelated board renderer.
    (f.shell as unknown as { campaignGuided: boolean }).campaignGuided = false;
    const entry = { ...achievementBook({}, 0, []).find(row => row.id === id)!, earned: true, claimed: false };
    const finished = vi.fn(), open = vi.fn(), clock = { elapsed: 0 };
    f.shell.campaignAchievements({ kind: 'button', count: 12, open, toast: { entry, sound: false, clock, finished } });
    const button = f.get('control:Achievements'), toast = f.get('achievement-toast');
    for (const [width, height, left, top, right, bottom] of [
      [821, 462, 0, 0, 0, 0], [568, 320, 12, 8, 12, 8], [1600, 600, 0, 0, 0, 0],
      [821, 462, 37, 22, 48, 16], [320, 568, 0, 0, 0, 0], [390, 844, 0, 0, 0, 0],
      [500, 500, 0, 0, 0, 0], [390, 480, 0, 0, 0, 0], [320, 568, 10, 24, 8, 14],
      [821, 462, 0, 0, 0, 0],
    ]) {
      f.resize(width, height);
      f.shell.setViewportInsets({ top, right, bottom, left });
      const profile = campaignLayout(width - left - right, height - top - bottom, false);
      const fitted = fitViewport(width - left - right, height - top - bottom, profile.screen);
      const visible = button.getBounds(), notice = toast.getBounds();
      expect(notice.minX).toBeGreaterThanOrEqual(left);
      expect(notice.maxX).toBeLessThan(width - right);
      expect(notice.minY).toBeGreaterThanOrEqual(top);
      expect(notice.maxY).toBeLessThan(height - bottom);
      if (profile.landscape) {
        expect(notice.minX - visible.maxX).toBeCloseTo(8 * fitted.scale);
        expect(notice.minY + .01).toBeGreaterThanOrEqual(top + fitted.y + (LANDSCAPE_CAMPAIGN.achievements.y + 8) * fitted.scale);
        expect(notice.maxX).toBeLessThan(left + fitted.x + profile.boardRect.x * fitted.scale);
        expect(notice.maxY).toBeCloseTo(top + fitted.y + (LANDSCAPE_CAMPAIGN.status.y - 5) * fitted.scale);
      } else {
        const hit = button.hitArea as Rectangle;
        const badgeTop = Math.min(visible.minY, button.toGlobal({ x: 0, y: hit.y }).y);
        expect(notice.maxX).toBeCloseTo(button.toGlobal({ x: hit.right, y: 0 }).x);
        expect(badgeTop - notice.maxY).toBeCloseTo(5 * fitted.scale);
      }
    }
    expect(clock.elapsed).toBe(0);
    expect(finished).not.toHaveBeenCalled();
    button.emit('pointertap', {} as FederatedPointerEvent);
    expect(open).toHaveBeenCalledOnce();
  } finally { gameLocale.select(previous); f.shell.destroy(); }
});

test('portrait achievement toast suppresses only the HUD title until rotation or overlay removal', () => {
  const assets = ['bandit_tree', 'tile_shadow_soft', 'companion_bandit', ...Object.values(PENGUIN_TEXTURES)]
    .map(id => ({ id, file: '', width: 1, height: 1, anchor: [.5, .5] }) satisfies AssetSpec);
  const art = new PolarArt({ version: 1, nominalDensity: 1, assets },
    Object.fromEntries(assets.map(({ id }) => [id, Texture.WHITE])));
  const brand = brandFixture(), f = fixture(brand);
  const hud = new BaubleCampaignHud(createCampaignAttempt(21), art, brand, true);
  const title = hud.root.getChildByLabel('public-logo:horizontal')!;
  const mascot = hud.root.getChildByLabel('campaign-mascot')!;
  const entry = { ...achievementBook({}, 0, []).find(row => row.id === 'ice-1')!, earned: true, claimed: false };
  const button = { kind: 'button' as const, count: 1, open: vi.fn() };
  const toast = { ...button, toast: { entry, sound: false, clock: { elapsed: 0 }, finished: vi.fn() } };
  try {
    Object.assign(f.shell, { campaignGuided: false, campaignHud: hud });
    f.resize(320, 568);
    f.shell.campaignAchievements(toast);
    expect(title.renderable).toBe(false);
    expect(title.visible && mascot.renderable && mascot.visible).toBe(true);
    // The existing RetryGiftPresentation may hide or restore visible independently.
    title.visible = false;
    f.resize(821, 462);
    expect(title.renderable).toBe(true);
    expect(title.visible).toBe(false);
    f.resize(320, 568);
    title.visible = true;
    expect(title.renderable).toBe(false);
    f.shell.campaignAchievements(button);
    expect(title.renderable && title.visible).toBe(true);
    f.shell.campaignAchievements(toast);
    const content = (f.shell as unknown as { content: Container }).content;
    const result = content.addChild(new Container({ label: 'campaign-result' }));
    f.resize(320, 568);
    expect(title.renderable && title.visible).toBe(true);
    expect(f.get('achievement-toast').visible).toBe(false);
    result.destroy();
    f.shell.campaignAchievements(toast);
    f.shell.campaignAchievements({ kind: 'book', entries: [], balance: 0, claim: vi.fn(), close: vi.fn() });
    expect(title.renderable && title.visible).toBe(true);
    f.shell.campaignAchievements(toast);
    f.shell.campaignPause(vi.fn(), vi.fn());
    expect(title.renderable && title.visible).toBe(true);
  } finally { hud.root.destroy({ children: true }); f.shell.destroy(); }
});

test.each([false, true])('pause has three equal controls and no achievement or menu hit areas after rotation (menu unlocked: %s)', menuUnlocked => {
  const f = fixture(), resume = vi.fn(), retry = vi.fn(), menu = vi.fn(), open = vi.fn();
  try {
    f.shell.campaignPause(resume, retry, menuUnlocked ? menu : undefined);
    const entry = { ...achievementBook({}, 0, []).find(row => row.id.startsWith('stars-'))!, earned: true, claimed: false };
    f.shell.campaignAchievements({ kind: 'button', count: 8, open, toast: { entry, sound: false, clock: { elapsed: 0 }, finished: vi.fn() } });
    expect(f.render).toHaveBeenCalledOnce();
    const panel = f.get('bough-shell-panel');
    expect(panel.children.filter(n => n.label.startsWith('control:')).map(n => n.label)).toEqual([
      'control:Resume', 'control:Retry attempt', 'control:Language',
    ]);
    expect(panel.children.find(n => n instanceof Text && n.text === gameLocale.text('Paused'))?.x).toBe(195);
    for (const label of ['control:Back to menu', 'control:Achievements', 'achievement-toast']) {
      expect(f.stage.getChildByLabel(label, true)).toBeNull();
    }
    for (const [width, height] of [[821, 462], [390, 844], [320, 568], [568, 320], [500, 500], [821, 462]]) {
      f.resize(width, height);
      const buttons = ['Resume', 'Retry attempt', 'Language'].map(label => f.get('control:' + label));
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
        expect(hit.width).toBe(320);
      }
      for (const button of buttons.slice(1)) expect(button.x).toBe(buttons[0].x);
      expect(buttons[0].getGlobalPosition().x).toBeCloseTo(buttons[2].getGlobalPosition().x);
      if (width > height) {
        expect((bounds[0].minX + bounds[0].maxX) / 2).toBeGreaterThan(width / 2);
        if (width >= 821) expect(bounds[0].minX).toBeGreaterThan(width / 2);
      }
      expect(f.stage.getChildByLabel('control:Cat Wardrobe', true)).toBeNull();
    }
    for (const [label, action] of [['Resume', resume], ['Retry attempt', retry]] as const) {
      f.get('control:' + label).emit('pointertap', {} as FederatedPointerEvent);
      expect(action).toHaveBeenCalledOnce();
    }
    expect(menu).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  } finally { f.shell.destroy(); }
});

test('campaign book suppresses native tap highlight while keeping focusable controls and the main menu route', () => {
  const f = fixture(), close = vi.fn(), resume = vi.fn();
  try {
    f.shell.campaignMenu(campaignProgress(emptyCampaignSave()), resume);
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
    f.get('control:Continue').emit('pointertap', {} as FederatedPointerEvent);
    expect(resume).toHaveBeenCalledOnce();
  } finally { f.shell.destroy(); }
});

test('language choices return to the same simplified pause and keep achievement access on the separate menu', async () => {
  const previous = gameLocale.preference;
  const f = fixture(), resume = vi.fn(), retry = vi.fn(), menu = vi.fn(), open = vi.fn();
  const tap = (label: string) => f.get('control:' + label).emit('pointertap', {} as FederatedPointerEvent);
  try {
    gameLocale.select('automatic');
    f.shell.campaignPause(resume, retry, menu);
    f.shell.campaignAchievements({ kind: 'button', count: 2, open });
    tap('Language');
    await vi.waitFor(() => expect(f.get('campaign-language-picker')).toBeTruthy());
    expect(f.get('control:Automatic').getChildByLabel('language-selected')).toBeTruthy();
    for (const [label, language] of [['English', 'en'], ['Español', 'es'], ['Français', 'fr'], ['Português', 'pt'], ['हिन्दी', 'hi'], ['العربية', 'ar']]) {
      expect(f.get('control:' + label).getChildByLabel('language-flag:' + language)).toBeTruthy();
    }
    f.resize(320, 568);
    tap('Español');
    expect(gameLocale.preference).toBe('es');
    expect((f.get('control:Resume').getChildByLabel('control-caption') as Text).text).toBe('Reanudar');
    expect(resume).not.toHaveBeenCalled();
    expect(retry).not.toHaveBeenCalled();
    expect(menu).not.toHaveBeenCalled();
    tap('Language');
    await vi.waitFor(() => expect(f.get('campaign-language-picker')).toBeTruthy());
    expect(f.get('control:Español').getChildByLabel('language-selected')).toBeTruthy();
    tap('Português');
    tap('Language');
    await vi.waitFor(() => expect(f.get('campaign-language-picker')).toBeTruthy());
    const portuguese = f.get('control:Português');
    for (const [width, height] of [[320, 568], [821, 462]]) {
      f.resize(width, height);
      const flag = portuguese.getChildByLabel('language-flag:pt')!.getBounds();
      const text = portuguese.getChildByLabel('control-caption')!.getBounds();
      const check = portuguese.getChildByLabel('language-selected')!.getBounds();
      expect(text.minX - flag.maxX).toBeGreaterThanOrEqual(4);
      expect(check.minX - text.maxX).toBeGreaterThanOrEqual(4);
    }
    tap('Back');
    expect(gameLocale.preference).toBe('pt');
    expect(f.stage.getChildByLabel('control:Achievements', true)).toBeNull();
    expect(f.stage.getChildByLabel('control:Back to menu', true)).toBeNull();
    expect(open).not.toHaveBeenCalled();
    tap('Resume');
    expect(resume).toHaveBeenCalledOnce();
    f.shell.campaignMenu(campaignProgress(emptyCampaignSave()), menu);
    f.shell.campaignAchievements({ kind: 'button', count: 2, open });
    tap('Achievements');
    expect(open).toHaveBeenCalledOnce();
    tap('Continue');
    expect(menu).toHaveBeenCalledOnce();
  } finally { gameLocale.select(previous); f.shell.destroy(); }
});

test('known account and sync recovery copy retains its specific meaning in another language', () => {
  const previous = gameLocale.preference;
  const f = fixture();
  try {
    gameLocale.select('fr');
    const accountChanged = 'Your CrazyGames account changed. Reload to open its saved campaign.';
    f.shell.error(accountChanged, vi.fn());
    const panel = f.get('bough-shell-panel');
    const detail = panel.children.find(child => child instanceof Text && child.text === gameLocale.text(accountChanged));
    expect(detail).toBeDefined();
    expect(f.get('control:Retry').accessibleTitle).toBe('Réessayer');
    const conflict = 'Facebook and this device have different campaign saves. Both were kept. Retry after checking your other device.';
    f.shell.error(conflict, vi.fn());
    expect(f.get('bough-shell-panel').children.some(child => child instanceof Text && child.text === gameLocale.text(conflict))).toBe(true);
  } finally { gameLocale.select(previous); f.shell.destroy(); }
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
