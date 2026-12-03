import { describe, expect, test } from 'vitest';
import { CampaignSession } from '../src/application/CampaignSession';
import {
  decodeCampaignSave, emptyCampaignSave,
} from '../src/application/CampaignProgress';
import { IndexedDbCampaignStore, type CampaignStore } from '../src/platform/CampaignSave';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain/index';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });

const solutions: readonly (readonly Shift[])[] = [
  [row(2, 1)],
  [column(2, 1), row(1, -1)],
  [column(1, -1), column(2, -1), row(1, -1)],
  [column(3, -1), column(4, -1), column(4, 1), column(3, 1), row(0, 1), column(3, 1), row(3, -1), column(2, 1)],
  [row(4, -1), row(1, 1), column(1, -1), row(4, 1), column(1, -1), column(0, 1), column(0, 1), row(4, 1), column(4, 1)],
];

class TestCampaignStorage {
  save = emptyCampaignSave();
  readonly writes: string[] = [];
  private readonly receipts = new Map<number, string>();

  connect(): CampaignStore {
    return {
      read: async () => structuredClone(this.save),
      commit: async (expected, operationId, next) => {
        this.writes.push(operationId);
        if (expected === this.save.revision) {
          this.save = decodeCampaignSave(structuredClone(next));
          this.receipts.set(next.revision, operationId);
          return { status: 'committed', save: structuredClone(this.save) };
        }
        const sameOperation = this.receipts.get(next.revision) === operationId;
        return {
          status: !sameOperation ? 'stale' : this.save.revision === next.revision ? 'committed' : 'superseded',
          save: structuredClone(this.save),
        };
      },
    };
  }
}

function active(session: CampaignSession) {
  const { resume } = session.snapshot;
  if (resume.kind !== 'attempt') throw new Error('Expected an active attempt');
  return resume.attempt;
}

async function play(session: CampaignSession, moves: readonly Shift[]) {
  for (const move of moves) {
    expect(await session.shift(move)).toMatchObject({ status: 'saved', move: { accepted: true } });
  }
}

test('opens a fresh profile without a write and materializes Level 1 on start', async () => {
  const storage = new TestCampaignStorage();
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot).toEqual({
    revision: 0,
    resume: { kind: 'level', level: 1 },
    progress: {
      clearedThrough: 0, coinBalance: 0, nextLevel: 1,
      wardrobe: { bowTieOwned: false, bowTieEquipped: false },
      unlocks: { mainMenu: false, catWardrobe: false },
    },
  });
  expect(await session.shift(row(2, 1))).toEqual({ status: 'not-applicable' });
  expect(storage.writes).toHaveLength(0);

  expect(await session.start()).toMatchObject({ status: 'saved' });
  expect(active(session)).toEqual({ id: 1, state: createCampaignAttempt(1) });
  expect(storage.writes).toHaveLength(1);
});

test('saves only accepted shifts and restores the exact mid-level attempt and refill stream', async () => {
  const storage = new TestCampaignStorage();
  let session = await CampaignSession.open(storage.connect());
  await session.start();
  await play(session, solutions[0]);
  await session.advance();

  const before = session.snapshot;
  const writes = storage.writes.length;
  expect(await session.shift(row(0, 0))).toMatchObject({ status: 'rejected', move: { reason: 'invalid-shift' } });
  expect(await session.shift(row(1, 6))).toMatchObject({ status: 'rejected', move: { reason: 'no-match' } });
  expect(session.snapshot).toEqual(before);
  expect(storage.writes).toHaveLength(writes);

  const first = attemptCampaignShift(active(session).state, solutions[1][0]);
  await play(session, solutions[1].slice(0, 1));
  expect(active(session).state).toEqual(first.state);
  const midLevel = session.snapshot;
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot).toEqual(midLevel);
  const next = attemptCampaignShift(first.state, solutions[1][1]);
  expect(await session.shift(solutions[1][1])).toMatchObject({ status: 'saved', move: next });
  expect(active(session).state).toEqual(next.state);
  expect(storage.writes).toHaveLength(writes + 2);
});

test('reloads a last-budget-move win during replay with a settled board and one reward', async () => {
  const storage = new TestCampaignStorage();
  const session = await CampaignSession.open(storage.connect());
  await session.start();
  await play(session, [column(3, -1), row(0, 1), row(0, -1)]);
  expect(active(session).state.movesRemaining).toBe(1);
  const move = row(0, -1);
  expect(await session.shift(move)).toMatchObject({ status: 'saved', move: { cascades: 3 } });

  const reloaded = await CampaignSession.open(storage.connect());
  expect(reloaded.snapshot).toEqual(session.snapshot);
  expect(active(reloaded).state).toMatchObject({
    movesRemaining: 0, outcome: { status: 'won' }, goals: [{ collected: 6 }],
  });
  expect(reloaded.snapshot.progress.coinBalance).toBe(20);
  expect(await reloaded.shift(move)).toMatchObject({ status: 'rejected', move: { reason: 'finished' } });
  expect(storage.writes).toHaveLength(5);
});

test('retries a failed attempt with a fresh identity and the deterministic opening', async () => {
  const storage = new TestCampaignStorage();
  const session = await CampaignSession.open(storage.connect());
  await session.start();
  await play(session, [column(3, -1), row(1, -1), row(0, -1), column(0, -1)]);
  const failed = active(session);
  expect(failed.state.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  expect(await session.advance()).toEqual({ status: 'not-applicable' });
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(session)).toEqual({ id: failed.id + 5, state: createCampaignAttempt(1) });
  expect(session.snapshot.progress.coinBalance).toBe(0);
});

test('clears Levels 1–5 with persistent rewards and simultaneous Level 5 unlocks', async () => {
  const storage = new TestCampaignStorage();
  let session = await CampaignSession.open(storage.connect());
  await session.start();
  for (const [index, moves] of solutions.entries()) {
    const level = index + 1;
    expect(active(session).state.level).toBe(level);
    if (level === 5) {
      await play(session, moves.slice(0, -1));
      expect((await CampaignSession.open(storage.connect())).snapshot.progress).toEqual({
        clearedThrough: 4, coinBalance: 80, nextLevel: 5,
        wardrobe: { bowTieOwned: false, bowTieEquipped: false },
        unlocks: { mainMenu: false, catWardrobe: false },
      });
      await play(session, moves.slice(-1));
    } else {
      await play(session, moves);
    }

    session = await CampaignSession.open(storage.connect());
    const progress = {
      clearedThrough: level, coinBalance: level * 20, nextLevel: level + 1,
      wardrobe: { bowTieOwned: false, bowTieEquipped: false },
      unlocks: { mainMenu: level === 5, catWardrobe: level === 5 },
    };
    expect(session.snapshot.progress).toEqual(progress);
    const previousAttempt = active(session);
    await session.retryAttempt();
    expect(active(session).id).toBeGreaterThan(previousAttempt.id);
    expect(session.snapshot.progress).toEqual(progress);
    await play(session, moves);
    expect((await CampaignSession.open(storage.connect())).snapshot.progress).toEqual(progress);
    expect(await session.advance()).toMatchObject({ status: 'saved' });
  }

  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.resume).toEqual({ kind: 'route', level: 6 });
  expect(await session.start()).toEqual({ status: 'not-applicable' });
});

test('two clients racing a first clear converge and an older retry cannot replace a newer attempt', async () => {
  const storage = new TestCampaignStorage();
  const first = await CampaignSession.open(storage.connect());
  await first.start();
  const second = await CampaignSession.open(storage.connect());
  const race = await Promise.all([first.shift(row(2, 1)), second.shift(row(2, 1))]);
  expect(race.map(result => result.status).sort()).toEqual(['saved', 'stale']);
  expect(second.snapshot).toEqual(first.snapshot);
  expect(first.snapshot.progress.coinBalance).toBe(20);

  await first.advance();
  expect(await second.retryAttempt()).toMatchObject({ status: 'stale' });
  expect(second.snapshot).toEqual(first.snapshot);
  expect(active(second).state.level).toBe(2);
  expect(storage.save.clearedThrough).toBe(1);
});

test('blocks input and hides the settled outcome until the save finishes', async () => {
  const backing = new TestCampaignStorage().connect();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const session = await CampaignSession.open({
    read: backing.read,
    commit: async (revision, id, next) => {
      if (next.clearedThrough === 1) await gate;
      return backing.commit(revision, id, next);
    },
  });
  await session.start();
  const before = session.snapshot;
  const accepting = session.shift(row(2, 1));
  expect(session.snapshot).toEqual(before);
  expect(await session.shift(row(2, 1))).toEqual({ status: 'busy' });
  expect(await session.retryAttempt()).toEqual({ status: 'busy' });
  expect(await session.advance()).toEqual({ status: 'busy' });
  release();
  expect(await accepting).toMatchObject({ status: 'saved', snapshot: { progress: { coinBalance: 20 } } });
});

test.each([false, true])('retries the same failed write and awards once (postcommit: %s)', async postCommit => {
  const storage = new TestCampaignStorage();
  const backing = storage.connect();
  const attemptedIds: string[] = [];
  let fail = true;
  const session = await CampaignSession.open({
    read: backing.read,
    commit: async (revision, id, next) => {
      if (next.clearedThrough === 1) {
        attemptedIds.push(id);
        if (fail) {
          fail = false;
          if (postCommit) await backing.commit(revision, id, next);
          throw new Error('Test storage failure');
        }
      }
      return backing.commit(revision, id, next);
    },
  });
  await session.start();
  const before = session.snapshot;
  expect(await session.shift(row(2, 1))).toMatchObject({ status: 'save-failed', error: { code: 'unavailable' } });
  expect(session.snapshot).toEqual(before);
  const reloaded = await CampaignSession.open(storage.connect());
  expect(reloaded.snapshot.progress.coinBalance).toBe(postCommit ? 20 : 0);
  expect(await session.shift(row(2, 1))).toEqual({ status: 'save-pending' });

  expect(await session.retryPendingSave()).toMatchObject({
    status: 'saved', snapshot: { revision: 2, progress: { coinBalance: 20 } }, move: { accepted: true },
  });
  expect(attemptedIds).toEqual([attemptedIds[0], attemptedIds[0]]);
  expect(await session.retryPendingSave()).toEqual({ status: 'not-applicable' });
  expect((await CampaignSession.open(storage.connect())).snapshot).toEqual(session.snapshot);
});

test('an uncertain commit followed by a newer write reconciles without replay or regression', async () => {
  const storage = new TestCampaignStorage();
  const backing = storage.connect();
  let disconnect = true;
  const session = await CampaignSession.open({
    read: backing.read,
    commit: async (revision, id, next) => {
      const result = await backing.commit(revision, id, next);
      if (next.clearedThrough === 1 && disconnect) {
        disconnect = false;
        throw new Error('Lost acknowledgement');
      }
      return result;
    },
  });
  await session.start();
  expect(await session.shift(row(2, 1))).toMatchObject({ status: 'save-failed' });
  const other = await CampaignSession.open(storage.connect());
  await other.advance();
  expect(await session.retryPendingSave()).toEqual({ status: 'superseded', snapshot: other.snapshot });
  expect(session.snapshot).toEqual(other.snapshot);
  expect(session.snapshot.progress.coinBalance).toBe(20);
});

describe('save validation', () => {
  const openingSave = {
    ...emptyCampaignSave(), revision: 1, attempt: { id: 1, state: createCampaignAttempt(1) },
  };

  test('distinguishes malformed records, unsupported versions and an inaccessible store', async () => {
    expect(decodeCampaignSave(openingSave)).toEqual(openingSave);
    for (const value of [null, undefined, {}, { ...openingSave, levelDefinitionVersion: null }]) {
      expect(() => decodeCampaignSave(value)).toThrow(expect.objectContaining({ code: 'corrupt' }));
    }
    for (const value of [{ ...openingSave, version: 3 }, { ...openingSave, levelDefinitionVersion: 2 }]) {
      expect(() => decodeCampaignSave(value)).toThrow(expect.objectContaining({ code: 'unsupported' }));
    }
    await expect(CampaignSession.open(new IndexedDbCampaignStore())).rejects.toMatchObject({ code: 'unavailable' });
  });

  test('rejects invalid board identities, partial states, counter corruption and inconsistent outcomes', () => {
    const state = openingSave.attempt.state;
    const invalidStates = [
      { ...state, board: { ...state.board, cells: [null, ...state.board.cells.slice(1)] } },
      { ...state, board: { ...state.board, cells: ['p1', ...state.board.cells.slice(1)] } },
      { ...state, nextId: 35 },
      { ...state, rng: 0 },
      { ...state, score: -1 },
      { ...state, goals: [{ color: 'red', target: 3, collected: 4 }] },
      { ...state, outcome: { status: 'won' } },
      { ...state, movesRemaining: 3 },
    ];
    for (const invalid of invalidStates) {
      const save = { ...openingSave, attempt: { id: 1, state: invalid } };
      expect(() => decodeCampaignSave(save)).toThrow(expect.objectContaining({ code: 'corrupt' }));
    }
  });
});
