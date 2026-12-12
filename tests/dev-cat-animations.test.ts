import { Assets, Container, Mesh, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { loadWardrobeAccessoryArt } from '../src/presentation/BaubleWardrobeAccessories';
import { CatAnimationPreview } from '../scripts/cat-animations';
import { CAT_GESTURE_CLIPS } from '../src/presentation/catGestureFrames';
import { CAMPAIGN_WIN_HOLD_MS } from '../src/presentation/campaignWinTiming';
import { RESULT_CAT_DURATION } from '../src/presentation/BaubleCampaignResultCat';

function fixture() {
  const t = Texture.WHITE;
  const scene = new CatAnimationPreview(new Container(),
    { body: t, backing: t, eyes: t, irises: t, lids: t, parts: t }, { halo: t, topper: t }, { win: t, loss: t });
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
    expect(advance(159)).toBe(true);
    expect(mesh.visible).toBe(true);
    expect(advance(1)).toBe(false);
    expect(mesh.visible).toBe(false);
    for (const take of ['blink', 'doze', 'bulb', 'pocket'] as const) {
      scene.restart(take, true);
      expect(scene.advance(16)).toBe(false);
      expect(mesh.visible).toBe(false);
    }
    scene.restart('clamp', true);
    expect(advance(419)).toBe(true);
    expect(mesh.visible).toBe(true);
    expect(scene.advance(1)).toBe(false);
    expect(mesh.visible).toBe(false);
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

  it('reconstructs the same dressed pose on backward seek and keeps attachments above the tree lights', async () => {
    const loading = vi.spyOn(Assets, 'load').mockResolvedValue({ source: new TextureSource({ width: 1280, height: 896 }) });
    try { await loadWardrobeAccessoryArt(); } finally { loading.mockRestore(); }
    const { scene } = fixture();
    const outfit = { head: 'stocking-cap', neck: 'jingle-collar', glasses: 'frost-frames', tail: 'stolen-star' } as const;
    scene.restart('pounce-right', false, outfit);
    const cap = scene.root.getChildByLabel('wardrobe-accessory-stocking-cap', true)!;
    const star = scene.root.getChildByLabel('wardrobe-accessory-stolen-star', true)!;
    const rest = cap.rotation;
    scene.seek(570);
    const pose = [cap.x, cap.y, cap.rotation, star.rotation];
    expect(cap.rotation).not.toBe(rest);
    scene.seek(scene.duration + 100);
    expect(scene.time).toBe(scene.duration);
    scene.seek(570);
    expect([cap.x, cap.y, cap.rotation, star.rotation]).toEqual(pose);

    scene.restart('innocent', false, outfit);
    scene.seek(650);
    const lamp = () => scene.root.getChildByLabel('campaign-win-lamp', true) as Sprite;
    const normal = lamp().width;
    scene.restart('milestone', false, outfit);
    scene.seek(650);
    expect(lamp().width).toBeGreaterThan(normal);
    const lights = scene.root.getChildByLabel('campaign-tree-win', true)!;
    const board = lights.parent!;
    expect(board.getChildIndex(lights)).toBeLessThan(board.getChildIndex(cap.parent!));
    for (const mood of ['win', 'loss'] as const) {
      scene.restart(mood, false, outfit);
      scene.seek(250);
      await Promise.resolve();
      const cat = scene.root.getChildByLabel('campaign-result-cat', true)!;
      const worn = cat.getChildByLabel('wardrobe-attachments')!;
      expect(worn.visible).toBe(true);
      expect(worn.children.map(child => child.label)).toEqual(['wardrobe-accessory-stocking-cap', 'wardrobe-accessory-frost-frames']);
    }
  });
});
