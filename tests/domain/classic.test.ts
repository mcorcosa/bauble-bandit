import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  advanceDirector, applyPressure, attemptShift, calculateScore, createDirector as createCurrentDirector, createGame as createCurrentGame,
  findMatchGroups, findMatches, isGameOver, isLineLocked, legalMoves, safeLockCandidates,
  scoreMatches, shiftBoard, tryPlaceSafeLock,
} from '../../src/domain';
import type { Board, DirectorState, GameState, ResolutionEvent } from '../../src/domain';

// Historical stage fixtures use the explicit eight-color control; star Classic has dedicated tests.
const createGame: typeof createCurrentGame = (seed, colors, options) => createCurrentGame(seed, colors, { maxColors: 8, ...options });
const createDirector: typeof createCurrentDirector = (seed, starting, maximum = 8) => createCurrentDirector(seed, starting, maximum);

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.freeze(value); for (const child of Object.values(value)) freeze(child); }
  return value;
}
function groups(...sizes: number[]) {
  let id = 0;
  return sizes.map(size => ({ ids: Array.from({ length: size }, () => `g${id++}`), locksCleared: 0 }));
}
function lock(board: Board, ids: readonly string[]): Board {
  return { ...board, pieces: Object.fromEntries(Object.entries(board.pieces).map(([id, piece]) => [id, ids.includes(id) ? { ...piece, locked: true } : piece])) };
}
function mature(game = createGame(72)): DirectorState {
  return { ...game.director, activeColors: 8, difficultyStage: 3, lockCap: 2, lockTarget: 5, pressure: 5, graceMovesRemaining: 0, movesUntilStage: 20 };
}
function replay(board: Board, events: readonly ResolutionEvent[]): Board {
  let result = board;
  for (const event of events) {
    const cells = [...result.cells], pieces = { ...result.pieces };
    for (const change of event.cells) {
      const i = change.cell.row * 6 + change.cell.column;
      assert.equal(cells[i], change.before); cells[i] = change.after;
    }
    for (const piece of event.removed) { assert.deepEqual(pieces[piece.id], piece); delete pieces[piece.id]; }
    for (const piece of event.added) { assert.equal(pieces[piece.id], undefined); pieces[piece.id] = piece; }
    result = { cells, pieces };
  }
  return result;
}

test('exact group bases reward large groups over the same total in small groups', () => {
  for (const [size, score] of [[3, 300], [4, 450], [5, 700], [6, 1050], [9, 2700]]) {
    const result = calculateScore(groups(size), 1);
    assert.equal(result.base, score); assert.equal(result.delta, score);
  }
  assert.ok(calculateScore(groups(6), 1).delta > calculateScore(groups(3, 3), 1).delta);
});

test('simultaneous and cascade multipliers, caps and integer rounding are exact', () => {
  for (const [count, delta] of [[2, 750], [3, 1350], [5, 3000], [6, 3600]]) assert.equal(calculateScore(groups(...Array(count).fill(3)), 1).delta, delta);
  for (const [cascade, delta] of [[1, 300], [2, 450], [3, 600], [4, 750], [5, 900], [100, 900]]) assert.equal(calculateScore(groups(3), cascade).delta, delta);
  const mixed = calculateScore(groups(3, 4), 2);
  assert.equal(mixed.simultaneousBonus, 188); assert.equal(mixed.cascadeBonus, 469); assert.equal(mixed.delta, 1407);
  const locked = groups(3, 3); locked[0].locksCleared = 1;
  const result = calculateScore(locked, 2);
  assert.equal(result.lockBonus, 250); assert.equal(result.delta, 1500);
  assert.throws(() => calculateScore(groups(2), 1));
  assert.throws(() => calculateScore(groups(3), 0));
  assert.throws(() => calculateScore([{ ids: ['a', 'a', 'b'], locksCleared: 0 }], 1));
});

test('match groups retain separate components for scoring and deterministic member order', () => {
  const game = createGame(1);
  const selected = [0, 1, 6, 22, 23, 29];
  const board: Board = { cells: game.board.cells.map((id, i) => selected.includes(i) ? id : null), pieces: Object.fromEntries(selected.map(i => {
    const id = game.board.cells[i]!; return [id, { ...game.board.pieces[id], color: 'red', locked: i === 6 }];
  })) };
  assert.deepEqual(findMatchGroups(board), [['p0', 'p1', 'p6'], ['p22', 'p23', 'p29']]);
  assert.equal(scoreMatches(board, 2).delta, 1500);
});

test('six-color generation with eight-color capacity is stable, playable, seeded and serializable', () => {
  for (let seed = 0; seed < 100; seed++) {
    const game = createGame(seed);
    assert.equal(game.director.activeColors, 6); assert.equal(game.director.startingColors, 6); assert.equal(game.director.maxColors, 8); assert.equal(game.score, 0); assert.equal(game.gameOver, false);
    assert.ok(Object.values(game.board.pieces).every(p => game.colors.slice(0, 6).includes(p.color) && !p.locked));
    assert.deepEqual(findMatches(game.board), []); assert.ok(legalMoves(game.board).length);
    assert.deepEqual(JSON.parse(JSON.stringify(game)), game);
  }
});

test('six-to-seven-to-eight colors precede seeded lock/cap windows', () => {
  const firstWindows = new Set<number>();
  for (let seed = 0; seed < 100; seed++) {
    let director = createDirector(seed);
    firstWindows.add(director.movesUntilStage!);
    assert.ok(director.movesUntilStage! >= 10 && director.movesUntilStage! <= 14);
    assert.deepEqual(director, createDirector(seed));
    for (let stage = 1; stage <= 9; stage++) {
      const window = director.movesUntilStage!;
      const start = director.acceptedMoves;
      for (let n = 1; n < window; n++) { const next = advanceDirector(director); assert.equal(next.stageChanged, false); director = next.director; }
      const next = advanceDirector(director); director = next.director;
      assert.equal(next.stageChanged, true); assert.equal(next.placementAllowed, false);
      assert.equal(director.acceptedMoves, start + window); assert.equal(director.difficultyStage, stage);
      assert.equal(director.activeColors, Math.min(8, 6 + stage)); assert.equal(director.graceMovesRemaining, 2);
      if (stage < 3) assert.ok(director.movesUntilStage! >= 12 && director.movesUntilStage! <= 18);
      else {
        assert.equal(director.lockCap, stage - 1);
        const [min, max] = director.lockCap === 2 ? [5, 8] : director.lockCap < 5 ? [4, 7] : [3, 6];
        assert.ok(director.lockTarget! >= min && director.lockTarget! <= max);
        if (stage < 9) assert.ok(director.movesUntilStage! >= 18 && director.movesUntilStage! <= 26);
      }
    }
    assert.equal(director.lockCap, 8); assert.equal(director.movesUntilStage, null);
    assert.equal(advanceDirector(director).director.difficultyStage, 9);
  }
  assert.ok(firstWindows.size > 1);
});

test('comparison variants preserve coherent color introductions and lock stages up to cap eight', () => {
  for (const startingColors of [4, 5, 6] as const) {
    let director = createDirector(0x12345678, startingColors, 6);
    assert.equal(director.activeColors, startingColors);
    const colorStages = 6 - startingColors;
    for (let stage = 1; stage <= colorStages + 7; stage++) {
      while (director.movesUntilStage! > 1) director = advanceDirector(director).director;
      director = advanceDirector(director).director;
      assert.equal(director.activeColors, Math.min(6, startingColors + stage));
      assert.equal(director.lockCap, stage <= colorStages ? 0 : stage - colorStages + 1);
    }
    assert.equal(director.lockCap, 8); assert.equal(director.movesUntilStage, null);
  }
  assert.throws(() => createDirector(1, 7 as 4));
  assert.throws(() => createGame(1, undefined, { startingColors: 3 as 4 }));
});

test('stage change plus two following accepted moves suppress lock placement', () => {
  let director = { ...mature(), movesUntilStage: 1 };
  let step = advanceDirector(director);
  assert.equal(step.placementAllowed, false); assert.equal(step.director.graceMovesRemaining, 2);
  step = advanceDirector(step.director); assert.equal(step.placementAllowed, false); assert.equal(step.director.graceMovesRemaining, 1);
  step = advanceDirector(step.director); assert.equal(step.placementAllowed, false); assert.equal(step.director.graceMovesRemaining, 0);
  step = advanceDirector(step.director); assert.equal(step.placementAllowed, true);
  director = { ...director, movesUntilStage: 20 };
  assert.equal(advanceDirector(director).placementAllowed, true);
});

test('pressure uses exact coefficients and integer hundredths with skill relief and zero floor', () => {
  const director = { ...mature(), pressure: 10 };
  assert.equal(applyPressure(director, { totalCleared: 3, cascadeCount: 1, locksCleared: 0 }).pressure, 11.45);
  assert.equal(applyPressure(director, { totalCleared: 6, cascadeCount: 2, locksCleared: 1 }).pressure, 8.6);
  assert.equal(applyPressure({ ...director, pressure: 0 }, { totalCleared: 12, cascadeCount: 4, locksCleared: 1 }).pressure, 0);
  assert.equal(applyPressure({ ...director, pressure: 0, difficultyStage: 9 }, { totalCleared: 3, cascadeCount: 1, locksCleared: 0 }).pressure, 2.35);
});

test('new colors enter exclusively through refill on the threshold move; survivors are unchanged', () => {
  const introduced = new Set<number>();
  for (const from of [6, 7] as const) {
  for (let seed = 1; seed <= 30; seed++) {
    const initial = createGame(seed);
    const game = freeze({ ...initial, director: { ...initial.director, activeColors: from, difficultyStage: from - 6, movesUntilStage: 1 } });
    const result = attemptShift(game, legalMoves(game.board)[0]);
    assert.equal(result.accepted, true); assert.equal(result.state.director.activeColors, from + 1);
    const removed = new Set(result.events.filter(e => e.type === 'clear').flatMap(e => e.removed.map(p => p.id)));
    for (const piece of Object.values(game.board.pieces)) if (!removed.has(piece.id)) assert.deepEqual(result.state.board.pieces[piece.id], piece);
    for (const event of result.events) {
      for (const piece of event.added) {
        assert.equal(event.type, 'refill'); assert.ok(game.colors.slice(0, from + 1).includes(piece.color));
        if (piece.color === game.colors[from]) introduced.add(from + 1);
      }
    }
    assert.deepEqual(replay(game.board, result.events), result.state.board);
  }
  }
  assert.deepEqual([...introduced], [7, 8]);
});

test('lock blocks both row and column, removes corresponding legal moves, and rejects immutably', () => {
  const initial = createGame(123);
  const board = lock(initial.board, ['p14']); // row 2, column 2
  const game = freeze({ ...initial, board, director: mature(initial) });
  assert.ok(isLineLocked(board, { axis: 'row', index: 2 }));
  assert.ok(isLineLocked(board, { axis: 'column', index: 2 }));
  for (const move of legalMoves(board)) assert.notEqual(move.index, 2);
  for (const axis of ['row', 'column'] as const) {
    const shift = { axis, index: 2, offset: 1 };
    assert.throws(() => shiftBoard(board, shift));
    const result = attemptShift(game, shift);
    assert.equal(result.accepted, false); assert.equal(result.scoreDelta, 0); assert.equal(result.state, game);
    if (!result.accepted) { assert.equal(result.reason, 'locked'); assert.equal(result.attempted, board); }
  }
});

test('a lock clears normally when another permitted line creates the match, with bonus', () => {
  let found = false;
  for (let seed = 1; seed <= 30 && !found; seed++) {
    const initial = createGame(seed);
    for (const move of legalMoves(initial.board)) {
      const shifted = shiftBoard(initial.board, move);
      const id = findMatches(shifted).find(id => {
        const index = initial.board.cells.indexOf(id);
        return (move.axis === 'row' ? Math.floor(index / 6) : index % 6) !== move.index;
      });
      if (!id) continue;
      const game = freeze({ ...initial, board: lock(initial.board, [id]), director: mature(initial) });
      const result = attemptShift(game, move); assert.equal(result.accepted, true);
      const first = result.events.find(e => e.type === 'clear')!;
      assert.equal(first.removed.find(p => p.id === id)!.locked, true);
      assert.equal(first.score!.lockBonus, 250);
      assert.equal(result.state.board.pieces[id], undefined);
      assert.deepEqual(replay(game.board, result.events), result.state.board);
      found = true; break;
    }
  }
  assert.ok(found);
});

test('safe lock candidates are exactly the safe row-major pieces and seeded placement replays', () => {
  const game = freeze(createGame(90)), director = freeze(mature(game));
  const candidates = safeLockCandidates(game.board);
  assert.ok(candidates.length);
  assert.deepEqual(candidates, game.board.cells.filter(id => id !== null && legalMoves(lock(game.board, [id])).length));
  const placed = tryPlaceSafeLock(game.board, director);
  assert.deepEqual(placed, tryPlaceSafeLock(game.board, director));
  assert.ok(candidates.includes(placed.placedId!)); assert.ok(legalMoves(placed.board).length);
  assert.equal(placed.board.pieces[placed.placedId!].locked, true);
  assert.equal(placed.director.pressure, 0); assert.ok(placed.director.lockTarget! >= 5 && placed.director.lockTarget! <= 8);
});

test('no safe candidate, full cap and grace defer locks without consuming RNG or forcing state', () => {
  const game = createGame(1);
  const deadColors = Array.from({ length: 36 }, (_, i) => game.colors[(Math.floor(i / 6) + i % 6) % 6]);
  const board: Board = { ...game.board, pieces: Object.fromEntries(Object.values(game.board.pieces).map((piece, i) => [piece.id, { ...piece, color: deadColors[i] }])) };
  assert.deepEqual(safeLockCandidates(board), []);
  const director = freeze(mature(game));
  const deferred = tryPlaceSafeLock(board, director);
  assert.equal(deferred.board, board); assert.equal(deferred.director, director);
  const capped = lock(game.board, ['p0', 'p1']);
  assert.equal(tryPlaceSafeLock(capped, director).board, capped);
  assert.equal(tryPlaceSafeLock(game.board, { ...director, graceMovesRemaining: 1 }).board, game.board);
});

test('strong clears and cascades delay lock pressure relative to small single clears', () => {
  const game = createGame(3), before = { ...mature(game), pressure: 4 };
  const small = applyPressure(before, { totalCleared: 3, cascadeCount: 1, locksCleared: 0 });
  const skilled = applyPressure(before, { totalCleared: 10, cascadeCount: 3, locksCleared: 1 });
  assert.ok(small.pressure >= small.lockTarget!); assert.ok(skilled.pressure < skilled.lockTarget!);
  assert.ok(tryPlaceSafeLock(game.board, small).placedId);
  assert.equal(tryPlaceSafeLock(game.board, skilled).placedId, undefined);
});

test('rejected shifts preserve score, director, both RNG streams and complete state', () => {
  const game = freeze({ ...createGame(999), director: { ...mature(createGame(999)), movesUntilStage: 1 } });
  const result = attemptShift(game, { axis: 'row', index: 0, offset: 6 });
  assert.equal(result.accepted, false); assert.equal(result.state, game); assert.equal(result.scoreDelta, 0);
  assert.ok(result.events.every(e => e.scoreDelta === 0 && !e.directorAfter));
});

test('dead locked board is game over and terminal attempts never reshuffle or advance', () => {
  const initial = createGame(1234);
  const board = lock(initial.board, ['p0', 'p7', 'p14', 'p21', 'p28', 'p35']);
  assert.equal(isGameOver(board), true);
  const game = freeze({ ...initial, board, gameOver: true, director: { ...mature(initial), difficultyStage: 9, lockCap: 8, movesUntilStage: null } });
  const result = attemptShift(game, { axis: 'row', index: 0, offset: 1 });
  assert.equal(result.accepted, false); assert.equal(result.state, game);
  if (!result.accepted) assert.equal(result.reason, 'game-over');
  assert.ok(!result.events.some(e => e.type === 'reshuffle'));
});

test('accepted moves can end a game naturally, without an automatic reshuffle', () => {
  let ended = false;
  for (let seed = 1; seed <= 100 && !ended; seed++) {
    const initial = createGame(seed), board = lock(initial.board, ['p7', 'p14', 'p21', 'p28', 'p35']);
    const game: GameState = { ...initial, board, director: { ...mature(initial), difficultyStage: 9, lockCap: 8, pressure: 0, movesUntilStage: null } };
    const moves = legalMoves(board);
    for (const move of moves) {
      const result = attemptShift(game, move);
      assert.equal(result.state.gameOver, isGameOver(result.state.board));
      assert.ok(!result.events.some(e => e.type === 'reshuffle'));
      if (result.state.gameOver) {
        assert.equal(result.events.at(-1)!.type, 'game-over');
        assert.deepEqual(replay(board, result.events), result.state.board); ended = true; break;
      }
    }
  }
  assert.ok(ended, 'Fixture must exercise natural terminal resolution');
});

test('long deterministic Classic play serializes, scores, progresses and replays lock events', () => {
  let totalMoves = 0, placedLocks = 0, stageReached = 0;
  for (let seed = 1; seed <= 5; seed++) {
    let game = createGame(seed);
    for (let turn = 0; turn < 220 && !game.gameOver; turn++) {
      const moves = legalMoves(game.board), move = moves[turn % moves.length];
      freeze(game);
      const result = attemptShift(game, move);
      assert.equal(result.accepted, true);
      assert.deepEqual(result, attemptShift(JSON.parse(JSON.stringify(game)), move));
      assert.deepEqual(replay(game.board, result.events), result.state.board);
      assert.equal(result.scoreDelta, result.events.reduce((sum, e) => sum + e.scoreDelta, 0));
      assert.equal(result.state.score, game.score + result.scoreDelta);
      assert.ok(result.scoreDelta > 0 && Number.isInteger(result.scoreDelta));
      assert.equal(result.state.director.acceptedMoves, game.director.acceptedMoves + 1);
      const performance = {
        totalCleared: result.events.filter(e => e.type === 'clear').reduce((sum, e) => sum + e.removed.length, 0),
        cascadeCount: result.events.filter(e => e.type === 'clear').length,
        locksCleared: result.events.filter(e => e.type === 'clear').reduce((sum, e) => sum + e.removed.filter(p => p.locked).length, 0),
      };
      const advanced = advanceDirector(game.director);
      const expected = applyPressure(advanced.director, performance);
      const placement = result.events.some(e => e.type === 'lock');
      const expectedPressure = placement ? Math.max(0, Math.round(expected.pressure * 100) - expected.lockTarget! * 100) / 100 : expected.pressure;
      assert.equal(result.state.director.pressure, expectedPressure);
      assert.deepEqual(result.events.find(e => e.type === 'director')!.directorAfter, result.state.director);
      assert.equal(result.state.gameOver, isGameOver(result.state.board));
      assert.deepEqual(findMatches(result.state.board), []);
      assert.ok(Object.values(result.state.board.pieces).filter(p => p.locked).length <= result.state.director.lockCap);
      for (const event of result.events.filter(e => e.type === 'lock')) {
        assert.equal(event.removed.length, 1); assert.equal(event.added[0].id, event.removed[0].id);
        assert.ok(legalMoves(replay(game.board, result.events.slice(0, result.events.indexOf(event) + 1))).length);
        placedLocks++;
      }
      stageReached = Math.max(stageReached, result.state.director.difficultyStage);
      game = result.state; totalMoves++;
    }
  }
  assert.ok(totalMoves >= 200); assert.ok(stageReached >= 3); assert.ok(placedLocks > 0);
});
