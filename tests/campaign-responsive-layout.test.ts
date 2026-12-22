import { expect, test } from 'vitest';
import { attemptCampaignShift, createCampaignAttempt, legalMoves, SIZE, type Shift } from '../src/domain';
import { campaignOpeningCue, LEGACY_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import { placeRandomBooster } from '../src/domain/boosters';
import { completedCampaignLesson, completesCampaignLesson } from '../src/application/CampaignLessonProgress';
import { selectCampaignHint } from '../src/application/CampaignHint';
import { BANDIT_CAMPAIGN_LAYOUT, campaignLayout, fitViewport, LANDSCAPE_CAMPAIGN } from '../src/presentation/BaubleBanditLayout';
import { BAUBLE_PERSPECTIVE } from '../src/presentation/BaubleBoardPerspective';
import { campaignLesson, hasCampaignLesson } from '../src/presentation/CampaignLesson';
import { gameLocale } from '../src/localization/GameLocale';
import { BOARD_CELL } from '../src/presentation/layout';

test.each([[821, 462], [907, 510], [1216, 684], [800, 450], [390, 844], [320, 568]])(
  'campaign regions and all projected cells fit %sx%s', (width, height) => {
    for (const guided of [false, true]) {
      const profile = campaignLayout(width, height, guided);
      const { x, y, scale } = fitViewport(width, height, profile.screen);
      const { board } = BANDIT_CAMPAIGN_LAYOUT;
      const boardLeft = board.x * profile.boardScale + profile.boardX;
      const boardTop = board.y * profile.boardScale + profile.boardY;
      const boardScale = board.width / (SIZE * BOARD_CELL) * profile.boardScale;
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
        const { utility, status, lesson } = LANDSCAPE_CAMPAIGN;
        const boardWidth = board.width * profile.boardScale;
        expect(boardLeft).toBeGreaterThan(profile.screen.width / 2);
        expect(lesson.x + lesson.width).toBeLessThan(boardLeft);
        expect(status.x + status.width).toBeLessThan(boardLeft);
        expect(profile.tray.x).toBe(boardLeft);
        expect(profile.tray.width).toBeCloseTo(boardWidth);
        expect(profile.tray.x + profile.tray.width).toBeLessThan(profile.screen.width);
        expect(profile.tray.y).toBeGreaterThan(boardTop + bottomEdge * boardScale);
        expect(profile.tray.y + profile.tray.height).toBeLessThan(profile.screen.height);
        expect(profile.tray.height * scale).toBeGreaterThanOrEqual(44);
        expect(utility.y + utility.height).toBeLessThanOrEqual(profile.screen.height);
        expect(54 * scale).toBeGreaterThanOrEqual(44);
      } else {
        expect(profile.walletX).toBe(profile.screen.width / 2);
        // The unframed price or unlock line finishes above the wallet.
        const captionBottom = profile.tray.y + profile.tray.height - 2;
        expect(profile.walletY - 13.5 - captionBottom).toBeGreaterThanOrEqual(8);
        expect(profile.walletY + 13.5).toBeLessThan(profile.screen.height);
        expect(profile.tray.height * scale).toBeGreaterThanOrEqual(44);
      }
      if (guided) {
        const { y: lessonTop, height: lessonHeight } = profile.lesson;
        if (profile.landscape) {
          expect(profile.lesson.x + profile.lesson.width).toBeLessThan(boardLeft);
          const { utility, status, wallet, notice } = LANDSCAPE_CAMPAIGN;
          // The 54px control hit areas extend 5px beyond the visual utility pill.
          expect(utility.y - 5).toBeGreaterThanOrEqual(lessonTop + lessonHeight - 1);
          expect(utility.y + utility.height + 5).toBeLessThanOrEqual(profile.screen.height);
          expect(utility.x + utility.width).toBeLessThan(notice.x);
          expect(wallet.y).toBeGreaterThan(status.y + status.height);
          expect(wallet.y).toBeLessThan(lessonTop);
          expect(notice.y).toBeGreaterThan(lessonTop + lessonHeight);
        } else {
          expect(lessonTop).toBeGreaterThan(boardTop + board.height - 3);
          expect(lessonTop + lessonHeight).toBeLessThan(profile.tray.y);
        }
      }
    }
  },
);

test.each([
  [821, 462, [436.3, 9.23, 371.12, 387.6, 68.79]],
  [907, 510, [482, 10, 410, 428, 76]],
] as const)('the right board stays fixed after lesson dismissal at %sx%s', (width, height, approved) => {
  const profile = campaignLayout(width, height, true);
  expect(campaignLayout(width, height, false)).toBe(profile);
  const { x, y, scale } = fitViewport(width, height, profile.screen);
  const { board, tray } = LANDSCAPE_CAMPAIGN;
  expect([board.x * scale + x, board.y * scale + y, board.width * scale, tray.y * scale + y, tray.height * scale]
    .map(value => Number(value.toFixed(2)))).toEqual(approved);
});

test.each([[568, 320], [500, 500], [429, 500], [430, 500]] as const)(
  'the compact %sx%s layout keeps the enlarged or standard board, lesson, tray and wallet on-screen', (width, height) => {
    for (const guided of [false, true]) {
      const profile = campaignLayout(width, height, guided);
      const { boardRect, tray, lesson } = profile;
      const { x, y, scale } = fitViewport(width, height, profile.screen);
      const screenFits = (rect: { x: number; y: number; width: number; height: number }) => {
        expect(x + rect.x * scale).toBeGreaterThanOrEqual(0);
        expect(y + rect.y * scale).toBeGreaterThanOrEqual(0);
        expect(x + (rect.x + rect.width) * scale).toBeLessThanOrEqual(width);
        expect(y + (rect.y + rect.height) * scale).toBeLessThanOrEqual(height);
      };
      screenFits(boardRect); screenFits(tray);
      if (guided) screenFits(lesson);
      expect(profile.boardX + BANDIT_CAMPAIGN_LAYOUT.board.x * profile.boardScale).toBeCloseTo(boardRect.x);
      expect(profile.boardY + BANDIT_CAMPAIGN_LAYOUT.board.y * profile.boardScale).toBeCloseTo(boardRect.y);
      expect(tray.y).toBeGreaterThan(boardRect.y + boardRect.height);
      if (profile.landscape) {
        expect(boardRect.width).toBeGreaterThan(LANDSCAPE_CAMPAIGN.board.width);
        expect(tray.height * scale).toBeGreaterThanOrEqual(44);
      } else {
        expect(boardRect.width).toBe(width >= height * .86 ? 470 : 386);
        expect(lesson.y).toBe(boardRect.y + boardRect.height);
        expect(profile.walletY + 13.5).toBeLessThan(profile.screen.height);
      }
    }
  },
);

test('opening copy describes touching sides and the exact direction and distance of the visible hint', () => {
  const first = createCampaignAttempt(1);
  const second = createCampaignAttempt(2);
  expect(campaignLesson(first)).toEqual({
    title: 'Slide to match 3+',
    detail: 'Same color, touching sides.',
  });
  expect(campaignLesson(first, selectCampaignHint(first)!.shift).detail).toBe('Row right · 1 space');
  expect(campaignLesson(second, selectCampaignHint(second)!.shift)).toEqual({
    title: 'Slide to match 3+',
    detail: 'Column down · 1 space',
  });
  expect(campaignLesson(second, { axis: 'row', index: 4, offset: -2 }).detail).toBe('Row left · 2 spaces');
});

test.each(['es', 'fr', 'pt', 'hi', 'ar'] as const)('the %s lesson describes the same physical move even in RTL', language => {
  const preference = gameLocale.preference;
  gameLocale.select(language);
  try {
    const attempt = createCampaignAttempt(2);
    expect(campaignLesson(attempt).title).toContain(gameLocale.digits(3) + '+');
    expect(campaignLesson(attempt, { axis: 'column', index: 2, offset: 1 }).detail).toBe(
      gameLocale.text('Column down · {count} space', { count: gameLocale.digits(1) }));
    expect(campaignLesson(attempt, { axis: 'row', index: 4, offset: 2 }).detail).toBe(
      gameLocale.text('Row right · {count} spaces', { count: gameLocale.digits(2) }));
  } finally { gameLocale.select(preference); }
});

test.each([
  { kind: 'stars', target: 3, collected: 0 },
  { kind: 'points', target: 1200, collected: 0 },
] as const)('match lesson leaves the goal count to the objective HUD for %j', goal => {
  const attempt = { ...createCampaignAttempt(1), goals: [goal] };
  expect(campaignLesson(attempt)).toEqual({ title: 'Slide to match 3+', detail: 'Same color, touching sides.' });
});

test('booster lessons describe the current unlock rules and stay out of pre-booster saves', () => {
  const firstBooster = createCampaignAttempt(3);
  expect(hasCampaignLesson(firstBooster)).toBe(true);
  expect(campaignLesson(firstBooster)).toEqual({
    title: 'Blast Bell · Match 5 to craft',
    detail: 'Match it to blast nearby.',
  });
  expect(hasCampaignLesson(createCampaignAttempt(3, 1))).toBe(false);
  expect(hasCampaignLesson(createCampaignAttempt(4))).toBe(false);
});

test.each([1, 2] as const)('Level %i retains the lesson until a saved win, including legacy resume', level => {
  for (const revision of [undefined, LEGACY_CAMPAIGN_REVISION] as const) {
    const opening = createCampaignAttempt(level, revision);
    const shift = selectCampaignHint(opening)!.shift;
    const rejected = attemptCampaignShift(opening, { ...shift, offset: 0 });
    expect(completesCampaignLesson(rejected)).toBe(false);
    const history = revision === LEGACY_CAMPAIGN_REVISION ? {} : { shifts: [] as Shift[] };
    expect(completedCampaignLesson({ id: 1, state: opening, ...history })).toBe(false);

    const match = attemptCampaignShift(opening, shift);
    const won = match.state.outcome.status === 'won';
    expect(completesCampaignLesson(match)).toBe(won);
    expect(completedCampaignLesson({ id: 1, state: match.state,
      ...(history.shifts ? { shifts: [shift] } : {}) })).toBe(won);
    if (!won && revision === undefined) {
      const secondHint = selectCampaignHint(match.state)!;
      expect(secondHint.shift.offset).toBe(level === 1 ? 1 : 2);
      const final = attemptCampaignShift(match.state, secondHint.shift);
      expect(completesCampaignLesson(final)).toBe(true);
      expect(completedCampaignLesson({ id: 1, state: final.state, shifts: [shift, secondHint.shift] })).toBe(true);
    }
  }
});

test.each([[3, 'bomb'], [6, 'crossburst'], [8, 'color-sweep']] as const)(
  'Level %i completes on crafting or directly matching its %s',
  (level, kind) => {
    const opening = createCampaignAttempt(level);
    const craft = campaignOpeningCue(opening)!.shift;
    const crafted = attemptCampaignShift(opening, craft);
    expect(crafted.events.some(event => event.added.some(piece => piece.booster === kind))).toBe(true);
    expect(completesCampaignLesson(crafted)).toBe(true);
    expect(completedCampaignLesson({ id: 1, state: crafted.state, shifts: [craft] })).toBe(true);

    const fire = campaignOpeningCue(crafted.state)!.shift;
    const fired = attemptCampaignShift(crafted.state, fire);
    expect(fired.events.some(event => event.boosterBlasts?.some(blast => blast.kind === kind))).toBe(true);
    expect(completesCampaignLesson(fired)).toBe(true);
  },
);

test('a placement and an unrelated match leave the lesson available until the placed booster is matched', () => {
  const opening = createCampaignAttempt(3);
  const ordinary = legalMoves(opening.board).find(shift => {
    const move = attemptCampaignShift(opening, shift);
    return move.accepted && !move.events.some(event => event.added.some(piece => piece.booster));
  })!;
  const matched = attemptCampaignShift(opening, ordinary);
  expect(matched.accepted).toBe(true);
  expect(completesCampaignLesson(matched)).toBe(false);
  expect(completedCampaignLesson({ id: 1, state: matched.state, shifts: [ordinary] })).toBe(false);

  const id = 1;
  const placed = placeRandomBooster(opening.board, 'bomb', opening.rng, id, 0)!;
  const placedState = { ...opening, board: placed.board };
  const placements = [{ afterTurn: 0, kind: 'bomb', id: placed.id }] as const;
  expect(completedCampaignLesson({ id, state: placedState, shifts: [], placements })).toBe(false);
  const activated = legalMoves(placed.board).find(shift => {
    const move = attemptCampaignShift(placedState, shift);
    return move.events.some(event => event.boosterBlasts?.some(blast => blast.kind === 'bomb')) &&
      !move.events.some(event => event.added.some(piece => piece.booster === 'bomb'));
  })!;
  const fired = attemptCampaignShift(placedState, activated);
  expect(completesCampaignLesson(fired)).toBe(true);
  expect(completedCampaignLesson({ id, state: fired.state, shifts: [activated], placements })).toBe(true);
});

test('Level 9 keeps its lesson through setup moves and completes on the authored chain', () => {
  let state = createCampaignAttempt(9);
  const shifts: Shift[] = [];
  for (let cue = campaignOpeningCue(state); cue; cue = campaignOpeningCue(state)) {
    const { shift } = cue;
    const turn = attemptCampaignShift(state, shift);
    expect(turn.accepted).toBe(true);
    shifts.push(shift);
    state = turn.state;
    const chained = shifts.length === 3;
    expect(completesCampaignLesson(turn)).toBe(chained);
    expect(completedCampaignLesson({ id: 1, state, shifts })).toBe(chained);
  }
  expect(shifts).toEqual([
    { axis: 'column', index: 2, offset: 1 },
    { axis: 'row', index: 2, offset: -1 },
    { axis: 'row', index: 3, offset: -1 },
  ]);
  expect(completedCampaignLesson({ id: 1, state, shifts })).toBe(true);
});
