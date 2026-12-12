import { expect, test, vi } from 'vitest';
import { CampaignBoot, type CampaignShell } from '../src/application/CampaignBoot';
import { decodeCampaignSave, emptyCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { attemptCampaignShift, createCampaignAttempt, shiftBoard, type Shift } from '../src/domain';
import { campaignAttemptRevision } from '../src/domain/campaignDifficulty';
import { projectTiles } from '../src/presentation/playProjection';
import replays from './domain/campaign-winning-replays.json';
import preExpansion from './domain/campaign-pre-expansion-level-50.json';
import preExtension from './domain/campaign-pre-extension-level-100.json';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });

test('locked booster callbacks leave the board usable without notices or writes', async () => {
  const f = fixture();
  await f.boot.run();
  const view = f.board();
  const controls = view.controls();
  const state = view.playback.state;
  f.store.commit.mockClear();
  for (const kind of ['bomb', 'crossburst', 'color-sweep'] as const) view.selectBooster(kind);
  expect(view.controls()).toEqual(controls);
  expect(view.playback.state).toBe(state);
  expect(f.store.commit).not.toHaveBeenCalled();
  await swipe(view, replays[0].moves[0] as Shift);
  await vi.waitFor(() => expect(f.store.commit).toHaveBeenCalledOnce());
});

test.each([
  ['bomb', 3, 100], ['crossburst', 6, 150], ['color-sweep', 8, 200],
] as const)('%s buys once at its first unlocked level', async (kind, level, price) => {
  const state = createCampaignAttempt(level);
  const f = fixture(decodeCampaignSave({ ...emptyCampaignSave(), clearedThrough: level - 1, revision: 100,
    levelDefinitionVersion: campaignAttemptRevision(state), bonusCoins: 1000,
    attempt: { id: 100, state, shifts: [] } }));
  await f.boot.run();
  if (f.shell.campaignMenu.mock.lastCall) f.shell.campaignMenu.mock.lastCall[1]();
  const view = f.board();
  const balance = view.controls().coinBalance;
  view.selectBooster(kind);
  view.selectBooster(kind);
  await vi.waitFor(() => expect(f.board().arrivingPlacement?.kind).toBe(kind));
  expect(f.board().controls().coinBalance).toBe(balance - price);
  expect(f.board().playback.state.movesRemaining).toBe(state.movesRemaining);
  expect(f.store.commit).toHaveBeenCalledOnce();
});

const legacySaveDefaults = { version: 2, levelDefinitionVersion: 1, attemptCosmeticWrites: 0,
  wardrobe: { bowTieOwned: false, bowTieEquipped: false } };
const wornBowSave = { purchases: [{ id: 'red-bow-tie', paid: 100 }], equipped: { neck: 'red-bow-tie' } };
const wornBowSnapshot = { owned: ['red-bow-tie'], equipped: { neck: 'red-bow-tie' }, unseen: [],
  bowTieOwned: true, bowTieEquipped: true };

function fixture(initial = emptyCampaignSave()) {
  let saved = initial;
  const receipts = new Map<number, string>();
  const store = {
    read: vi.fn(async () => structuredClone(saved)),
    commit: vi.fn<CampaignStore['commit']>(async (expected, operationId, next) => {
      if (expected !== saved.revision) {
        const status = receipts.get(next.revision) !== operationId ? 'stale'
          : saved.revision === next.revision ? 'committed' : 'superseded';
        return { status, save: structuredClone(saved) };
      }
      receipts.set(next.revision, operationId);
      saved = decodeCampaignSave(structuredClone(next));
      return { status: 'committed', save: structuredClone(saved) };
    }),
  };
  const makeShell = () => ({
    loading: vi.fn<CampaignShell['loading']>(),
    error: vi.fn<CampaignShell['error']>(),
    campaignBoard: vi.fn<CampaignShell['campaignBoard']>(),
    campaignPause: vi.fn<CampaignShell['campaignPause']>(),
    campaignMenu: vi.fn<CampaignShell['campaignMenu']>(),
    campaignWardrobe: vi.fn<CampaignShell['campaignWardrobe']>(),
    campaignEnd: vi.fn<CampaignShell['campaignEnd']>(),
  });
  const shell = makeShell();
  return { store, makeShell, shell, boot: new CampaignBoot(store, shell), board: () => shell.campaignBoard.mock.lastCall![0] };
}

function swipe(view: ReturnType<ReturnType<typeof fixture>['board']>, shift: Shift): void {
  const x = shift.axis === 'column' ? shift.index + .5 : 2.5;
  const y = shift.axis === 'row' ? shift.index + .5 : 2.5;
  expect(view.playback.begin(1, x, y)).toBe(true);
  view.playback.move(1, x + (shift.axis === 'row' ? shift.offset : 0), y + (shift.axis === 'column' ? shift.offset : 0));
  view.playback.end(1);
}

test('keeps new offers through menu and pause, then restores the exact active attempt from either Wardrobe entry', async () => {
  const state = createCampaignAttempt(8);
  const f = fixture(decodeCampaignSave({ ...emptyCampaignSave(), clearedThrough: 7, revision: 100,
    levelDefinitionVersion: campaignAttemptRevision(state), attempt: { id: 100, state, shifts: [] } }));
  await f.boot.run();
  const [progress, resume] = f.shell.campaignMenu.mock.lastCall!;
  expect(progress.wardrobe.unseen).toContain('paper-party-crown');
  resume();
  const board = f.board();
  board.pause();
  const [, , , pauseEntry] = f.shell.campaignPause.mock.lastCall!;
  expect(pauseEntry?.hasNew).toBe(true);
  expect(f.store.commit).not.toHaveBeenCalled();
  pauseEntry!.open();
  const [session, back, pending] = f.shell.campaignWardrobe.mock.lastCall!;
  const before = session.snapshot;
  pending!(true);
  back();
  expect(f.shell.campaignPause).toHaveBeenCalledTimes(1);
  expect(board.playback.begin(1, .5, .5)).toBe(false);
  expect(await session.acknowledgeWardrobeUnlocks()).toMatchObject({ status: 'saved' });
  pending!(false);
  back();
  expect(f.shell.campaignPause.mock.lastCall![3]?.hasNew).toBe(false);
  expect(f.shell.campaignBoard).toHaveBeenCalledTimes(1);
  f.shell.campaignPause.mock.lastCall![0]();
  expect(f.board().controls()).toMatchObject({ wardrobeNew: false, coinBalance: before.progress.coinBalance });
  expect(f.board().playback.state).toEqual(state);
  f.board().wardrobe();
  f.shell.campaignWardrobe.mock.lastCall![1]();
  expect(f.board().playback.state).toEqual(state);
  expect(session.snapshot.resume).toEqual(before.resume);
  expect(f.store.commit).toHaveBeenCalledTimes(1);
});

test('only the newly committed attempt receives the objective cue after recovery, retry and advance', async () => {
  const f = fixture();
  const commit = f.store.commit.getMockImplementation()!;
  f.store.commit.mockImplementationOnce(async (...args) => { await commit(...args); throw Error('Receipt lost'); });
  await f.boot.run();
  expect(f.shell.campaignBoard).not.toHaveBeenCalled();
  f.shell.error.mock.lastCall![1]();
  await vi.waitFor(() => expect(f.board().revealObjectives).toBe(true));
  f.board().pause();
  f.shell.campaignPause.mock.lastCall![0]();
  expect(f.board().revealObjectives).toBeFalsy();
  f.board().pause();
  f.shell.campaignPause.mock.lastCall![1]();
  await vi.waitFor(() => expect(f.board().revealObjectives).toBe(true));
  await settle(f.board(), row(2, 1));
  f.board().advance();
  await vi.waitFor(() => expect(f.board().playback.state.level).toBe(2));
  expect(f.board().revealObjectives).toBe(true);
  const reopened = f.makeShell();
  await new CampaignBoot(f.store, reopened).run();
  expect(reopened.campaignBoard.mock.lastCall![0].revealObjectives).toBeFalsy();
});

test.each(['coins', 'stock'] as const)('presents the hook only on the confirmed %s placement, including after a lost save acknowledgement', async payment => {
  const state = createCampaignAttempt(8);
  const stock = { bomb: 1, crossburst: 0, 'color-sweep': 0 };
  const f = fixture(decodeCampaignSave({ ...emptyCampaignSave(), clearedThrough: 7, revision: 100,
    levelDefinitionVersion: campaignAttemptRevision(state), bonusCoins: 500,
    ...(payment === 'stock' ? { pouch: { stock, bought: stock } } : {}),
    attempt: { id: 100, state, shifts: [] } }));
  await f.boot.run();
  f.shell.campaignMenu.mock.lastCall![1]();
  const view = f.board();
  expect(view.arrivingPlacement).toBeUndefined();
  const before = view.controls().coinBalance;
  const commit = f.store.commit.getMockImplementation()!;
  f.store.commit.mockImplementationOnce(async (...args) => { await commit(...args); throw Error('Receipt lost'); });
  view.selectBooster('bomb');
  view.selectBooster('bomb');
  view.wardrobe();
  expect(f.shell.campaignWardrobe).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(view.controls().error).toBeDefined());
  expect(f.board()).toBe(view);
  view.retrySave();
  await vi.waitFor(() => expect(f.board().arrivingPlacement?.kind).toBe('bomb'));
  f.board().selectBooster('bomb');
  view.selectBooster('bomb');
  expect(f.store.commit).toHaveBeenCalledTimes(2);
  expect(f.board().controls().coinBalance).toBe(before - (payment === 'coins' ? 100 : 0));
  expect(f.board().playback.state.movesRemaining).toBe(state.movesRemaining);
  expect(f.board().revealObjectives).toBeFalsy();
  f.board().pause();
  f.shell.campaignPause.mock.lastCall![0]();
  expect(f.board().arrivingPlacement).toBeUndefined();
  const reopened = f.makeShell();
  await new CampaignBoot(f.store, reopened).run();
  reopened.campaignMenu.mock.lastCall![1]();
  expect(reopened.campaignBoard.mock.lastCall![0].arrivingPlacement).toBeUndefined();
  expect(f.shell.campaignBoard.mock.calls.filter(([board]) => board.arrivingPlacement)).toHaveLength(1);
});

async function settle(view: ReturnType<ReturnType<typeof fixture>['board']>, move: Shift): Promise<void> {
  swipe(view, move);
  await vi.waitFor(() => expect(view.playback.replaying).toBe(true));
  view.playback.update(20_000);
}

test('holds the released Level 1 swipe through a delayed save and hands it off to the shifted clear', async () => {
  const f = fixture();
  await f.boot.run();
  const { playback, controls } = f.board();
  const commit = f.store.commit.getMockImplementation()!;
  let releaseSave!: () => void;
  f.store.commit.mockImplementationOnce(async (...args) => {
    await new Promise<void>(resolve => { releaseSave = resolve; });
    return commit(...args);
  });
  const opening = playback.state.board;
  expect(playback.begin(1, .2, 2.2)).toBe(true);
  playback.move(1, 1.15, 2.2);
  const release = playback.frame.preview!;
  expect(release.offset).toBeCloseTo(.95);
  playback.end(1);
  expect(controls().busy).toBe(true);
  expect(playback.frame.preview?.offset ?? 0).toBeCloseTo(release.offset);
  expect(playback.frame.transition).toBeUndefined();
  expect(playback.begin(2, .5, .5)).toBe(false);
  expect((await f.store.read()).revision).toBe(1);
  releaseSave();
  await vi.waitFor(() => expect(playback.replaying).toBe(true));
  expect(playback.frame.preview?.offset).toBeCloseTo(release.offset);
  playback.update(129);
  expect(playback.frame.preview?.offset).toBeCloseTo(1, 2);
  playback.update(1);
  expect(playback.frame.transition?.event.type).toBe('clear');
  expect(playback.frame.board.cells.slice(12, 18)).toEqual([opening.cells[17], ...opening.cells.slice(12, 17)]);
});

test.each([
  { title: 'column overshoot', level: 2, shift: column(2, 1), from: 1.12, x: 2.2, y: 1.2 },
  { title: 'multi-cell undershoot', level: 47, shift: row(1, -2), from: -1.84, x: 3.2, y: 1.2 },
  { title: 'equivalent negative wrap', level: 1, shift: row(2, -5), from: -5.12, x: 5.7, y: 2.2 },
] as const)('settles a $title to its projected canonical shifted positions', async ({ level, shift, from, x, y }) => {
  const state = createCampaignAttempt(level);
  const revised = level === 47;
  const f = fixture(decodeCampaignSave({
    ...legacySaveDefaults, clearedThrough: level - 1, revision: 1, levelDefinitionVersion: campaignAttemptRevision(state),
    attempt: { id: 1, state, ...(revised ? { shifts: [] } : {}) },
  }));
  await f.boot.run();
  if (revised) f.shell.campaignMenu.mock.lastCall![1]();
  const { playback } = f.board();
  expect(playback.begin(1, x, y)).toBe(true);
  playback.move(1, x + (shift.axis === 'row' ? from : 0), y + (shift.axis === 'column' ? from : 0));
  const released = projectTiles(playback.frame);
  playback.end(1);
  expect(projectTiles(playback.frame)).toEqual(released);
  await vi.waitFor(() => expect(playback.replaying).toBe(true));
  expect(projectTiles(playback.frame)).toEqual(released);
  playback.update(65);
  expect(playback.frame.preview?.offset).toBeCloseTo((from + shift.offset) / 2);
  playback.update(64.99);
  const last = projectTiles(playback.frame);
  playback.update(.02);
  expect(playback.frame.transition?.event.type).toBe('clear');
  expect(playback.frame.board).toEqual(shiftBoard(state.board, shift));
  for (const tile of projectTiles(playback.frame)) {
    const adjacent = last.find(previous => previous.id === tile.id &&
      Math.abs(previous.x - tile.x) < .001 && Math.abs(previous.y - tile.y) < .001);
    expect(adjacent, 'The same rendered identity crosses into clear at its shifted position').toBeDefined();
  }
});

test.each([-1, 1])('rolls a near-full-turn no-op back through the nearby equivalent wrap (%i)', async direction => {
  const f = fixture();
  await f.boot.run();
  const { playback, controls } = f.board();
  const initial = playback.state;
  const x = direction > 0 ? .1 : 5.95;
  expect(playback.begin(1, x, 2.2)).toBe(true);
  playback.move(1, x + direction * 5.85, 2.2);
  playback.end(1);
  expect(playback.frame.preview?.offset).toBeCloseTo(direction * 5.85);
  await vi.waitFor(() => expect(controls().notice).toBe('No match. No move spent.'));
  expect(playback.frame.preview?.offset).toBeCloseTo(direction * 5.85);
  playback.update(100);
  expect(playback.frame.preview?.offset).toBeCloseTo(direction * 5.925);
  playback.update(100);
  expect(playback.frame.preview).toBeUndefined();
  expect(playback.state).toBe(initial);
  expect(f.store.commit).toHaveBeenCalledOnce();
});

test('resize and background cancel an active pointer and preserve a released swipe awaiting its commit', async () => {
  const f = fixture();
  await f.boot.run();
  const { playback } = f.board();
  // PixiBoard.cancelInput delegates to the same cancel method used here on resize.
  for (const cancel of [() => playback.cancel(), () => f.boot.background(true)]) {
    expect(playback.begin(1, .2, 2.2)).toBe(true);
    playback.move(1, 1.15, 2.2);
    cancel();
    expect(playback.frame.preview).toBeUndefined();
    playback.end(1);
    expect(f.store.commit).toHaveBeenCalledOnce();
    f.boot.background(false);
  }
  const commit = f.store.commit.getMockImplementation()!;
  let releaseSave!: () => void;
  f.store.commit.mockImplementationOnce(async (...args) => {
    await new Promise<void>(resolve => { releaseSave = resolve; });
    return commit(...args);
  });
  expect(playback.begin(1, .2, 2.2)).toBe(true);
  playback.move(1, 1.15, 2.2);
  playback.end(1);
  playback.cancel();
  f.boot.background(true);
  expect(playback.frame.preview?.offset).toBeCloseTo(.95);
  expect(playback.begin(2, .5, .5)).toBe(false);
  const reopened = f.makeShell();
  await new CampaignBoot(f.store, reopened).run();
  expect(reopened.campaignBoard.mock.lastCall![0].playback.frame.preview).toBeUndefined();
  expect(reopened.campaignBoard.mock.lastCall![0].playback.state.movesRemaining).toBe(4);
  releaseSave();
  await vi.waitFor(() => expect(playback.replaying).toBe(true));
  expect(playback.frame.preview?.offset).toBeCloseTo(.95);
  f.boot.background(false);
  expect(playback.begin(2, .5, .5)).toBe(false);
  playback.update(5000);
  expect(playback.frame.preview).toBeUndefined();
  expect(playback.state.outcome.status).toBe('won');
  await new CampaignBoot(f.store, reopened).run();
  expect(reopened.campaignBoard.mock.lastCall![0].playback.frame.preview).toBeUndefined();
  expect(reopened.campaignBoard.mock.lastCall![0].playback.state.outcome.status).toBe('won');
});

test('a stale commit replaces the released position with the other tab’s saved board', async () => {
  const f = fixture();
  await f.boot.run();
  const { playback } = f.board();
  const commit = f.store.commit.getMockImplementation()!;
  let releaseSave!: () => void;
  f.store.commit.mockImplementationOnce(async (...args) => {
    await new Promise<void>(resolve => { releaseSave = resolve; });
    return commit(...args);
  });
  expect(playback.begin(1, .2, 2.2)).toBe(true);
  playback.move(1, 1.15, 2.2);
  playback.end(1);
  const other = await CampaignSession.open(f.store);
  expect((await other.shift(column(3, -1))).status).toBe('saved');
  releaseSave();
  await vi.waitFor(() => expect(f.board().playback).not.toBe(playback));
  expect(playback.frame.preview).toBeUndefined();
  expect(playback.begin(2, .5, .5)).toBe(false);
  expect(f.board().playback.frame.preview).toBeUndefined();
  expect(f.board().playback.state).toEqual((await f.store.read()).attempt!.state);
  expect(f.board().controls().notice).toBe('Campaign updated from another tab.');
});

test('Retry save reconciles a superseded receipt on the newer board and clears the old preview', async () => {
  const f = fixture();
  await f.boot.run();
  const view = f.board();
  const commit = f.store.commit.getMockImplementation()!;
  f.store.commit.mockImplementationOnce(async (...args) => {
    await commit(...args);
    throw new Error('Acknowledgement lost');
  });
  expect(view.playback.begin(1, .2, 2.2)).toBe(true);
  view.playback.move(1, 1.15, 2.2);
  view.playback.end(1);
  await vi.waitFor(() => expect(view.controls().error).toBeDefined());
  expect(view.playback.frame.preview).toBeUndefined();
  const other = await CampaignSession.open(f.store);
  expect((await other.advance()).status).toBe('saved');
  view.retrySave();
  await vi.waitFor(() => expect(f.board().playback.state.level).toBe(2));
  expect(f.board().playback.frame.preview).toBeUndefined();
  expect(f.board().playback.replaying).toBe(false);
  expect(f.board().controls().notice).toBe('Campaign updated from another tab.');
  expect(f.store.commit.mock.calls[3]).toEqual(f.store.commit.mock.calls[1]);
});

test('launches directly on the authored board and gates Wardrobe, pause and retry', async () => {
  const f = fixture();
  await f.boot.run();
  const view = f.board();
  expect(view.playback.state).toEqual(createCampaignAttempt(1));
  view.wardrobe();
  view.advance();
  view.retryAttempt();
  expect(f.store.commit).toHaveBeenCalledOnce();
  view.pause();
  expect(f.shell.campaignPause).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), undefined, undefined);
  expect(view.playback.begin(1, .5, .5)).toBe(false);
  f.shell.campaignPause.mock.lastCall![0]();
  expect(f.board().playback).toBe(view.playback);
  expect(f.shell.campaignMenu).not.toHaveBeenCalled();
  expect(f.shell.campaignWardrobe).not.toHaveBeenCalled();

  const saved = await f.store.read();
  f.board().pause();
  f.shell.campaignPause.mock.lastCall![1]();
  await vi.waitFor(() => expect(f.board().playback).not.toBe(view.playback));
  const retried = await f.store.read();
  expect(retried.attempt?.id).not.toBe(saved.attempt?.id);
  expect(retried.attempt?.state).toEqual(saved.attempt?.state);
});

test('holds the confirmed board through an ambiguous acknowledgement and retries the same write once', async () => {
  const f = fixture();
  await f.boot.run();
  const view = f.board();
  const commit = f.store.commit.getMockImplementation()!;
  let loseAcknowledgement!: () => void;
  f.store.commit.mockImplementationOnce(async (...args) => {
    await commit(...args);
    await new Promise<void>(resolve => { loseAcknowledgement = resolve; });
    throw new Error('Acknowledgement lost');
  });

  swipe(view, row(2, 1));
  expect(view.controls().busy).toBe(true);
  expect(view.playback.frame.board).toEqual(createCampaignAttempt(1).board);
  expect(view.playback.begin(2, .5, .5)).toBe(false);
  view.pause();
  view.advance();
  expect(f.shell.campaignPause).not.toHaveBeenCalled();
  expect(f.store.commit).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(loseAcknowledgement).toBeDefined());
  loseAcknowledgement();
  await vi.waitFor(() => expect(view.controls().error).toBe('Campaign storage is unavailable.'));
  expect(view.playback.state.movesRemaining).toBe(4);
  expect(view.playback.replaying).toBe(false);
  expect(view.playback.frame.preview).toBeUndefined();
  view.retrySave();
  view.retrySave();
  await vi.waitFor(() => expect(view.playback.replaying).toBe(true));
  expect(view.playback.frame.preview?.offset).toBe(0);
  expect(f.store.commit).toHaveBeenCalledTimes(3);
  expect(f.store.commit.mock.calls[2]).toEqual(f.store.commit.mock.calls[1]);
  expect(view.playback.state.outcome.status).toBe('playing');
  view.playback.update(5000);
  expect(view.playback.state.outcome.status).toBe('won');
  expect(view.playback.state.movesRemaining).toBe(3);
  expect((await f.store.read()).revision).toBe(2);

  view.advance();
  await vi.waitFor(() => expect(f.board().playback.state.level).toBe(2));
  await settle(f.board(), column(2, 1));
  const before = await f.store.read();
  const reopened = f.makeShell();
  await new CampaignBoot(f.store, reopened).run();
  expect(reopened.campaignBoard.mock.lastCall![0].playback.state).toEqual(before.attempt?.state);
  expect(await f.store.read()).toEqual(before);
  expect(reopened.campaignMenu).not.toHaveBeenCalled();
});

test('spends zero on a rejected swipe and exposes Retry only after the terminal move settles', async () => {
  const f = fixture();
  await f.boot.run();
  const view = f.board();
  await settle(view, row(0, -1));
  expect(view.controls().notice).toBe('No match. No move spent.');
  expect(f.store.commit).toHaveBeenCalledOnce();

  for (const move of [column(3, -1), row(1, -1), row(0, -1)]) await settle(view, move);
  swipe(view, column(0, -1));
  await vi.waitFor(() => expect(view.playback.replaying).toBe(true));
  expect(view.playback.state.movesRemaining).toBe(1);
  expect(view.playback.state.outcome.status).toBe('playing');
  view.playback.update(20_000);
  expect(view.playback.state.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  view.retryAttempt();
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(createCampaignAttempt(1)));
  expect((await f.store.read()).clearedThrough).toBe(0);
});

test('opens the awarded Wardrobe from the settled L5 clear and preserves menu, cosmetic state and Level 6', async () => {
  const f = fixture();
  const seed = await CampaignSession.open(f.store);
  await seed.start();
  for (const { moves } of replays.slice(0, 4)) {
    for (const move of moves as Shift[]) expect((await seed.shift(move)).status).toBe('saved');
    expect((await seed.advance()).status).toBe('saved');
  }
  const levelFive = replays[4].moves as Shift[];
  for (const move of levelFive.slice(0, -1)) {
    expect((await seed.shift(move)).status).toBe('saved');
  }

  await f.boot.run();
  const view = f.board();
  expect(view.controls().unlocked).toBe(false);
  swipe(view, levelFive.at(-1)!);
  await vi.waitFor(() => expect(view.playback.replaying).toBe(true));
  expect(view.controls().coinBalance).toBe(172);
  expect(view.controls().unlocked).toBe(false);
  expect(view.controls().clearReward).toBeUndefined();
  view.wardrobe();
  expect(f.shell.campaignWardrobe).not.toHaveBeenCalled();
  view.playback.update(20_000);
  expect(view.controls()).toMatchObject({ unlocked: true, coinBalance: 172, clearReward: { coins: 41, fresh: true } });

  view.wardrobe();
  const [wardrobeSession, back] = f.shell.campaignWardrobe.mock.lastCall!;
  const wonAttempt = (await f.store.read()).attempt;
  expect((await wardrobeSession.buyBowTie()).status).toBe('saved');
  expect(wardrobeSession.snapshot.progress.wardrobe.equipped.neck).toBe('red-bow-tie');
  back();
  expect(f.board().playback.state).toEqual(wonAttempt?.state);
  expect(f.board().controls().clearReward).toEqual({ coins: 41, fresh: false });
  expect((await f.store.read()).attempt).toEqual(wonAttempt);

  const reloaded = fixture(await f.store.read());
  await reloaded.boot.run();
  const [progress, resume] = reloaded.shell.campaignMenu.mock.lastCall!;
  expect(progress).toMatchObject({ nextLevel: 6, coinBalance: 72, wardrobe: { bowTieOwned: true, bowTieEquipped: true } });
  resume();
  expect(reloaded.board().playback.state).toEqual(wonAttempt?.state);
  expect(reloaded.board().controls().clearReward).toEqual({ coins: 41, fresh: false });
  expect(reloaded.store.commit).not.toHaveBeenCalled();
  reloaded.board().advance();
  await vi.waitFor(() => expect(reloaded.board().playback.state).toEqual(createCampaignAttempt(6)));

  f.board().advance();
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(createCampaignAttempt(6)));
  expect(f.board().controls()).toMatchObject({ unlocked: true, coinBalance: 72 });
  expect(await f.store.read()).toEqual(await reloaded.store.read());
});

test('opens a parked V2 continuation, retries a failed Level 6 board, and advances after the first reward', async () => {
  const wardrobe = { bowTieOwned: true, bowTieEquipped: true };
  const legacy = decodeCampaignSave({ ...legacySaveDefaults, clearedThrough: 5, revision: 32, wardrobe, attempt: null });
  const f = fixture(legacy);
  await f.boot.run();
  const [progress, resume] = f.shell.campaignMenu.mock.lastCall!;
  expect(progress).toMatchObject({ clearedThrough: 5, coinBalance: 0, nextLevel: 6, wardrobe });
  expect(f.store.commit).not.toHaveBeenCalled();
  resume();
  const opening = createCampaignAttempt(6);
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(opening));
  const openingId = (await f.store.read()).attempt!.id;

  const view = f.board();
  for (const shift of [
    row(2, 1), row(0, 1), column(2, 1), row(0, 1), column(3, -1), row(2, -1),
    row(1, 1), row(1, -1), column(3, 1), column(1, 1), column(1, 1), row(3, -1),
  ]) await settle(view, shift);
  expect(view.playback.state.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  expect(view.controls()).toMatchObject({ coinBalance: 0, clearReward: undefined });
  view.retryAttempt();
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(opening));
  expect((await f.store.read()).attempt!.id).toBeGreaterThan(openingId);
  const moves = replays[5].moves as readonly Shift[];
  await settle(f.board(), moves[0]);
  expect(f.board().playback.state).toEqual(attemptCampaignShift(opening, moves[0]).state);
  for (const shift of moves.slice(1)) await settle(f.board(), shift);
  expect(f.board().controls()).toMatchObject({ coinBalance: 57, unlocked: true });
  f.board().advance();
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(createCampaignAttempt(7)));
  expect(await f.store.read()).toMatchObject({ clearedThrough: 6, wardrobe: wornBowSave });
});

test('a later returner sees the first surviving booster cue once across a retry', async () => {
  const state = createCampaignAttempt(38);
  const f = fixture(decodeCampaignSave({
    ...legacySaveDefaults, clearedThrough: 37, revision: 500, levelDefinitionVersion: campaignAttemptRevision(state),
    attempt: { id: 500, state, shifts: [] },
  }));
  await f.boot.run();
  f.shell.campaignMenu.mock.lastCall![1]();
  const moves = replays[37].moves.slice(0, 3) as Shift[];
  for (const shift of moves.slice(0, -1)) {
    await settle(f.board(), shift);
    expect(f.board().controls().notice).toBeUndefined();
  }
  await settle(f.board(), moves.at(-1)!);
  expect(f.board().controls().notice).toBe('Match the Bomb to blast nearby baubles.');
  f.board().pause();
  f.shell.campaignPause.mock.lastCall![1]();
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(state));
  for (const shift of moves) await settle(f.board(), shift);
  expect(f.board().controls().notice).toBeUndefined();
});

test('returns from Level 49 to the menu, reloads the exact attempt, and advances through Level 50 to Level 51', async () => {
  const wardrobe = { bowTieOwned: true, bowTieEquipped: true };
  const state = createCampaignAttempt(49);
  const f = fixture(decodeCampaignSave({
    ...legacySaveDefaults, clearedThrough: 48, revision: 500, wardrobe, levelDefinitionVersion: campaignAttemptRevision(state),
    attempt: { id: 500, state, shifts: [] },
  }));
  await f.boot.run();
  f.shell.campaignMenu.mock.lastCall![1]();
  const moves49 = replays[48].moves as readonly Shift[];
  await settle(f.board(), moves49[0]);
  const midLevel = await f.store.read();
  f.board().pause();
  f.shell.campaignPause.mock.lastCall![2]!();
  expect(f.shell.campaignMenu).toHaveBeenCalledTimes(2);
  f.shell.campaignMenu.mock.lastCall![1]();
  expect(f.board().playback.state).toEqual(midLevel.attempt?.state);
  expect(await f.store.read()).toEqual(midLevel);

  const reopened = f.makeShell();
  const board = () => reopened.campaignBoard.mock.lastCall![0];
  await new CampaignBoot(f.store, reopened).run();
  reopened.campaignMenu.mock.lastCall![1]();
  expect(board().playback.state).toEqual(midLevel.attempt?.state);
  const expected = attemptCampaignShift(midLevel.attempt!.state, moves49[1]);
  await settle(board(), moves49[1]);
  expect(board().playback.state).toEqual(expected.state);
  for (const shift of moves49.slice(2)) await settle(board(), shift);
  expect(board().controls().coinBalance).toBe(909);
  board().advance();
  await vi.waitFor(() => expect(board().playback.state).toEqual(createCampaignAttempt(50)));
  for (const shift of replays[49].moves as readonly Shift[]) await settle(board(), shift);
  expect(board().controls().coinBalance).toBe(976);
  board().wardrobe();
  const [wardrobeSession, back] = reopened.campaignWardrobe.mock.lastCall!;
  expect(wardrobeSession.snapshot.progress.wardrobe).toEqual(wornBowSnapshot);
  back();
  board().advance();
  await vi.waitFor(() => expect(board().playback.state).toEqual(createCampaignAttempt(51)));
  expect(board().controls().coinBalance).toBe(976);
}, 15_000);

test.each(['settled50', 'parked50'] as const)('Continue opens Level 51 from captured %s with Wardrobe intact', async key => {
  const f = fixture(decodeCampaignSave(preExpansion[key]));
  await f.boot.run();
  const [progress, resume, openWardrobe] = f.shell.campaignMenu.mock.lastCall!;
  expect(progress).toMatchObject({ clearedThrough: 50, nextLevel: 51, coinBalance: 900, wardrobe: preExpansion[key].wardrobe });
  expect(f.store.commit).not.toHaveBeenCalled();
  openWardrobe();
  f.shell.campaignWardrobe.mock.lastCall![1]();
  resume();
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(createCampaignAttempt(51)));
  expect(await f.store.read()).toMatchObject({ clearedThrough: 50, wardrobe: wornBowSave });
});

test('a current Level 100 win opens Level 101 after the first-clear reward and preserves Wardrobe', async () => {
  const state = createCampaignAttempt(99);
  const wardrobe = { bowTieOwned: true, bowTieEquipped: true };
  const f = fixture(decodeCampaignSave({
    ...legacySaveDefaults, clearedThrough: 98, revision: 1500, wardrobe, levelDefinitionVersion: campaignAttemptRevision(state),
    attempt: { id: 1500, state, shifts: [] },
  }));
  const { shell: reopened, board } = f;
  await f.boot.run();
  reopened.campaignMenu.mock.lastCall![1]();
  for (const shift of replays[98].moves as readonly Shift[]) await settle(board(), shift);
  expect(board().controls().coinBalance).toBe(1935);
  board().advance();
  await vi.waitFor(() => expect(board().playback.state).toEqual(createCampaignAttempt(100)));
  for (const shift of replays[99].moves as readonly Shift[]) await settle(board(), shift);
  expect(board().controls()).toMatchObject({ coinBalance: 2011, clearReward: { coins: 76, fresh: true } });
  const beforeResults = f.makeShell();
  await new CampaignBoot(f.store, beforeResults).run();
  beforeResults.campaignMenu.mock.lastCall![1]();
  expect(beforeResults.campaignBoard.mock.lastCall![0].controls().clearReward).toEqual({ coins: 76, fresh: false });
  board().advance();
  await vi.waitFor(() => expect(board().playback.state).toEqual(createCampaignAttempt(101)));
  expect(board().controls().coinBalance).toBe(2011);
  expect(await f.store.read()).toMatchObject({ clearedThrough: 100, wardrobe: wornBowSave });
}, 15_000);

test.each(['won100', 'completed100'] as const)('archived Level 100 %s continues to Level 101 with its save intact', async key => {
  const archived = decodeCampaignSave(preExtension[key]);
  const f = fixture(archived);
  await f.boot.run();
  const [progress, resume] = f.shell.campaignMenu.mock.lastCall!;
  expect(progress).toMatchObject({ clearedThrough: 100, coinBalance: 1900, nextLevel: 101, wardrobe: wornBowSnapshot });
  expect(f.store.commit).not.toHaveBeenCalled();
  resume();
  const opening = createCampaignAttempt(101);
  await vi.waitFor(() => expect(f.board().playback.state).toEqual(opening));
  await settle(f.board(), replays[100].moves[0] as Shift);
  const mid = await f.store.read();
  const reopened = f.makeShell();
  await new CampaignBoot(f.store, reopened).run();
  reopened.campaignMenu.mock.lastCall![1]();
  const board = () => reopened.campaignBoard.mock.lastCall![0];
  expect(board().playback.state).toEqual(mid.attempt!.state);
  expect(await f.store.read()).toEqual(mid);
  board().pause();
  reopened.campaignPause.mock.lastCall![1]();
  await vi.waitFor(() => expect(board().playback.state).toEqual(opening));
  expect(await f.store.read()).toMatchObject({ clearedThrough: 100, wardrobe: archived.wardrobe });
});

test('Levels 199 and 200 lead to durable results with Wardrobe', async () => {
  const state = createCampaignAttempt(199);
  const wardrobe = { bowTieOwned: true, bowTieEquipped: true };
  const f = fixture(decodeCampaignSave({
    ...legacySaveDefaults, clearedThrough: 198, revision: 1500, wardrobe, levelDefinitionVersion: campaignAttemptRevision(state),
    attempt: { id: 1500, state, shifts: [] },
  }));
  const { shell: reopened, board } = f;
  await f.boot.run();
  reopened.campaignMenu.mock.lastCall![1]();
  for (const shift of replays[198].moves as readonly Shift[]) await settle(board(), shift);
  board().advance();
  await vi.waitFor(() => expect(board().playback.state).toEqual(createCampaignAttempt(200)));
  for (const shift of replays[199].moves as readonly Shift[]) await settle(board(), shift);
  const coinBalance = board().controls().coinBalance;
  expect(coinBalance).toBeGreaterThanOrEqual(3900);
  board().advance();
  await vi.waitFor(() => expect(reopened.campaignEnd).toHaveBeenCalledOnce());

  const completed = await f.store.read();
  expect(completed).toMatchObject({ clearedThrough: 200, attempt: null, wardrobe: wornBowSave });
  reopened.campaignEnd.mock.lastCall![0]();
  expect(reopened.campaignMenu.mock.lastCall![0]).toMatchObject({ coinBalance, nextLevel: null });
  reopened.campaignMenu.mock.lastCall![1]();
  expect(reopened.campaignEnd).toHaveBeenCalledTimes(2);
  const relaunched = f.makeShell();
  await new CampaignBoot(f.store, relaunched).run();
  const [progress, results, openWardrobe] = relaunched.campaignMenu.mock.lastCall!;
  expect(progress).toMatchObject({ coinBalance, clearedThrough: 200, nextLevel: null, wardrobe });
  openWardrobe();
  relaunched.campaignWardrobe.mock.lastCall![1]();
  results();
  expect(relaunched.campaignEnd).toHaveBeenCalledOnce();
  expect(await f.store.read()).toEqual(completed);
}, 15_000);
