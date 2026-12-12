import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { CampaignSession } from '../src/application/CampaignSession';
import {
  CAMPAIGN_SAVE_VERSION, decodeCampaignSave, emptyCampaignSave,
} from '../src/application/CampaignProgress';
import { WARDROBE_CATALOG, type WardrobeItemId } from '../src/application/CampaignWardrobeCatalog';
import { IndexedDbCampaignStore, type CampaignStore } from '../src/platform/CampaignSave';
import { attemptCampaignShift, attemptCampaignTurn, createCampaignAttempt, LAST_CAMPAIGN_LEVEL, legalMoves, type CampaignAttempt, type CampaignLevelId, type Shift } from '../src/domain/index';
import { eligibleBoosterPieces } from '../src/domain/boosters';
import oldBellPurchases from './fixtures/booster-shop-v2-level-3.json';
import {
  CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_EARLY_COLOR_REVISION, CAMPAIGN_GOALS_REVISION, CAMPAIGN_LATE_COLOR_REVISION, CAMPAIGN_SCORE_REVISION,
  CAMPAIGN_MOVE_BUDGET_REVISION, CAMPAIGN_STAR_QUOTA_REVISION, LEGACY_CAMPAIGN_REVISION,
  LATE_CAMPAIGN_REVISION, REVISED_CAMPAIGN_REVISION, currentCampaignRevision, preBudgetCampaignRevision, preBoostersCampaignRevision, campaignOpeningCue,
  type CampaignDefinitionRevision,
} from '../src/domain/campaignDifficulty';
import replays from './domain/campaign-winning-replays.json';
import { beforeStarQuotaProof, preBoostersProof } from './domain/campaign-proof-history';
import old from './domain/campaign-legacy-snapshots.json';
import preExpansion from './domain/campaign-pre-expansion-level-50.json';
import archivedMixed from './domain/campaign-mixed-revision-2.json';
import archivedScores from './domain/campaign-score-revision-archive.json';
import archivedDebuts from './domain/campaign-debut-revision-archive.json';
import starsArchive from './domain/campaign-star-revision-archive.json';
import lateScoreArchive from './domain/campaign-late-color-revision-archive.json';
import earlyScoreArchive from './domain/campaign-early-color-revision-archive.json';
import moveBudgetArchive from './domain/campaign-move-budget-archive.json';
import { applyEvent } from '../src/application/PlaySession';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });

const solutions = replays.map(({ moves }) => moves as readonly Shift[]);

function historicalEnvelope() {
  const { achievements: _ledger, ...base } = emptyCampaignSave();
  return { ...base, wardrobe: { bowTieOwned: false, bowTieEquipped: false }, version: 2 as const };
}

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

function stockedFixture(level: CampaignLevelId, revision = currentCampaignRevision(level)) {
  const storage = new TestCampaignStorage();
  const state = createCampaignAttempt(level, revision);
  storage.save = decodeCampaignSave({
    ...historicalEnvelope(), clearedThrough: level - 1, revision: 100, levelDefinitionVersion: revision,
    attempt: { id: 100, state, ...(revision === LEGACY_CAMPAIGN_REVISION ? {} : { shifts: [] }) },
  });
  return storage;
}

test('purchases place each unlocked kind immediately at its exact cost', async () => {
  for (const [level, kind, cost] of [[3, 'bomb', 100], [6, 'crossburst', 150], [8, 'color-sweep', 200]] as const) {
    const locked = await CampaignSession.open(stockedFixture((level - 1) as CampaignLevelId).connect());
    expect(await locked.buyBooster(kind)).toEqual({ status: 'not-applicable' });
    const storage = stockedFixture(level);
    const bonus = cost - (level - 1) * 20;
    storage.save = decodeCampaignSave({ ...storage.save, bonusCoins: bonus - 1 });
    const short = await CampaignSession.open(storage.connect());
    expect(await short.buyBooster(kind)).toEqual({ status: 'insufficient-coins' });
    expect(storage.writes).toHaveLength(0);
    storage.save = decodeCampaignSave({ ...storage.save, bonusCoins: bonus });
    const session = await CampaignSession.open(storage.connect());
    const opening = active(session).state, balance = session.snapshot.progress.coinBalance;
    expect(await session.buyBooster(kind)).toMatchObject({ status: 'saved' });
    const placed = active(session).placements![0];
    const pieces = { ...opening.board.pieces, [placed.id]: { ...opening.board.pieces[placed.id], booster: kind } };
    expect(active(session).state).toEqual({ ...opening, board: { ...opening.board, pieces } });
    expect(session.snapshot.progress.coinBalance).toBe(balance - cost);
    expect(balance).toBe(cost);
    expect(storage.save.pouch?.spent?.[kind]).toBe(cost);
    expect(await session.buyBooster(kind)).toEqual({ status: 'insufficient-coins' });
    expect(session.snapshot.progress.stock[kind]).toBe(0);
    expect(storage.writes).toHaveLength(1);
    expect((await CampaignSession.open(storage.connect())).snapshot).toEqual(session.snapshot);
    await session.retryAttempt();
    expect(active(session).state).toEqual(opening);
    expect(session.snapshot.progress.coinBalance).toBe(balance - cost);
  }
  const session = await CampaignSession.open(stockedFixture(6).connect());
  await session.buyBowTie();
  expect(await session.buyBooster('bomb')).toEqual({ status: 'insufficient-coins' });
});

test('a real V2 Level 3 save retains its 17 coins, placements and definition after two original-price Bells', async () => {
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave(structuredClone(oldBellPurchases));
  const pouch = oldBellPurchases.pouch;
  expect(() => decodeCampaignSave({ ...oldBellPurchases,
    pouch: { ...pouch, bought: { ...pouch.bought, bomb: 3 } } })).toThrow();
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.coinBalance).toBe(17);
  expect(active(session).placements?.map(p => p.id)).toEqual(['p25', 'p26']);
  expect(await session.buyBooster('bomb')).toEqual({ status: 'insufficient-coins' });
  expect(storage.writes).toHaveLength(0);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(8);
  expect((await CampaignSession.open(storage.connect())).snapshot.progress.coinBalance).toBe(17);
});

test('mixed prices survive free stock use, wardrobe, Retry, swipes and Advance', async () => {
  const storage = stockedFixture(8);
  const stock = { bomb: 1, crossburst: 1, 'color-sweep': 1 };
  storage.save = decodeCampaignSave({ ...storage.save, bonusCoins: 700,
    pouch: { stock, bought: { ...stock, bomb: 2 } } });
  let session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.coinBalance).toBe(730);
  for (const [kind, balance] of [['bomb',630], ['crossburst',480], ['color-sweep',280]] as const) {
    expect(await session.buyBooster(kind)).toMatchObject({ status: 'saved' });
    session = await CampaignSession.open(storage.connect());
    expect(session.snapshot.progress.coinBalance).toBe(balance);
  }
  const spent = { bomb: 140, crossburst: 180, 'color-sweep': 240 };
  expect(storage.save.pouch?.spent).toEqual(spent);
  expect(await session.useStoredBooster('bomb')).toMatchObject({ status: 'saved' });
  expect(session.snapshot.progress.coinBalance).toBe(280);
  expect(storage.save.pouch).toMatchObject({ spent, stock: { ...stock, bomb: 0 } });
  const pouch = structuredClone(storage.save.pouch);
  expect(await session.buyBowTie()).toMatchObject({ status: 'saved' });
  expect(session.snapshot.progress.wardrobe.equipped.neck).toBe('red-bow-tie');
  expect(session.snapshot.progress.coinBalance).toBe(180);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.pouch).toEqual(pouch);
  await play(session, solutions[7]);
  const balanceAfterWin = session.snapshot.progress.coinBalance;
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state.level).toBe(9);
  expect(session.snapshot.progress.coinBalance).toBe(balanceAfterWin);
  expect(storage.save.pouch).toEqual(pouch);
});

test('rejects invalid spend amounts, unaffordable purchases and impossible price/stock combinations', () => {
  const storage = stockedFixture(8);
  const bought = { bomb: 2, crossburst: 1, 'color-sweep': 1 };
  const stock = { bomb: 1, crossburst: 0, 'color-sweep': 0 };
  const spent = { bomb: 120, crossburst: 30, 'color-sweep': 40 };
  const save = { ...storage.save, bonusCoins: 50, pouch: { bought, stock, spent } };
  expect(decodeCampaignSave(save)).toEqual(save);
  expect(() => decodeCampaignSave({ ...save, bonusCoins: 49 })).toThrow();
  for (const bad of [null, [], 190, { bomb: 120 }, { ...spent, typo: 0 }, { ...spent, crossburst: -1 },
    { ...spent, bomb: 119 }, { ...spent, bomb: 121.5 }, { ...spent, bomb: 200 }, { ...spent, bomb: 280 }]) {
    expect(() => decodeCampaignSave({ ...save, bonusCoins: 1000, pouch: { bought, stock, spent: bad } })).toThrow();
  }
});

test('fills eligible cells while preserving stars, frozen tiles, previously placed boosters and the refill stream', async () => {
  const storage = stockedFixture(49);
  const stock = { bomb: 1, crossburst: 0, 'color-sweep': 0 };
  storage.save = decodeCampaignSave({ ...storage.save, bonusCoins: 5000, pouch: { stock, bought: stock } });
  const session = await CampaignSession.open(storage.connect());
  const opening = active(session).state;
  const eligible = eligibleBoosterPieces(opening.board);
  expect(Object.values(opening.board.pieces).some(p => p.locked)).toBe(true);
  expect(eligible.some(id => opening.board.pieces[id].starred)).toBe(true);
  for (let i = 0; i < eligible.length; i++) expect(await session.buyBooster('bomb')).toMatchObject({ status: 'saved' });
  const full = active(session);
  expect(full.placements!.map(p => p.id).sort()).toEqual([...eligible].sort());
  expect(full.state.rng).toBe(opening.rng);
  for (const id of opening.board.cells) {
    const piece = opening.board.pieces[id!];
    expect(full.state.board.pieces[id!]).toEqual(piece.locked ? piece : { ...piece, booster: 'bomb' });
  }
  expect(full.state.board.pieces.p35.booster).toBe('bomb');
  const before = session.snapshot;
  expect(await session.buyBooster('bomb')).toEqual({ status: 'no-eligible-bauble' });
  expect(await session.useStoredBooster('bomb')).toEqual({ status: 'no-eligible-bauble' });
  expect(session.snapshot).toEqual(before);
  expect(storage.writes).toHaveLength(eligible.length);
});

test.each([LEGACY_CAMPAIGN_REVISION, currentCampaignRevision(8)] as const)('purchased booster fires on a native swipe on definition %i', async revision => {
  const storage = stockedFixture(8, revision);
  if (revision === LEGACY_CAMPAIGN_REVISION) storage.save = decodeCampaignSave({ ...storage.save, achievements: undefined, version: 1 });
  const session = await CampaignSession.open(storage.connect());
  expect(await session.buyBooster('bomb')).toMatchObject({ status: 'saved' });
  const after = active(session);
  const swipe = legalMoves(after.state.board).find(shift => attemptCampaignShift(after.state, shift).events.some(
    event => event.type === 'clear' && event.boosterBlasts?.some(b => b.kind === 'bomb')));
  expect(swipe).toBeDefined();
  const expected = attemptCampaignShift(after.state, swipe!);
  expect(await session.shift(swipe!)).toMatchObject({ status: 'saved', move: expected });
  expect(active(session).state.movesRemaining).toBe(after.state.movesRemaining - 1);
  expect((await CampaignSession.open(storage.connect())).snapshot).toEqual(session.snapshot);
});

test.each([CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_STAR_QUOTA_REVISION] as const)('definition %i reloads paid activations and a swipe before stored and new coin placement', async revision => {
  const storage = stockedFixture(49, revision);
  const opening = storage.save.attempt!.state;
  const shift = legalMoves(opening.board).find(s => {
    const blast = attemptCampaignTurn(attemptCampaignShift(opening, s).state, { booster: 'bomb', index: 14 });
    const second = attemptCampaignTurn(blast.state, { booster: 'bomb', index: 35 });
    return blast.accepted && second.accepted && second.state.outcome.status === 'playing';
  })!;
  const shifts = [shift, { booster: 'bomb', index: 14 }, { booster: 'bomb', index: 35 }] as const;
  const state = shifts.reduce((s, action) => {
    const turn = attemptCampaignTurn(s, action);
    expect(turn.accepted).toBe(true);
    return turn.state;
  }, opening);
  storage.save = decodeCampaignSave({ ...storage.save, revision: 106, attempt: { id: 100, purchases: 3, boosterUses: 2, shifts, state },
    pouch: { bought: { bomb: 3, crossburst: 0, 'color-sweep': 0 }, stock: { bomb: 1, crossburst: 0, 'color-sweep': 0 } } });
  const session = await CampaignSession.open(storage.connect());
  expect(storage.writes).toHaveLength(0);
  const balance = session.snapshot.progress.coinBalance;
  expect(await session.useStoredBooster('bomb')).toMatchObject({ status: 'saved' });
  expect(session.snapshot.progress.coinBalance).toBe(balance);
  expect(session.snapshot.progress.stock.bomb).toBe(0);
  expect(await session.useStoredBooster('bomb')).toEqual({ status: 'not-applicable' });
  expect(await session.buyBooster('color-sweep')).toMatchObject({ status: 'saved' });
  expect(storage.save.pouch?.spent).toEqual({ bomb: 60, crossburst: 0, 'color-sweep': 200 });
  // The recorded direct Bell activations required old-price stock, even with other purchases available.
  expect(() => decodeCampaignSave({ ...storage.save, pouch: { ...storage.save.pouch,
    bought: { bomb: 3, crossburst: 3, 'color-sweep': 1 },
    spent: { bomb: 220, crossburst: 90, 'color-sweep': 200 },
  } })).toThrow();
  const attempt = active(session);
  expect(attempt.shifts).toEqual(shifts);
  expect(attempt.placements!.map(p => p.afterTurn)).toEqual([3,3]);
  expect(attempt.state.rng).toBe(state.rng);
  expect((await CampaignSession.open(storage.connect())).snapshot).toEqual(session.snapshot);
  for (const mutation of [{ id: 'p999' }, { afterTurn: 0 }, { kind: 'crossburst' }]) {
    expect(() => decodeCampaignSave({ ...storage.save, attempt: { ...attempt, placements: [
      { ...attempt.placements![0], ...mutation }, attempt.placements![1],
    ] } })).toThrow();
  }
});

test.each([false,true])('failed purchase retry preserves the selection and debit when committed before failure is %s', async committed => {
  const storage = stockedFixture(3);
  storage.save = decodeCampaignSave({ ...storage.save, bonusCoins: 80 });
  const backing = storage.connect();
  let first = true;
  const original = await CampaignSession.open({
    read: backing.read,
    commit: async (...args) => {
      if (first) {
        first = false;
        if (committed) await backing.commit(...args);
        throw new Error('Write interrupted');
      }
      return backing.commit(...args);
    },
  });
  const stale = await CampaignSession.open(backing);
  const request = original.buyBooster('bomb');
  expect(await original.buyBooster('bomb')).toEqual({ status: 'busy' });
  expect(await request).toMatchObject({ status: 'save-failed' });
  expect(await original.buyBooster('bomb')).toEqual({ status: 'save-pending' });
  expect(storage.save.revision).toBe(committed ? 101 : 100);
  expect(await original.retryPendingSave()).toMatchObject({ status: 'saved' });
  expect(await stale.buyBooster('bomb')).toMatchObject({ status: 'stale' });
  expect(storage.save.revision).toBe(101);
  expect(active(original).placements).toHaveLength(1);
  expect(original.snapshot.progress).toMatchObject({ coinBalance: 20, stock: { bomb: 0 } });
  expect(storage.save.pouch?.spent?.bomb).toBe(100);
  expect((await CampaignSession.open(backing)).snapshot).toEqual(original.snapshot);
});

function active(session: CampaignSession) {
  const { resume } = session.snapshot;
  if (resume.kind !== 'attempt') throw new Error('Expected an active attempt');
  return resume.attempt;
}

test('all catalog purchases settle once, with independent equipped slots and atomic replacement', async () => {
  const storage = stockedFixture(101);
  const session = await CampaignSession.open(storage.connect());
  const opening = active(session);
  for (const { id, slot, cost } of WARDROBE_CATALOG) {
    const before = session.snapshot;
    expect(await session.buyWardrobeItem(id)).toMatchObject({ status: 'saved', snapshot: {
      revision: before.revision + 1,
      progress: { coinBalance: before.progress.coinBalance - cost },
    } });
    expect(storage.save.wardrobe.equipped).toEqual({ ...before.progress.wardrobe.equipped, [slot]: id });
    const bought = session.snapshot;
    expect(await session.buyWardrobeItem(id)).toEqual({ status: 'not-applicable' });
    expect(session.snapshot).toEqual(bought);
  }
  const owned = WARDROBE_CATALOG.map(item => item.id);
  expect(session.snapshot.progress).toMatchObject({ coinBalance: 435, wardrobe: { owned,
    equipped: { head: 'bauble-crown', neck: 'jingle-collar', glasses: 'frost-frames', tail: 'stolen-star' } } });
  expect(storage.save.wardrobe.purchases).toEqual(WARDROBE_CATALOG.map(({ id, cost }) => ({ id, paid: cost })));
  const equipped = { head: 'stocking-cap', neck: 'red-bow-tie', glasses: 'frost-frames', tail: 'stolen-star' } as const;
  expect(await session.setWardrobeItemEquipped('stocking-cap', true)).toMatchObject({ status: 'saved' });
  expect(await session.setBowTieEquipped(true)).toMatchObject({ status: 'saved' });
  expect(session.snapshot.progress.wardrobe).toEqual({ owned, equipped, unseen: [], bowTieOwned: true, bowTieEquipped: true });
  const reloaded = await CampaignSession.open(storage.connect());
  expect(reloaded.snapshot).toEqual(session.snapshot);
  expect(await reloaded.setWardrobeItemEquipped('jingle-collar', true)).toMatchObject({ status: 'saved' });
  expect(await reloaded.setWardrobeItemEquipped('red-bow-tie', false)).toEqual({ status: 'not-applicable' });
  expect(await reloaded.setWardrobeItemEquipped('stolen-star', false)).toMatchObject({ status: 'saved' });
  expect(storage.save.attemptCosmeticWrites).toBe(17);
  expect(storage.writes).toHaveLength(17);
  expect(active(reloaded)).toEqual(opening);
  expect((await CampaignSession.open(storage.connect())).snapshot.progress).toMatchObject({ coinBalance: 435,
    wardrobe: { owned, equipped: { head: 'stocking-cap', neck: 'jingle-collar', glasses: 'frost-frames' }, bowTieEquipped: false } });
  expect(storage.save.wardrobe.equipped.tail).toBeUndefined();
  expect(() => decodeCampaignSave({ ...storage.save, attemptCosmeticWrites: 16 })).toThrow();
});

test('a wardrobe purchase can spend only a claimed award and records the exact shared-wallet boundary', async () => {
  const storage = stockedFixture(10);
  const stock = { bomb: 5, crossburst: 0, 'color-sweep': 0 };
  storage.save = decodeCampaignSave({ ...storage.save, bonusCoins: 15, pouch: { stock, bought: stock } });
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.coinBalance).toBe(95);
  expect(await session.buyWardrobeItem('red-bow-tie')).toEqual({ status: 'insufficient-coins' });
  expect(await session.setWardrobeItemEquipped('red-bow-tie', true)).toEqual({ status: 'wardrobe-unowned' });
  expect(storage.writes).toHaveLength(0);
  expect(await session.claimAchievement('level-10')).toMatchObject({ status: 'saved' });
  expect(session.snapshot.progress.coinBalance).toBe(100);
  const competing = await CampaignSession.open(storage.connect());
  const race = await Promise.all([session.buyWardrobeItem('red-bow-tie'), competing.buyBooster('bomb')]);
  expect(race.map(action => action.status)).toEqual(['saved', 'stale']);
  expect(await competing.buyBooster('bomb')).toEqual({ status: 'insufficient-coins' });
  expect(storage.save.wardrobe.purchases).toEqual([{ id: 'red-bow-tie', paid: 100 }]);
  expect(competing.snapshot.progress).toMatchObject({ coinBalance: 0, stock });
  const insufficient = { ...storage.save, bonusCoins: 14 };
  expect(() => decodeCampaignSave(insufficient)).toThrow(expect.objectContaining({ code: 'corrupt' }));
  expect((await CampaignSession.open(storage.connect())).snapshot).toEqual(session.snapshot);
});

test.each([false, true])('V4 bow migration preserves the paid debit and equipped=%s across reread and swap', async equipped => {
  const storage = stockedFixture(19);
  const writes = equipped ? 2 : 1;
  const raw = { ...storage.save, version: 4, revision: 100 + writes, attemptCosmeticWrites: writes,
    wardrobe: { bowTieOwned: true, bowTieEquipped: equipped } };
  storage.save = decodeCampaignSave(raw);
  expect(storage.save).toEqual({ ...raw, version: CAMPAIGN_SAVE_VERSION,
    wardrobe: { purchases: [{ id: 'red-bow-tie', paid: 100 }], equipped: equipped ? { neck: 'red-bow-tie' } : {}, seenThrough: 18 } });
  expect(decodeCampaignSave(structuredClone(storage.save))).toEqual(storage.save);
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.coinBalance).toBe(260);
  expect(await session.buyBowTie()).toEqual({ status: 'not-applicable' });
  expect(session.snapshot.progress.wardrobe.bowTieEquipped).toBe(equipped);
  expect(await session.buyWardrobeItem('midnight-bandana')).toMatchObject({ status: 'saved' });
  expect(session.snapshot.progress.wardrobe.equipped.neck).toBe('midnight-bandana');
  const swapped = session.snapshot;
  expect(await session.buyBowTie()).toEqual({ status: 'not-applicable' });
  expect(session.snapshot).toEqual(swapped);
  expect(await session.setBowTieEquipped(true)).toMatchObject({ status: 'saved' });
  expect((await CampaignSession.open(storage.connect())).snapshot.progress).toMatchObject({ coinBalance: 180,
    wardrobe: { owned: ['red-bow-tie', 'midnight-bandana'], equipped: { neck: 'red-bow-tie' } } });
});

test.each([false, true])('an interrupted item purchase reuses its receipt (acknowledgement lost=%s)', async committed => {
  const storage = stockedFixture(25), backing = storage.connect();
  const purchases = [{ id: 'paper-party-crown', paid: 75 }, { id: 'red-bow-tie', paid: 100 }];
  const equipped = { head: 'paper-party-crown', neck: 'red-bow-tie' };
  storage.save = decodeCampaignSave({ ...storage.save, wardrobe: { ...storage.save.wardrobe, purchases, equipped } });
  const ids: string[] = [];
  const buyer = await CampaignSession.open({
    read: backing.read,
    commit: async (...args) => {
      ids.push(args[1]);
      if (ids.length > 1) return backing.commit(...args);
      if (committed) await backing.commit(...args);
      throw new Error('Interrupted item purchase');
    },
  });
  const opening = buyer.snapshot;
  const request = buyer.buyWardrobeItem('stocking-cap');
  expect(await buyer.buyWardrobeItem('midnight-bandana')).toEqual({ status: 'busy' });
  expect(await request).toMatchObject({ status: 'save-failed' });
  expect(buyer.snapshot).toEqual(opening);
  expect(await buyer.setWardrobeItemEquipped('stocking-cap', true)).toEqual({ status: 'save-pending' });
  const persisted = await CampaignSession.open(backing);
  if (committed) {
    expect(persisted.snapshot.progress).toMatchObject({ coinBalance: 180, wardrobe: { equipped: { ...equipped, head: 'stocking-cap' } } });
    expect(await persisted.setWardrobeItemEquipped('paper-party-crown', true)).toMatchObject({ status: 'saved' });
  } else {
    expect(persisted.snapshot).toEqual(opening);
  }
  expect(await buyer.retryPendingSave()).toMatchObject({ status: committed ? 'superseded' : 'saved' });
  expect(ids).toEqual([ids[0], ids[0]]);
  expect(storage.save.wardrobe.purchases).toEqual([...purchases, { id: 'stocking-cap', paid: 125 }]);
  expect(buyer.snapshot.progress.coinBalance).toBe(180);
  expect(buyer.snapshot.resume).toEqual(opening.resume);
  expect(buyer.snapshot.progress.wardrobe.equipped).toEqual({ ...equipped, head: committed ? 'paper-party-crown' : 'stocking-cap' });
  expect((await CampaignSession.open(backing)).snapshot).toEqual(buyer.snapshot);
});

test('rejects unknown, duplicate, unaffordable or incorrectly priced items and invalid loadouts', async () => {
  const storage = stockedFixture(6);
  const session = await CampaignSession.open(storage.connect());
  const purchase = { id: 'paper-party-crown', paid: 75 };
  for (const purchases of [[purchase, purchase], [{ ...purchase, id: 'unknown' }], [{ ...purchase, paid: 74 }],
    [{ ...purchase, paid: 75.5 }], [{ ...purchase, paid: 76 }], [purchase, { id: 'midnight-bandana', paid: 80 }]]) {
    expect(() => decodeCampaignSave({ ...storage.save, wardrobe: { ...storage.save.wardrobe, purchases } })).toThrow();
  }
  for (const equipped of [{ head: 'unknown' }, { head: 'stocking-cap' }, { neck: purchase.id }, { belt: purchase.id },
    { head: null }, { head: undefined }]) {
    expect(() => decodeCampaignSave({ ...storage.save, wardrobe: { ...storage.save.wardrobe, purchases: [purchase], equipped } })).toThrow();
  }
  expect(await session.buyWardrobeItem('unknown' as WardrobeItemId)).toEqual({ status: 'not-applicable' });
  const locked = await CampaignSession.open(stockedFixture(5).connect());
  expect(await locked.buyWardrobeItem('paper-party-crown')).toEqual({ status: 'wardrobe-locked' });
  expect(await locked.setWardrobeItemEquipped('paper-party-crown', true)).toEqual({ status: 'wardrobe-locked' });
});

test('real Level 5 and 7 first clears leave unowned offers unseen until a Wardrobe visit', async () => {
  const storage = stockedFixture(5);
  const stock = { bomb: 4, crossburst: 0, 'color-sweep': 0 };
  storage.save = decodeCampaignSave({ ...storage.save, pouch: { stock, bought: stock } });
  let session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.wardrobe.unseen).toEqual([]);
  expect(await session.acknowledgeWardrobeUnlocks()).toEqual({ status: 'not-applicable' });
  await play(session, solutions[4]);
  expect(session.snapshot.progress.wardrobe.unseen).toEqual(['red-bow-tie']);
  expect(await session.buyBowTie()).toEqual({ status: 'insufficient-coins' });
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state.level).toBe(6);
  expect(session.snapshot.progress.wardrobe.unseen).toEqual(['red-bow-tie']);
  const opening = active(session);
  const revision = session.snapshot.revision;
  expect(await session.acknowledgeWardrobeUnlocks()).toMatchObject({ status: 'saved' });
  expect(active(session)).toEqual(opening);
  expect(storage.save).toMatchObject({ revision: revision + 1, attemptCosmeticWrites: 1, wardrobe: { seenThrough: 5 } });
  expect(await session.acknowledgeWardrobeUnlocks()).toEqual({ status: 'not-applicable' });
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.wardrobe.unseen).toEqual([]);
  await play(session, solutions[5]);
  expect(session.snapshot.progress.wardrobe.unseen).toEqual([]);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  await play(session, solutions[6]);
  expect(session.snapshot.progress.wardrobe.unseen).toEqual(['paper-party-crown']);
  expect(await session.acknowledgeWardrobeUnlocks()).toMatchObject({ status: 'saved' });
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  await play(session, solutions[6]);
  expect((await CampaignSession.open(storage.connect())).snapshot.progress.wardrobe.unseen).toEqual([]);
});

test('the Wardrobe catalog has one offer at each approved first-clear milestone', () => {
  expect([...WARDROBE_CATALOG].sort((a, b) => a.unlockAfter - b.unlockAfter)
    .map(({ unlockAfter, id }) => [unlockAfter, id])).toEqual([
    [5, 'red-bow-tie'], [7, 'paper-party-crown'], [10, 'crooked-monocle'], [14, 'peppermint-tail-cuff'],
    [18, 'midnight-bandana'], [24, 'stocking-cap'], [30, 'lookout-specs'], [38, 'gift-ribbon-tail-bow'],
    [48, 'evergreen-scarf'], [60, 'frost-frames'], [75, 'jingle-collar'], [90, 'stolen-star'], [100, 'bauble-crown'],
  ]);
});

test('an entry racing the next first clear cannot acknowledge offers it has yet to see', async () => {
  const storage = stockedFixture(7);
  storage.save = decodeCampaignSave({ ...storage.save, wardrobe: { ...storage.save.wardrobe, seenThrough: 4 } });
  const entrant = await CampaignSession.open(storage.connect());
  expect(entrant.snapshot.progress.wardrobe.unseen).toEqual(['red-bow-tie']);
  const entryClearance = entrant.snapshot.progress.clearedThrough;
  const playing = await CampaignSession.open(storage.connect());
  await play(playing, solutions[6]);
  const result = await entrant.acknowledgeWardrobeUnlocks(entryClearance);
  expect(result).toMatchObject({ status: 'stale' });
  expect(entrant.snapshot.progress.wardrobe.unseen).toEqual(expect.arrayContaining(['red-bow-tie', 'paper-party-crown']));
  expect(storage.save.wardrobe.seenThrough).toBe(4);
  expect(await entrant.acknowledgeWardrobeUnlocks(entryClearance)).toMatchObject({ status: 'saved' });
  expect(entrant.snapshot.progress.wardrobe.unseen).toEqual(['paper-party-crown']);
  expect(await entrant.acknowledgeWardrobeUnlocks(entryClearance)).toEqual({ status: 'not-applicable' });
  expect(storage.save.wardrobe.seenThrough).toBe(6);
});

test('a lost Wardrobe acknowledgement keeps its exact revision and leaves the next milestone unseen', async () => {
  const storage = stockedFixture(7), backing = storage.connect();
  storage.save = decodeCampaignSave({ ...storage.save, wardrobe: { ...storage.save.wardrobe, seenThrough: 4 } });
  let loseAcknowledgement = true;
  const operations: string[] = [];
  const entrant = await CampaignSession.open({ read: backing.read, commit: async (...args) => {
    operations.push(args[1]);
    const result = await backing.commit(...args);
    if (!loseAcknowledgement) return result;
    loseAcknowledgement = false;
    throw new Error('Wardrobe acknowledgement lost');
  } });
  expect(await entrant.acknowledgeWardrobeUnlocks()).toMatchObject({ status: 'save-failed' });
  expect(entrant.snapshot.progress.wardrobe.unseen).toEqual(['red-bow-tie']);
  expect(await entrant.acknowledgeWardrobeUnlocks()).toEqual({ status: 'save-pending' });
  const playing = await CampaignSession.open(backing);
  expect(playing.snapshot.progress.wardrobe.unseen).toEqual([]);
  await play(playing, solutions[6]);
  expect(await entrant.retryPendingSave()).toMatchObject({ status: 'superseded' });
  expect(operations).toEqual([operations[0], operations[0]]);
  expect(entrant.snapshot).toEqual(playing.snapshot);
  expect(entrant.snapshot.progress.wardrobe.unseen).toEqual(['paper-party-crown']);
  expect(storage.save.attemptCosmeticWrites).toBe(1);
  expect(storage.save.wardrobe.seenThrough).toBe(6);
});

test('V5 keeps grandfathered equipment usable before its milestone and sends no notice when it arrives', async () => {
  const storage = stockedFixture(7);
  const initial = storage.save;
  const oldWardrobe = { purchases: [{ id: 'paper-party-crown', paid: 75 }], equipped: { head: 'paper-party-crown' } };
  storage.save = decodeCampaignSave({ ...initial, version: 5, bonusCoins: 100, wardrobe: oldWardrobe });
  const session = await CampaignSession.open(storage.connect());
  expect(storage.save.wardrobe).toEqual({ ...oldWardrobe, seenThrough: 6 });
  expect(session.snapshot.progress).toMatchObject({ coinBalance: 145,
    wardrobe: { owned: ['paper-party-crown'], equipped: oldWardrobe.equipped, unseen: [] } });
  expect(await session.buyWardrobeItem('crooked-monocle')).toEqual({ status: 'wardrobe-item-locked' });
  expect(await session.buyWardrobeItem('paper-party-crown')).toEqual({ status: 'not-applicable' });
  expect(await session.acknowledgeWardrobeUnlocks()).toEqual({ status: 'not-applicable' });
  expect(storage.writes).toHaveLength(0);
  expect(await session.setWardrobeItemEquipped('paper-party-crown', false)).toMatchObject({ status: 'saved' });
  expect(await session.setWardrobeItemEquipped('paper-party-crown', true)).toMatchObject({ status: 'saved' });
  await play(session, solutions[6]);
  expect(session.snapshot.progress.wardrobe.unseen).toEqual([]);
  expect(storage.save.wardrobe.purchases).toEqual(oldWardrobe.purchases);
});

test('V5 late migration acknowledges current clearance without changing the saved campaign', async () => {
  const storage = stockedFixture(91);
  const { seenThrough: _seenThrough, ...wardrobe } = storage.save.wardrobe;
  const old = { ...storage.save, version: 5, wardrobe };
  storage.save = decodeCampaignSave(old);
  expect(storage.save).toEqual({ ...old, version: CAMPAIGN_SAVE_VERSION, wardrobe: { ...wardrobe, seenThrough: 90 } });
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.wardrobe.unseen).toEqual([]);
  expect(await session.acknowledgeWardrobeUnlocks()).toEqual({ status: 'not-applicable' });
  expect(storage.writes).toHaveLength(0);
  for (const seenThrough of [undefined, -1, 0.5, 91]) {
    expect(() => decodeCampaignSave({ ...storage.save, wardrobe: { ...storage.save.wardrobe, seenThrough } }))
      .toThrow(expect.objectContaining({ code: 'corrupt' }));
  }
});

test('a manually claimed level reward funds a purchase exactly once across two sessions', async () => {
  const storage = stockedFixture(10);
  const { achievements: _ledger, ...beforeAchievements } = storage.save;
  const stock = { bomb: 5, crossburst: 0, 'color-sweep': 0 };
  storage.save = decodeCampaignSave({ ...beforeAchievements, wardrobe: historicalEnvelope().wardrobe,
    version: 2, bonusCoins: 15, pouch: { stock, bought: stock } });
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.coinBalance).toBe(95);
  expect(session.pendingAchievementIds).toEqual(['level-10']);
  expect(session.achievementBook.find(entry => entry.id === 'level-10')).toMatchObject({ earned: true, claimed: false });
  expect(session.achievementBook.find(entry => entry.id === 'level-25')).toMatchObject({ earned: false, claimed: false });
  expect(await session.buyBooster('bomb')).toMatchObject({ status: 'insufficient-coins' });
  expect(await session.claimAchievement('unknown')).toEqual({ status: 'not-applicable' });
  expect(await session.claimAchievement('level-25')).toEqual({ status: 'not-applicable' });
  const opening = active(session);
  const reopened = await CampaignSession.open(storage.connect());
  const race = await Promise.all([session.claimAchievement('level-10'), reopened.claimAchievement('level-10')]);
  expect(race.map(action => action.status).sort()).toEqual(['saved', 'stale']);
  expect(session.snapshot.progress.coinBalance).toBe(100);
  expect(active(reopened)).toEqual(opening);
  expect(await reopened.buyBooster('bomb')).toMatchObject({ status: 'saved' });
  const after = await CampaignSession.open(storage.connect());
  expect(after.snapshot.progress).toMatchObject({ coinBalance: 0, stock });
  expect(after.pendingAchievementIds).toEqual([]);
  expect(after.achievementBook.find(entry => entry.id === 'level-10')).toMatchObject({ earned: true, claimed: true });
  expect(await after.claimAchievement('level-10')).toEqual({ status: 'not-applicable' });
  expect(active(after)).toEqual(active(reopened));
  expect(() => decodeCampaignSave({ ...storage.save, achievements: { ...storage.save.achievements, attemptAcknowledgements: 0 } })).toThrow();
});

test('V3 migration preserves already-spent auto-awards, unread notices, stock and historical write accounting', async () => {
  const storage = stockedFixture(25);
  const initial = storage.save;
  const v3 = {
    ...initial, version: 3, revision: initial.revision + 1, bonusCoins: 5,
    wardrobe: { bowTieOwned: true, bowTieEquipped: true },
    pouch: {
      bought: { bomb: 5, crossburst: 2, 'color-sweep': 0 }, stock: { bomb: 2, crossburst: 2, 'color-sweep': 0 },
      spent: { bomb: 340, crossburst: 60, 'color-sweep': 0 },
    },
    achievements: { ...initial.achievements, levelBests: { 1: { baubles: 42 } },
      pending: ['level-25'], attemptAcknowledgements: 1 },
  };
  // 480 from clears + 5 bonus + 15 auto-paid, all spent on the bow tie and boosters.
  storage.save = decodeCampaignSave(v3);
  expect(storage.save).toEqual({ ...v3, version: CAMPAIGN_SAVE_VERSION, achievements: { ...v3.achievements, pending: [] },
    wardrobe: { purchases: [{ id: 'red-bow-tie', paid: 100 }], equipped: { neck: 'red-bow-tie' }, seenThrough: 24 } });
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress).toMatchObject({ coinBalance: 0, stock: v3.pouch.stock });
  expect(session.achievementBook.filter(entry => entry.claimed).map(entry => entry.id)).toEqual(['level-10', 'level-25']);
  expect(await session.claimAchievement('level-25')).toEqual({ status: 'not-applicable' });
  expect(await session.useStoredBooster('bomb')).toMatchObject({ status: 'saved' });
  expect((await CampaignSession.open(storage.connect())).snapshot).toEqual(session.snapshot);
  for (const invalid of [
    { ...v3, bonusCoins: 4 },
    { ...v3, achievements: { ...v3.achievements, pending: ['level-50'] } },
    { ...v3, achievements: { ...v3.achievements, pending: ['level-10', 'level-25'] } },
    { ...v3, version: 4 }, // V4 cannot spend an unclaimed tier.
  ]) expect(() => decodeCampaignSave(invalid)).toThrow(expect.objectContaining({ code: 'corrupt' }));
});

test('a Retry contributes only new per-level highs, including across a mid-board reopen and a repeated last-move win', async () => {
  const storage = new TestCampaignStorage();
  let session = await CampaignSession.open(storage.connect());
  await session.start();
  const route = [column(3, -1), row(0, 1), row(0, -1), row(0, -1)];
  await play(session, route.slice(0, 2));
  session = await CampaignSession.open(storage.connect());
  await play(session, route.slice(2));
  const best = storage.save.achievements.levelBests[1];
  const win = session.snapshot;
  expect(best.baubles).toBe(active(session).state.nextId - 36);
  expect(best['last-move-wins']).toBe(1);
  const pending = session.pendingAchievementIds;
  expect(pending).toContain('last-move-wins-1');
  expect(await session.claimAchievement(pending[0])).toMatchObject({ status: 'saved' });
  const claimed = session.snapshot.progress;
  expect(claimed.coinBalance).toBe(win.progress.coinBalance + session.achievementBook.find(entry => entry.id === pending[0])!.coins);
  await session.retryAttempt();
  expect(storage.save.achievements.currentAttempt).toEqual({});
  await play(session, route);
  expect(storage.save.achievements.levelBests[1]).toEqual(best);
  expect(session.snapshot.progress).toEqual(claimed);
  expect(session.pendingAchievementIds).toEqual(pending.slice(1));
  await session.advance();
  await play(session, solutions[1]);
  const baubles = session.achievementBook.find(entry => entry.id === 'baubles-100')!;
  expect(baubles.progress).toBe(Math.min(100, best.baubles + active(session).state.nextId - 36));
});

test('legacy wins credit only entered levels and a terminal save can claim rewards without an active board', async () => {
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(9, solutions[8], currentCampaignRevision(9));
  const parked = await CampaignSession.open(storage.connect());
  expect(parked.pendingAchievementIds).toEqual([]);
  expect(parked.achievementBook.find(entry => entry.id === 'baubles-100')?.progress).toBe(0);
  expect(await parked.advance()).toMatchObject({ status: 'saved' });
  expect(parked.pendingAchievementIds).toEqual(['level-10']);
  storage.save = decodeCampaignSave({ ...historicalEnvelope(), levelDefinitionVersion: CAMPAIGN_BOOSTERS_REVISION,
    clearedThrough: 200, revision: 1200, attempt: null });
  const complete = await CampaignSession.open(storage.connect());
  const pending = complete.pendingAchievementIds;
  expect(pending).toEqual(['level-10', 'level-25', 'level-50', 'level-75', 'level-100', 'level-150', 'level-200']);
  expect(complete.snapshot.progress.coinBalance).toBe(4000);
  expect(await complete.claimAchievement(pending[0])).toMatchObject({ status: 'saved' });
  expect(complete.snapshot.progress.coinBalance).toBe(4005);
  expect((await CampaignSession.open(storage.connect())).pendingAchievementIds).toEqual(pending.slice(1));
});

test.each([false, true])('an interrupted milestone entry and claim each replay once (post-commit %s)', async committed => {
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(9, solutions[8], currentCampaignRevision(9));
  const backing = storage.connect();
  let interrupt = true;
  const session = await CampaignSession.open({
    read: backing.read,
    commit: async (...args) => {
      if (!interrupt) return backing.commit(...args);
      interrupt = false;
      if (committed) await backing.commit(...args);
      throw new Error('Interrupted milestone save');
    },
  });
  const before = session.snapshot.progress.coinBalance;
  expect(await session.advance()).toMatchObject({ status: 'save-failed' });
  const other = await CampaignSession.open(backing);
  expect(other.snapshot.progress.coinBalance).toBe(before);
  expect(session.pendingAchievementIds).toEqual([]);
  expect(await session.retryPendingSave()).toMatchObject({ status: 'saved' });
  expect(session.pendingAchievementIds).toEqual(['level-10']);
  interrupt = true;
  expect(await session.claimAchievement('level-10')).toMatchObject({ status: 'save-failed' });
  expect(await session.claimAchievement('level-10')).toEqual({ status: 'save-pending' });
  const interrupted = await CampaignSession.open(backing);
  expect(interrupted.pendingAchievementIds).toEqual(committed ? [] : ['level-10']);
  expect(interrupted.snapshot.progress.coinBalance).toBe(before + (committed ? 5 : 0));
  expect(await session.retryPendingSave()).toMatchObject({ status: 'saved' });
  const reopened = await CampaignSession.open(backing);
  expect(reopened.pendingAchievementIds).toEqual([]);
  expect(reopened.snapshot.progress.coinBalance).toBe(before + 5);
  expect(reopened.snapshot.revision).toBe(storage.save.attempt!.id + 1);
});

test('rejects malformed, duplicate or unearned ledger entries and impossible per-level records', () => {
  const save = stockedFixture(50).save;
  const ledger = save.achievements;
  for (const achievements of [
    undefined, null, { ...ledger, earned: [...ledger.earned, 'level-50'] }, { ...ledger, earned: ['unknown'] },
    { ...ledger, earned: [], pending: [] }, { ...ledger, pending: ['level-100'] },
    { ...ledger, pending: ['level-50', 'level-10'] }, { ...ledger, attemptAcknowledgements: 1 },
    { ...ledger, levelBests: { 51: {} } }, { ...ledger, levelBests: { '01': {} } },
    { ...ledger, currentAttempt: { baubles: 1 } }, { ...ledger, levelBests: { 2: { invalid: 0 } } },
    { ...ledger, levelBests: { 1: { 'last-move-wins': 3 } } },
    { ...ledger, levelBests: { 2: { baubles: 0.5 } } }, { ...ledger, levelBests: { 2: { baubles: -1 } } },
  ]) {
    expect(() => decodeCampaignSave({ ...save, achievements })).toThrow(expect.objectContaining({ code: 'corrupt' }));
  }
});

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
      clearedThrough: 0, coinBalance: 0, nextLevel: 1, stock: { bomb: 0, crossburst: 0, 'color-sweep': 0 },
      wardrobe: { owned: [], equipped: {}, unseen: [], bowTieOwned: false, bowTieEquipped: false },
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
  expect(reloaded.snapshot.progress.coinBalance).toBe(28);
  expect(active(reloaded).clearReceipt).toEqual({ attemptId: active(reloaded).id, coins: 28 });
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
  const balances = [26, 57, 96, 131, 172];
  for (const [index, moves] of solutions.slice(0, 5).entries()) {
    const level = index + 1;
    expect(active(session).state.level).toBe(level);
    if (level === 5) {
      await play(session, moves.slice(0, -1));
      expect((await CampaignSession.open(storage.connect())).snapshot.progress).toEqual({
        clearedThrough: 4, coinBalance: balances[3], nextLevel: 5, stock: { bomb: 0, crossburst: 0, 'color-sweep': 0 },
        wardrobe: { owned: [], equipped: {}, unseen: [], bowTieOwned: false, bowTieEquipped: false },
        unlocks: { mainMenu: false, catWardrobe: false },
      });
      await play(session, moves.slice(-1));
    } else {
      await play(session, moves);
    }

    session = await CampaignSession.open(storage.connect());
    const progress = {
      clearedThrough: level, coinBalance: balances[index], nextLevel: level + 1, stock: { bomb: 0, crossburst: 0, 'color-sweep': 0 },
      wardrobe: { owned: [], equipped: {}, unseen: level === 5 ? ['red-bow-tie'] : [], bowTieOwned: false, bowTieEquipped: false },
      unlocks: { mainMenu: level === 5, catWardrobe: level === 5 },
    };
    expect(session.snapshot.progress).toEqual(progress);
    const previousAttempt = active(session);
    expect(previousAttempt.clearReceipt).toEqual({ attemptId: previousAttempt.id, coins: balances[index] - (balances[index - 1] ?? 0) });
    await session.retryAttempt();
    expect(active(session).id).toBeGreaterThan(previousAttempt.id);
    expect(active(session).clearReceipt).toBeUndefined();
    expect(session.snapshot.progress).toEqual(progress);
    await play(session, moves);
    expect(active(session).clearReceipt).toBeUndefined();
    expect((await CampaignSession.open(storage.connect())).snapshot.progress).toEqual(progress);
    expect(await session.advance()).toMatchObject({ status: 'saved' });
  }

  session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(createCampaignAttempt(6));
  expect(await session.start()).toEqual({ status: 'not-applicable' });
});

test('saves the full campaign, equips the bow tie and persists the final reward through a lost acknowledgement and relaunch', async () => {
  const storage = new TestCampaignStorage();
  const backing = storage.connect();
  let session = await CampaignSession.open(backing);
  expect(await session.start()).toMatchObject({ status: 'saved' });
  let earned = 0;
  for (let index = 0; index < LAST_CAMPAIGN_LEVEL - 1; index++) {
    const level = index + 1;
    expect(active(session).state.level).toBe(level);
    await play(session, solutions[index]);
    expect(storage.save.clearedThrough).toBe(level);
    const { score, movesRemaining } = active(session).state;
    const coins = 20 + Math.floor(score / 500) + 2 * movesRemaining;
    earned += coins;
    expect(active(session).clearReceipt).toEqual({ attemptId: active(session).id, coins });
    expect(session.snapshot.progress.coinBalance).toBe(earned);
    if (level === 5) {
      expect(await session.buyBowTie()).toMatchObject({ status: 'saved' });
      expect(session.snapshot.progress.wardrobe.equipped.neck).toBe('red-bow-tie');
      earned -= 100;
      const saved = session.snapshot;
      session = await CampaignSession.open(backing);
      expect(session.snapshot).toEqual(saved);
    }
    expect(await session.advance()).toMatchObject({ status: 'saved' });
  }
  const finale = solutions[LAST_CAMPAIGN_LEVEL - 1];
  expect(active(session).state).toEqual(createCampaignAttempt(LAST_CAMPAIGN_LEVEL));
  expect(session.snapshot.progress).toMatchObject({ clearedThrough: LAST_CAMPAIGN_LEVEL - 1, coinBalance: earned, nextLevel: LAST_CAMPAIGN_LEVEL });
  await play(session, finale.slice(0, 1));
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt(LAST_CAMPAIGN_LEVEL));
  await play(session, finale.slice(0, -1));

  let loseAcknowledgement = true;
  const finisher = await CampaignSession.open({
    read: backing.read,
    commit: async (...args) => {
      const result = await backing.commit(...args);
      if (loseAcknowledgement) {
        loseAcknowledgement = false;
        throw new Error('Lost final save acknowledgement');
      }
      return result;
    },
  });
  const lastMove = finale.at(-1)!;
  const finaleState = attemptCampaignShift(active(finisher).state, lastMove).state;
  const finalCoins = 20 + Math.floor(finaleState.score / 500) + 2 * finaleState.movesRemaining;
  expect(await finisher.shift(lastMove)).toMatchObject({ status: 'save-failed' });
  expect(finisher.snapshot.progress.coinBalance).toBe(earned);
  const committed = await CampaignSession.open(backing);
  expect(committed.snapshot.progress.coinBalance).toBe(earned + finalCoins);
  expect(await finisher.retryPendingSave()).toMatchObject({ status: 'saved' });
  expect(storage.writes.at(-1)).toBe(storage.writes.at(-2));
  expect(await finisher.retryPendingSave()).toEqual({ status: 'not-applicable' });
  expect(await finisher.shift(lastMove)).toMatchObject({ status: 'rejected', move: { reason: 'finished' } });

  const won = finisher.snapshot;
  expect(won.progress.coinBalance).toBe(earned + finalCoins);
  expect(active(finisher).clearReceipt).toEqual({ attemptId: active(finisher).id, coins: finalCoins });
  expect(await finisher.retryAttempt()).toEqual({ status: 'not-applicable' });
  expect(finisher.snapshot).toEqual(won);
  expect(await CampaignSession.open(backing)).toMatchObject({ snapshot: won });
  expect(() => decodeCampaignSave({
    ...storage.save, attemptCosmeticWrites: 0,
    attempt: { id: storage.save.revision, state: createCampaignAttempt(LAST_CAMPAIGN_LEVEL), shifts: [] },
  })).toThrow(expect.objectContaining({ code: 'corrupt' }));
  expect(await finisher.advance()).toMatchObject({ status: 'saved' });
  const reloaded = await CampaignSession.open(backing);
  expect(reloaded.snapshot).toEqual(finisher.snapshot);
  expect(reloaded.snapshot).toMatchObject({
    progress: { clearedThrough: LAST_CAMPAIGN_LEVEL, coinBalance: earned + finalCoins, nextLevel: null, unlocks: { mainMenu: true, catWardrobe: true },
      wardrobe: { bowTieOwned: true, bowTieEquipped: true } },
    resume: { kind: 'complete' },
  });
  expect(await reloaded.advance()).toEqual({ status: 'not-applicable' });
  expect(await reloaded.start()).toEqual({ status: 'not-applicable' });
  expect(await reloaded.retryAttempt()).toEqual({ status: 'not-applicable' });
  expect(reloaded.snapshot).toEqual(finisher.snapshot);
  expect(storage.save.attempt).toBeNull();
  expect(storage.save.levelDefinitionVersion).toBe(CAMPAIGN_STAR_QUOTA_REVISION);
}, 60_000);

test('two clients racing a first clear converge and an older retry cannot replace a newer attempt', async () => {
  const storage = new TestCampaignStorage();
  const first = await CampaignSession.open(storage.connect());
  await first.start();
  const second = await CampaignSession.open(storage.connect());
  const race = await Promise.all([first.shift(row(2, 1)), second.shift(row(2, 1))]);
  expect(race.map(result => result.status).sort()).toEqual(['saved', 'stale']);
  expect(second.snapshot).toEqual(first.snapshot);
  expect(first.snapshot.progress.coinBalance).toBe(26);
  expect(active(first).clearReceipt).toEqual({ attemptId: active(first).id, coins: 26 });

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
  expect(await accepting).toMatchObject({ status: 'saved', snapshot: { progress: { coinBalance: 26 } } });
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
  expect(reloaded.snapshot.progress.coinBalance).toBe(postCommit ? 26 : 0);
  expect(await session.shift(row(2, 1))).toEqual({ status: 'save-pending' });

  expect(await session.retryPendingSave()).toMatchObject({
    status: 'saved', snapshot: { revision: 2, progress: { coinBalance: 26 } }, move: { accepted: true },
  });
  expect(attemptedIds).toEqual([attemptedIds[0], attemptedIds[0]]);
  expect(await session.retryPendingSave()).toEqual({ status: 'not-applicable' });
  expect((await CampaignSession.open(storage.connect())).snapshot).toEqual(session.snapshot);
});

test('an uncertain commit followed by a newer write reconciles without replay or regression', async () => {
  const storage = new TestCampaignStorage();
  const backing = storage.connect();
  const observed: { level: number; terminalMove: boolean }[] = [];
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
  }, ({ resume }, terminalMove) => {
    if (resume.kind === 'attempt') observed.push({ level: resume.attempt.state.level, terminalMove });
  });
  await session.start();
  expect(await session.shift(row(2, 1))).toMatchObject({ status: 'save-failed' });
  const other = await CampaignSession.open(storage.connect());
  await other.advance();
  expect(await session.retryPendingSave()).toEqual({ status: 'superseded', snapshot: other.snapshot });
  expect(session.snapshot).toEqual(other.snapshot);
  expect(session.snapshot.progress.coinBalance).toBe(26);
  expect(observed).toEqual([
    { level: 1, terminalMove: false }, { level: 1, terminalMove: true }, { level: 2, terminalMove: false },
  ]);
});

describe('save validation', () => {
  test('validates reward identity, settled metrics, and the accumulated bonus', async () => {
    const storage = new TestCampaignStorage();
    const session = await CampaignSession.open(storage.connect());
    await session.start();
    const playing = storage.save;
    await play(session, solutions[0]);
    const won = storage.save;
    const attempt = won.attempt!;
    const receipt = attempt.clearReceipt!;
    const forged = [
      { ...won, bonusCoins: undefined },
      { ...won, bonusCoins: -1 },
      { ...won, bonusCoins: 6.5 },
      { ...won, bonusCoins: Number.MAX_SAFE_INTEGER },
      { ...won, bonusCoins: 5 },
      { ...won, bonusCoins: 7 },
      { ...won, attempt: { ...attempt, clearReceipt: { ...receipt, attemptId: attempt.id + 1 } } },
      { ...won, attempt: { ...attempt, clearReceipt: { ...receipt, coins: receipt.coins + 1 } } },
      { ...playing, bonusCoins: 0, attempt: { ...playing.attempt, clearReceipt: receipt } },
    ];
    for (const save of forged) {
      expect(() => decodeCampaignSave(save)).toThrow(expect.objectContaining({ code: 'corrupt' }));
    }
    expect(decodeCampaignSave(won).attempt?.clearReceipt).toEqual({ attemptId: attempt.id, coins: 26 });
    const { bonusCoins: _bonus, ...historicalWin } = won;
    const { clearReceipt: _receipt, ...historicalAttempt } = attempt;
    storage.save = decodeCampaignSave({ ...historicalWin, attempt: historicalAttempt });
    const legacy = await CampaignSession.open(storage.connect());
    expect(legacy.snapshot.progress.coinBalance).toBe(20);
    expect(active(legacy).clearReceipt).toBeUndefined();
  });
  const openingSave = {
    ...emptyCampaignSave(), revision: 1, attempt: { id: 1, state: createCampaignAttempt(1) },
  };

  test('distinguishes malformed records, unsupported versions and an inaccessible store', async () => {
    expect(decodeCampaignSave(openingSave)).toEqual(openingSave);
    for (const value of [null, undefined, {}, { ...openingSave, levelDefinitionVersion: null }]) {
      expect(() => decodeCampaignSave(value)).toThrow(expect.objectContaining({ code: 'corrupt' }));
    }
    for (const value of [{ ...openingSave, version: CAMPAIGN_SAVE_VERSION + 1 }, { ...openingSave, levelDefinitionVersion: CAMPAIGN_MOVE_BUDGET_REVISION + 1 }]) {
      expect(() => decodeCampaignSave(value)).toThrow(expect.objectContaining({ code: 'unsupported' }));
    }
    expect(() => decodeCampaignSave({ ...openingSave, levelDefinitionVersion: LATE_CAMPAIGN_REVISION }))
      .toThrow(expect.objectContaining({ code: 'corrupt' }));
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

type PackedState = typeof old.opening49 | typeof old.mid49.attempt.state | typeof old.won49.attempt.state |
  typeof old.won50.attempt.state | typeof old.midNext49.state | typeof old.retryFirst49.state;

function unpack({ board, ...state }: PackedState): CampaignAttempt {
  const cells = board.map(([id]) => id);
  const pieces = Object.fromEntries(board.map(([id, color]) => [id, { id, color, kind: 'base' as const, footprint: [{ row: 0, column: 0 }] }]));
  return { ...state, board: { cells, pieces } } as CampaignAttempt;
}

function oldSave(input: typeof old.mid49 | typeof old.won49 | typeof old.won50, version: 1 | 2) {
  return { ...input, version, attempt: { ...input.attempt, state: unpack(input.attempt.state) } };
}

test.each([1, 2] as const)('old V%i Level 49 moves through reload and Retry use the captured refill stream', async version => {
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave(oldSave(old.mid49, version));
  let session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(unpack(old.mid49.attempt.state));
  await play(session, [old.midNext49.shift as Shift]);
  expect(active(session).state).toEqual(unpack(old.midNext49.state));
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(unpack(old.midNext49.state));
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(unpack(old.opening49));
  await play(session, [old.retryFirst49.shift as Shift]);
  expect(active(session).state).toEqual(unpack(old.retryFirst49.state));
  expect(storage.save.levelDefinitionVersion).toBe(1);
});

test.each([1, 2] as const)('old V%i won Level 49 continues into revised Level 50 and preserves ownership', async version => {
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave(oldSave(old.won49, version));
  const session = await CampaignSession.open(storage.connect());
  const progress = session.snapshot.progress;
  expect(active(session).state).toEqual(unpack(old.won49.attempt.state));
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt(50));
  expect(storage.save.levelDefinitionVersion).toBe(CAMPAIGN_STAR_QUOTA_REVISION);
  expect(session.snapshot.progress).toEqual(progress);
});

test.each([1, 2] as const)('old V%i Level 50 win and parked continuation preserve progress and proceed to Level 51', async version => {
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave(oldSave(old.won50, version));
  let session = await CampaignSession.open(storage.connect());
  const progress = session.snapshot.progress;
  expect(active(session).state).toEqual(unpack(old.won50.attempt.state));
  expect(progress).toMatchObject({ clearedThrough: 50, coinBalance: version === 1 ? 1000 : 900, nextLevel: 51 });
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress).toEqual(progress);
  expect(active(session).state).toEqual(createCampaignAttempt(51));
  storage.save = decodeCampaignSave({ ...old.completed, version });
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot).toMatchObject({ progress, resume: { kind: 'level', level: 51 } });
  expect(await session.start()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt(51));
});

test('a captured pre-expansion Level 50 resumes, retries its original revision, and opens Level 51 after its first clear', async () => {
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave(preExpansion.active);
  const session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(preExpansion.active.attempt.state);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt(50, REVISED_CAMPAIGN_REVISION));
  const level50Archive = starsArchive.levels.find(({ level }) => level === 50)!;
  await play(session, level50Archive.proof.moves as Shift[]);
  expect(active(session).state).toEqual(preExpansion.settled50.attempt.state);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(storage.save).toMatchObject({ version: CAMPAIGN_SAVE_VERSION, levelDefinitionVersion: CAMPAIGN_BOOSTERS_REVISION, clearedThrough: 50 });
  const first = solutions[50][0];
  const opening = createCampaignAttempt(51);
  expect(active(session).state).toEqual(opening);
  await play(session, [first]);
  const reloaded = await CampaignSession.open(storage.connect());
  expect(reloaded.snapshot).toEqual(session.snapshot);
  expect(active(reloaded).state).toEqual(attemptCampaignShift(opening, first).state);
  expect(await reloaded.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(reloaded).state).toEqual(opening);
  await play(reloaded, solutions[50]);
  expect(reloaded.snapshot.progress).toMatchObject({ coinBalance: 986, clearedThrough: 51, nextLevel: 52,
    wardrobe: preExpansion.parked50.wardrobe });
});

test('a revised blocked gesture writes nothing and revised replay rejects tampered saved state', async () => {
  const storage = new TestCampaignStorage();
  const state = createCampaignAttempt(49, CAMPAIGN_SCORE_REVISION);
  storage.save = decodeCampaignSave({
    ...historicalEnvelope(), levelDefinitionVersion: CAMPAIGN_SCORE_REVISION, clearedThrough: 48, revision: 500,
    attempt: { id: 500, state, shifts: [] },
  });
  const session = await CampaignSession.open(storage.connect());
  const locked = state.board.cells.findIndex(id => id && state.board.pieces[id].locked);
  expect(await session.shift(row(Math.floor(locked / 6), 1))).toMatchObject({ status: 'rejected', move: { reason: 'locked' } });
  expect(storage.writes).toHaveLength(0);
  await play(session, preBoostersProof(49).moves.slice(0, 1) as Shift[]);
  const save = storage.save;
  const attempt = save.attempt!;
  const refill = Object.keys(attempt.state.board.pieces).find(id => Number(id.slice(1)) >= 36)!;
  const { board, score } = attempt.state;
  const changedScore = score + 1;
  const forgeries = [
    { ...attempt, shifts: [] },
    { ...attempt, state: { ...attempt.state, rng: 1 } },
    { ...attempt, state: { ...attempt.state, score: changedScore, goals: attempt.state.goals.map(
      goal => goal.kind === 'points' ? { ...goal, collected: changedScore } : goal,
    ) } },
    ...['locked', 'starred'].map(flag => ({ ...attempt, state: { ...attempt.state,
      board: { ...board, pieces: { ...board.pieces, [refill]: { ...board.pieces[refill], [flag]: true } } },
    } })),
  ];
  for (const forgery of forgeries) expect(() => decodeCampaignSave({ ...save, attempt: forgery })).toThrow(expect.objectContaining({ code: 'corrupt' }));
  expect(() => decodeCampaignSave({ ...save, levelDefinitionVersion: REVISED_CAMPAIGN_REVISION }))
    .toThrow(expect.objectContaining({ code: 'corrupt' }));
  expect(() => decodeCampaignSave({ ...save, version: 1 }))
    .toThrow(expect.objectContaining({ code: 'unsupported' }));
});

const hashAttempt = (state: CampaignAttempt) => createHash('sha256').update(JSON.stringify(state)).digest('hex');

function historicalSave(
  level: CampaignLevelId, shifts: readonly Shift[], definitionRevision: CampaignDefinitionRevision = REVISED_CAMPAIGN_REVISION,
) {
  const state = shifts.reduce((attempt, shift) => {
    const turn = attemptCampaignShift(attempt, shift);
    if (!turn.accepted) throw new Error('Rejected historical campaign shift');
    return turn.state;
  }, createCampaignAttempt(level, definitionRevision));
  const id = level * 100;
  return decodeCampaignSave({
    ...historicalEnvelope(), levelDefinitionVersion: definitionRevision,
    revision: id + shifts.length + 1, clearedThrough: state.outcome.status === 'won' ? level : level - 1,
    wardrobe: { bowTieOwned: true, bowTieEquipped: true }, attemptCosmeticWrites: 1,
    attempt: { id, state, ...(definitionRevision !== LEGACY_CAMPAIGN_REVISION ? { shifts } : {}) },
  });
}

test.each(moveBudgetArchive)('L$proof.level keeps its saved revision $sourceRevision budget through Retry and Continue', async ({ sourceRevision, proof }) => {
  const level = proof.level as CampaignLevelId;
  const revision = preBudgetCampaignRevision(level);
  expect(revision).toBe(sourceRevision);
  const route = proof.moves as Shift[];
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(level, route.slice(0, 1), revision);
  const saved = structuredClone(storage.save);
  let session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(saved.attempt!.state);
  expect(active(session).state.movesRemaining).toBe(proof.budget - 1);
  const next = attemptCampaignShift(saved.attempt!.state, route[1]);
  expect(await session.shift(route[1])).toMatchObject({ status: 'saved', move: next });
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(next.state);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(revision);
  expect(active(session).state).toEqual(createCampaignAttempt(level, revision));
  expect(active(session).state.movesRemaining).toBe(proof.budget);
  await play(session, route);
  const progress = session.snapshot.progress;
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state.outcome.status).toBe('won');
  expect(active(session).state.movesRemaining).toBe(proof.budget - route.length);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt((level + 1) as CampaignLevelId));
  expect(session.snapshot.progress).toEqual(progress);
});

test('advancing into a retuned stage saves the shorter budget and keeps it on Retry', async () => {
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(19, solutions[18], currentCampaignRevision(19));
  let session = await CampaignSession.open(storage.connect());
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(CAMPAIGN_MOVE_BUDGET_REVISION);
  expect(active(session).state.movesRemaining).toBe(15);
  await play(session, solutions[19].slice(0, 1));
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state.movesRemaining).toBe(14);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt(20));
});

test.each([...earlyScoreArchive, ...lateScoreArchive])('L$level keeps its revision 8 score through reload, Retry, a real win and Continue', async ({ level: n, moves }) => {
  const level = n as CampaignLevelId;
  const source = CAMPAIGN_BOOSTERS_REVISION;
  const route = moves as Shift[];
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(level, route.slice(0, 1), source);
  const saved = structuredClone(storage.save);
  let session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(saved.attempt!.state);
  expect(active(session).state.goals).toMatchObject([{ kind: 'points' }]);
  const next = attemptCampaignShift(saved.attempt!.state, route[1]);
  expect(next.accepted).toBe(true);
  expect(await session.shift(route[1])).toMatchObject({ status: 'saved', move: next });
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(next.state);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(source);
  expect(active(session).state).toEqual(createCampaignAttempt(level, source));
  await play(session, route);
  const progress = session.snapshot.progress;
  const receipt = active(session).clearReceipt;
  expect(receipt?.coins).toBeGreaterThanOrEqual(20);
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state.outcome.status).toBe('won');
  expect(active(session).clearReceipt).toEqual(receipt);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  const nextLevel = (level + 1) as CampaignLevelId;
  expect(active(session).state).toEqual(createCampaignAttempt(nextLevel));
  expect(storage.save.levelDefinitionVersion).toBe(currentCampaignRevision(nextLevel));
  expect(session.snapshot.progress).toEqual(progress);
});

test('revision 8 score attempt retains paid placements and replays its next normal swipe on reload', async () => {
  const storage = stockedFixture(109, CAMPAIGN_BOOSTERS_REVISION);
  let session = await CampaignSession.open(storage.connect());
  expect(await session.buyBooster('bomb')).toMatchObject({ status: 'saved' });
  const purchased = structuredClone(session.snapshot);
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot).toEqual(purchased);
  const state = active(session).state;
  expect(state.goals).toMatchObject([{ kind: 'points', target: 15800 }]);
  const move = legalMoves(state.board)[0];
  const expected = attemptCampaignShift(state, move);
  expect(await session.shift(move)).toMatchObject({ status: 'saved', move: expected });
  const reloaded = await CampaignSession.open(storage.connect());
  expect(active(reloaded).state).toEqual(expected.state);
  expect(active(reloaded).placements).toEqual(active(session).placements);
  expect(reloaded.snapshot.progress.coinBalance).toBe(purchased.progress.coinBalance);
});

test('revision 8 star progress reloads and retries exactly, then an old win advances into revision 9', async () => {
  const storage = new TestCampaignStorage();
  const revision = CAMPAIGN_BOOSTERS_REVISION;
  const route = beforeStarQuotaProof(39).moves as Shift[];
  storage.save = historicalSave(39, route.slice(0, 1), revision);
  const saved = structuredClone(storage.save);
  let session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(saved.attempt!.state);
  const expected = attemptCampaignShift(saved.attempt!.state, route[1]);
  expect(expected.accepted).toBe(true);
  expect(await session.shift(route[1])).toMatchObject({ status: 'saved', move: expected });
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(expected.state);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt(39, revision));
  expect(storage.save.levelDefinitionVersion).toBe(revision);
  await play(session, route);
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state.outcome.status).toBe('won');
  const progress = session.snapshot.progress;
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(CAMPAIGN_STAR_QUOTA_REVISION);
  expect(active(session).state).toEqual(createCampaignAttempt(40));
  expect(session.snapshot.progress).toEqual(progress);
});

test.each(archivedMixed)('L$level revision 2 retains its archived mid-level, next refill, Retry and won states', async ({ level, moves, snapshots }) => {
  const id = level as CampaignLevelId;
  const route = moves as Shift[];
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(id, route.slice(0, snapshots.midMoves));
  let session = await CampaignSession.open(storage.connect());
  expect(hashAttempt(active(session).state)).toBe(snapshots.mid);
  expect(active(session).state.goals).toHaveLength(3);
  await play(session, route.slice(snapshots.midMoves, snapshots.midMoves + 1));
  expect(hashAttempt(active(session).state)).toBe(snapshots.next);
  session = await CampaignSession.open(storage.connect());
  expect(hashAttempt(active(session).state)).toBe(snapshots.next);
  expect(await session.setBowTieEquipped(false)).toMatchObject({ status: 'saved' });
  expect(hashAttempt(active(session).state)).toBe(snapshots.next);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(REVISED_CAMPAIGN_REVISION);
  expect(active(session).shifts).toEqual([]);
  expect(hashAttempt(active(session).state)).toBe(snapshots.opening);
  await play(session, route.slice(0, 1));
  expect(hashAttempt(active(session).state)).toBe(snapshots.first);
  expect(session.snapshot.progress.wardrobe).toEqual({ owned: ['red-bow-tie'], equipped: {}, unseen: [], bowTieOwned: true, bowTieEquipped: false });

  storage.save = historicalSave(id, route);
  session = await CampaignSession.open(storage.connect());
  expect(hashAttempt(active(session).state)).toBe(snapshots.won);
  const progress = session.snapshot.progress;
  expect(progress.coinBalance).toBe(level * 20 - 100);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt((level + 1) as CampaignLevelId));
  expect(session.snapshot.progress).toEqual(progress);
});

test.each(archivedMixed)('progressing into L$level starts its current two-goal definition and Retry stays on that revision', async ({ level }) => {
  const storage = new TestCampaignStorage();
  const expectedRevision = currentCampaignRevision(level as CampaignLevelId);
  storage.save = historicalSave((level - 1) as CampaignLevelId, preBoostersProof(level - 1).moves as Shift[]);
  const session = await CampaignSession.open(storage.connect());
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(expectedRevision);
  expect(active(session).state.goals).toHaveLength(2);
  await play(session, solutions[level - 1].slice(0, 1));
  const reloaded = await CampaignSession.open(storage.connect());
  expect(reloaded.snapshot).toEqual(session.snapshot);
  expect(await reloaded.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(expectedRevision);
  expect(active(reloaded).state).toEqual(createCampaignAttempt(level as CampaignLevelId));
  expect(active(reloaded).shifts).toEqual([]);
});

test.each([...archivedScores, ...archivedDebuts])('L$level revision $sourceRevision retains its old goals through reload, an accepted move, Retry and advancement', async ({
  level, sourceRevision, moves, snapshots,
}) => {
  const id = level as CampaignLevelId;
  const revision = sourceRevision as typeof REVISED_CAMPAIGN_REVISION | typeof CAMPAIGN_GOALS_REVISION;
  const route = moves as Shift[];
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(id, route.slice(0, snapshots.midMoves), revision);
  let session = await CampaignSession.open(storage.connect());
  expect(hashAttempt(active(session).state)).toBe(snapshots.mid);
  await play(session, route.slice(snapshots.midMoves, snapshots.midMoves + 1));
  session = await CampaignSession.open(storage.connect());
  expect(hashAttempt(active(session).state)).toBe(snapshots.next);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(revision);
  expect(active(session).shifts).toEqual([]);
  expect(hashAttempt(active(session).state)).toBe(snapshots.opening);
  await play(session, route.slice(0, 1));
  expect(hashAttempt(active(session).state)).toBe(snapshots.first);
  expect(session.snapshot.progress.wardrobe).toEqual({ owned: ['red-bow-tie'], equipped: { neck: 'red-bow-tie' }, unseen: [], bowTieOwned: true, bowTieEquipped: true });

  storage.save = historicalSave(id, route, revision);
  session = await CampaignSession.open(storage.connect());
  expect(hashAttempt(active(session).state)).toBe(snapshots.won);
  const progress = session.snapshot.progress;
  expect(progress.coinBalance).toBe(level * 20 - 100);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(active(session).state).toEqual(createCampaignAttempt((level + 1) as CampaignLevelId));
  expect(session.snapshot.progress).toEqual(progress);
});

test.each([...archivedScores, ...archivedDebuts])('progression into L$level starts the current goals and Retry keeps their revision', async ({ level }) => {
  const storage = new TestCampaignStorage();
  const id = level as CampaignLevelId;
  const prior = (level - 1) as CampaignLevelId;
  const revision = currentCampaignRevision(id);
  storage.save = historicalSave(prior, solutions[prior - 1], currentCampaignRevision(prior));
  let session = await CampaignSession.open(storage.connect());
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(revision);
  await play(session, solutions[level - 1].slice(0, 1));
  const before = session.snapshot;
  session = await CampaignSession.open(storage.connect());
  expect(session.snapshot).toEqual(before);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(revision);
  expect(active(session).state).toEqual(createCampaignAttempt(id));
});

test('a pre-edit active star save continues, reloads and retries with its original star accounting', async () => {
  const { active: saved, nextShift, nextHash, openingHash } = starsArchive.oldSave;
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave(saved);
  const backing = storage.connect();
  let session = await CampaignSession.open(backing);
  expect(active(session)).toEqual(saved.attempt);
  expect(storage.writes).toHaveLength(0);
  await play(session, [nextShift as Shift]);
  session = await CampaignSession.open(backing);
  expect(storage.save.levelDefinitionVersion).toBe(REVISED_CAMPAIGN_REVISION);
  expect(hashAttempt(active(session).state)).toBe(nextHash);
  expect(session.snapshot.progress).toMatchObject({ clearedThrough: 49, coinBalance: 880, wardrobe: saved.wardrobe });
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(REVISED_CAMPAIGN_REVISION);
  expect(active(session).shifts).toEqual([]);
  expect(hashAttempt(active(session).state)).toBe(openingHash);
});

test.each([1, 2] as const)('pre-booster V%i L3 resumes the archived path, rejects forged marks and retries the legacy opening', async version => {
  const level = 3;
  const priorRevision = preBoostersCampaignRevision(level);
  const opening = createCampaignAttempt(level, priorRevision);
  const [first, second] = preBoostersProof(level).moves as Shift[];
  const mid = attemptCampaignShift(opening, first).state;
  const envelope = { version, levelDefinitionVersion: priorRevision, clearedThrough: 2, revision: 21, attempt: { id: 20, state: mid } };
  const saved = version === 1 ? envelope : { ...historicalEnvelope(), ...envelope };
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave(saved);
  const id = Object.keys(mid.board.pieces).find(key => Number(key.slice(1)) >= opening.nextId)!;
  const board = { ...mid.board, pieces: { ...mid.board.pieces, [id]: { ...mid.board.pieces[id], booster: 'bomb' } } };
  expect(() => decodeCampaignSave({ ...saved, attempt: { ...saved.attempt, state: { ...mid, board } } }))
    .toThrow(expect.objectContaining({ code: 'corrupt' }));

  let session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(mid);
  expect(campaignOpeningCue(mid)).toBeUndefined();
  await play(session, [second]);
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(attemptCampaignShift(mid, second).state);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(storage.save.levelDefinitionVersion).toBe(priorRevision);
  expect(active(session).state).toEqual(opening);
});

test('a saved guided booster keeps its exact identity and reloads the same fire cue and result', async () => {
  const opening = createCampaignAttempt(6);
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave({ ...historicalEnvelope(), levelDefinitionVersion: CAMPAIGN_BOOSTERS_REVISION,
    clearedThrough: 5, revision: 100, bonusCoins: 17, wardrobe: { bowTieOwned: true, bowTieEquipped: true },
    attempt: { id: 100, state: opening, shifts: [] },
  });
  const [earn, fire] = solutions[5];
  const earnedMove = { ...earn, offset: earn.offset + 6 };
  let session = await CampaignSession.open(storage.connect());
  await play(session, [earnedMove]);
  const earned = active(session);
  expect(earned.state).toEqual(attemptCampaignShift(opening, earn).state);
  expect(earned.shifts).toEqual([earnedMove]);
  const { board } = earned.state;
  const booster = Object.values(board.pieces).find(piece => piece.booster === 'crossburst')!;
  const refill = Object.values(board.pieces).find(piece => Number(piece.id.slice(1)) >= opening.nextId && !piece.booster)!;
  const unmarked = { ...booster, booster: undefined };
  for (const pieces of [{ [booster.id]: unmarked }, { [booster.id]: { ...booster, booster: 'bomb' } },
    { [booster.id]: { ...booster, booster: 'rainbow' } },
    { [booster.id]: unmarked, [refill.id]: { ...refill, booster: booster.booster } }]) {
    expect(() => decodeCampaignSave({ ...storage.save, attempt: { ...earned,
      state: { ...earned.state, board: { ...board, pieces: { ...board.pieces, ...pieces } } },
    } })).toThrow(expect.objectContaining({ code: 'corrupt' }));
  }

  session = await CampaignSession.open(storage.connect());
  expect(active(session)).toEqual(earned);
  expect(campaignOpeningCue(active(session).state)?.shift).toEqual(fire);
  const expected = attemptCampaignShift(earned.state, fire);
  expect(await session.shift(fire)).toMatchObject({ status: 'saved', move: expected });
  const progress = session.snapshot.progress;
  expect(progress).toMatchObject({ coinBalance: 17, wardrobe: { bowTieOwned: true, bowTieEquipped: true } });
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state).toEqual(expected.state);
  expect(await session.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(session)).toMatchObject({ state: opening, shifts: [] });
  expect(campaignOpeningCue(active(session).state)?.shift).toEqual(earn);
  expect(session.snapshot.progress).toEqual(progress);
});

test('revision 8 inherits refill stars and rejects forged star accounting on reload', async () => {
  const storage = new TestCampaignStorage();
  storage.save = historicalSave(34, solutions[33], currentCampaignRevision(34));
  const backing = storage.connect();
  const session = await CampaignSession.open(backing);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  const opening = active(session).state;
  const result = await session.shift(solutions[34][0]);
  if (result.status !== 'saved' || !result.move) throw new Error('No persisted first star');
  const save = storage.save;
  const attempt = save.attempt!;
  const state = attempt.state;
  const board = state.board;
  expect(save.levelDefinitionVersion).toBe(CAMPAIGN_BOOSTERS_REVISION);
  expect(result.move.events.reduce(applyEvent, opening.board)).toEqual(board);
  expect(result.move.state).toEqual(state);
  expect(state.goals[0].collected).toBe(1);
  expect(board.pieces.p37.starred).toBe(true);
  const reloaded = await CampaignSession.open({ ...backing, read: async () => decodeCampaignSave(await backing.read()) });
  expect(reloaded.snapshot).toEqual(session.snapshot);

  const withPieces = (changes: typeof board.pieces): CampaignAttempt => ({
    ...state, board: { ...board, pieces: { ...board.pieces, ...changes } },
  });
  const unmarked = { ...board.pieces.p37, starred: undefined };
  const expectedRng = state.rng;
  const initialId = board.cells.find(id => id && Number(id.slice(1)) < opening.nextId)!;
  const otherRefill = board.cells.find(id => id && Number(id.slice(1)) >= opening.nextId && id !== 'p37')!;
  const swappedIds = board.cells.filter((id): id is string => id !== null && Number(id.slice(1)) >= opening.nextId).slice(0, 2);
  const [firstId, secondId] = swappedIds;
  const forgedStates = [
    { ...state, goals: [{ ...state.goals[0], collected: 0 }] },
    withPieces({ p37: unmarked }),
    withPieces({ p37: unmarked, [otherRefill]: { ...board.pieces[otherRefill], starred: true } }),
    withPieces({ [initialId]: { ...board.pieces[initialId], starred: true } }),
    { ...state, rng: expectedRng === 1 ? 2 : 1 },
    { ...state, score: state.score + 1 },
    { ...state, board: {
      cells: board.cells.map(id => id === firstId ? secondId : id === secondId ? firstId : id),
      pieces: { ...board.pieces,
        [firstId]: { ...board.pieces[secondId], id: firstId },
        [secondId]: { ...board.pieces[firstId], id: secondId } },
    } },
  ];
  for (const forged of forgedStates) {
    expect(() => decodeCampaignSave({ ...save, attempt: { ...attempt, state: forged } }))
      .toThrow(expect.objectContaining({ code: 'corrupt' }));
  }
  expect(await reloaded.retryAttempt()).toMatchObject({ status: 'saved' });
  expect(active(reloaded).state).toEqual(opening);
  const again = await reloaded.shift(solutions[34][0]);
  expect(again).toMatchObject({ status: 'saved', move: result.move });
});

test('the revision 6 Level 100 win keeps its wallet on advancing to 101', async () => {
  const storage = new TestCampaignStorage();
  const archived = starsArchive.levels.find(({ level }) => level === 100)!;
  storage.save = historicalSave(100, archived.proof.moves as Shift[], LATE_CAMPAIGN_REVISION);
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot.progress.nextLevel).toBe(101);
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect((await CampaignSession.open(storage.connect())).snapshot).toMatchObject({
    resume: { kind: 'attempt', attempt: { state: { level: 101 } } },
    progress: { coinBalance: 1900, wardrobe: { bowTieOwned: true, bowTieEquipped: true } },
  });
});

test.each([6,7,8])('parked Level 100 definition %i resumes at 101 without a gameplay write', async levelDefinitionVersion => {
  const storage = new TestCampaignStorage();
  storage.save = decodeCampaignSave({ ...historicalEnvelope(), clearedThrough: 100, levelDefinitionVersion, revision: 900, attempt: null });
  const session = await CampaignSession.open(storage.connect());
  expect(session.snapshot).toMatchObject({ resume: { kind: 'level', level: 101 }, progress: { coinBalance: 2000 } });
  expect(storage.writes).toHaveLength(0);
  expect(await session.start()).toMatchObject({ status: 'saved' });
  expect((await CampaignSession.open(storage.connect())).snapshot).toMatchObject({
    resume: { kind: 'attempt', attempt: { state: { level: 101 } } }, progress: { coinBalance: 2000 },
  });
});

test('both published finale definitions can park a completed Level 200 save', () => {
  const parked = { ...historicalEnvelope(), clearedThrough: LAST_CAMPAIGN_LEVEL, revision: 1200, attempt: null };
  for (const unsupportedRevision of [
    6, 7, CAMPAIGN_LATE_COLOR_REVISION, CAMPAIGN_EARLY_COLOR_REVISION, CAMPAIGN_MOVE_BUDGET_REVISION, CAMPAIGN_MOVE_BUDGET_REVISION + 1,
  ]) {
    expect(() => decodeCampaignSave({ ...parked, levelDefinitionVersion: unsupportedRevision })).toThrow();
  }
  for (const levelDefinitionVersion of [CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_STAR_QUOTA_REVISION]) {
    const completed = { ...parked, levelDefinitionVersion };
    expect(decodeCampaignSave(completed)).toMatchObject({ ...completed, version: CAMPAIGN_SAVE_VERSION,
      wardrobe: { purchases: [], equipped: {}, seenThrough: 200 }, achievements: { earned: expect.arrayContaining(['level-200']) } });
  }
});

test('a real revision 8 finale win reloads and advances to durable Campaign Complete', async () => {
  const storage = new TestCampaignStorage();
  const revision = CAMPAIGN_BOOSTERS_REVISION;
  const route = beforeStarQuotaProof(LAST_CAMPAIGN_LEVEL).moves as Shift[];
  storage.save = historicalSave(LAST_CAMPAIGN_LEVEL, route.slice(0, -1), revision);
  let session = await CampaignSession.open(storage.connect());
  const before = session.snapshot.progress.coinBalance;
  await play(session, route.slice(-1));
  expect(session.snapshot.progress.coinBalance).toBeGreaterThan(before);
  session = await CampaignSession.open(storage.connect());
  expect(active(session).state.outcome.status).toBe('won');
  const progress = session.snapshot.progress;
  expect(await session.advance()).toMatchObject({ status: 'saved' });
  expect(storage.save).toMatchObject({ levelDefinitionVersion: revision, attempt: null });
  expect((await CampaignSession.open(storage.connect())).snapshot).toMatchObject({
    resume: { kind: 'complete' }, progress,
  });
});
