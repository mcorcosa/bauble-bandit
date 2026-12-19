import { Assets, Sprite, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignCatGestures, loadCatGestureArt } from '../src/presentation/CampaignCatGestures';
import type { PortraitArt } from '../src/presentation/CatPortrait';
import { CAT_GESTURE_CLIPS } from '../src/presentation/catGestureFrames';

function label(take: keyof typeof CAT_GESTURE_CLIPS, index: number) {
  return `campaign-cat-${take}-${index}`;
}
function fixture(bow?: Sprite) {
  const textures = Object.fromEntries([...Object.keys(CAT_GESTURE_CLIPS), 'blink', 'milestone'].map(take =>
    [take, new Texture({ source: Texture.WHITE.source })])) as PortraitArt;
  return { cat: new CampaignCatGestures(textures, bow) };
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

test('the painted campaign cue clock preserves the legacy idle and interruption timing without a portrait', () => {
  const { cat: legacy } = fixture();
  const headless = new CampaignCatGestures();
  let time = 0;
  const events = (cat: CampaignCatGestures) => {
    const calls: [number, string][] = [];
    cat.onIdle = take => { calls.push([time, take]); return () => { calls.push([time, 'stop:' + take]); }; };
    return calls;
  };
  const old = events(legacy), painted = events(headless);
  const advance = (ms: number, reduced = false) => {
    for (let left = ms; left > 0; left -= 16) {
      const step = Math.min(left, 16); time += step;
      for (const cat of [legacy, headless]) cat.update(step, reduced, 'quiet');
    }
  };
  for (const delay of [8500 + 635, 10500 + 600, 14000 + 825]) {
    advance(delay + 16);
    for (const cat of [legacy, headless]) cat.interruptIdle(false);
    advance(160);
  }
  advance(20000, true);
  for (const cat of [legacy, headless]) cat.react('clamp');
  advance(120);
  for (const cat of [legacy, headless]) cat.update(0, false, 'interrupted', 0);
  expect(painted).toEqual(old);
  expect(painted.map(([, take]) => take)).toEqual(['pocket', 'stop:pocket', 'bulb', 'stop:bulb', 'doze', 'stop:doze']);
  legacy.root.destroy({ children: true });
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
  const settled = cat.sprite.texture;
  expect(bow.rotation).toBe(.2);
  cat.update(0, true, 'interrupted', 0);
  expect(cat.sprite.visible).toBe(true);
  expect(cat.sprite.texture).toBe(settled);
  cat.update(100, true, 'interrupted', 1300);
  expect(cat.sprite.texture).toBe(settled);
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

test.each(['pocket','pounce-left','pounce','pounce-right','clamp','doze','bulb'] as const)(
  '%s only changes the exposure in the registered face rectangle', take => {
    const { cat } = fixture();
    cat.restart(take);
    cat.update(0, false, 'quiet');
    const neutral = cat.sprite.texture.frame.clone();
    const transform = () => [cat.sprite.x, cat.sprite.y, cat.sprite.scale.x, cat.sprite.scale.y, cat.sprite.rotation];
    const registration = transform();
    for (let i = 0; i < 7; i++) cat.update(100, false, 'quiet');
    expect(cat.sprite.texture.frame).not.toEqual(neutral);
    expect(transform()).toEqual(registration);
    expect(cat.root.children).toEqual([cat.sprite]);
  });

test('overlapping reactions preserve the displayed exposure at the handoff', () => {
  const { cat } = fixture();
  cat.react('pounce', 0);
  cat.update(100, false, 'resolving');
  cat.update(80, false, 'resolving');
  const previous = cat.sprite.texture;
  cat.react('clamp');
  cat.update(0, false, 'resolving');
  expect(cat.sprite.texture).toBe(previous);
  cat.update(100, false, 'resolving');
  expect(cat.sprite.texture).not.toBe(previous);
  cat.update(100, false, 'interrupted');
  cat.update(50, false, 'interrupted');
  expect(cat.sprite.visible).toBe(false);
});

test('the blink reaches the final closed exposure and releases to the resting header', () => {
  const { cat } = fixture();
  cat.restart('blink');
  cat.update(100, false, 'quiet');
  cat.update(55, false, 'quiet');
  expect(cat.sprite.texture.label).toBe('campaign-cat-blink');
  const frame = cat.sprite.texture.frame;
  expect(frame.x).toBeCloseTo(4 * frame.width);
  expect(frame.y).toBeCloseTo(4 * frame.height);
  cat.update(100, false, 'quiet');
  cat.update(55, false, 'quiet');
  expect(cat.sprite.visible).toBe(false);
});

test('milestone win has its own held painting in reduced motion', () => {
  const { cat } = fixture();
  cat.update(0, true, 'quiet', 0);
  const normal = cat.sprite.texture;
  cat.update(0, true, 'quiet', 0, true);
  expect(cat.sprite.texture).not.toBe(normal);
  const milestone = cat.sprite.texture;
  cat.update(100, true, 'quiet', 1600, true);
  expect(cat.sprite.texture).toBe(milestone);
});
