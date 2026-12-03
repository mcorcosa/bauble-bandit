vi.mock('../src/application/LevelTimingPersistence', () => ({ persistLevelTiming: vi.fn() }));
import { describe, expect, it, vi } from 'vitest';
import { PlaySession, type PlaybackObserver } from '../src/application/PlaySession';
import { attachLevelTiming, LEVEL_TIMING_LIMIT, recordLevelTiming, type LevelTimingRow } from '../src/application/LevelTiming';

describe('opt-in level timing observer', () => {
  it('uses visible onset, retains baselines across rebuilds, and reports coalesced jumps', () => {
    const base = new PlaySession().state;
    let state = base, active = 0, wall = 1000;
    let observer!: PlaybackObserver;
    const rows: LevelTimingRow[] = [];
    recordLevelTiming({ get state() { return state; }, get activeMilliseconds() { return active; },
      observePlayback(value) { observer = value; return () => {}; } }, 1, row => rows.push(row), () => wall);
    state = { ...base, score: 300, director: { ...base.director, level: 3, acceptedMoves: 4 } };
    expect(rows).toHaveLength(1); // Authoritative promotion is not visible achievement.
    wall = 6000; active = 1200;
    const frame = { fromLevel: 1, level: 3, newColor: true, elapsed: 0 };
    observer.levelUp!(frame); observer.levelUp!(frame);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ fromLevel: 1, toLevel: 3, levelsGained: 2, startingLevel: 1,
      wallSinceRunStartMs: 5000, wallSincePreviousAchievementMs: 5000,
      tickerActiveSinceRunStartMs: 1200, acceptedMoveDelta: 4, scoreDelta: 300 });
    wall = 16000; active = 2400;
    state = { ...state, score: 700, director: { ...state.director, level: 4, acceptedMoves: 9 } };
    observer.levelUp!({ fromLevel: 3, level: 4, newColor: false, elapsed: 0 });
    expect(rows[2]).toMatchObject({ runId: 1, wallSincePreviousAchievementMs: 10000,
      tickerActiveSincePreviousAchievementMs: 1200, acceptedMoveDelta: 5, scoreDelta: 400 });
    recordLevelTiming({ state, activeMilliseconds: active, observePlayback: () => () => {} }, 2, row => rows.push(row), () => wall);
    expect(rows[3]).toMatchObject({ event: 'run-start', runId: 2, startingLevel: 4,
      wallSinceRunStartMs: 0, tickerActiveSinceRunStartMs: 0, acceptedMoveDelta: 0, scoreDelta: 0 });
  });
  it('isolates a failing diagnostic sink', () => {
    expect(() => recordLevelTiming(new PlaySession(), 1, () => { throw new Error('console unavailable'); })).not.toThrow();
  });
});

it('captures real settled playback once through pause/resume without early promotion rows', () => {
  const session = new PlaySession();
  const rows: LevelTimingRow[] = [];
  recordLevelTiming(session, 1, row => rows.push(row), () => 1000);
  session.progression.event(session.state.board, { type: 'director', directorAfter: {
    ...session.state.director, level: 3,
  } } as import('../src/domain').ResolutionEvent);
  session.progression.advance(10, false);
  expect(rows).toHaveLength(1);
  session.pause(); session.resume();
  session.progression.advance(0, true);
  session.progression.advance(0, true);
  expect(rows.map(row => row.event)).toEqual(['run-start', 'visible-level-up']);
  expect(rows[1]).toMatchObject({ fromLevel: 1, toLevel: 3, levelsGained: 2 });
});

it('requires opt-in, excludes Facebook mode, and bounds the retrievable buffer', () => {
  const browser = { location: { search: '' }, __levelTiming: [] as LevelTimingRow[] };
  vi.stubGlobal('window', browser);
  vi.stubGlobal('__FACEBOOK__', false);
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    const session = new PlaySession();
    attachLevelTiming(session);
    expect(browser.__levelTiming).toHaveLength(0);
    browser.location.search = '?levelTiming=1';
    vi.stubGlobal('__FACEBOOK__', true);
    attachLevelTiming(session);
    expect(browser.__levelTiming).toHaveLength(0);
    vi.stubGlobal('__FACEBOOK__', false);
    for (let i = 0; i < LEVEL_TIMING_LIMIT + 2; i++) attachLevelTiming(new PlaySession());
    expect(browser.__levelTiming).toHaveLength(LEVEL_TIMING_LIMIT);
    expect(log).toHaveBeenLastCalledWith('[levelTiming]', JSON.stringify(browser.__levelTiming.at(-1)));
    expect(JSON.parse(log.mock.calls.at(-1)![1] as string)).toEqual(browser.__levelTiming.at(-1));
    expect(browser.__levelTiming.at(-1)!.runId - browser.__levelTiming[0].runId).toBe(LEVEL_TIMING_LIMIT - 1);
  } finally { log.mockRestore(); vi.unstubAllGlobals(); }
});
