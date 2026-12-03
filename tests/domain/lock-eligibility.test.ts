import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  advanceDirector, applyPressure, attemptShift, createGame as createCurrentGame, findMatchGroups,
  isLockPlacementEligible, legalMoves, nextRandom, safeLockCandidates,
  scoreMatches, shiftBoard, tryPlaceSafeLock,
} from '../../src/domain';
import type { Board, ClearScore, GameState, Shift, ShiftResult } from '../../src/domain';

// Historical stage fixtures use the explicit eight-color control; star Classic has dedicated tests.
const createGame: typeof createCurrentGame = (seed, colors, options) => createCurrentGame(seed, colors, { maxColors: 8, ...options });

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.freeze(value); for (const child of Object.values(value)) freeze(child); }
  return value;
}
function mature(seed: number): GameState {
  const game = createGame(seed);
  return { ...game, director: { ...game.director, difficultyStage: 9, activeColors: 8, lockCap: 8, lockTarget: 5, pressure: 10000, graceMovesRemaining: 0, movesUntilStage: null } };
}
function summaries(result: ShiftResult): ClearScore[] {
  return result.events.filter(e => e.type === 'clear').map(e => e.score!);
}
function pressureAfterResolution(game: GameState, result: ShiftResult) {
  const clears = result.events.filter(e => e.type === 'clear');
  return applyPressure(advanceDirector(game.director).director, {
    totalCleared: clears.reduce((sum, e) => sum + e.removed.length, 0), cascadeCount: clears.length,
    locksCleared: clears.reduce((sum, e) => sum + e.removed.filter(p => p.locked).length, 0),
  });
}
function findMove(matches: (clears: ClearScore[]) => boolean): { game: GameState; move: Shift; result: Extract<ShiftResult, { accepted: true }> } {
  for (let seed = 1; seed <= 200; seed++) {
    const game = freeze(mature(seed));
    for (const move of legalMoves(game.board)) {
      const result = attemptShift(game, move);
      if (result.accepted && matches(summaries(result))) return { game, move, result };
    }
  }
  throw new Error('Missing deterministic move fixture');
}
function shape(indices: readonly number[]): Board {
  const board = createGame(1).board;
  return {
    cells: board.cells.map((id, i) => indices.includes(i) ? id : null),
    pieces: Object.fromEntries(indices.map(i => {
      const id = board.cells[i]!; return [id, { ...board.pieces[id], color: 'red' }];
    })),
  };
}

test('the pure predicate accepts a single straight or nonlinear connected triple only', () => {
  for (const indices of [[7, 8, 9], [7, 8, 13]]) {
    const board = shape(indices);
    assert.equal(findMatchGroups(board).length, 1);
    assert.equal(isLockPlacementEligible([scoreMatches(board)]), true);
  }
  for (const indices of [[7, 8, 13, 14], [7, 8, 9, 14, 20], [1, 7, 8, 14, 15, 16]]) {
    assert.equal(isLockPlacementEligible([scoreMatches(shape(indices))]), false);
  }
  const triple = scoreMatches(shape([7, 8, 13]));
  assert.equal(isLockPlacementEligible([]), false);
  assert.equal(isLockPlacementEligible([{ groups: [...triple.groups, { ids: ['other1', 'other2', 'other3'] }] }]), false);
  assert.equal(isLockPlacementEligible([triple, triple]), false);
});

test('size-four/five groups, simultaneous triples and triple-led cascades all postpone locking', () => {
  const patterns = [
    (clears: ClearScore[]) => clears.length === 1 && clears[0].groups.length === 1 && clears[0].groups[0].ids.length === 4,
    (clears: ClearScore[]) => clears.length === 1 && clears[0].groups.length === 1 && clears[0].groups[0].ids.length === 5,
    (clears: ClearScore[]) => clears[0].groups.length === 2 && clears[0].groups.every(g => g.ids.length === 3),
    (clears: ClearScore[]) => clears.length > 1 && clears[0].groups.length === 1 && clears[0].groups[0].ids.length === 3,
  ];
  for (const pattern of patterns) {
    const { game, result } = findMove(pattern);
    const expected = pressureAfterResolution(game, result);
    assert.equal(result.lockEligible, false);
    assert.equal(result.events.some(e => e.type === 'lock'), false);
    assert.ok(expected.pressure > expected.lockTarget!);
    assert.deepEqual(result.state.director, expected, 'Deferral adds no placement RNG, target reset or pressure subtraction');
    assert.equal(result.state.director.rng, game.director.rng);
    assert.equal(result.state.director.lockTarget, game.director.lockTarget);
    assert.ok(result.scoreDelta > 0, 'Skillful move still receives normal scoring');
  }
});

test('a later eligible triple can place only one safe lock and carry excess pending pressure', () => {
  const postponed = findMove(clears => clears.length === 1 && clears[0].groups.length === 1 && clears[0].groups[0].ids.length === 4);
  let game = postponed.result.state;
  let placed = false;
  for (let turn = 0; turn < 10 && !game.gameOver; turn++) {
    const results = legalMoves(game.board).map(move => attemptShift(game, move));
    const result = results.find(r => r.accepted && r.lockEligible) ?? results[0];
    assert.equal(result.accepted, true);
    if (!result.accepted) throw new Error('Expected accepted continuation');
    const expected = pressureAfterResolution(game, result);
    const locks = result.events.filter(e => e.type === 'lock');
    if (result.lockEligible) {
      assert.equal(locks.length, 1); assert.ok(legalMoves(result.state.board).length);
      assert.equal(result.state.director.pressure, Math.max(0, Math.round(expected.pressure * 100) - expected.lockTarget! * 100) / 100);
      assert.equal(result.state.director.rng, nextRandom(nextRandom(expected.rng).seed).seed);
      assert.ok(result.state.director.pressure > result.state.director.lockTarget!, 'Excess pressure carries without catch-up locks');
      placed = true; break;
    }
    assert.equal(locks.length, 0); assert.deepEqual(result.state.director, expected); game = result.state;
  }
  assert.ok(placed);
});

test('grace still prevents placement on an otherwise eligible pressure-ready triple', () => {
  const { game: initial, move } = findMove(isLockPlacementEligible);
  const game = freeze({ ...initial, director: { ...initial.director, graceMovesRemaining: 1 } });
  const result = attemptShift(game, move);
  assert.equal(result.accepted, true);
  if (!result.accepted) throw new Error('Expected triple');
  assert.equal(result.lockEligible, true); assert.equal(result.events.some(e => e.type === 'lock'), false);
  assert.deepEqual(result.state.director, pressureAfterResolution(game, result));
});

test('a full cap still prevents an otherwise eligible triple from adding a lock', () => {
  const { game: initial, move } = findMove(isLockPlacementEligible);
  const cleared = new Set(findMatchGroups(shiftBoard(initial.board, move)).flat());
  const survivors = initial.board.cells.filter((id, i): id is string => id !== null && !cleared.has(id) && (move.axis === 'row' ? Math.floor(i / 6) : i % 6) !== move.index).slice(0, 2);
  const board = { ...initial.board, pieces: { ...initial.board.pieces } };
  for (const id of survivors) board.pieces[id] = { ...board.pieces[id], locked: true };
  const game = freeze({ ...initial, board, director: { ...initial.director, difficultyStage: 3, lockCap: 2, movesUntilStage: 20 } });
  const result = attemptShift(game, move);
  assert.equal(result.accepted, true);
  if (!result.accepted) throw new Error('Expected triple');
  assert.equal(result.lockEligible, true); assert.equal(result.events.some(e => e.type === 'lock'), false);
  assert.equal(Object.values(result.state.board.pieces).filter(p => p.locked).length, 2);
  assert.deepEqual(result.state.director, pressureAfterResolution(game, result));
});

test('no safe candidate retains pending pressure/target/RNG and never forces a placement', () => {
  const game = mature(1);
  const board = { ...game.board, pieces: Object.fromEntries(Object.entries(game.board.pieces).map(([id, piece], i) => [id, { ...piece, color: game.colors[(Math.floor(i / 6) + i % 6) % 6] }])) };
  assert.deepEqual(safeLockCandidates(board), []);
  const result = tryPlaceSafeLock(board, game.director);
  assert.equal(result.board, board); assert.equal(result.director, game.director); assert.equal(result.placedId, undefined);
});

test('rejected shifts preserve complete state, both RNGs, pending target/pressure and score', () => {
  const game = freeze(mature(4));
  const result = attemptShift(game, { axis: 'row', index: 1, offset: 6 });
  assert.equal(result.accepted, false); assert.equal(result.state, game); assert.equal(result.scoreDelta, 0);
  assert.ok(!result.events.some(e => e.type === 'director' || e.type === 'lock'));
});
