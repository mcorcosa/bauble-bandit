import { Assets, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/application/campaignFeatures', () => ({ CAT_WARDROBE_ENABLED: true }));
import { loadWardrobeAccessoryArt } from '../src/presentation/BaubleWardrobeAccessories';
import { CatAnimationPreview } from '../scripts/cat-animations';
import { CAT_GESTURE_CLIPS } from '../src/presentation/catGestureFrames';
import { CAMPAIGN_WIN_HOLD_MS } from '../src/presentation/campaignWinTiming';
import { RESULT_CAT_DURATION } from '../src/presentation/BaubleCampaignResultCat';

function fixture() {
  const sheet = (width = 760, height = 610) => new Texture({ source: new TextureSource({ width, height }) });
  const t = Texture.WHITE;
  const art = { blink: sheet(), pocket: sheet(), bulb: sheet(), doze: sheet(), 'pounce-left': sheet(),
    pounce: sheet(), 'pounce-right': sheet(), clamp: sheet(), innocent: sheet(), milestone: sheet() };
  const background = new Sprite(t);
  const resultSheet = () => Promise.resolve(sheet(1280, 1280));
  const results = { win: resultSheet(), loss: resultSheet(), 'tee-hee-nod': resultSheet(), 'tee-hee-tilt': resultSheet() };
  const scene = new CatAnimationPreview(background, art, { halo: t, topper: t }, results);
  const face = scene.root.getChildByLabel('campaign-cat-gesture', true) as Sprite;
  function advance(ms: number) {
    let active = true;
    for (let left = ms; left > 0; left -= 50) active = scene.advance(Math.min(left, 50));
    return active;
  }
  return { scene, face, background, art, results, advance };
}

describe('dev cat animation preview', () => {
  it('scrubs each production face sheet while the body plate and expression origin stay registered', () => {
    const { scene, face, background, art, advance } = fixture();
    const transforms = () => [face.getGlobalTransform(), background.getGlobalTransform()];
    const initial = transforms();
    for (const take of Object.keys(CAT_GESTURE_CLIPS) as (keyof typeof CAT_GESTURE_CLIPS)[]) {
      scene.restart(take, false);
      scene.seek(Math.floor(scene.duration / 2));
      expect(face.texture.source).toBe(art[take].source);
      const { x, y } = face.texture.frame;
      expect(x + y).toBeGreaterThan(0);
      expect(transforms()).toEqual(initial);
      scene.seek(0);
      expect(!face.visible || face.texture.frame.x + face.texture.frame.y === 0).toBe(true);
      expect(transforms()).toEqual(initial);
      const duration = take === 'innocent' ? CAMPAIGN_WIN_HOLD_MS : CAT_GESTURE_CLIPS[take].durations.reduce((a,b) => a+b, 0);
      expect(advance(duration-1)).toBe(true);
      expect(scene.advance(1)).toBe(false);
    }
  });

  it('starts the natural blink immediately and suppresses quiet gestures in reduced motion', () => {
    const { scene, face, art, advance } = fixture();
    scene.restart('blink', false);
    expect(advance(150)).toBe(true);
    expect(face.texture.source).toBe(art.blink.source);
    expect(face.texture.frame.x + face.texture.frame.y).toBeGreaterThan(0);
    expect(advance(159)).toBe(true);
    expect(face.visible).toBe(true);
    expect(advance(1)).toBe(false);
    expect(face.visible).toBe(false);
    for (const take of ['blink', 'doze', 'bulb', 'pocket'] as const) {
      scene.restart(take, true);
      expect(scene.advance(16)).toBe(false);
      expect(face.visible).toBe(false);
    }
    scene.restart('clamp', true);
    expect(advance(419)).toBe(true);
    expect(face.visible).toBe(true);
    expect(scene.advance(1)).toBe(false);
    expect(face.visible).toBe(false);
  });

  it('switches result sheets cleanly and changes the exposure inside each fixed portrait', async () => {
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
      const start = face.getGlobalTransform();
      expect(face.texture.frame.x + face.texture.frame.y).toBe(0);
      expect(advance(RESULT_CAT_DURATION[mood] - 1)).toBe(true);
      expect(face.texture.frame.x + face.texture.frame.y).toBeGreaterThan(0);
      expect(scene.advance(1)).toBe(false);
      expect(face.getGlobalTransform()).toEqual(start);
      scene.restart(mood, true);
      expect(scene.advance(0)).toBe(false);
    }
  });

  it.each(['tee-hee-nod', 'tee-hee-tilt'] as const)('uses the %s result sheet and restores its pose when scrubbing backward', async take => {
    const { scene, results } = fixture();
    const source = (await results[take]).source;
    const pose = () => {
      const face = scene.root.getChildByLabel('campaign-result-cat-portrait', true) as Sprite;
      expect(face.texture.source).toBe(source);
      return { frame: face.texture.frame.clone(), transform: face.getGlobalTransform() };
    };
    scene.restart(take, false);
    await Promise.resolve();
    expect(scene.duration).toBe(RESULT_CAT_DURATION[take]);
    const start = pose();
    const held = scene.duration * .4;
    scene.seek(held);
    const moving = pose();
    expect(moving).not.toEqual(start);
    scene.seek(scene.duration);
    scene.seek(held);
    await Promise.resolve();
    expect(pose()).toEqual(moving);
    scene.restart(take, true);
    await Promise.resolve();
    const still = pose();
    expect(scene.advance(300)).toBe(false);
    expect(pose()).toEqual(still);
  });

  it('reconstructs the same dressed pose on backward seek and keeps attachments above the tree lights', async () => {
    const loading = vi.spyOn(Assets, 'load').mockResolvedValue({ source: new TextureSource({ width: 1280, height: 896 }) });
    try { await loadWardrobeAccessoryArt(); } finally { loading.mockRestore(); }
    const { scene, face, art } = fixture();
    const outfit = { head: 'stocking-cap', neck: 'jingle-collar', glasses: 'frost-frames', tail: 'stolen-star' } as const;
    scene.restart('pounce-right', false, outfit);
    const cap = scene.root.getChildByLabel('wardrobe-accessory-stocking-cap', true)!;
    const star = scene.root.getChildByLabel('wardrobe-accessory-stolen-star', true)!;
    const rest = cap.rotation;
    scene.seek(570);
    const pose = [cap.x, cap.y, cap.rotation, star.rotation];
    expect(cap.rotation).toBe(rest);
    scene.seek(scene.duration + 100);
    expect(scene.time).toBe(scene.duration);
    scene.seek(570);
    expect([cap.x, cap.y, cap.rotation, star.rotation]).toEqual(pose);

    scene.restart('innocent', false, outfit);
    scene.seek(650);
    expect(face.texture.source).toBe(art.innocent.source);
    const lamp = () => scene.root.getChildByLabel('campaign-win-lamp', true) as Sprite;
    const normal = lamp().width;
    scene.restart('milestone', false, outfit);
    scene.seek(650);
    expect(face.texture.source).toBe(art.milestone.source);
    expect(lamp().width).toBeGreaterThan(normal);
    const lights = scene.root.getChildByLabel('campaign-tree-win', true)!;
    const board = lights.parent!;
    expect(board.getChildIndex(lights)).toBeLessThan(board.getChildIndex(cap.parent!));
    for (const mood of ['win', 'loss', 'tee-hee-nod', 'tee-hee-tilt'] as const) {
      scene.restart(mood, false, outfit);
      scene.seek(250);
      await Promise.resolve();
      const cat = scene.root.getChildByLabel('campaign-result-cat', true)!;
      const worn = cat.getChildByLabel('wardrobe-attachments', true)!;
      expect(worn.visible).toBe(true);
      expect(worn.children.map(child => child.label)).toEqual(['wardrobe-accessory-stocking-cap', 'wardrobe-accessory-frost-frames']);
    }
  });
});
