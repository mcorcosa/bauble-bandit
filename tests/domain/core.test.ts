import { test } from 'vitest';
import assert from 'node:assert/strict';
import { SIZE, DEFAULT_COLORS, createGame, nextRandom, assertBoard, findMatches, shiftBoard, legalMoves, reshuffle, attemptShift } from '../../src/domain/index';
import type { Board, GameState, ResolutionEvent } from '../../src/domain/index';

function fixture(colors: readonly string[] = Array.from({ length: 36 }, (_, i) => DEFAULT_COLORS[(Math.floor(i / 6) + i % 6) % 6])): Board {
  const cells = colors.map((_, i) => `p${i}`);
  return { cells, pieces: Object.fromEntries(colors.map((color, i) => [cells[i], { id: cells[i], color, kind: 'base', footprint: [{ row: 0, column: 0 }] }])) };
}
function state(board: Board, seed = 123): GameState {
  const game = createGame(seed);
  return { ...game, board, colors: DEFAULT_COLORS, rng: seed, nextId: 36, director: { ...game.director, activeColors: 6, difficultyStage: 0, movesUntilStage: null } };
}
function components(groups: readonly (readonly number[])[]): Board {
  const full = fixture();
  const positions = new Set(groups.flat());
  const board: Board = {
    cells: full.cells.map((id, i) => positions.has(i) ? id : null),
    pieces: Object.fromEntries(Object.entries(full.pieces).filter(([, p]) => positions.has(Number(p.id.slice(1)))).map(([id, p]) => [id, { ...p, color: 'red' }])),
  };
  assertBoard(board);
  return board;
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.freeze(value); for (const child of Object.values(value)) freeze(child); }
  return value;
}
function replay(before: Board, events: readonly ResolutionEvent[]): Board {
  let cells = [...before.cells], pieces = { ...before.pieces };
  for (const event of events) {
    const previous = [...cells];
    for (const change of event.cells) {
      const i = change.cell.row * 6 + change.cell.column;
      assert.equal(cells[i], change.before);
      cells[i] = change.after;
    }
    for (const movement of event.movements) {
      assert.equal(previous[movement.from.row * 6 + movement.from.column], movement.id);
      assert.equal(cells[movement.to.row * 6 + movement.to.column], movement.id);
    }
    for (const p of event.removed) { assert.deepEqual(pieces[p.id], p); delete pieces[p.id]; }
    for (const p of event.added) { assert.equal(pieces[p.id], undefined); pieces[p.id] = p; }
    assertBoard({ cells, pieces });
  }
  return { cells, pieces };
}

test('uint32 RNG is reproducible, rejects invalid seeds, and handles zero', () => {
  assert.deepEqual(nextRandom(123), nextRandom(123));
  assert.notEqual(nextRandom(0).seed, 0);
  for (const seed of [-1, 1.5, NaN, Infinity, 2 ** 32]) assert.throws(() => nextRandom(seed));
  assert.notDeepEqual(createGame(1), createGame(2));
});

test('generation: 200 seeds give stable full boards, unique IDs and legal moves', () => {
  for (let seed = 0; seed < 200; seed++) {
    const game = createGame(seed);
    assertBoard(game.board, true);
    assert.equal(findMatches(game.board).length, 0);
    assert.ok(legalMoves(game.board).length > 0);
    assert.equal(new Set(game.board.cells).size, 36);
    assert.deepEqual(game, createGame(seed));
  }
});

test('configurable nine-color palette is copied and validated', () => {
  assert.equal(Object.isFrozen(DEFAULT_COLORS), true);
  const colors = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const game = createGame(72, colors);
  colors[0] = 'changed';
  assert.equal(game.colors[0], 'a');
  assert.ok(Object.values(game.board.pieces).every(p => game.colors.includes(p.color)));
  assert.throws(() => createGame(1, ['a']));
  assert.throws(() => createGame(1, ['a', 'a', 'b', 'c', 'd', 'e']));
});

test('every row and column wraps signed offsets and preserves identity and other lines', () => {
  const board = freeze(fixture());
  for (const axis of ['row', 'column'] as const) for (let index = 0; index < SIZE; index++) {
    for (const offset of [-1001, -12, -7, -6, -5, -1, 1, 5, 6, 7, 12, 1001, Number.MAX_SAFE_INTEGER]) {
      const shifted = shiftBoard(board, { axis, index, offset });
      assertBoard(shifted, true);
      assert.equal(shifted.pieces, board.pieces);
      assert.deepEqual(shiftBoard(shifted, { axis, index, offset: -offset }), board);
      for (let i = 0; i < 36; i++) {
        const row = Math.floor(i / 6), column = i % 6;
        if ((axis === 'row' ? row : column) !== index) assert.equal(shifted.cells[i], board.cells[i]);
        else {
          const n = ((axis === 'row' ? column : row) + offset % 6 + 6) % 6;
          assert.equal(shifted.cells[axis === 'row' ? row * 6 + n : n * 6 + column], board.cells[i]);
        }
      }
    }
  }
  for (const offset of [0, NaN, 0.5, Infinity, 2 ** 53]) assert.throws(() => shiftBoard(board, { axis: 'row', index: 0, offset }));
  for (const index of [-1, 6, 1.5]) assert.throws(() => shiftBoard(board, { axis: 'column', index, offset: 1 }));
});

test('matches include crossing components once, including full boards and holes', () => {
  assert.deepEqual(findMatches(components([[8, 13, 14, 15, 20]])), ['p8', 'p13', 'p14', 'p15', 'p20']);
  assert.equal(findMatches(fixture(Array(36).fill('red'))).length, 36);
  const board = fixture();
  const partial: Board = { cells: board.cells.map((id, i) => i < 6 ? null : id), pieces: Object.fromEntries(Object.entries(board.pieces).filter(([id]) => Number(id.slice(1)) >= 6)) };
  assertBoard(partial);
  assert.equal(findMatches(partial).length, 0);
});

test('three-cell L components match without any straight triple', () => {
  assert.deepEqual(findMatches(freeze(components([[7, 8, 13]]))), ['p7', 'p8', 'p13']);
});

test('T, H and irregular components include every edge-connected member', () => {
  for (const shape of [
    [7, 8, 9, 14, 20], // T
    [7, 9, 13, 14, 15, 19, 21], // H
    [1, 7, 8, 14, 15, 16, 22, 23, 29], // irregular branching path
    [7, 8, 13, 14], // square, also has no straight triple
  ]) assert.deepEqual(findMatches(components([shape])), shape.map(i => `p${i}`));
});

test('diagonal-only contact never joins singletons or undersized pairs', () => {
  assert.deepEqual(findMatches(components([[0], [7], [14], [21]])), []);
  assert.deepEqual(findMatches(components([[0, 1], [8, 9]])), []);
});

test('separate same-color components qualify independently and return row-major order', () => {
  // Components interleave in row-major order; traversal and supplied order must not leak.
  const board = freeze(components([[22, 16, 10], [25, 19, 13], [0, 1]]));
  assert.deepEqual(findMatches(board), ['p10', 'p13', 'p16', 'p19', 'p22', 'p25']);
  assert.deepEqual(findMatches(board), findMatches(board));
  assert.deepEqual(findMatches(components([[0, 1], [22, 23]])), []);
});

test('legal moves and resolution accept and clear a newly formed nonlinear component', () => {
  const colors: string[] = Array.from({ length: 36 }, (_, i) => DEFAULT_COLORS[1 + (Math.floor(i / 6) + i % 6) % 5]);
  for (const i of [7, 8, 12]) colors[i] = 'red';
  const game = freeze(state(fixture(colors)));
  const move = { axis: 'row' as const, index: 2, offset: 1 };
  assert.deepEqual(findMatches(game.board), []);
  assert.ok(legalMoves(game.board).some(m => m.axis === move.axis && m.index === move.index && m.offset === move.offset));
  const result = attemptShift(game, move);
  assert.equal(result.accepted, true);
  assert.deepEqual(result.events.find(e => e.type === 'clear')!.removed.filter(p => p.color === 'red').map(p => p.id), ['p7', 'p8', 'p12']);
  assert.deepEqual(replay(game.board, result.events), result.state.board);
  assert.deepEqual(findMatches(result.state.board), []);
  assert.ok(legalMoves(result.state.board).length);
});

test('matches never wrap across edges', () => {
  assert.deepEqual(findMatches(components([[5], [6, 7]])), []);
  assert.deepEqual(findMatches(components([[0, 6], [30]])), []);
  const colors = Array.from({ length: 36 }, (_, i) => DEFAULT_COLORS[(Math.floor(i / 6) + i % 6) % 6]);
  colors[0] = colors[1] = colors[5] = 'purple';
  assert.deepEqual(findMatches(fixture(colors)), []);
});

test('different colors break edge-connected components', () => {
  const board = components([[7, 8, 13]]);
  assert.deepEqual(findMatches({ ...board, pieces: { ...board.pieces, p7: { ...board.pieces.p7, color: 'blue' } } }), []);
});

test('rejected moves keep state, RNG and IDs; preview diffs reproduce attempted board', () => {
  const game = freeze(state(fixture()));
  assert.equal(legalMoves(game.board).length, 0);
  for (const offset of [1, -1, 6, -12]) {
    const result = attemptShift(game, { axis: 'row', index: 0, offset });
    assert.equal(result.accepted, false);
    assert.equal(result.state, game);
    if (!result.accepted) assert.deepEqual(replay(game.board, result.events), result.attempted);
  }
});

test('seeded dead-board reshuffle preserves all identities/colors and produces a playable stable board', () => {
  const game = freeze(state(fixture()));
  const result = reshuffle(game);
  assert.deepEqual(result, reshuffle(game));
  assertBoard(result.state.board, true);
  assert.equal(findMatches(result.state.board).length, 0);
  assert.ok(legalMoves(result.state.board).length);
  assert.deepEqual(result.state.board.pieces, game.board.pieces);
  assert.equal(result.state.nextId, game.nextId);
  assert.deepEqual(replay(game.board, result.events), result.state.board);
});

test('200 accepted moves resolve deterministically with replayable diffs, gravity and cascades', () => {
  let multipleCascades = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const game = freeze(createGame(seed));
    const move = legalMoves(game.board)[0];
    const result = attemptShift(game, move);
    assert.equal(result.accepted, true);
    if (!result.accepted) throw new Error('Expected legal move');
    assert.deepEqual(result, attemptShift(game, move));
    assert.deepEqual(replay(game.board, result.events), result.state.board);
    assertBoard(result.state.board, true);
    assert.equal(findMatches(result.state.board).length, 0);
    assert.equal(result.state.gameOver, legalMoves(result.state.board).length === 0);
    assert.equal(result.events.filter(e => e.type === 'clear').length, result.cascades);
    if (result.cascades > 1) multipleCascades++;
    const removed = result.events.flatMap(e => e.removed.map(p => p.id));
    const added = result.events.flatMap(e => e.added.map(p => p.id));
    assert.equal(new Set(removed).size, removed.length);
    assert.equal(new Set(added).size, added.length);
    assert.equal(result.state.nextId - game.nextId, added.length);
    for (const id of game.board.cells) if (id !== null && !removed.includes(id)) assert.deepEqual(result.state.board.pieces[id], game.board.pieces[id]);
    let working = game.board;
    for (const event of result.events) {
      if (event.type === 'clear') assert.deepEqual(event.removed.map(p => p.id).sort(), [...findMatches(working)].sort());
      const next = replay(working, [event]);
      if (event.type === 'gravity') {
        for (let column = 0; column < 6; column++) {
          const before = working.cells.filter((id, i) => i % 6 === column && id !== null);
          const after = next.cells.filter((id, i) => i % 6 === column && id !== null);
          assert.deepEqual(after, before);
          let seenPiece = false;
          for (let row = 0; row < 6; row++) {
            if (next.cells[row * 6 + column] !== null) seenPiece = true;
            else assert.equal(seenPiece, false);
          }
        }
        for (const movement of event.movements) {
          assert.equal(movement.from.column, movement.to.column);
          assert.ok(movement.to.row > movement.from.row);
        }
      }
      working = next;
    }
  }
  assert.ok(multipleCascades > 0, 'Fixtures must exercise repeated cascade resolution');
});

test('legal search agrees with brute force and long deterministic play remains valid', () => {
  let game = createGame(98765);
  for (let turn = 0; turn < 100; turn++) {
    const moves = legalMoves(game.board);
    if (game.gameOver) { assert.equal(moves.length, 0); break; }
    if (turn === 0) for (const axis of ['row', 'column'] as const) for (let index = 0; index < 6; index++) for (let offset = 1; offset < 6; offset++) {
      assert.equal(moves.some(m => m.axis === axis && m.index === index && m.offset === offset), findMatches(shiftBoard(game.board, { axis, index, offset })).length > 0);
    }
    const result = attemptShift(game, moves[turn % moves.length]);
    assert.equal(result.accepted, true);
    game = result.state;
    assertBoard(game.board, true);
    assert.equal(findMatches(game.board).length, 0);
  }
});

test('malformed occupancy and unstable operation inputs are rejected', () => {
  const board = fixture();
  assert.throws(() => assertBoard({ ...board, cells: board.cells.slice(1) }));
  assert.throws(() => assertBoard({ ...board, cells: Array(36).fill('p0') }));
  assert.throws(() => assertBoard({ ...board, pieces: {} }));
  const unstable = fixture(Array(36).fill('red'));
  assert.throws(() => legalMoves(unstable));
  assert.throws(() => attemptShift(state(unstable), { axis: 'row', index: 0, offset: 1 }));
  assert.throws(() => reshuffle(state(unstable)));
  assert.throws(() => attemptShift({ ...state(board), nextId: 0 }, { axis: 'row', index: 0, offset: 1 }));
});
