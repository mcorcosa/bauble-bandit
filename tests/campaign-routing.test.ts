import { expect, test, vi } from 'vitest';
import { CampaignBoot, type CampaignShell } from '../src/application/CampaignBoot';
import { emptyCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { createCampaignAttempt, type Shift } from '../src/domain';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });

function fixture() {
  let saved = emptyCampaignSave();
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
      saved = structuredClone(next);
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

async function settle(view: ReturnType<ReturnType<typeof fixture>['board']>, move: Shift): Promise<void> {
  swipe(view, move);
  await vi.waitFor(() => expect(view.playback.replaying).toBe(true));
  view.playback.update(20_000);
}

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
  expect(f.shell.campaignPause).toHaveBeenCalledWith(expect.any(Function), expect.any(Function));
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
  view.retrySave();
  view.retrySave();
  await vi.waitFor(() => expect(view.playback.replaying).toBe(true));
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
  for (const moves of [
    [row(2, 1)],
    [column(2, 1), row(1, -1)],
    [column(1, -1), column(2, -1), row(1, -1)],
    [column(3, -1), column(4, -1), column(4, 1), column(3, 1), row(0, 1), column(3, 1), row(3, -1), column(2, 1)],
  ]) {
    for (const move of moves) expect((await seed.shift(move)).status).toBe('saved');
    expect((await seed.advance()).status).toBe('saved');
  }
  for (const move of [row(4, -1), row(1, 1), column(1, -1), row(4, 1), column(1, -1), column(0, 1), column(0, 1), row(4, 1)]) {
    expect((await seed.shift(move)).status).toBe('saved');
  }

  await f.boot.run();
  const view = f.board();
  expect(view.controls().unlocked).toBe(false);
  swipe(view, column(4, 1));
  await vi.waitFor(() => expect(view.playback.replaying).toBe(true));
  expect(view.controls().unlocked).toBe(false);
  view.wardrobe();
  expect(f.shell.campaignWardrobe).not.toHaveBeenCalled();
  view.playback.update(20_000);
  expect(view.controls()).toMatchObject({ unlocked: true, coinBalance: 100 });

  view.wardrobe();
  const [wardrobeSession, back] = f.shell.campaignWardrobe.mock.lastCall!;
  const wonAttempt = (await f.store.read()).attempt;
  expect((await wardrobeSession.buyBowTie()).status).toBe('saved');
  expect((await wardrobeSession.setBowTieEquipped(true)).status).toBe('saved');
  back();
  expect(f.board().playback.state).toEqual(wonAttempt?.state);
  expect((await f.store.read()).attempt).toEqual(wonAttempt);

  const reopened = f.makeShell();
  await new CampaignBoot(f.store, reopened).run();
  const [progress, resume] = reopened.campaignMenu.mock.lastCall!;
  expect(progress).toMatchObject({ nextLevel: 6, coinBalance: 0, wardrobe: { bowTieOwned: true, bowTieEquipped: true } });
  resume();
  await vi.waitFor(() => expect(reopened.campaignEnd).toHaveBeenCalledOnce());
  const end = await f.store.read();
  expect(end.attempt).toBeNull();
  reopened.campaignEnd.mock.lastCall![0]();
  reopened.campaignMenu.mock.lastCall![1]();
  expect(reopened.campaignEnd).toHaveBeenCalledTimes(2);
  expect(await f.store.read()).toEqual(end);
});
