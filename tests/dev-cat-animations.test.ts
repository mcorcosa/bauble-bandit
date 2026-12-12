import { Container, Mesh, Sprite, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { CatAnimationPreview } from '../scripts/cat-animations';
import { CAT_GESTURE_CLIPS } from '../src/presentation/catGestureFrames';
import { CAMPAIGN_WIN_HOLD_MS } from '../src/presentation/campaignWinTiming';
import { RESULT_CAT_DURATION } from '../src/presentation/BaubleCampaignResultCat';

function fixture() {
  const t = Texture.WHITE;
  const scene = new CatAnimationPreview(new Container(),
    { body: t, backing: t, eyes: t, irises: t, lids: t }, { halo: t, topper: t }, { win: t, loss: t });
  const mesh = scene.root.getChildByLabel('campaign-cat-gesture', true) as Mesh;
  function advance(ms: number) {
    let active = true;
    for (let left = ms; left > 0; left -= 50) active = scene.advance(Math.min(left, 50));
    return active;
  }
  return { scene, mesh, advance };
}

describe('dev cat animation preview', () => {
  it('starts every gesture on frame zero and restarts it from the resting geometry', () => {
    const { scene, mesh, advance } = fixture();
    for (const take of Object.keys(CAT_GESTURE_CLIPS) as (keyof typeof CAT_GESTURE_CLIPS)[]) {
      scene.restart(take, false);
      const start = Float32Array.from(mesh.geometry.getBuffer('aPosition').data);
      expect(mesh.texture.label).toBe(`campaign-cat-${take}-0`);
      advance(260);
      expect(mesh.geometry.getBuffer('aPosition').data).not.toEqual(start);
      scene.restart(take, false);
      expect(mesh.geometry.getBuffer('aPosition').data).toEqual(start);
      const duration = take === 'innocent' ? CAMPAIGN_WIN_HOLD_MS : CAT_GESTURE_CLIPS[take].durations.reduce((a,b) => a+b, 0);
      expect(advance(duration-1)).toBe(true);
      expect(scene.advance(1)).toBe(false);
    }
  });

  it('starts the natural blink immediately and suppresses quiet gestures in reduced motion', () => {
    const { scene, mesh, advance } = fixture();
    scene.restart('blink', false);
    expect(advance(150)).toBe(true);
    expect(mesh.texture.label).toBe('campaign-cat-blink');
    expect(advance(160)).toBe(false);
    for (const take of ['blink', 'doze', 'bulb', 'pocket'] as const) {
      scene.restart(take, true);
      expect(scene.advance(16)).toBe(false);
      expect(mesh.visible).toBe(false);
    }
    scene.restart('clamp', true);
    expect(advance(419)).toBe(true);
    expect(scene.advance(1)).toBe(false);
  });

  it('replaces active portraits on a rapid switch and honors both result entrance timings', async () => {
    const { scene, advance } = fixture();
    scene.restart('win', false);
    scene.restart('loss', false);
    scene.restart('innocent', false);
    await Promise.resolve();
    expect(scene.root.getChildByLabel('campaign-result-cat', true)).toBeNull();
    for (const mood of ['win', 'loss'] as const) {
      scene.restart(mood, false);
      await Promise.resolve();
      const face = scene.root.getChildByLabel('campaign-result-cat-portrait', true) as Sprite;
      expect(face.visible).toBe(true);
      expect(advance(RESULT_CAT_DURATION[mood] - 1)).toBe(true);
      expect(scene.advance(1)).toBe(false);
      expect(face.rotation).toBe(0);
      scene.restart(mood, true);
      expect(scene.advance(0)).toBe(false);
    }
  });
});
