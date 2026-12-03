import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createGame, DEFAULT_COLORS, findMatches, nextRandom, refillBoard } from '../../src/domain';
import type { Board } from '../../src/domain';

function oneHole(): Board {
  const full = createGame(123).board;
  const pieces = Object.fromEntries(Object.values(full.pieces).filter(p => p.id !== 'p35').map(p => [p.id, { ...p, color: DEFAULT_COLORS[(Math.floor(Number(p.id.slice(1)) / 6) + Number(p.id.slice(1)) % 6) % 6] }]));
  pieces.p29 = { ...pieces.p29, color: 'red' }; pieces.p34 = { ...pieces.p34, color: 'red' };
  // Keep red's two arms disconnected before the final corner is filled.
  pieces.p28 = { ...pieces.p28, color: 'pink' };
  return { cells: full.cells.map((id, i) => i === 35 ? null : id), pieces };
}

test('palette appends cyan/pink/gray after the preserved first six and requires nine colors', () => {
  assert.deepEqual(DEFAULT_COLORS, ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'cyan', 'pink', 'gray']);
  assert.throws(() => createGame(1, DEFAULT_COLORS.slice(0, 6)));
  assert.throws(() => createGame(1, [...DEFAULT_COLORS.slice(0, 7), 'red']));
  assert.equal(createGame(1).refillRerolls, 1);
});

test('non-matching first candidate consumes exactly one RNG draw, with no unnecessary reroll', () => {
  const board = oneHole();
  // Find a first candidate that cannot extend red's corner.
  let seed = 1;
  while (Math.floor(nextRandom(seed).value * 6) === 0) seed++;
  const result = refillBoard(board, DEFAULT_COLORS, 6, seed, 36, 3);
  assert.equal(result.draws, 1); assert.equal(result.rng, nextRandom(seed).seed); assert.equal(result.nextId, 37);
  assert.equal(result.board.cells[35], 'p36'); assert.ok(!findMatches(result.board).includes('p36'));
});

test('matching candidate rerolls normally and accepts the first non-matching candidate', () => {
  const board = oneHole();
  let seed = 1;
  while (true) {
    const first = nextRandom(seed), second = nextRandom(first.seed);
    if (Math.floor(first.value * 6) === 0 && Math.floor(second.value * 6) !== 0) break;
    seed++;
  }
  const unchanged = JSON.stringify(board);
  const control = refillBoard(board, DEFAULT_COLORS, 6, seed, 36, 0);
  assert.equal(control.draws, 1); assert.ok(findMatches(control.board).includes('p36'));
  const result = refillBoard(board, DEFAULT_COLORS, 6, seed, 36, 3);
  const second = nextRandom(nextRandom(seed).seed);
  assert.equal(result.draws, 2); assert.equal(result.rng, second.seed);
  assert.equal(result.board.pieces.p36.color, DEFAULT_COLORS[Math.floor(second.value * 6)]);
  assert.ok(!findMatches(result.board).includes('p36')); assert.equal(JSON.stringify(board), unchanged);
  assert.deepEqual(result, refillBoard(board, DEFAULT_COLORS, 6, seed, 36, 3));
});

test('exhausted budget accepts its final candidate, preserving possible combos and stable IDs', () => {
  const board = oneHole();
  // xorshift32 seed 1 yields red twice in a six-color palette.
  const first = nextRandom(1), second = nextRandom(first.seed);
  assert.equal(Math.floor(first.value * 6), 0); assert.equal(Math.floor(second.value * 6), 0);
  const result = refillBoard(board, DEFAULT_COLORS, 6, 1, 36, 1);
  assert.equal(result.draws, 2); assert.equal(result.rng, second.seed); assert.equal(result.nextId, 37);
  assert.equal(result.board.pieces.p36.color, 'red'); assert.ok(findMatches(result.board).includes('p36'));
  for (const id of board.cells) if (id) assert.equal(result.board.pieces[id], board.pieces[id]);
});

test('an unrelated match already formed by gravity does not cause a refill reroll', () => {
  const base = oneHole(), pieces = { ...base.pieces };
  for (const id of ['p0', 'p1', 'p2']) pieces[id] = { ...pieces[id], color: 'cyan' };
  const board = { ...base, pieces };
  let seed = 1;
  while (Math.floor(nextRandom(seed).value * 6) === 0) seed++;
  assert.ok(findMatches(board).includes('p0'));
  const result = refillBoard(board, DEFAULT_COLORS, 6, seed, 36, 3);
  assert.equal(result.draws, 1); assert.ok(findMatches(result.board).includes('p0'));
});
