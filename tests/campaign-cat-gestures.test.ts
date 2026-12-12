import { Assets, Mesh, Sprite, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignCatGestures, loadCatGestureArt } from '../src/presentation/CampaignCatGestures';
import { CAT_GESTURE_CLIPS } from '../src/presentation/catGestureFrames';

function label(take: keyof typeof CAT_GESTURE_CLIPS, index: number) {
  return `campaign-cat-${take}-${index}`;
}
function fixture(bow?: Sprite) {
  const layer = Texture.WHITE;
  return { cat: new CampaignCatGestures({ body: layer, eyes: layer, irises: layer, backing: layer, lids: layer, parts: layer }, bow) };
}

test('all three private moments rotate through quiet play and an interaction clears the pose', () => {
  const { cat } = fixture();
  for (const take of ['pocket', 'bulb', 'doze'] as const) {
    let sawPeak = false;
    for (let frame = 0; frame < 1200; frame++) {
      cat.update(16, false, 'quiet');
      if (cat.sprite.visible && cat.sprite.texture.label === label(take, CAT_GESTURE_CLIPS[take].reducedFrame)) {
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

test.each([true, false])('all three idles cue once at the held pose or skip it when interrupted early (%s)', interruptEarly => {
  const { cat } = fixture();
  const stopped = vi.fn();
  const start = cat.onIdle = vi.fn((take: 'pocket' | 'bulb' | 'doze') => {
    expect(cat.sprite.visible).toBe(true);
    expect(cat.sprite.texture.label).toBe(label(take, 6));
    return stopped;
  });
  const advance = (ms: number) => {
    for (let left = ms; left > 0; left -= 100) cat.update(Math.min(left, 100), false, 'quiet');
  };
  for (const [take, wait, beat] of [['pocket', 8500, 635], ['bulb', 10500, 600], ['doze', 14000, 825]] as const) {
    advance(wait + beat - 1);
    expect(cat.sprite.texture.label).toBe(label(take, 5));
    expect(start).not.toHaveBeenCalled();
    if (interruptEarly) {
      cat.interruptIdle(false);
      advance(200);
      expect(start).not.toHaveBeenCalled();
      expect(stopped).not.toHaveBeenCalled();
    } else {
      advance(1);
      expect(start).toHaveBeenCalledExactlyOnceWith(take);
      advance(CAT_GESTURE_CLIPS[take].durations[6] - 1);
      expect(stopped).not.toHaveBeenCalled();
      if (take === 'doze') advance(1); // The cat begins waking after the 940 ms hold.
      cat.interruptIdle(false);
      expect(stopped).toHaveBeenCalledOnce();
      advance(200);
      expect(start).toHaveBeenCalledTimes(1);
    }
    cat.update(0, false, 'interrupted');
    start.mockClear(); stopped.mockClear();
  }
});

test('reduced motion and a covered board stay silent', () => {
  const { cat } = fixture();
  cat.onIdle = vi.fn(() => () => {});
  for (let frame = 0; frame < 600; frame++) cat.update(100, true, 'quiet');
  for (let frame = 0; frame < 600; frame++) cat.update(100, false, 'interrupted');
  expect(cat.onIdle).not.toHaveBeenCalled();
});

test('the clamp plays its anticipation, grip and recovery frames once, in authored order', () => {
  const { cat } = fixture();
  cat.react('clamp');
  for (const [index, duration] of CAT_GESTURE_CLIPS.clamp.durations.entries()) {
    cat.update(0, false, 'resolving');
    expect(cat.sprite.texture.label).toBe(label('clamp', index));
    for (let ms = 0; ms < duration; ms += 16) cat.update(Math.min(16, duration - ms), false, 'resolving');
  }
  expect(cat.sprite.visible).toBe(false);
});

test.each([[0, 'pounce-left'], [3, 'pounce'], [5, 'pounce-right']] as const)('tracks the tray flight to column %s in reduced motion', (column, take) => {
  const { cat } = fixture();
  cat.react('pounce', column);
  for (let i = 0; i < 4; i++) {
    cat.update(90, true, 'resolving');
    expect(cat.sprite.visible).toBe(true);
    expect(cat.sprite.texture.label).toBe(label(take, CAT_GESTURE_CLIPS[take].reducedFrame));
  }
  cat.update(100, true, 'quiet');
  expect(cat.sprite.visible).toBe(false);
  for (let i = 0; i < 200; i++) {
    cat.update(100, true, 'quiet');
    expect(cat.sprite.visible).toBe(false);
  }
});

test('the last objective interrupts a reaction and holds a registered pose through the result', () => {
  const bow = new Sprite({ texture: Texture.WHITE, x: 90, y: 80, rotation: .2 });
  const { cat } = fixture(bow);
  cat.react('clamp');
  cat.update(100, false, 'resolving');
  expect(cat.sprite.texture.label).toMatch(/^campaign-cat-clamp-/);
  let age = 0;
  for (const [index, duration] of CAT_GESTURE_CLIPS.innocent.durations.entries()) {
    cat.update(0, false, 'interrupted', age);
    expect(cat.sprite.visible).toBe(true);
    expect(cat.sprite.texture.label).toBe(label('innocent', index));
    age += duration;
  }
  cat.update(0, false, 'interrupted', age);
  expect(cat.sprite.visible).toBe(true);
  const settled = Float32Array.from(cat.sprite.geometry.getBuffer('aPosition').data);
  expect(bow.rotation).toBeLessThan(.2);
  cat.update(0, true, 'interrupted', 0);
  expect(cat.sprite.visible).toBe(true);
  expect(cat.sprite.geometry.getBuffer('aPosition').data).toEqual(settled);
  cat.update(100, true, 'interrupted', 1300);
  expect(cat.sprite.geometry.getBuffer('aPosition').data).toEqual(settled);
  cat.update(0, false, 'quiet');
  expect(cat.sprite.visible).toBe(false);
  expect([bow.x, bow.y, bow.rotation]).toEqual([90, 80, .2]);
});

test('a missing portrait layer leaves the original idle available', async () => {
  const request = vi.spyOn(Assets, 'load').mockRejectedValue(new Error('missing layer'));
  try {
    expect(await loadCatGestureArt()).toBeUndefined();
  } finally {
    request.mockRestore();
  }
});

test('proud win keeps the planted paw and sphere fixed as the nose and upper muzzle lift together', () => {
  const { cat } = fixture();
  const planted = ['campaign-cat-holding-paw', 'campaign-cat-bauble'].map(name =>
    cat.root.getChildByLabel(name, true)!);
  const transforms = () => planted.map(part => [part.x, part.y, part.rotation]);
  const start = transforms();
  const vertices = cat.sprite.geometry.getBuffer('aPosition').data;
  const rest = Float32Array.from(vertices);
  const nose: number[] = [];
  for (let i = 0; i < rest.length; i += 2) {
    if (rest[i] > 176 && rest[i] < 198 && rest[i + 1] > 149 && rest[i + 1] < 164) nose.push(i);
  }
  expect(nose.length).toBeGreaterThan(10);
  for (const age of [170, 520, 1750]) {
    cat.update(0, false, 'interrupted', age);
    expect(transforms()).toEqual(start);
    const anchor = nose[0];
    for (const i of nose.slice(1)) {
      const length = Math.hypot(rest[i] - rest[anchor], rest[i + 1] - rest[anchor + 1]);
      expect(Math.hypot(vertices[i] - vertices[anchor], vertices[i + 1] - vertices[anchor + 1])).toBeCloseTo(length, 3);
    }
    expect(Math.abs(vertices[anchor + 1] - rest[anchor + 1])).toBeGreaterThan(4);
  }
});

test('pocket draws the rigid sphere and holding toes toward the belly and returns both', () => {
  const { cat } = fixture();
  const ball = cat.root.getChildByLabel('campaign-cat-bauble', true)!;
  const paw = cat.root.getChildByLabel('campaign-cat-holding-paw', true)!;
  const start = [ball.x, paw.x];
  cat.restart('pocket');
  cat.update(100, false, 'quiet');
  expect([ball.x, paw.x]).toEqual(start);
  for (let i = 0; i < 7; i++) cat.update(100, false, 'quiet');
  expect([ball.x - start[0], paw.x - start[1]]).toEqual([52, 52]);
  expect(ball.scale.x).toBe(1);
  expect(ball.scale.y).toBe(1);
  cat.interruptIdle(false);
  cat.update(100, false, 'quiet');
  cat.update(50, false, 'quiet');
  expect([ball.x, paw.x]).toEqual(start);
  expect(cat.root.visible).toBe(true);
});

test('all three placements reach distinct targets above the resting paw on a fixed stage', () => {
  const { cat } = fixture();
  const arm = cat.root.getChildByLabel('campaign-cat-reaching-arm', true) as Mesh;
  const vertices = arm.geometry.getBuffer('aPosition').data;
  const backing = cat.root.getChildAt(0);
  const rest = Float32Array.from(vertices);
  let nearest = 0;
  for (let i = 0; i < rest.length; i += 2) {
    if (Math.hypot(rest[i] - 155, rest[i + 1] - 290) <
        Math.hypot(rest[nearest] - 155, rest[nearest + 1] - 290)) nearest = i;
  }
  const wrist = (column: number) => {
    cat.react('pounce', column);
    cat.update(0, true, 'resolving');
    expect(cat.root.visible && backing.visible).toBe(true);
    expect([backing.x, backing.y, backing.rotation]).toEqual([0, 0, 0]);
    expect(vertices[nearest + 1]).toBeLessThan(rest[nearest + 1] - 24);
    return vertices[nearest];
  };
  expect(wrist(0)).toBeLessThan(rest[nearest] - 35);
  expect(Math.abs(wrist(3) - rest[nearest])).toBeLessThan(9);
  expect(wrist(5)).toBeGreaterThan(rest[nearest] + 52);
});

test('overlapping reactions preserve the displayed pose at the handoff', () => {
  const { cat } = fixture();
  const vertices = () => Float32Array.from(cat.sprite.geometry.getBuffer('aPosition').data);
  const rest = vertices();
  cat.react('pounce', 0);
  cat.update(100, false, 'resolving');
  cat.update(80, false, 'resolving');
  const pounce = vertices();
  expect(pounce).not.toEqual(rest);
  cat.react('clamp');
  cat.update(0, false, 'resolving');
  expect(vertices()).toEqual(pounce);
  cat.update(16, false, 'resolving');
  const step = vertices();
  expect(Math.max(...step.map((v, i) => Math.abs(v - pounce[i])))).toBeLessThan(2);
  cat.update(100, false, 'resolving');
  expect(vertices()).not.toEqual(pounce);
  cat.update(100, false, 'interrupted');
  cat.update(50, false, 'interrupted');
  expect(vertices()).toEqual(rest);
});

test('the natural blink covers both eyes without changing the facial geometry', () => {
  const { cat } = fixture();
  const rest = Float32Array.from(cat.sprite.geometry.getBuffer('aPosition').data);
  for (let i=0; i<23; i++) cat.update(100, false, 'quiet');
  cat.update(55, false, 'quiet');
  expect(cat.sprite.texture.label).toBe('campaign-cat-blink');
  expect(cat.sprite.geometry.getBuffer('aPosition').data).toEqual(rest);
  cat.update(100, false, 'quiet');
  cat.update(100, false, 'quiet');
  expect(cat.sprite.visible).toBe(false);
  expect(cat.root.visible).toBe(true);
});
