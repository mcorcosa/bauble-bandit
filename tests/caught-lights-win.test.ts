import './pixi-filter-context';
import { Container, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { createCampaignAttempt } from '../src/domain';
import { BaubleCampaignResult } from '../src/presentation/BaubleCampaignResult';
import { CampaignWinRibbon } from '../src/presentation/CampaignWinRibbon';
import { CaughtLightsWin } from '../src/presentation/CaughtLightsWin';

const art = { expression: Texture.WHITE, halo: Texture.WHITE, topper: Texture.WHITE };

test('the live gesture owns the face while the lights travel, then hands off to the smile', () => {
  const win = new CaughtLightsWin(art, false);
  const face = win.root.getChildByLabel('campaign-win-expression')!;
  win.update(530, false, true);
  expect(face.visible).toBe(false);
  expect(win.root.getChildByLabel('campaign-win-topper')!.alpha).toBe(1);
  win.update(835, false, false);
  expect(face.visible).toBe(true);
  expect(face.alpha).toBe(1);
  win.root.destroy({children:true});
});

test.each([false, true])('lights the topper after the cord and clears before results (milestone %s)', milestone => {
  const win = new CaughtLightsWin(art, milestone);
  const topper = win.root.getChildByLabel('campaign-win-topper')!;
  const face = win.root.getChildByLabel('campaign-win-expression')!;
  win.update(170, false);
  expect(topper.alpha).toBe(0);
  expect(face.alpha).toBe(0);
  win.update(350, false);
  expect(face.alpha).toBe(1);
  expect(topper.alpha).toBe(0);
  win.update(485, false);
  expect(topper.alpha).toBe(1);
  win.update(2000, false);
  expect(win.root.visible).toBe(false);
  win.root.destroy({ children: true });
});

test('reduced motion warms the stationary lamps together and holds one pleased expression', () => {
  const win = new CaughtLightsWin(art, true);
  for (const ms of [0, 220, 500, 1780]) {
    win.update(ms, true);
    expect(win.root.getChildByLabel('campaign-win-expression')!.alpha).toBe(1);
    expect(win.root.getChildByLabel('campaign-win-cord')!.visible).toBe(false);
    const lamps = win.root.children.filter(n => n.label === 'campaign-win-lamp');
    expect(new Set(lamps.map(n => n.alpha)).size).toBe(1);
    if (ms > 0) expect(lamps[0].alpha).toBeGreaterThan(0);
  }
  win.root.destroy({ children: true });
});

test.each([[false, 8], [true, 12]] as const)('holds the full ribbon and star fan for the extended hold (milestone %s)', (milestone, count) => {
  const win = new CampaignWinRibbon(milestone, 1);
  const headline = win.getChildByLabel('campaign-win-headline')!;
  const stars = win.children.filter(n => n.label === 'campaign-win-paper-star');
  expect(stars).toHaveLength(count);
  expect(win.eventMode).toBe('none');
  const pose = () => stars.map(s => [s.x, s.y, s.scale.x, s.rotation]);
  win.update(120, false);
  expect(win.visible).toBe(false);
  win.update(500, false);
  expect(win.alpha).toBe(1);
  expect(headline.alpha).toBe(1);
  const peak = pose();
  win.update(1865, false);
  expect(pose()).toEqual(peak);
  expect(win.alpha).toBe(1);
  win.update(1940, false);
  expect(win.visible).toBe(true);
  expect(win.alpha).toBe(1);
  win.update(undefined, false);
  expect(win.alpha).toBe(0);
  win.destroy();
});

test.each([false, true])('carries one ribbon onto the result card (reduced motion %s)', reduced => {
  const scene = new Container({ x: 12, y: 10, scale: .82 });
  const celebration = scene.addChild(new Container());
  const resultHost = scene.addChild(new Container());
  const ribbon = celebration.addChild(new CampaignWinRibbon(false, 1));
  ribbon.update(1995, reduced);
  const origin = ribbon.getGlobalPosition();
  const card = new BaubleCampaignResult(createCampaignAttempt(1), undefined, reduced, 1);
  card.mount(resultHost, reduced, ribbon);

  expect(celebration.children).toHaveLength(0);
  expect(card.root.getChildByLabel('campaign-win-ribbon')).toBe(ribbon);
  expect(ribbon.getGlobalPosition().x).toBeCloseTo(origin.x);
  expect(ribbon.getGlobalPosition().y).toBeCloseTo(origin.y);
  expect(ribbon.visible).toBe(true);
  expect(ribbon.alpha).toBe(1);
  card.update(85, reduced);
  if (reduced) expect(ribbon.getGlobalPosition().y).toBeCloseTo(origin.y);
  else expect(ribbon.getGlobalPosition().y).toBeLessThan(origin.y - 1);
  card.update(255, reduced);
  expect(ribbon.getChildByLabel('campaign-win-headline')?.alpha).toBe(1);

  const loaded = new BaubleCampaignResult(createCampaignAttempt(1), undefined, reduced, 1);
  loaded.mount(resultHost, reduced);
  const loadedRibbon = loaded.root.getChildByLabel('campaign-win-ribbon')!;
  expect(loadedRibbon.visible).toBe(true);
  expect(loadedRibbon.getGlobalPosition().y).toBeCloseTo(ribbon.getGlobalPosition().y);
  expect(loadedRibbon.scale.x).toBeCloseTo(ribbon.scale.x);
  expect(loadedRibbon.eventMode).toBe('none');
  scene.destroy({ children: true });
});

test('reduced motion fades the composed ribbon in place and releases its satin texture on disposal', () => {
  const win = new CampaignWinRibbon(false, 1);
  const star = win.getChildByLabel('campaign-win-paper-star')!;
  win.update(240, true);
  expect(win.alpha).toBeGreaterThan(0);
  expect(win.alpha).toBeLessThan(1);
  const pose = [star.x, star.y, star.scale.x];
  win.update(500, true);
  expect([star.x, star.y, star.scale.x]).toEqual(pose);
  const dispose = vi.spyOn(Texture.prototype, 'destroy');
  const context = (star as import('pixi.js').Graphics).context;
  try {
    win.destroy();
    expect(dispose).toHaveBeenCalledWith(true);
    expect(context.destroyed).toBe(true);
  } finally { dispose.mockRestore(); }
});
