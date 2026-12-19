import './pixi-filter-context';
import { Application, CanvasTextMetrics, Container, Text, type FederatedPointerEvent } from 'pixi.js';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { campaignProgress, emptyCampaignSave } from '../src/application/CampaignProgress';
import { PUBLIC_TITLE } from '../src/branding';
import { BOUGH_GOLD, BOUGH_INK, BOUGH_PINE } from '../src/presentation/BaubleBanditLayout';
import { PixiShell } from '../src/presentation/PixiShell';

beforeEach(() => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: String(text).length * Number(style.fontSize) * .55, height: Number(style.fontSize) * 1.15,
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => { vi.mocked(CanvasTextMetrics.measureText).mockRestore(); vi.unstubAllGlobals(); });

function fixture() {
  const stage = new Container(), screen = { width: 821, height: 462 };
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const renderer = Object.assign(new EventEmitter(), { resolution: 1, background: { color: 0 } });
  const app = { stage, screen, renderer, ticker } as unknown as Application;
  const shell = new PixiShell(app, undefined, undefined, undefined, undefined, undefined, 'bauble-bandit',
    undefined, undefined, async () => () => undefined);
  const get = (label: string) => stage.getChildByLabel(label, true)!;
  const resize = (width: number, height: number) => { screen.width = width; screen.height = height; renderer.emit('resize'); };
  return { shell, screen, stage, get, resize, renderer, ticker };
}

test('pause controls and the independent achievement entry stay aligned and tappable after rotation', () => {
  const f = fixture(), resume = vi.fn(), retry = vi.fn(), menu = vi.fn(), open = vi.fn();
  try {
    f.shell.campaignPause(resume, retry, menu);
    f.shell.campaignAchievements({ kind: 'button', count: 8, open });
    for (const [width, height] of [[821, 462], [390, 844], [320, 568], [821, 462]]) {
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
      }
      for (const button of buttons.slice(1)) expect(button.x).toBe(buttons[0].x);
      expect(buttons[0].getGlobalPosition().x).toBeCloseTo(buttons[3].getGlobalPosition().x);
      if (width > height) expect(bounds[0].minX).toBeGreaterThan(width / 2);
      expect(f.stage.getChildByLabel('control:Cat Wardrobe', true)).toBeNull();
    }
    for (const [label, action] of [['Resume', resume], ['Retry attempt', retry], ['Back to menu', menu], ['Achievements', open]] as const) {
      f.get('control:' + label).emit('pointertap', {} as FederatedPointerEvent);
      expect(action).toHaveBeenCalledOnce();
    }
  } finally { f.shell.destroy(); }
});

test('campaign shell preserves the full accessible brand, static reduced-motion loading and real route callbacks', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const f = fixture(), next = vi.fn(), retry = vi.fn();
  try {
    f.shell.loading('Preparing ' + PUBLIC_TITLE + '…');
    expect(f.renderer.background.color).toBe(BOUGH_PINE);
    expect(f.get('loading-title').accessibleTitle).toBe(PUBLIC_TITLE);
    expect((f.get('loading-title') as Text).text).toBe('X-Mas');
    const bandit = f.get('loading-title-bandit') as Text;
    expect([bandit.text, bandit.style.fontStyle, bandit.style.fill]).toEqual(['Bandit', 'italic', BOUGH_GOLD]);
    expect((f.get('loading-status') as Text).style.fill).toBe(BOUGH_INK);
    expect(f.ticker.add).not.toHaveBeenCalled();
    f.shell.campaignMenu(campaignProgress(emptyCampaignSave()), next);
    expect(f.get('campaign-route-title').accessibleTitle).toBe(PUBLIC_TITLE);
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
