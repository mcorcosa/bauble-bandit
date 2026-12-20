import { Graphics, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { CampaignLessonDemo, lessonDemoTargets } from '../src/presentation/CampaignLessonDemo';
import { campaignLesson } from '../src/presentation/CampaignLesson';
import { createCampaignAttempt } from '../src/domain';
import { BOOSTER_KINDS } from '../src/domain/boosters';

const art = { bomb: Texture.WHITE, crossburst: Texture.WHITE, 'color-sweep': Texture.WHITE };

test('Bell illustrates exactly its eight surrounding neighbors', () => {
  expect(lessonDemoTargets('bomb').map(({ x, y, hit }) => [Math.sign(x), Math.sign(y), hit]))
    .toEqual([[-1,-1,true],[0,-1,true],[1,-1,true],[-1,0,true],[1,0,true],[-1,1,true],[0,1,true],[1,1,true]]);
});

test('Cross illustrates lanes and leaves diagonals alone; Lantern highlights only its hue', () => {
  const cross = lessonDemoTargets('crossburst');
  expect(cross.every(target => target.hit === (target.x === 0 || target.y === 0))).toBe(true);
  const sweep = lessonDemoTargets('color-sweep');
  expect(sweep.every(target => target.hit === (target.color === 'purple'))).toBe(true);
  expect(sweep.some(target => !target.hit)).toBe(true);
});

describe.each(BOOSTER_KINDS)('%s tutorial', kind => {
  test('advances only while active and stops drawing after the single demonstration', () => {
    const demo = new CampaignLessonDemo(kind, true, undefined, art);
    const ink = demo.root.getChildByLabel('lesson-demo-effect') as Graphics;
    const clear = vi.spyOn(ink, 'clear');
    demo.advance(100, false, false);
    expect(demo.showUnlock).toBe(true);
    expect(clear).not.toHaveBeenCalled();
    demo.advance(250, false, true);
    expect(clear).toHaveBeenCalledTimes(1);
    demo.advance(1600, false, true);
    expect(clear).toHaveBeenCalledTimes(2);
    expect(demo.showUnlock).toBe(false);
    demo.advance(300, false, true);
    expect(clear).toHaveBeenCalledTimes(2);
    demo.root.destroy({ children: true });
  });

  test('resumed and reduced-motion demonstrations settle with their painted targets and never replay', () => {
    const resumed = new CampaignLessonDemo(kind, false, undefined, art);
    const fresh = new CampaignLessonDemo(kind, true, undefined, art);
    fresh.advance(16, true, true);
    expect(fresh.showUnlock).toBe(true);
    expect(resumed.showUnlock).toBe(false);
    const ink = fresh.root.getChildByLabel('lesson-demo-effect') as Graphics;
    const clear = vi.spyOn(ink, 'clear');
    fresh.advance(800, false, true);
    expect(clear).not.toHaveBeenCalled();
    expect(fresh.root.getChildByLabel(`lesson-demo-booster:${kind}`)?.visible).toBe(true);
    expect(resumed.root.getChildByLabel(`lesson-demo-booster:${kind}`)?.visible).toBe(true);
    fresh.root.destroy({ children: true }); resumed.root.destroy({ children: true });
  });
});

test.each([[3, 'Blast Bell', 5], [6, 'Cross', 6], [8, 'Swirl Lantern', 7]] as const)('L%i retains craft and activation copy', (level, name, count) => {
  const lesson = campaignLesson(createCampaignAttempt(level));
  expect(lesson.title).toBe(`${name} · Match ${count} to craft`);
  expect(lesson.detail).toMatch(/^Match it to /);
});
