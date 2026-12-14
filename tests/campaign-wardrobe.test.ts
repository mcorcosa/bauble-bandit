import { expect, test, vi } from 'vitest';

vi.mock('../src/application/campaignFeatures', () => ({ CAT_WARDROBE_ENABLED: true }));
import {
  decodeCampaignSave, emptyCampaignSave, type CampaignSave,
} from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain';
import type { CampaignStore } from '../src/platform/CampaignSave';
import replays from './domain/campaign-winning-replays.json';

const levelFiveWin: readonly Shift[] = [
  { axis: 'row', index: 4, offset: -1 }, { axis: 'row', index: 1, offset: 1 },
  { axis: 'column', index: 1, offset: -1 }, { axis: 'row', index: 4, offset: 1 },
  { axis: 'column', index: 1, offset: -1 }, { axis: 'column', index: 0, offset: 1 },
  { axis: 'column', index: 0, offset: 1 }, { axis: 'row', index: 4, offset: 1 },
  { axis: 'column', index: 4, offset: 1 },
];

const notOwned = { bowTieOwned: false, bowTieEquipped: false };
const owned = { bowTieOwned: true, bowTieEquipped: false };
const equipped = { bowTieOwned: true, bowTieEquipped: true, owned: ['red-bow-tie'], equipped: { neck: 'red-bow-tie' } };

class MemoryCampaignStorage {
  private readonly receipts = new Map<number, string>();
  constructor(public save = emptyCampaignSave()) {}

  connect(): CampaignStore {
    return {
      read: async () => structuredClone(this.save),
      commit: async (expected, operationId, next) => {
        if (expected !== this.save.revision) {
          const matchingReceipt = this.receipts.get(next.revision) === operationId;
          const status = !matchingReceipt ? 'stale' : this.save.revision === next.revision ? 'committed' : 'superseded';
          return { status, save: structuredClone(this.save) };
        }
        this.save = decodeCampaignSave(structuredClone(next));
        this.receipts.set(next.revision, operationId);
        return { status: 'committed', save: structuredClone(this.save) };
      },
    };
  }
}

function openLevelFive() {
  const opening = {
    ...emptyCampaignSave(), clearedThrough: 4, revision: 19, attempt: { id: 19, state: createCampaignAttempt(5, 1) },
  };
  return new MemoryCampaignStorage(decodeCampaignSave(opening));
}

async function clearLevelFive(session: CampaignSession) {
  for (const shift of levelFiveWin) expect(await session.shift(shift)).toMatchObject({ status: 'saved' });
}

function asV1({ achievements: _ledger, wardrobe: _wardrobe, attemptCosmeticWrites: _count, bonusCoins: _bonus, attempt, ...save }: CampaignSave) {
  return { ...save, version: 1, attempt: attempt && { id: attempt.id, state: attempt.state } };
}

test('gates purchase and equip on the real Level 5 clear, then charges and equips in one revision', async () => {
  const storage = openLevelFive();
  const session = await CampaignSession.open(storage.connect());
  const locked = session.snapshot;
  expect(locked.progress).toMatchObject({ coinBalance: 80, wardrobe: notOwned, unlocks: { catWardrobe: false } });
  expect(await session.buyBowTie()).toEqual({ status: 'wardrobe-locked' });
  expect(await session.setBowTieEquipped(true)).toEqual({ status: 'wardrobe-locked' });
  expect(session.snapshot).toEqual(locked);
  await clearLevelFive(session);
  const won = session.snapshot;
  expect(won.progress).toMatchObject({ coinBalance: 126, wardrobe: notOwned, unlocks: { catWardrobe: true } });
  expect(await session.setBowTieEquipped(true)).toEqual({ status: 'wardrobe-unowned' });

  const buy = session.buyBowTie();
  expect(await session.buyBowTie()).toEqual({ status: 'busy' });
  expect(await buy).toMatchObject({ status: 'saved' });
  expect(await session.buyBowTie()).toEqual({ status: 'not-applicable' });
  expect(session.snapshot.revision).toBe(won.revision + 1);
  expect(session.snapshot.resume).toEqual(won.resume);
  expect(session.snapshot.progress).toMatchObject({ coinBalance: 26, wardrobe: equipped });
});

test('serializes competing purchases and protects equip from an older client', async () => {
  const storage = openLevelFive();
  const a = await CampaignSession.open(storage.connect());
  await clearLevelFive(a);
  const b = await CampaignSession.open(storage.connect());
  const results = await Promise.all([a.buyBowTie(), b.buyBowTie()]);
  expect(results.map(x => x.status).sort()).toEqual(['saved', 'stale']);
  expect(a.snapshot).toEqual(b.snapshot);
  expect(a.snapshot.progress).toMatchObject({ coinBalance: 26, wardrobe: equipped });

  expect(await a.setBowTieEquipped(false)).toMatchObject({ status: 'saved' });
  expect(await b.retryAttempt()).toMatchObject({ status: 'stale' });
  expect(b.snapshot.progress.wardrobe).toMatchObject(owned);
  expect(await b.setBowTieEquipped(true)).toMatchObject({ status: 'saved' });
  expect(b.snapshot.progress.wardrobe).toEqual({ ...equipped, unseen: [] });
  expect(await b.setBowTieEquipped(false)).toMatchObject({ status: 'saved' });
  expect(await b.setBowTieEquipped(false)).toEqual({ status: 'not-applicable' });
  expect((await CampaignSession.open(storage.connect())).snapshot.progress).toMatchObject({
    coinBalance: 26, wardrobe: owned,
  });
});

test.each(['precommit', 'postcommit', 'superseded'] as const)('recovers the same purchase receipt after %s failure', async failure => {
  const storage = openLevelFive();
  const backing = storage.connect();
  const seed = await CampaignSession.open(backing);
  await clearLevelFive(seed);
  const operations: string[] = [];
  const buyer = await CampaignSession.open({
    read: backing.read,
    commit: async (revision, id, next) => {
      operations.push(id);
      if (operations.length === 1) {
        if (failure !== 'precommit') await backing.commit(revision, id, next);
        throw new Error('Lost save acknowledgement');
      }
      return backing.commit(revision, id, next);
    },
  });
  const won = buyer.snapshot;
  expect(await buyer.buyBowTie()).toMatchObject({ status: 'save-failed' });
  expect(buyer.snapshot).toEqual(won);
  expect(await buyer.buyBowTie()).toEqual({ status: 'save-pending' });

  if (failure === 'superseded') {
    const other = await CampaignSession.open(backing);
    expect(await other.setBowTieEquipped(false)).toMatchObject({ status: 'saved' });
  }
  expect(await buyer.retryPendingSave()).toMatchObject({
    status: failure === 'superseded' ? 'superseded' : 'saved',
    snapshot: { progress: { coinBalance: 26, wardrobe: failure === 'superseded' ? owned : equipped } },
  });
  expect(operations).toEqual([operations[0], operations[0]]);
  expect((await CampaignSession.open(backing)).snapshot).toEqual(buyer.snapshot);
});

test('cosmetic writes preserve the exact attempt and refill continuation through reload and Level 5 re-clear', async () => {
  const storage = openLevelFive();
  let session = await CampaignSession.open(storage.connect());
  await clearLevelFive(session);
  await session.buyBowTie();
  await session.retryAttempt();
  await session.shift(levelFiveWin[0]);
  const attempt = structuredClone(storage.save.attempt!);
  const revision = storage.save.revision;
  const expectedMove = attemptCampaignShift(attempt.state, levelFiveWin[1]);
  await session.setBowTieEquipped(false);
  await session.setBowTieEquipped(true);
  expect(storage.save).toMatchObject({ revision: revision + 2, attemptCosmeticWrites: 2, attempt });
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.resume).toEqual({ kind: 'attempt', attempt });
  expect(await session.shift(levelFiveWin[1])).toMatchObject({ status: 'saved', move: expectedMove });
  for (const shift of levelFiveWin.slice(2)) await session.shift(shift);
  expect(session.snapshot.progress).toMatchObject({ coinBalance: 26, wardrobe: equipped });
  await session.advance();
  expect(storage.save.attemptCosmeticWrites).toBe(0);
  expect(await session.setBowTieEquipped(false)).toMatchObject({ status: 'saved' });
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.resume).toMatchObject({ kind: 'attempt', attempt: { state: createCampaignAttempt(6) } });
  expect(session.snapshot.progress).toMatchObject({ coinBalance: 26, wardrobe: owned });
});

test('accepts V1 attempts and materializes a parked Level 6 with unchanged progress before the first clear', async () => {
  const storage = openLevelFive();
  const session = await CampaignSession.open(storage.connect());
  await session.shift(levelFiveWin[0]);
  const midLevel = structuredClone(storage.save);
  const legacyMidLevel = asV1(midLevel);
  expect(decodeCampaignSave(legacyMidLevel)).toEqual({
    ...midLevel, achievements: emptyCampaignSave().achievements, wardrobe: { ...midLevel.wardrobe, seenThrough: 4 },
  });
  expect(() => decodeCampaignSave({ ...legacyMidLevel, revision: midLevel.revision + 1 })).toThrow(
    expect.objectContaining({ code: 'corrupt' }),
  );

  for (const shift of levelFiveWin.slice(1)) await session.shift(shift);
  const legacyWin = asV1(storage.save);
  const historicalWin = decodeCampaignSave(legacyWin);
  expect(historicalWin.attempt?.clearReceipt).toBeUndefined();
  expect(historicalWin.attempt?.state).toEqual(storage.save.attempt?.state);
  const parked = { ...historicalWin, revision: historicalWin.revision + 1, attempt: null };
  const legacyRoute = asV1(parked);
  expect(decodeCampaignSave(legacyRoute)).toEqual(parked);
  const backing = new MemoryCampaignStorage(decodeCampaignSave(legacyRoute)).connect();
  const migrated = await CampaignSession.open(backing);
  expect(migrated.snapshot).toMatchObject({
    revision: parked.revision, resume: { kind: 'level', level: 6 }, progress: { coinBalance: 100, wardrobe: notOwned },
  });
  expect(await migrated.buyBowTie()).toMatchObject({
    status: 'saved', snapshot: { resume: { kind: 'level', level: 6 }, progress: { coinBalance: 0, wardrobe: equipped } },
  });
  expect(await migrated.start()).toMatchObject({
    status: 'saved', snapshot: { resume: { kind: 'attempt', attempt: { state: createCampaignAttempt(6) } } },
  });
  const levelSixWin = replays[5].moves as readonly Shift[];
  for (const shift of levelSixWin) expect(await migrated.shift(shift)).toMatchObject({ status: 'saved' });
  const reloaded = await CampaignSession.open(backing);
  expect(reloaded.snapshot.progress).toMatchObject({ clearedThrough: 6, coinBalance: 63, nextLevel: 7, wardrobe: equipped });
  expect(await reloaded.retryAttempt()).toMatchObject({ status: 'saved' });
  for (const shift of levelSixWin) expect(await reloaded.shift(shift)).toMatchObject({ status: 'saved' });
  expect(reloaded.snapshot.progress).toEqual(migrated.snapshot.progress);
});

test('rejects invalid V2 wardrobe data without relaxing revision validation', async () => {
  const storage = openLevelFive();
  const session = await CampaignSession.open(storage.connect());
  const locked = structuredClone(storage.save);
  expect(() => decodeCampaignSave({ ...locked, wardrobe: owned })).toThrow(expect.objectContaining({ code: 'corrupt' }));
  await clearLevelFive(session);
  await session.buyBowTie();
  const save = storage.save;
  for (const invalid of [
    { ...save, wardrobe: undefined },
    { ...save, wardrobe: { bowTieOwned: false, bowTieEquipped: true } },
    { ...save, attemptCosmeticWrites: 0 },
    { ...save, attemptCosmeticWrites: -1 },
    { ...save, attemptCosmeticWrites: save.revision },
    { ...save, attempt: null },
  ]) {
    expect(() => decodeCampaignSave(invalid)).toThrow(expect.objectContaining({ code: 'corrupt' }));
  }
});
