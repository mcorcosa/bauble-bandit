import { describe, expect, it } from 'vitest';
import { BoosterSandboxPlayback } from '../application/BoosterSandboxPlayback';
import { applyEvent } from '../application/PlaySession';
import { scoreAwards } from '../application/ScorePlayback';
import { projectTiles } from '../presentation/playProjection';
import { BOOSTER_SANDBOX_GOAL, attemptBoosterSandboxShift, createBoosterSandbox, type BoosterSandboxAttempt } from './boosterSandbox';
import { BLAST_POINTS, boosterForGroup, chainedBoosterBlasts, type BoosterKind } from './boosters';
import { SIZE, findMatchGroups, legalMoves, piece, shiftBoard, type Board, type Piece, type ResolutionEvent, type Shift } from './index';

const FOUR_MATCH_OPENING = ['022410', '141312', '202341', '230133', '123121', '343421'];
const FOUR_MATCH_SLIDE = { axis: 'row', index: 3, offset: 3 } as const;

interface ClearWave {
  readonly before: Board;
  readonly event: ResolutionEvent;
}

function fixture(opening: readonly string[], rng: number, marks: Readonly<Record<string, Partial<Piece>>> = {}) {
  const colors = ['red', 'yellow', 'green', 'blue', 'purple', 'orange', 'cyan', 'pink', 'gray'];
  const pieces = [...opening.join('')].map((color, i) => {
    const id = `p${i}`;
    return { ...piece(id, colors[Number(color)]), ...marks[id] };
  });
  const board: Board = { cells: pieces.map(item => item.id), pieces: Object.fromEntries(pieces.map(item => [item.id, item])) };
  return { ...createBoosterSandbox(), board, rng };
}

function play(state: BoosterSandboxAttempt, shift: Shift, swipeStart?: number) {
  const move = attemptBoosterSandboxShift(state, shift, swipeStart);
  if (!move.accepted) throw new Error(`Fixture slide rejected: ${move.reason}`);
  return move;
}

function playHint(playback: BoosterSandboxPlayback, kind: BoosterKind) {
  const waves: ClearWave[] = [];
  const stop = playback.observePlayback({ advance() {}, clear: (before, event) => waves.push({ before, event }) });
  const shift = playback.suggest(kind)!;
  expect(shift).toBeDefined();
  const { source, destination } = playback.frame.hint!;
  const row = shift.axis === 'row';
  const start = (row ? source % SIZE : Math.floor(source / SIZE)) + .5;
  expect(playback.begin(1, source % SIZE + .5, Math.floor(source / SIZE) + .5)).toBe(true);
  playback.move(1, destination % SIZE + .5, Math.floor(destination / SIZE) + .5);
  playback.end(1);
  playback.update(60_000);
  stop();
  return { shift, start, waves };
}

describe('local booster sandbox', () => {
  it('uses the 5, 6, and 7+ thresholds, so a four-piece match clears without earning', () => {
    expect([3, 4, 5, 6, 7, 8, 36].map(boosterForGroup)).toEqual([
      undefined, undefined, 'bomb', 'crossburst', 'color-sweep', 'color-sweep', 'color-sweep',
    ]);
    const state = fixture(FOUR_MATCH_OPENING, 1543534337);
    const move = play(state, FOUR_MATCH_SLIDE, 1.5);
    const clears = move.events.filter(event => event.type === 'clear');
    expect(clears[0].score!.groups.map(group => group.ids.length)).toEqual([4]);
    expect(clears.every(event => event.added.length === 0)).toBe(true);
  });

  it.each([['bomb', 5], ['crossburst', 6], ['color-sweep', 7]] as const)(
    'earns %s at the swipe anchor during the clear and fires it using a second hint', (kind, size) => {
      const playback = new BoosterSandboxPlayback(false, () => {});
      const opening = playback.state;
      const { shift, start, waves } = playHint(playback, kind);
      const { before, event } = waves[0];
      expect(event.added.map(piece => piece.booster)).toEqual([kind]);
      expect(waves.slice(1).every(wave => wave.event.added.length === 0)).toBe(true);
      expect(event.boosterBlasts).toBeUndefined();
      const reward = event.added[0];
      const replacement = event.cells.find(change => change.after === reward.id)!;
      const matchedId = replacement.before!;
      const group = event.score!.groups.find(group => group.ids.includes(matchedId))!;
      expect(group.ids).toHaveLength(size);
      expect(event.removed).toContainEqual(before.pieces[matchedId]);
      expect(reward.color).toBe(before.pieces[matchedId].color);
      expect(event.scoreDelta).toBe(event.score!.delta);
      const across = (i: number) => shift.axis === 'row' ? i % SIZE : Math.floor(i / SIZE);
      const line = (i: number) => shift.axis === 'row' ? Math.floor(i / SIZE) : i % SIZE;
      const coordinates = group.ids.map(id => before.cells.indexOf(id)).filter(i => line(i) === shift.index).map(across);
      expect(line(before.cells.indexOf(matchedId))).toBe(shift.index);
      expect(Math.abs(across(before.cells.indexOf(matchedId)) + .5 - start))
        .toBe(Math.min(...coordinates.map(x => Math.abs(x + .5 - start))));

      const { row, column } = replacement.cell;
      const after = applyEvent(before, event);
      expect(projectTiles({ board: before, transition: { event, after, progress: 0 } })
        .find(tile => tile.id === reward.id)).toMatchObject({ booster: kind, color: reward.color, x: column, y: row, alpha: 1 });
      expect(playback.state.board.pieces[reward.id]?.booster).toBe(kind);
      const replay = play(opening, shift, start);
      expect(replay.events.reduce(applyEvent, opening.board)).toEqual(playback.state.board);

      const fired = playHint(playback, kind).waves.find(wave => wave.event.boosterBlasts?.some(blast => blast.kind === kind))!;
      expect(fired).toBeDefined();
      expect(playback.state.score).toBeGreaterThan(opening.score);
      const { origin, cells } = fired.event.boosterBlasts!.find(blast => blast.kind === kind)!;
      if (kind === 'crossburst') {
        expect(cells).toHaveLength(11);
        expect(cells.filter(cell => cell.row === origin.row)).toHaveLength(SIZE);
        expect(cells.filter(cell => cell.column === origin.column)).toHaveLength(SIZE);
      }
      if (kind === 'color-sweep') {
        const color = fired.before.pieces[fired.before.cells[origin.row * SIZE + origin.column]!].color;
        const allOfColor = fired.before.cells.filter(id => id !== null && fired.before.pieces[id].color === color);
        expect(cells.map(cell => fired.before.cells[cell.row * SIZE + cell.column])).toEqual(allOfColor);
        const genuine = fired.event.score!.groups.flatMap(group => group.ids);
        const blastOnly = fired.event.removed.filter(piece => !genuine.includes(piece.id));
        expect(blastOnly.length).toBeGreaterThan(0);
        expect(new Set(blastOnly.map(piece => piece.color))).toEqual(new Set([color]));
      }
      expect(new BoosterSandboxPlayback(false, () => {}).state).toEqual(opening);
    },
  );

  it('clips each Bomb corner to four cells without wrapping', () => {
    for (const [id, row, column] of [['p0', 0, 0], ['p5', 0, 5], ['p30', 5, 0], ['p35', 5, 5]] as const) {
      const { board } = fixture(FOUR_MATCH_OPENING, 1543534337, { [id]: { booster: 'bomb' } });
      const [blast] = chainedBoosterBlasts(board, new Set([id]));
      const rows = row === 0 ? [0, 1] : [4, 5];
      const columns = column === 0 ? [0, 1] : [4, 5];
      expect(blast.origin).toEqual({ row, column });
      expect(blast.cells).toEqual(rows.flatMap(row => columns.map(column => ({ row, column }))));
    }
  });

  it('places each simultaneous reward independently and lets it fall under normal gravity', () => {
    const state = fixture(['001341', '233120', '024303', '021341', '203404', '134033'], 2866663468);
    const slide = { axis: 'row', index: 1, offset: 1 } as const;
    const { events } = play(state, slide, 1.5);
    const clear = events.find(event => event.type === 'clear')!;
    expect(clear.added.map(piece => piece.booster)).toEqual(['bomb', 'bomb']);
    const earnedCells = clear.cells.filter(change => clear.added.some(piece => piece.id === change.after)).map(change => change.cell);
    expect(earnedCells).toEqual([{ row: 1, column: 0 }, { row: 1, column: 2 }]);
    const gravity = events.find(event => event.type === 'gravity')!;
    expect(gravity.movements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: clear.added[0].id, from: earnedCells[0], to: { row: 3, column: 0 } }),
    ]));
    const farSwipe = play(state, slide, 4.5).events.find(event => event.type === 'clear')!;
    expect(farSwipe.cells.filter(change => farSwipe.added.some(piece => piece.id === change.after)).map(change => change.cell))
      .toEqual([{ row: 1, column: 0 }, { row: 1, column: 3 }]);
  });

  it('protects the new booster from its earning wave, then lets it fire in a later wave', () => {
    const opening = createBoosterSandbox();
    const slide = { axis: 'row', index: 2, offset: -1 } as const;
    const board: Board = { ...opening.board, pieces: {
      ...opening.board.pieces, p17: { ...opening.board.pieces.p17, booster: 'crossburst' },
    } };
    const first = play({ ...opening, board }, slide, 4.5).events.find(event => event.type === 'clear')!;
    expect(first.boosterBlasts!.map(blast => blast.kind)).toEqual(['crossburst']);
    expect(first.boosterBlasts![0].cells).toContainEqual({ row: 2, column: 4 });
    const [reward] = first.added;
    expect(reward.booster).toBe('bomb');
    expect(first.removed).toContainEqual(board.pieces.p17);
    const after = applyEvent(shiftBoard(board, slide), first);
    expect(after.cells[2 * SIZE + 4]).toBe(reward.id);
    expect(after.pieces[reward.id]).toEqual(reward);

    const clears = play({ ...opening, rng: 66 }, slide, 4.5).events.filter(event => event.type === 'clear');
    const earned = clears[0].added[0];
    expect(clears[0].boosterBlasts).toBeUndefined();
    const later = clears.slice(1);
    expect(later.some(event => event.score!.groups.some(group => group.ids.length >= 5))).toBe(true);
    expect(later.every(event => event.added.length === 0)).toBe(true);
    const activation = later.find(event => event.boosterBlasts?.some(blast => blast.kind === 'bomb'))!;
    expect(activation.removed).toContainEqual(earned);
  });

  it('chains to different-color boosters using pre-gravity cells and counts cycles and overlaps once', () => {
    const state = fixture(FOUR_MATCH_OPENING, 1543534337, {
      p22: { booster: 'bomb' }, p21: { booster: 'crossburst' }, p0: { booster: 'color-sweep', locked: true, starred: true },
    });
    const preClear = shiftBoard(state.board, FOUR_MATCH_SLIDE);
    const wave = play(state, FOUR_MATCH_SLIDE, 1.5).events.find(event => event.type === 'clear')!;
    const blasts = wave.boosterBlasts!;
    expect(blasts.map(blast => [blast.kind, blast.origin])).toEqual([
      ['bomb', { row: 3, column: 1 }], ['crossburst', { row: 3, column: 0 }], ['color-sweep', { row: 0, column: 0 }],
    ]);
    expect(new Set(['p22', 'p21', 'p0'].map(id => preClear.pieces[id].color)).size).toBe(3);
    expect(blasts[0].cells).toContainEqual(blasts[1].origin);
    expect(blasts[0].cells).not.toContainEqual(blasts[2].origin);
    expect(blasts[1].cells).toContainEqual(blasts[0].origin);
    expect(blasts[1].cells).toContainEqual(blasts[2].origin);
    expect(wave.starsCollected).toBe(1);
    expect(wave.removed).toContainEqual(state.board.pieces.p0);
    const genuine = wave.score!.groups.flatMap(group => group.ids);
    expect(genuine).toContain('p22');
    expect(genuine).not.toContain('p21');
    expect(genuine).not.toContain('p0');
    const affected = new Set([...genuine, ...blasts.flatMap(blast =>
      blast.cells.map(({ row, column }) => preClear.cells[row * SIZE + column]))]);
    expect(wave.removed).toHaveLength(affected.size);
    expect(wave.blastBonus).toBe((affected.size - genuine.length) * BLAST_POINTS);
    expect(scoreAwards(wave).reduce((a, b) => a + b, 0)).toBe(wave.score!.delta);
    expect(wave.scoreDelta).toBe(wave.score!.delta + wave.blastBonus!);
  });

  it('checks the points goal on the settled board', () => {
    const state = { ...createBoosterSandbox(), score: BOOSTER_SANDBOX_GOAL - 1 };
    const hint = new BoosterSandboxPlayback(false, () => {}).suggest('bomb')!;
    const shifted = play(state, hint);
    expect(shifted.state.outcome).toEqual({ status: 'won' });
    expect(shifted.state.score).toBeGreaterThanOrEqual(BOOSTER_SANDBOX_GOAL);
  });

  it('recognizes a dead end and can start the playable opening again', () => {
    const state = fixture(['238762', '024524', '156186', '284240', '156515', '168367'], 1998935801);
    const moved = play(state, { axis: 'row', index: 0, offset: 4 });
    expect(moved.state.outcome).toEqual({ status: 'retry', reason: 'no-legal-shifts' });
    expect(findMatchGroups(createBoosterSandbox().board)).toHaveLength(0);
    expect(legalMoves(createBoosterSandbox().board).length).toBeGreaterThan(0);
  });
});
