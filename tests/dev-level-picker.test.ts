import { describe, expect, it, vi } from 'vitest';
import { createPracticeCampaign, pickerLevels, selectedPracticeLevel } from '../scripts/dev-level-picker';
import { createCampaignAttempt, LAST_CAMPAIGN_LEVEL } from '../src/domain';
import { CAMPAIGN_BOOSTERS_REVISION } from '../src/domain/campaignDifficulty';
import type { CampaignShell } from '../src/application/CampaignBoot';
import type { CampaignPlayback } from '../src/application/CampaignPlayback';
import { GameSound } from '../src/presentation/GameSound';

const starLevels = [35, 36, 38, 39, 40, 45, 48, 49, 50, 54, 56, 58, 60, 61, 64, 65, 67, 68, 70,
  73, 74, 75, 78, 80, 81, 83, 84, 86, 88, 90, 91, 93, 94, 95, 97, 99, 100];

function practice(level: Parameters<typeof createPracticeCampaign>[0]) {
  const shell = {
    loading: vi.fn<CampaignShell['loading']>(), error: vi.fn<CampaignShell['error']>(),
    campaignBoard: vi.fn<CampaignShell['campaignBoard']>(), campaignPause: vi.fn<CampaignShell['campaignPause']>(),
    campaignMenu: vi.fn<CampaignShell['campaignMenu']>(), campaignWardrobe: vi.fn<CampaignShell['campaignWardrobe']>(),
    campaignEnd: vi.fn<CampaignShell['campaignEnd']>(),
  };
  let current = true;
  const onBoard = vi.fn();
  const boot = createPracticeCampaign(level, shell, false, () => current, onBoard);
  return {
    boot, shell, onBoard,
    board: () => shell.campaignBoard.mock.lastCall![0],
    discard: () => { current = false; boot.background(true); },
  };
}

async function swipeColumn(playback: CampaignPlayback, column: number, offset: number): Promise<void> {
  expect(playback.begin(1, column + .5, 2.5)).toBe(true);
  playback.move(1, column + .5, 2.5 + offset);
  playback.end(1);
  await vi.waitFor(() => expect(playback.replaying).toBe(true));
  playback.update(60_000);
}

describe('dev level picker', () => {
  it('lists every current level and flags the 37 levels with a live star goal', () => {
    expect(pickerLevels.map(({ level }) => level)).toEqual(Array.from({ length: LAST_CAMPAIGN_LEVEL }, (_, index) => index + 1));
    expect(pickerLevels.filter(({ hasStars }) => hasStars).map(({ level }) => level)).toEqual(starLevels);
  });

  it.each([['', 1], ['?level=1', 1], ['?level=35', 35], ['?level=100', 100]])('selects %s as level %s', (query, level) => {
    expect(selectedPracticeLevel(query)).toBe(level);
  });

  it.each(['?&&', '?level=', '?level', '?level=0', '?level=-1', '?level=101', '?level=035', '?level=35.0', '?level=3.5e1',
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
    expect(opening.definitionRevision).toBe(CAMPAIGN_BOOSTERS_REVISION);
    expect(opening.movesRemaining).toBe(13);
    expect(opening.goals).toEqual([{ kind: 'stars', target: 2, collected: 0 }]);
    expect(Object.values(opening.board.pieces).filter(piece => piece.starred)).toHaveLength(1);

    await swipeColumn(playback, 1, 1);
    expect(playback.state.movesRemaining).toBe(12);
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

    await swipeColumn(playback, 2, -1);
    expect(playback.state.outcome.status).toBe('won');
    expect(playback.state.goals[0].collected).toBe(2);
    expect(controls().unlocked).toBe(true);
    advance();
    await vi.waitFor(() => expect(level35.onBoard).toHaveBeenLastCalledWith(36));
    expect(level35.board().playback.state).toEqual(createCampaignAttempt(36));

    const restarted = practice(35);
    await restarted.boot.run();
    expect(restarted.board().playback.state).toEqual(opening);
  });

  it('opens the actual Level 1 and Level 100 attempts, including both finale targets', async () => {
    const first = practice(1);
    const last = practice(100);
    await Promise.all([first.boot.run(), last.boot.run()]);
    expect(first.board().playback.state).toEqual(createCampaignAttempt(1));
    expect(first.board().controls().unlocked).toBe(false);
    const finale = last.board().playback.state;
    expect(finale).toEqual(createCampaignAttempt(100));
    expect(finale.goals).toEqual(expect.arrayContaining([
      { kind: 'stars', target: 6, collected: 0 },
      { kind: 'points', target: 15_000, collected: 0 },
    ]));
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
