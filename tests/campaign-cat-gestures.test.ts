import { Sprite, Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import { CampaignCatGestures } from '../src/presentation/CampaignCatGestures';
import { CAT_GESTURE_CLIPS } from '../src/presentation/catGestureFrames';

type Take = keyof typeof CAT_GESTURE_CLIPS;
function fixture(bow?: Sprite) {
  const takes = Object.keys(CAT_GESTURE_CLIPS) as Take[];
  const art = new Map(takes.map(take => [take, CAT_GESTURE_CLIPS[take].durations.map(() => new Texture())]));
  return { art, cat: new CampaignCatGestures(art, bow) };
}

test('all three private moments rotate through quiet play and an interaction clears the pose', () => {
  const { cat, art } = fixture();
  for (const take of ['pocket', 'bulb', 'doze'] as const) {
    let sawPeak = false;
    for (let frame = 0; frame < 1200; frame++) {
      cat.update(16, false, 'quiet');
      if (cat.sprite.visible && cat.sprite.texture === art.get(take)![CAT_GESTURE_CLIPS[take].reducedFrame]) {
        sawPeak = true;
        break;
      }
    }
    expect(sawPeak).toBe(true);
    cat.update(16, false, 'interrupted');
    expect(cat.sprite.visible).toBe(true);
    for (let frame = 0; frame < 9; frame++) cat.update(16, false, 'quiet');
    expect(cat.sprite.visible).toBe(false);
  }
});

test('the clamp plays its anticipation, grip and recovery frames once, in authored order', () => {
  const { cat, art } = fixture();
  const frames = art.get('clamp')!;
  cat.react('clamp');
  for (const [index, duration] of CAT_GESTURE_CLIPS.clamp.durations.entries()) {
    cat.update(0, false, 'resolving');
    expect(cat.sprite.texture).toBe(frames[index]);
    for (let ms = 0; ms < duration; ms += 16) cat.update(Math.min(16, duration - ms), false, 'resolving');
  }
  expect(cat.sprite.visible).toBe(false);
});

test.each([[0, 'pounce-left'], [3, 'pounce'], [5, 'pounce-right']] as const)('tracks the tray flight to column %s in reduced motion', (column, take) => {
  const { cat, art } = fixture();
  cat.react('pounce', column);
  for (let i = 0; i < 4; i++) {
    cat.update(90, true, 'resolving');
    expect(cat.sprite.visible).toBe(true);
    expect(cat.sprite.texture).toBe(art.get(take)![CAT_GESTURE_CLIPS[take].reducedFrame]);
  }
  cat.update(100, true, 'quiet');
  expect(cat.sprite.visible).toBe(false);
  for (let i = 0; i < 200; i++) {
    cat.update(100, true, 'quiet');
    expect(cat.sprite.visible).toBe(false);
  }
});

test('the last objective interrupts a reaction and hands off at the end of the authored win clip', () => {
  const bow = new Sprite({ texture: Texture.WHITE, x: 90, y: 80, rotation: .2 });
  const { cat, art } = fixture(bow);
  cat.react('clamp');
  cat.update(100, false, 'resolving');
  expect(art.get('clamp')).toContain(cat.sprite.texture);
  let age = 0;
  for (const [index, duration] of CAT_GESTURE_CLIPS.innocent.durations.entries()) {
    cat.update(0, false, 'interrupted', age);
    expect(cat.sprite.visible).toBe(true);
    expect(cat.sprite.texture).toBe(art.get('innocent')![index]);
    age += duration;
  }
  cat.update(0, false, 'interrupted', age);
  expect(cat.sprite.visible).toBe(false);
  expect([bow.x, bow.y, bow.rotation]).toEqual([90, 80, .2]);
  cat.update(0, true, 'interrupted', 0);
  expect(cat.sprite.visible).toBe(false);
  cat.update(0, false, 'quiet');
  expect(cat.sprite.visible).toBe(false);
});
