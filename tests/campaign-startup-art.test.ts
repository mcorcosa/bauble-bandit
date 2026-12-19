import { Assets, Texture, TextureSource } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { caughtLightsGestureArt, caughtLightsWinArt, loadBoughCampaignStage, loadCampaignEvergreen } from '../src/presentation/BaubleCampaignEvergreen';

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
    expect(await loadCampaignEvergreen()).toBeTypeOf('function');
    const legacy = load.mock.calls.map(([url]) => String(url)).filter(url => url.includes('caught-lights/'));
    expect(legacy).toHaveLength(15);
    expect(caughtLightsGestureArt()).toBeDefined();
    expect(caughtLightsWinArt()).toBeDefined();
  } finally { load.mockRestore(); }
});
