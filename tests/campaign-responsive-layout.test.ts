import { expect, test } from 'vitest';
import { createCampaignAttempt, SIZE } from '../src/domain';
import { selectCampaignHint } from '../src/application/CampaignHint';
import { BANDIT_CAMPAIGN_LAYOUT, campaignLayout, fitViewport } from '../src/presentation/BaubleBanditLayout';
import { BAUBLE_PERSPECTIVE } from '../src/presentation/BaubleBoardPerspective';
import { campaignLesson, hasCampaignLesson } from '../src/presentation/CampaignLesson';
import { BOARD_CELL } from '../src/presentation/layout';

test.each([[821, 462], [907, 510], [1216, 684], [800, 450], [390, 844], [320, 568]])(
  'campaign regions and all projected cells fit %sx%s', (width, height) => {
    for (const guided of [false, true]) {
      const profile = campaignLayout(width, height, guided);
      const { x, y, scale } = fitViewport(width, height, profile.screen);
      const { board } = BANDIT_CAMPAIGN_LAYOUT;
      const boardLeft = board.x + profile.boardX;
      const boardTop = board.y + profile.boardY;
      const boardScale = board.width / (SIZE * BOARD_CELL);
      expect(profile.landscape).toBe(width > height);
      const points = new Set<string>();
      for (let row = 0; row < SIZE; row++) {
        for (let column = 0; column < SIZE; column++) {
          const local = BAUBLE_PERSPECTIVE.project((column + .5) * BOARD_CELL, (row + .5) * BOARD_CELL);
          const px = x + (boardLeft + local.x * boardScale) * scale;
          const py = y + (boardTop + local.y * boardScale) * scale;
          expect(px).toBeGreaterThan(0);
          expect(px).toBeLessThan(width);
          expect(py).toBeGreaterThan(0);
          expect(py).toBeLessThan(height);
          points.add(`${px},${py}`);
          expect(BAUBLE_PERSPECTIVE.unproject(local.x, local.y).x / BOARD_CELL).toBeCloseTo(column + .5);
          expect(BAUBLE_PERSPECTIVE.unproject(local.x, local.y).y / BOARD_CELL).toBeCloseTo(row + .5);
        }
      }
      expect(points.size).toBe(36);
      if (profile.landscape) {
        const bottomEdge = BAUBLE_PERSPECTIVE.project(SIZE * BOARD_CELL, SIZE * BOARD_CELL).y;
        expect(profile.hudX + 390).toBeLessThan(boardLeft);
        expect(profile.tray.x).toBe(boardLeft);
        expect(profile.tray.width).toBe(board.width);
        expect(profile.tray.x + profile.tray.width).toBeLessThan(profile.screen.width);
        expect(profile.tray.y).toBeGreaterThan(boardTop + bottomEdge * boardScale);
        expect(profile.tray.y + profile.tray.height).toBeLessThan(profile.screen.height);
        expect(profile.tray.height * scale).toBeGreaterThanOrEqual(44);
        expect(profile.utilityY + profile.hudY + 54).toBeLessThanOrEqual(profile.screen.height);
        expect(54 * scale).toBeGreaterThanOrEqual(44);
      }
      if (guided) {
        const { y: lessonTop, height: lessonHeight } = profile.lesson;
        if (profile.landscape) {
          expect(profile.hudX + profile.lesson.x + profile.lesson.width).toBeLessThan(boardLeft);
          expect(lessonTop + lessonHeight).toBeLessThan(profile.utilityY);
        } else {
          expect(lessonTop).toBeGreaterThan(boardTop + board.height - 3);
          expect(lessonTop + lessonHeight).toBeLessThan(profile.tray.y);
        }
      }
    }
  },
);

test('opening copy uses the real color goals, and follows whichever hint the board displays', () => {
  const first = createCampaignAttempt(1);
  const second = createCampaignAttempt(2);
  expect(campaignLesson(first)).toEqual({
    title: 'Drag a whole row or column',
    detail: 'Join 3+ of one color edge to edge.\nCollect 5 red baubles.',
  });
  expect(campaignLesson(first, selectCampaignHint(first)!.shift).title).toBe('Drag a whole row right');
  expect(campaignLesson(second, selectCampaignHint(second)!.shift)).toEqual({
    title: 'Drag a whole column down',
    detail: 'Join 3+ of one color edge to edge.\nCollect 7 blue baubles.',
  });
  expect(campaignLesson(second, { axis: 'row', index: 4, offset: -2 }).title).toBe('Drag a whole row left');
});

test.each([
  [{ kind: 'stars', target: 3, collected: 0 }, 'Collect 3 stars.'],
  [{ kind: 'points', target: 1200, collected: 0 }, 'Score 1,200 points.'],
] as const)('goal lesson renders %j', (goal, copy) => {
  const attempt = { ...createCampaignAttempt(1), goals: [goal] };
  expect(campaignLesson(attempt).detail).toContain(copy);
});

test('booster lessons describe the current unlock rules and stay out of pre-booster saves', () => {
  const firstBooster = createCampaignAttempt(3);
  expect(hasCampaignLesson(firstBooster)).toBe(true);
  expect(campaignLesson(firstBooster)).toEqual({
    title: 'Blast Bell · Match 5 to craft',
    detail: 'Match the Blast Bell to\nblast nearby baubles.',
  });
  expect(hasCampaignLesson(createCampaignAttempt(3, 1))).toBe(false);
  expect(hasCampaignLesson(createCampaignAttempt(4))).toBe(false);
});
