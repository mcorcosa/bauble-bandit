import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/application/campaignFeatures', () => ({ CAT_WARDROBE_ENABLED: true }));
import { createPracticeCampaign, pickerLevels, pickerSelection, piecesReviewRetry, selectedPracticeLevel } from '../scripts/dev-level-picker';
import { withRetryGift } from '../src/application/CampaignRetryGift';
import { attemptCampaignShift, createCampaignAttempt, DEFAULT_COLORS, findMatchGroups, LAST_CAMPAIGN_LEVEL, legalMoves, type Shift } from '../src/domain';
import { BOOSTER_KINDS, CAMPAIGN_BOOSTERS } from '../src/domain/boosters';
import {
  CAMPAIGN_BOOSTERS_REVISION, CAMPAIGN_LEVEL_80_SCORE_REVISION, CAMPAIGN_LEVEL_86_RELIEF_REVISION, CAMPAIGN_LEVEL_89_RELIEF_REVISION,
  CAMPAIGN_LEVEL_95_BUDGET_REVISION, CAMPAIGN_LEVEL_106_BUDGET_REVISION, CAMPAIGN_STAR_INCREASE_REVISION,
} from '../src/domain/campaignDifficulty';
import type { CampaignShell } from '../src/application/CampaignBoot';
import type { CampaignPlayback } from '../src/application/CampaignPlayback';
import { GameSound } from '../src/presentation/GameSound';
import replays from './domain/campaign-winning-replays.json';

const starLevels = [35, 36, 38, 39, 40, 45, 48, 49, 50, 54, 56, 58, 60, 61, 64, 65, 67, 68, 70,
  73, 74, 75, 78, 80, 81, 83, 84, 86, 88, 90, 91, 93, 94, 95, 97, 99, 100];

function practice(level: Parameters<typeof createPracticeCampaign>[0], review?: Parameters<typeof createPracticeCampaign>[5]) {
  const shell = {
    loading: vi.fn<CampaignShell['loading']>(), error: vi.fn<CampaignShell['error']>(),
    campaignBoard: vi.fn<CampaignShell['campaignBoard']>(), campaignPause: vi.fn<CampaignShell['campaignPause']>(),
    campaignMenu: vi.fn<CampaignShell['campaignMenu']>(), campaignWardrobe: vi.fn<CampaignShell['campaignWardrobe']>(),
    campaignEnd: vi.fn<CampaignShell['campaignEnd']>(),
    campaignAchievements: vi.fn<NonNullable<CampaignShell['campaignAchievements']>>(),
  };
  let current = true;
  const onBoard = vi.fn();
  const boot = createPracticeCampaign(level, shell, false, () => current, onBoard, review);
  return {
    boot, shell, onBoard,
    board: () => shell.campaignBoard.mock.lastCall![0],
    discard: () => { current = false; boot.background(true); },
  };
}

async function swipe(playback: CampaignPlayback, { axis, index, offset }: Shift): Promise<void> {
  const x = axis === 'column' ? index + .5 : 2.5;
  const y = axis === 'row' ? index + .5 : 2.5;
  expect(playback.begin(1, x, y)).toBe(true);
  playback.move(1, x + (axis === 'row' ? offset : 0), y + (axis === 'column' ? offset : 0));
  playback.end(1);
  await vi.waitFor(() => expect(playback.replaying).toBe(true));
  playback.update(60_000);
}

describe('dev level picker', () => {
  it.each([3, 6, 8] as const)('shows the Level %i unlock lesson on direct review entry only', async level => {
    const direct = practice(level, 'level'), regular = practice(level);
    await Promise.all([direct.boot.run(), regular.boot.run()]);
    expect(direct.board().revealObjectives).toBe(true);
    expect(direct.board().playback.state).toEqual(regular.board().playback.state);
    expect(regular.board().revealObjectives).toBeUndefined();
    direct.board().pause();
    direct.shell.campaignPause.mock.lastCall![0]();
    expect(direct.board().revealObjectives).toBeUndefined();
  });

  it('keeps restored lesson checkpoints and other direct levels settled', async () => {
    for (const [level, route] of [[3, 'bell'], [6, 'cross'], [8, 'ui-shop'], [2, 'level']] as const) {
      const restored = practice(level, route);
      await restored.boot.run();
      expect(restored.board().revealObjectives).toBeUndefined();
    }
  });

  it('enters real menu and pause screens once and resumes the same board', async () => {
    for (const name of ['ui-menu', 'ui-pause'] as const) {
      const { boot, shell, board } = practice(8, name);
      await boot.run();
      const opening = board().playback.state;
      await vi.waitFor(() => expect(name === 'ui-menu' ? shell.campaignMenu : shell.campaignPause).toHaveBeenCalledOnce());
      if (name === 'ui-menu') shell.campaignMenu.mock.lastCall![1]();
      else shell.campaignPause.mock.lastCall![0]();
      await vi.waitFor(() => expect(shell.campaignBoard.mock.calls.length).toBeGreaterThan(1));
      expect(board().playback.state).toEqual(opening);
    }
  });

  it('can claim the current tier just once while keeping the previous claim and incomplete tiers', async () => {
    const { boot, shell } = practice(25, 'ui-achievements');
    await boot.run();
    const book = () => {
      const view = shell.campaignAchievements.mock.lastCall![0];
      if (view.kind !== 'book') throw new Error('Expected the achievement book');
      return view;
    };
    const before = book(), claim = before.entries.find(e => e.id === 'level-25')!;
    expect(claim).toMatchObject({ earned: true, claimed: false });
    expect(before.entries.find(e => e.id === 'level-10')).toMatchObject({ earned: true, claimed: true });
    expect(before.entries.find(e => e.id === 'level-50')).toMatchObject({ earned: false, progress: 25 });
    before.claim(claim.id);
    before.claim(claim.id);
    await vi.waitFor(() => expect(book().collectedId).toBe(claim.id));
    book().claim(claim.id);
    expect(book().balance).toBe(before.balance + claim.coins);
  });

  it('earns an ice achievement from a real swipe and dismisses its toast', async () => {
    const { boot, board, shell } = practice(21, 'ui-toast');
    await boot.run();
    await swipe(board().playback, { axis: 'row', index: 1, offset: -1 });
    const view = shell.campaignAchievements.mock.lastCall![0];
    if (view.kind !== 'button') throw new Error('Expected achievement button');
    expect(view.toast?.entry.id).toBe('ice-1');
    view.toast!.finished();
    expect(shell.campaignAchievements.mock.lastCall![0]).not.toBe(view);
  });

  it('registers the delayed read and one-shot storage Retry through CampaignBoot', async () => {
    vi.useFakeTimers();
    try {
      const { boot, shell } = practice(8, 'ui-loading');
      const pending = boot.run();
      expect(shell.loading).toHaveBeenCalledOnce();
      expect(shell.campaignBoard).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(6000);
      await pending;
      expect(shell.campaignBoard).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
    const { boot, shell } = practice(8, 'ui-storage');
    await boot.run();
    expect(shell.campaignBoard).not.toHaveBeenCalled();
    shell.error.mock.lastCall![1]();
    await vi.waitFor(() => expect(shell.campaignBoard).toHaveBeenCalledOnce());
    expect(shell.error).toHaveBeenCalledOnce();
  });

  it('recovers the committed winning swipe and credits its first-clear reward only once', async () => {
    const { boot, board } = practice(1, 'ui-save-retry');
    await boot.run();
    const view = board(), p = view.playback, before = view.controls().coinBalance;
    expect(p.begin(1, .5, .5)).toBe(true);
    p.move(1, 1.5, .5);
    p.end(1);
    await vi.waitFor(() => expect(view.controls().error).toBeTruthy());
    expect(view.controls().coinBalance).toBe(before);
    view.retrySave(); view.retrySave();
    await vi.waitFor(() => expect(p.replaying).toBe(true));
    p.update(60000);
    const paid = view.controls();
    expect(p.state.outcome.status).toBe('won');
    expect(paid.clearReward?.fresh).toBe(true);
    expect(paid.coinBalance).toBe(before + paid.clearReward!.coins);
    view.retrySave();
    expect(view.controls().coinBalance).toBe(paid.coinBalance);
  });

  it('wins the repeat without a second clear reward', async () => {
    const { boot, board } = practice(1, 'ui-repeat-win');
    await boot.run();
    const view = board(), before = view.controls().coinBalance;
    expect(before).toBeGreaterThan(0);
    await swipe(view.playback, { axis: 'row', index: 0, offset: 1 });
    expect(view.playback.state.outcome.status).toBe('won');
    expect(view.controls().clearReward).toBeUndefined();
    expect(view.controls().coinBalance).toBe(before);
  });

  it('settles both loss reasons and grants a real free booster on the third loss', async () => {
    const out = practice(3, 'ui-loss-moves'), none = practice(66, 'ui-loss'), gift = practice(66, 'ui-gift');
    await Promise.all([out.boot.run(), none.boot.run(), gift.boot.run()]);
    expect(none.board().playback.state.outcome).toEqual({ status: 'retry', reason: 'no-legal-shifts' });
    expect(out.board().playback.state.movesRemaining).toBe(1);
    await swipe(out.board().playback, { axis: 'row', index: 1, offset: 1 });
    expect(out.board().playback.state.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
    const view = gift.board(), wallet = view.controls().coinBalance;
    await swipe(view.playback, { axis: 'row', index: 1, offset: 1 });
    view.retryAttempt();
    await vi.waitFor(() => expect(gift.board().playback).not.toBe(view.playback));
    const after = gift.board();
    expect(after.playback.state).toEqual(withRetryGift(createCampaignAttempt(66), 10).state);
    expect(Object.values(after.playback.state.board.pieces).filter(p => p.booster)).toHaveLength(1);
    expect(after.controls().coinBalance).toBe(wallet);
  });

  it('finishes the published Level 200 proof and can return to Campaign Results', async () => {
    const finale = practice(200, 'ui-finale'), complete = practice(200, 'ui-complete');
    await Promise.all([finale.boot.run(), complete.boot.run()]);
    await swipe(finale.board().playback, { axis: 'row', index: 1, offset: 1 });
    expect(finale.board().playback.state.outcome.status).toBe('won');
    finale.board().advance();
    await vi.waitFor(() => expect(finale.shell.campaignEnd).toHaveBeenCalledOnce());
    complete.shell.campaignEnd.mock.lastCall![0]();
    complete.shell.campaignMenu.mock.lastCall![1]();
    await vi.waitFor(() => expect(complete.shell.campaignEnd).toHaveBeenCalledTimes(2));
  });

  it('shows priced, prepaid, insufficient and locked booster states', async () => {
    const shop = practice(8, 'ui-shop'), stock = practice(8, 'ui-stocked');
    const poor = practice(8, 'ui-shortfall'), low = practice(1, 'ui-locked');
    await Promise.all([shop.boot.run(), stock.boot.run(), poor.boot.run(), low.boot.run()]);
    const before = stock.board().controls();
    expect(before.stock.bomb).toBe(1);
    for (const review of [stock, shop, poor, low]) review.board().selectBooster('bomb');
    await vi.waitFor(() => expect(stock.board().controls().stock.bomb).toBe(0));
    expect(stock.board().controls().coinBalance).toBe(before.coinBalance);
    expect(shop.board().controls().coinBalance).toBe(1140 - 150);
    expect(poor.board().controls()).toMatchObject({ coinBalance: 140, notice: { shortfall: 10 } });
    expect(low.board().controls()).toMatchObject({ coinBalance: 0, unlocked: false });
  });
  it('accepts explicit review routes and rejects ambiguous or invalid combinations', () => {
    for (const [level, aliases] of [
      [1, ['ui','ui-repeat-win','ui-save-retry','ui-locked']],
      [8, ['ui-loading','ui-menu','ui-pause','ui-storage','ui-shop','ui-stocked','ui-shortfall']],
      [25, ['ui-achievements']], [21, ['ui-toast']], [66, ['ui-loss','ui-gift']],
      [3, ['ui-loss-moves']], [200, ['ui-complete','ui-finale']],
    ] as const) {
      for (const review of aliases) expect(pickerSelection('?review=' + review)).toEqual({ level, review });
    }
    expect(pickerSelection('?review=pieces')).toEqual({ level: 40, review: 'pieces' });
    expect(pickerSelection('?review=1&level=8')).toEqual({ level: 8, review: 'level' });
    expect(pickerSelection('?level=8')).toEqual({ level: 8 });
    for (const q of ['review=1','review=pieces&level=40','level=08&review=1','level=8&review=0','review=pieces&review=1','level=3&review=1&x=1',
      'review=unknown','review=constructor','review=toString','review=bell&review=bell','review=ice&level=21','review=star&extra=1',
      'review=ui&level=1','review=ui-missing','review=ui-shop&review=ui-shop']) {
      expect(pickerSelection('?' + q)).toBeUndefined();
    }
  });

  it.each([
    ['bell', 3, 'row', 3, 1, 1000, 1, ['bomb']],
    ['cross', 6, 'column', 2, 1, 2600, 1, ['crossburst']],
    ['swirl', 8, 'column', 3, 1, 700, 1, ['color-sweep']],
    ['chain', 9, 'column', 2, 1, 1600, 1, ['bomb', 'crossburst']],
    ['star', 35, 'column', 1, 1, 300, 1, []],
    ['ice', 21, 'row', 1, -1, 1000, 1, []],
    ['cascade', 10, 'column', 0, -1, 1575, 3, []],
    ['near-miss', 2, 'row', 1, 1, 300, 1, []],
    ['last-move', 1, 'row', 0, 1, 300, 1, []],
    ['win', 1, 'row', 0, 1, 300, 1, []],
    ['loss', 66, 'row', 1, 1, 300, 1, []],
  ] as const)('plays the %s effect from a stable, repeatable campaign position', async (name, level, axis, index, offset, delta, waves, blasts) => {
    expect(pickerSelection('?review=' + name)).toEqual({ level, review: name });
    const review = practice(level, name);
    await review.boot.run();
    const initialPlayback = review.board().playback;
    const opening = initialPlayback.state;
    expect(opening.outcome.status).toBe('playing');
    expect(findMatchGroups(opening.board)).toEqual([]);
    const shift = { axis, index, offset };
    const resolved = attemptCampaignShift(opening, shift);
    expect(resolved.accepted).toBe(true);
    const clears = resolved.events.filter(event => event.type === 'clear');
    expect(clears).toHaveLength(waves);
    expect(clears.flatMap(event => event.boosterBlasts?.map(blast => blast.kind) ?? [])).toEqual(blasts);
    expect(clears.reduce((sum, event) => sum + (event.starsCollected ?? 0), 0)).toBe(name === 'star' ? 1 : 0);
    expect(clears.flatMap(event => event.removed.filter(piece => piece.locked))).toHaveLength(name === 'ice' ? 1 : 0);
    expect(resolved.state.score - opening.score).toBe(delta);
    expect(resolved.state.outcome.status).toBe(name === 'win' ? 'won' : name === 'loss' ? 'retry' : 'playing');
    if (name === 'loss') expect(resolved.state.outcome).toMatchObject({ reason: 'no-legal-shifts' });
    if (name === 'star') expect(resolved.state.goals).toContainEqual({ kind: 'stars', target: 4, collected: 1 });
    if (name === 'near-miss') {
      expect(opening.goals).toEqual([{ color: 'blue', target: 7, collected: 3 }]);
      expect(resolved.state.goals).toEqual([{ color: 'blue', target: 7, collected: 6 }]);
      expect(resolved.state.movesRemaining).toBe(3);
      expect(clears[0].removed).toHaveLength(3);
    }
    if (name === 'last-move') {
      expect(opening.movesRemaining).toBe(2);
      expect(resolved.state.movesRemaining).toBe(1);
      expect(resolved.state.goals).toEqual([{ color: 'red', target: 5, collected: 3 }]);
    }
    review.board().pause();
    review.shell.campaignPause.mock.lastCall![1]();
    await vi.waitFor(() => expect(review.board().playback).not.toBe(initialPlayback));
    expect(review.board().playback.state).toEqual(opening);
    const playback = review.board().playback;
    await swipe(playback, shift);
    expect(playback.state).toEqual(resolved.state);
    const fresh = practice(level, name);
    await fresh.boot.run();
    expect(fresh.board().playback.state).toEqual(opening);
  });

  it('replays the loss checkpoint from the genuine gifted opening after three losses', async () => {
    const review = practice(66, 'loss');
    await review.boot.run();
    const opening = review.board().playback.state;
    for (let loss = 1; loss <= 3; loss++) {
      const playback = review.board().playback;
      expect(playback.state).toEqual(opening);
      await swipe(playback, { axis: 'row', index: 1, offset: 1 });
      review.board().retryAttempt();
      await vi.waitFor(() => expect(review.board().playback).not.toBe(playback));
    }
    // Revision 1 opens the session. Each loss and Retry commits one further revision.
    const granted = withRetryGift(createCampaignAttempt(66), 7);
    expect(granted.gift).toBeDefined();
    const prefix = attemptCampaignShift(granted.state, { axis: 'row', index: 2, offset: 1 });
    expect(prefix.accepted).toBe(true);
    expect(review.board().playback.state).toEqual(prefix.state);
  });

  it.each([1, 3, 8, 40] as const)('starts review %i on its authored board with isolated funds', async level => {
    const review = practice(level, 'level'), regular = practice(level);
    await Promise.all([review.boot.run(), regular.boot.run()]);
    expect(review.board().playback.state).toEqual(createCampaignAttempt(level));
    const funded = level === 8 || level === 40;
    const balance = review.board().controls().coinBalance;
    expect(balance).toBe(regular.board().controls().coinBalance + (funded ? 1000 : 0));
    expect(Object.values(review.board().controls().stock)).toEqual([0, 0, 0]);
    if (funded) {
      review.board().selectBooster('color-sweep');
      await vi.waitFor(() => expect(review.board().controls().coinBalance).toBe(balance - CAMPAIGN_BOOSTERS['color-sweep'].cost));
      expect(review.board().arrivingPlacement?.kind).toBe('color-sweep');
    }
  });

  it('plays and retries the stable 36-piece fixture in memory', async () => {
    const review = practice(40, 'pieces');
    await review.boot.run();
    const opening = review.board().playback.state;
    const pieces = Object.values(opening.board.pieces);
    expect(pieces).toHaveLength(36);
    expect(pieces.filter(p => p.locked)).toHaveLength(1);
    expect(pieces.find(p => p.locked)?.booster).toBeUndefined();
    const granted = withRetryGift(createCampaignAttempt(40), 12);
    expect(granted.gift).toBeDefined();
    const retry = piecesReviewRetry({ id: 12, state: granted.state, openingGift: granted.gift });
    const expected = withRetryGift(opening, 12);
    expect(retry).toMatchObject({ state: expected.state, openingGift: expected.gift });
    for (const color of DEFAULT_COLORS) for (const booster of [undefined, ...BOOSTER_KINDS]) {
      expect(pieces.filter(p => p.color === color && p.booster === booster)).toHaveLength(1);
    }
    expect(findMatchGroups(opening.board)).toEqual([]);
    const move = { axis: 'column', index: 4, offset: -1 } as const;
    expect(legalMoves(opening.board)).toContainEqual({ ...move, offset: 5 }); // -1 wraps to 5.
    await swipe(review.board().playback, move);
    expect(review.board().playback.state.score).toBeGreaterThan(0);
    review.board().pause();
    expect(review.shell.campaignPause).toHaveBeenCalledOnce();
    review.shell.campaignPause.mock.lastCall![1]();
    await vi.waitFor(() => expect(review.board().playback.state).toEqual(opening));
  });
  it('lists all 200 levels and marks the existing and new star levels', () => {
    expect(pickerLevels.map(({ level }) => level)).toEqual(Array.from({ length: LAST_CAMPAIGN_LEVEL }, (_, index) => index + 1));
    expect(pickerLevels.filter(({ level, hasStars }) => level <= 100 && hasStars).map(({ level }) => level)).toEqual(starLevels);
    expect(pickerLevels.filter(({ level, hasStars }) => level > 100 && hasStars)).toHaveLength(50);
  });

  it.each([['', 1], ['?level=1', 1], ['?level=35', 35], ['?level=100', 100], ['?level=101', 101],
    ['?level=199', 199], ['?level=200', 200]])('selects %s as level %s', (query, level) => {
    expect(selectedPracticeLevel(query)).toBe(level);
  });

  it.each(['?&&', '?level=', '?level', '?level=0', '?level=-1', '?level=201', '?level=035', '?level=35.0', '?level=3.5e1',
    '?level=+35', '?level=%FF', '?level=Infinity', '?level=35&level=35', '?level=35&level=100', '?Level=35',
    '?level=35&campaignPlaytest=1'])('rejects invalid selection %s', query => {
    expect(selectedPracticeLevel(query)).toBeUndefined();
  });

  it('uses the production session for Level 35 playback, pause, win and advancement within practice', async () => {
    const level35 = practice(35);
    await level35.boot.run();
    expect(level35.shell.campaignMenu).not.toHaveBeenCalled();
    const { playback, pause, controls, advance } = level35.board();
    const opening = playback.state;
    expect(opening.definitionRevision).toBe(CAMPAIGN_STAR_INCREASE_REVISION);
    expect(opening.movesRemaining).toBe(14);
    expect(opening.goals).toEqual([{ kind: 'stars', target: 4, collected: 0 }]);
    expect(Object.values(opening.board.pieces).filter(piece => piece.starred)).toHaveLength(1);

    await swipe(playback, { axis: 'column', index: 1, offset: 1 });
    expect(playback.state.movesRemaining).toBe(13);
    expect(playback.state.goals[0].collected).toBe(1);
    const refillStars = Object.values(playback.state.board.pieces).filter(piece => piece.starred);
    expect(refillStars).toHaveLength(1);
    expect(opening.board.pieces[refillStars[0].id]).toBeUndefined();

    pause();
    const [resume, , menu] = level35.shell.campaignPause.mock.lastCall!;
    expect(menu).toBeTypeOf('function');
    expect(playback.begin(1, 2.5, 2.5)).toBe(false);
    resume();
    expect(level35.board().playback).toBe(playback);

    for (const move of replays[34].moves.slice(1) as Shift[]) await swipe(playback, move);
    expect(playback.state.outcome.status).toBe('won');
    expect(playback.state.goals[0].collected).toBe(4);
    expect(controls().unlocked).toBe(true);
    advance();
    expect(level35.onBoard).toHaveBeenLastCalledWith(35);
    level35.board().advance();
    await vi.waitFor(() => expect(level35.onBoard).toHaveBeenLastCalledWith(36));
    expect(level35.board().playback.state).toEqual(createCampaignAttempt(36));

    const restarted = practice(35);
    await restarted.boot.run();
    expect(restarted.board().playback.state).toEqual(opening);
  });

  it('treats simulated Wardrobe milestones as seen and marks a genuine practice first clear', async () => {
    const level7 = practice(7);
    await level7.boot.run();
    const { playback, controls, wardrobe } = level7.board();
    expect(controls()).toMatchObject({ unlocked: true, wardrobeNew: false });
    for (const move of replays[6].moves as Shift[]) await swipe(playback, move);
    expect(playback.state.outcome.status).toBe('won');
    expect(controls().wardrobeNew).toBe(true);
    wardrobe();
    const [session] = level7.shell.campaignWardrobe.mock.lastCall!;
    expect(session.snapshot.progress.wardrobe.unseen).toEqual(['paper-party-crown']);
  });

  it('opens actual attempts at Level 1, the extension entry, and both finales', async () => {
    const first = practice(1);
    const originalFinale = practice(100);
    const extensionEntry = practice(101);
    const currentFinale = practice(200);
    await Promise.all([first.boot.run(), originalFinale.boot.run(), extensionEntry.boot.run(), currentFinale.boot.run()]);
    expect(first.board().playback.state).toEqual(createCampaignAttempt(1));
    expect(first.board().controls().unlocked).toBe(false);
    const finale = originalFinale.board().playback.state;
    expect(finale).toEqual(createCampaignAttempt(100));
    expect(finale.definitionRevision).toBe(CAMPAIGN_STAR_INCREASE_REVISION);
    expect(finale.goals).toEqual(expect.arrayContaining([
      { kind: 'stars', target: 13, collected: 0 },
      { kind: 'points', target: 18_000, collected: 0 },
    ]));
    expect(createCampaignAttempt(100, CAMPAIGN_BOOSTERS_REVISION).goals).toContainEqual({ kind: 'stars', target: 6, collected: 0 });
    expect(extensionEntry.board().playback.state).toEqual(createCampaignAttempt(101));
    const last = currentFinale.board().playback.state;
    expect(last).toEqual(createCampaignAttempt(200));
    expect(last.definitionRevision).toBe(CAMPAIGN_STAR_INCREASE_REVISION);
    expect(last.goals).toContainEqual({ kind: 'stars', target: 14, collected: 0 });
    expect(createCampaignAttempt(200, CAMPAIGN_BOOSTERS_REVISION).goals).toContainEqual({ kind: 'stars', target: 7, collected: 0 });
  });

  it('starts fresh Level 80 practice with the 20,000-point goal', async () => {
    const level80 = practice(80);
    await level80.boot.run();
    expect(level80.board().playback.state).toMatchObject({ level: 80, definitionRevision: CAMPAIGN_LEVEL_80_SCORE_REVISION,
      movesRemaining: 27, goals: [{ kind: 'stars', target: 10, collected: 0 }, { kind: 'points', target: 20_000, collected: 0 }] });
  });

  it('starts fresh Level 86 practice with 31 moves', async () => {
    const level86 = practice(86);
    await level86.boot.run();
    expect(level86.board().playback.state).toMatchObject({ level: 86, definitionRevision: CAMPAIGN_LEVEL_86_RELIEF_REVISION, movesRemaining: 31,
      goals: [{ color: 'gray', target: 30, collected: 0 }, { color: 'green', target: 27, collected: 0 }, { kind: 'stars', target: 10, collected: 0 }] });
  });

  it('starts fresh Level 89 practice with 28 moves', async () => {
    const level89 = practice(89);
    await level89.boot.run();
    expect(level89.board().playback.state).toMatchObject({ level: 89, definitionRevision: CAMPAIGN_LEVEL_89_RELIEF_REVISION, movesRemaining: 28,
      goals: [{ color: 'green', target: 29, collected: 0 }, { color: 'orange', target: 27, collected: 0 }, { color: 'gray', target: 21, collected: 0 }] });
  });

  it('starts fresh Level 95 practice with 21 moves', async () => {
    const level95 = practice(95);
    await level95.boot.run();
    expect(level95.board().playback.state).toMatchObject({ level: 95, definitionRevision: CAMPAIGN_LEVEL_95_BUDGET_REVISION, movesRemaining: 21,
      goals: [{ kind: 'stars', target: 12, collected: 0 }, { kind: 'points', target: 13_500, collected: 0 }] });
  });

  it('starts fresh Level 106 practice with 24 moves', async () => {
    const level106 = practice(106);
    await level106.boot.run();
    expect(level106.board().playback.state).toMatchObject({ level: 106, definitionRevision: CAMPAIGN_LEVEL_106_BUDGET_REVISION, movesRemaining: 24,
      goals: [{ kind: 'stars', target: 12, collected: 0 }, { kind: 'points', target: 18_000, collected: 0 }] });
  });

  it('opens and closes the regular achievement book on the selected practice attempt', async () => {
    const { shell } = practice(49);
    const campaignAchievements = vi.fn<NonNullable<CampaignShell['campaignAchievements']>>();
    const boot = createPracticeCampaign(49, { ...shell, campaignAchievements }, false, () => true, vi.fn());
    await boot.run();
    const board = shell.campaignBoard.mock.lastCall![0];
    expect(board.controls().coinBalance).toBe(975);
    const button = campaignAchievements.mock.lastCall![0];
    if (button.kind !== 'button') throw new Error('Missing practice Achievements button');
    button.open();
    const book = campaignAchievements.mock.lastCall![0];
    if (book.kind !== 'book') throw new Error('Missing practice achievement book');
    expect(book.entries.find(entry => entry.id === 'level-25')?.earned).toBe(true);
    book.close();
    expect(campaignAchievements.mock.lastCall![0].kind).toBe('button');
    expect(shell.campaignBoard).toHaveBeenCalledTimes(1);
  });

  it('discards the previous boot before its asynchronous view can replace the selected attempt', async () => {
    const old = practice(35);
    const pending = old.boot.run();
    old.discard();
    await pending;
    expect(old.shell.campaignBoard).not.toHaveBeenCalled();
    expect(old.onBoard).not.toHaveBeenCalled();
  });

  it('keeps the production sound control in memory when no preference storage is supplied by the picker', () => {
    const sound = new GameSound(() => undefined);
    expect(sound.enabled).toBe(true);
    sound.toggle();
    expect(sound.enabled).toBe(false);
    expect(new GameSound(() => undefined).enabled).toBe(true);
    sound.destroy();
  });
});
