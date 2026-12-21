import { Assets, Sprite, Texture, TextureSource } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignEvergreen, caughtLightsGestureArt, caughtLightsWinArt, loadBoughCampaignStage, loadCampaignEvergreen } from '../src/presentation/BaubleCampaignEvergreen';

test('the painted stage loader requests only its two scene textures while the legacy viewer retains its artwork', async () => {
  const sheet = new Texture({ source: new TextureSource({ width: 1024, height: 1024 }) });
  const load = vi.spyOn(Assets, 'load').mockImplementation(async () => sheet as never);
  try {
    expect(await loadBoughCampaignStage()).toBeTypeOf('function');
    expect(load.mock.calls.map(([url]) => url)).toEqual([
      expect.stringMatching(/under-bough\/landscape\.webp$/),
      expect.stringMatching(/under-bough\/portrait\.webp$/),
    ]);
    load.mockClear();
    const classic = (await loadCampaignEvergreen())();
    expect(classic).toBeInstanceOf(CampaignEvergreen);
    const legacy = load.mock.calls.map(([url]) => String(url)).filter(url => url.includes('caught-lights/'));
    expect(legacy).toHaveLength(15);
    expect(load).toHaveBeenCalledTimes(15);
    expect(caughtLightsGestureArt()).toBeDefined();
    expect(caughtLightsWinArt()).toBeDefined();
    const header = classic.getChildByLabel('campaign-evergreen') as Sprite;
    const matte = classic.getChildByLabel('campaign-header-matte') as Sprite;
    expect(header.texture).toBe(sheet);
    expect(header.mask).toBe(matte);
    // Both obsolete pills and the baked goal-strip shadow are cut out while
    // the logo region, cat, ornament and tree retain the registered artwork.
    const opacity = (x: number, y: number) => (matte.texture.source.resource as Uint8Array)[(y * matte.texture.width + x) * 4];
    for (const x of [150, 320]) expect(opacity(x, 310)).toBe(0);
    for (const [x, y] of [[150, 190], [507, 310], [485, 368], [834, 120]]) {
      expect(opacity(x, y)).toBe(255);
    }
    for (const [x, y] of [[150, 420], [450, 495], [810, 510]]) expect(opacity(x, y)).toBe(0);
    expect(opacity(150, 257)).toBeGreaterThan(0);
    expect(opacity(150, 257)).toBeLessThan(255);
    (classic as CampaignEvergreen).setLandscape(true);
    expect(header.visible).toBe(false);
    (classic as CampaignEvergreen).setLandscape(false);
    expect(header.visible).toBe(true);
    classic.destroy({ children: true });
  } finally { load.mockRestore(); }
});
