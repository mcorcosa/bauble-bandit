import { CanvasTextMetrics, Text, type Container } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignBoot, type CampaignAchievementView, type CampaignShell } from '../src/application/CampaignBoot';
import { achievementBook } from '../src/application/CampaignAchievements';
import { campaignProgress, decodeCampaignSave, emptyCampaignSave } from '../src/application/CampaignProgress';
import { CampaignSession } from '../src/application/CampaignSession';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain';
import type { CampaignStore } from '../src/platform/CampaignSave';
import { BaubleAchievements } from '../src/presentation/BaubleAchievements';
import replays from './domain/campaign-winning-replays.json';
import preExtension from './domain/campaign-pre-extension-level-100.json';

function fixture(initial = emptyCampaignSave()) {
  let saved = initial;
  const receipts = new Map<number, string>();
  const store = {
    read: async () => structuredClone(saved),
    commit: vi.fn<CampaignStore['commit']>(async (expected, id, next) => {
      if (expected !== saved.revision) {
        const status = receipts.get(next.revision) !== id ? 'stale' : saved.revision > next.revision ? 'superseded' : 'committed';
        return { status, save: structuredClone(saved) };
      }
      saved = decodeCampaignSave(structuredClone(next));
      receipts.set(saved.revision, id);
      return { status: 'committed', save: structuredClone(saved) };
    }),
  };
  const shell = {
    loading: vi.fn(), error: vi.fn(), campaignEnd: vi.fn<CampaignShell['campaignEnd']>(),
    campaignWardrobe: vi.fn<CampaignShell['campaignWardrobe']>(), campaignMenu: vi.fn<CampaignShell['campaignMenu']>(),
    campaignBoard: vi.fn<CampaignShell['campaignBoard']>(), campaignPause: vi.fn<CampaignShell['campaignPause']>(),
    campaignAchievements: vi.fn<NonNullable<CampaignShell['campaignAchievements']>>(),
  };
  function view<K extends CampaignAchievementView['kind']>(kind: K): Extract<CampaignAchievementView, { kind: K }> {
    const current = shell.campaignAchievements.mock.lastCall?.[0];
    if (current?.kind !== kind) throw Error(`Expected ${kind}, saw ${current?.kind}`);
    return current as Extract<CampaignAchievementView, { kind: K }>;
  }
  return { boot: new CampaignBoot(store, shell), store, shell, view, board: () => shell.campaignBoard.mock.lastCall![0] };
}

test('preserves the Level 1 board, purchase dialog and pause route while the catalog owns input', async () => {
  const f = fixture();
  await f.boot.run();
  const board = f.board();
  board.selectBooster('bomb');
  const launch = f.view('button').open;
  launch();
  expect(f.view('book').entries).toHaveLength(88);
  board.cancelBooster();
  board.confirmPurchase('bomb');
  board.pause();
  expect(board.playback.begin(1, .5, .5)).toBe(false);
  f.boot.background(true);
  f.view('book').close();
  f.boot.background(false);
  f.view('book').close();
  expect(board.controls().shop).toBe('bomb');
  expect(f.board()).toBe(board);
  launch();
  expect(f.view('button')).toBeDefined();
  board.cancelBooster();
  board.pause();
  const [resume] = f.shell.campaignPause.mock.lastCall!;
  f.view('button').open();
  resume();
  expect(f.shell.campaignBoard).toHaveBeenCalledOnce();
  f.view('book').close();
  resume();
  expect(f.board().playback).toBe(board.playback);
  expect(f.store.commit).toHaveBeenCalledOnce();
});

test('gives every award its own paid notice after a terminal swipe and its final celebration', async () => {
  const moves = replays[2].moves as Shift[];
  const state = moves.slice(0, -1).reduce((s, move) => attemptCampaignShift(s, move).state, createCampaignAttempt(3));
  const f = fixture(decodeCampaignSave({ ...emptyCampaignSave(), clearedThrough: 2, revision: 10 + moves.length - 1,
    levelDefinitionVersion: state.definitionRevision ?? 1, attempt: { id: 10, state, shifts: moves.slice(0, -1) } }));
  await f.boot.run();
  const board = f.board();
  let waitingForWin = true, finishCelebration = false;
  board.playback.observePresentation({ start: () => {}, advance: () => { if (finishCelebration) waitingForWin = false; }, clear: () => {},
    get waitingForWin() { return board.playback.state.outcome.status === 'won' && waitingForWin; } });
  const last = moves.at(-1)!;
  expect(board.playback.begin(1, 2.5, last.index + .5)).toBe(true);
  board.playback.move(1, 2.5 + last.offset, last.index + .5);
  board.playback.end(1);
  await vi.waitFor(() => expect(board.playback.replaying).toBe(true));
  f.view('button').open();
  expect(f.view('button')).toBeDefined();
  board.playback.update(20_000);
  expect(board.playback.state.outcome.status).toBe('won');
  expect(f.view('button')).toBeDefined();
  finishCelebration = true;
  board.playback.update(16);
  const paid = await f.store.read();
  const ids = ['group-5', 'follow-ups-1', 'follow-ups-2'];
  expect(paid.achievements.pending).toEqual(ids);
  const commit = f.store.commit.getMockImplementation()!;
  f.store.commit.mockImplementationOnce(async (...args) => {
    await commit(...args);
    throw Error('Lost dismissal receipt');
  });
  const first = f.view('reward');
  expect(first).toMatchObject({ fresh: true, remaining: 3, entry: { id: ids[0], earned: true, coins: 2 } });
  first.ok();
  first.ok();
  expect(f.view('reward').saving).toBe(true);
  expect(f.view('reward').fresh).toBe(false);
  board.advance();
  await vi.waitFor(() => expect(f.view('reward').error).toBeTruthy());
  expect(f.view('reward').fresh).toBe(false);
  f.view('reward').ok();
  await vi.waitFor(() => expect(f.view('reward').entry.id).toBe(ids[1]));
  for (const [i, id] of ids.slice(1).entries()) {
    const reward = f.view('reward');
    expect(reward).toMatchObject({ fresh: true, remaining: 2 - i, entry: { id } });
    reward.ok();
    await vi.waitFor(() => expect(f.shell.campaignAchievements.mock.lastCall![0]).not.toMatchObject({ entry: { id } }));
  }
  expect(f.view('button')).toBeDefined();
  expect(f.board()).toBe(board);
  const saved = await f.store.read();
  expect(saved.achievements.pending).toEqual([]);
  expect(saved.attempt).toEqual(paid.attempt);
  expect(campaignProgress(saved).coinBalance).toBe(campaignProgress(paid).coinBalance);
  const reopened = fixture(saved);
  await reopened.boot.run();
  expect(reopened.view('button')).toBeDefined();
  expect(reopened.board().playback.state.outcome.status).toBe('won');
});

test('resumes outstanding migrated notices on the menu and reconciles another tab’s dismissal', async () => {
  const f = fixture(decodeCampaignSave(preExtension.completed100));
  await f.boot.run();
  const first = f.view('reward');
  expect(first).toMatchObject({ fresh: false, remaining: 5, entry: { id: 'level-10' } });
  const other = await CampaignSession.open(f.store);
  await other.acknowledgeAchievement(first.entry.id);
  first.ok();
  await vi.waitFor(() => expect(f.view('reward')).toMatchObject({ remaining: 4, entry: { id: 'level-25' } }));
  expect(f.shell.campaignMenu).toHaveBeenCalledOnce();
  const reopened = fixture(await f.store.read());
  await reopened.boot.run();
  expect(reopened.view('reward')).toMatchObject({ fresh: false, remaining: 4, entry: { id: 'level-25' } });
  expect(reopened.shell.campaignMenu.mock.lastCall![0].coinBalance).toBe(1980);
});

test('every one of the 88 catalog tiers can be reached with its status, goal and coin amount', () => {
  const measure = vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const entries = achievementBook({ baubles: 200 }, 5, ['baubles-100']);
  const ui = new BaubleAchievements({ kind: 'book', entries, close: vi.fn() }, () => 1);
  const tap = (label: string) => {
    const button = ui.root.getChildByLabel('control:' + label, true);
    expect(button?.eventMode).toBe('static');
    button!.emit('pointertap', {} as never);
  };
  const texts = (parent: Container): string[] => parent.children.flatMap(child => child instanceof Text ? [child.text] : texts(child));
  try {
    for (const group of new Set(entries.map(entry => entry.category))) {
      tap(group);
      const members = entries.filter(entry => entry.category === group);
      for (const [i, entry] of members.entries()) {
        if (i && i % 3 === 0) tap('Next');
        const visible = texts(ui.root);
        const status = entry.earned ? 'Earned' : entry.progress ? 'In progress' : 'Locked';
        expect(visible).toEqual(expect.arrayContaining([entry.title, entry.description, `${entry.coins} coins`,
          `${status} · ${entry.progress.toLocaleString('en-US')}/${entry.target.toLocaleString('en-US')}`]));
      }
      tap('Previous');
      tap('Categories');
    }
  } finally { ui.root.destroy({children: true}); measure.mockRestore(); }
});
