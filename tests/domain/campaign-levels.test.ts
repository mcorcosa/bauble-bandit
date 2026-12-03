import { expect, test } from 'vitest';
import {
  CAMPAIGN_LEVELS, DEFAULT_COLORS, SIZE, assertBoard, attemptCampaignShift,
  createCampaignAttempt, findMatches, legalMoves, retryCampaignAttempt,
  type CampaignAttempt, type CampaignLevelId, type Piece, type Shift,
} from '../../src/domain/index';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });
const startingPalette = DEFAULT_COLORS.slice(0, 6);

const replays = [
  { level: 1, budget: 4, targets: [['red', 3]], moves: [row(2, 1)], collected: [3] },
  { level: 2, budget: 7, targets: [['blue', 6]], moves: [column(2, 1), row(1, -1)], collected: [6] },
  {
    level: 3, budget: 9, targets: [['yellow', 6], ['green', 6]],
    moves: [column(1, -1), column(2, -1), row(1, -1)], collected: [7, 6],
  },
  {
    level: 4, budget: 11, targets: [['green', 9], ['purple', 6]],
    moves: [
      column(3, -1), column(4, -1), column(4, 1), column(3, 1), row(0, 1),
      column(3, 1), row(3, -1), column(2, 1),
    ],
    collected: [9, 11],
  },
  {
    level: 5, budget: 14, targets: [['red', 9], ['blue', 9], ['purple', 6]],
    moves: [
      row(4, -1), row(1, 1), column(1, -1), row(4, 1), column(1, -1),
      column(0, 1), column(0, 1), row(4, 1), column(4, 1),
    ],
    collected: [9, 9, 13],
  },
] as const;

function accepted(state: CampaignAttempt, shift: Shift) {
  const turn = attemptCampaignShift(state, shift);
  if (!turn.accepted) throw new Error(`Fixture slide was rejected: ${JSON.stringify(shift)}, ${turn.reason}`);
  return turn;
}

function clearedByCascade(turn: ReturnType<typeof accepted>): string[][] {
  return turn.events.filter(event => event.type === 'clear').map(event => event.removed.map(piece => piece.color));
}

test('the campaign defines five distinct six-by-six openings', () => {
  expect(Object.keys(CAMPAIGN_LEVELS)).toEqual(['1', '2', '3', '4', '5']);
  const openings = Object.values(CAMPAIGN_LEVELS).map(({ opening }) => {
    expect(opening).toHaveLength(SIZE);
    for (const row of opening) expect(row).toHaveLength(SIZE);
    return opening.flat().join(',');
  });
  expect(new Set(openings).size).toBe(5);
});

test.each(replays)('L$level opens stable and replays to a win inside its move budget', ({ level, budget, targets, moves, collected }) => {
  const opening = createCampaignAttempt(level);
  const reopened = createCampaignAttempt(level);
  expect(opening).toEqual(reopened);
  expect(opening.board).not.toBe(reopened.board);
  expect(opening.outcome).toEqual({ status: 'playing' });
  expect(opening.movesRemaining).toBe(budget);
  expect(opening.goals).toEqual(targets.map(([color, target]) => ({ color, target, collected: 0 })));
  expect(new Set(Object.values(opening.board.pieces).map(piece => piece.color))).toEqual(new Set(startingPalette));
  assertBoard(opening.board, true);
  expect(findMatches(opening.board)).toHaveLength(0);
  expect(legalMoves(opening.board).length).toBeGreaterThan(0);

  let state = opening;
  moves.forEach((move, index) => {
    const turn = accepted(state, move);
    expect(turn.state.movesRemaining).toBe(budget - index - 1);
    expect(turn.state.outcome.status).toBe(index === moves.length - 1 ? 'won' : 'playing');
    expect(turn.events.map(event => event.type)).toEqual([
      'shift',
      ...Array.from({ length: turn.cascades }, () => ['clear', 'gravity', 'refill']).flat(),
    ]);
    for (const event of turn.events) {
      for (const piece of event.added) {
        expect(startingPalette).toContain(piece.color);
        expect(piece.locked).toBeUndefined();
        expect(piece.starred).toBeUndefined();
      }
    }
    const cleared = clearedByCascade(turn).flat();
    expect(turn.state.goals).toEqual(state.goals.map(goal => ({
      ...goal,
      collected: goal.collected + cleared.filter(color => color === goal.color).length,
    })));
    assertBoard(turn.state.board, true);
    expect(findMatches(turn.state.board)).toHaveLength(0);
    state = turn.state;
  });

  expect(state.goals.map(goal => goal.collected)).toEqual(collected);
  expect(retryCampaignAttempt(state)).toEqual(opening);
});

test('L1 wraps row 2 right one space and wins on its first swipe', () => {
  const opening = createCampaignAttempt(1);
  const turn = accepted(opening, row(2, 1));
  expect(turn.events[0].movements).toContainEqual({
    id: opening.board.cells[17], from: { row: 2, column: 5 }, to: { row: 2, column: 0 },
  });
  expect(clearedByCascade(turn)).toEqual([['red', 'red', 'red']]);
  expect(turn.state.outcome).toEqual({ status: 'won' });
  expect(turn.state.movesRemaining).toBe(3);
  const afterWin = attemptCampaignShift(turn.state, row(2, 1));
  expect(afterWin).toMatchObject({ accepted: false, reason: 'finished' });
  expect(afterWin.state).toBe(turn.state);
});

test('L2 wraps column 2 down one space to join the visible blue pair', () => {
  const opening = createCampaignAttempt(2);
  const turn = accepted(opening, column(2, 1));
  expect(turn.events[0].movements).toContainEqual({
    id: opening.board.cells[32], from: { row: 5, column: 2 }, to: { row: 0, column: 2 },
  });
  expect(clearedByCascade(turn)).toEqual([['blue', 'blue', 'blue']]);
  expect(turn.state.goals).toEqual([{ color: 'blue', collected: 3, target: 6 }]);
  expect(turn.state.outcome).toEqual({ status: 'playing' });
});

test('L4 column 3 up clears blue and enables the green clear on column 4 up', () => {
  const opening = createCampaignAttempt(4);
  const greenSlide = column(4, -1);
  const early = attemptCampaignShift(opening, greenSlide);
  expect(early).toMatchObject({ accepted: false, reason: 'no-match' });
  expect(early.state).toBe(opening);

  const setup = accepted(opening, column(3, -1));
  expect(clearedByCascade(setup)).toEqual([['blue', 'blue', 'blue']]);
  expect(setup.state.goals.map(goal => goal.collected)).toEqual([0, 0]);
  const followUp = accepted(setup.state, greenSlide);
  expect(clearedByCascade(followUp)).toEqual([['green', 'green', 'green']]);
  expect(followUp.state.goals.map(goal => goal.collected)).toEqual([3, 0]);
});

test('invalid and no-match slides preserve a partially played attempt and its next refill', () => {
  const state = accepted(createCampaignAttempt(2), column(2, 1)).state;
  const snapshot = structuredClone(state);
  const winningSlide = row(1, -1);
  const expected = accepted(snapshot, winningSlide);
  const invalid = attemptCampaignShift(state, row(1, 0));
  const noMatch = attemptCampaignShift(state, row(1, SIZE));

  expect(invalid).toMatchObject({ accepted: false, reason: 'invalid-shift', events: [] });
  expect(noMatch).toMatchObject({ accepted: false, reason: 'no-match' });
  expect(invalid.state).toBe(state);
  expect(noMatch.state).toBe(state);
  expect(state).toEqual(snapshot);
  expect(accepted(state, winningSlide)).toEqual(expected);
});

test('a last-move win tallies all cascades and still settles after the goal is reached', () => {
  const opening = createCampaignAttempt(1);
  const beforeLast = [column(3, -1), row(0, 1), row(0, -1)].reduce(
    (state, move) => accepted(state, move).state, opening,
  );
  expect(beforeLast.movesRemaining).toBe(1);
  expect(beforeLast.goals[0].collected).toBe(0);
  const turn = accepted(beforeLast, row(0, -1));

  expect(clearedByCascade(turn)).toEqual([
    ['red', 'orange', 'orange', 'red', 'red', 'orange'],
    ['red', 'red', 'red'],
    ['green', 'green', 'green', 'green', 'green'],
  ]);
  expect(turn.state.goals[0].collected).toBe(6);
  expect(turn.events.at(-1)).toMatchObject({ type: 'refill', cascade: 3 });
  expect(findMatches(turn.state.board)).toHaveLength(0);
  expect(turn.state.movesRemaining).toBe(0);
  expect(turn.state.outcome).toEqual({ status: 'won' });
});

test('exhausting the budget with an unmet goal yields Retry and restores the opening', () => {
  const opening = createCampaignAttempt(1);
  const retry = [column(3, -1), row(1, -1), row(0, -1), column(0, -1)].reduce(
    (state, move) => accepted(state, move).state, opening,
  );
  expect(retry.movesRemaining).toBe(0);
  expect(retry.goals[0].collected).toBe(0);
  expect(legalMoves(retry.board).length).toBeGreaterThan(0);
  expect(retry.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  const blocked = attemptCampaignShift(retry, legalMoves(retry.board)[0]);
  expect(blocked).toMatchObject({ accepted: false, reason: 'finished' });
  expect(blocked.state).toBe(retry);
  const restarted = retryCampaignAttempt(retry);
  expect(restarted).toEqual(opening);
  expect(accepted(restarted, row(2, 1))).toEqual(accepted(opening, row(2, 1)));
});

/** This stable board and seed clear red on column 0 down and refill to a board with no legal shifts. */
function beforeDeadBoard(level: CampaignLevelId): CampaignAttempt {
  const colors = {
    R: 'red', O: 'orange', Y: 'yellow', G: 'green', B: 'blue', P: 'purple',
  } as const;
  const layout = 'ORRGBP YYGBPR GGBPRO BBPROY PPROYG RROYGB'.replaceAll(' ', '');
  const cells = Array.from(layout, (_, index) => `p${index}`);
  const pieces = Object.fromEntries(cells.map((id, index) => {
    const color = colors[layout[index] as keyof typeof colors];
    const piece: Piece = { id, color, kind: 'base', footprint: [{ row: 0, column: 0 }] };
    return [id, piece];
  }));
  return { ...createCampaignAttempt(level), board: { cells, pieces }, rng: 12 };
}

test('the same dead refill wins with its goal met and yields Retry with its goal unmet', () => {
  const move = column(0, 1);
  const withRedGoal = beforeDeadBoard(1);
  expect(findMatches(withRedGoal.board)).toHaveLength(0);
  expect(legalMoves(withRedGoal.board)).toContainEqual(move);

  const win = accepted(withRedGoal, move);
  expect(clearedByCascade(win)).toEqual([['red', 'red', 'red']]);
  expect(legalMoves(win.state.board)).toHaveLength(0);
  expect(win.state.movesRemaining).toBe(3);
  expect(win.state.outcome).toEqual({ status: 'won' });

  const lastMoveWin = accepted({ ...withRedGoal, movesRemaining: 1 }, move);
  expect(lastMoveWin.state.board).toEqual(win.state.board);
  expect(lastMoveWin.state.movesRemaining).toBe(0);
  expect(lastMoveWin.state.outcome).toEqual({ status: 'won' });

  const retry = accepted(beforeDeadBoard(2), move);
  expect(retry.state.board).toEqual(win.state.board);
  expect(retry.state.movesRemaining).toBe(6);
  expect(retry.state.goals[0].collected).toBe(0);
  expect(retry.state.outcome).toEqual({ status: 'retry', reason: 'no-legal-shifts' });
  expect(retryCampaignAttempt(retry.state)).toEqual(createCampaignAttempt(2));
});
