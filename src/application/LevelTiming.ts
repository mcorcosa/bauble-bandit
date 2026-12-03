import { persistLevelTiming } from './LevelTimingPersistence';
import type { PlaySession } from './PlaySession';
import type { LevelUpFrame } from './ProgressionPlayback';

declare const __FACEBOOK__: boolean;
export interface LevelTimingRow {
  event: 'run-start' | 'visible-level-up';
  runId: number;
  timestamp: string;
  startingLevel: number;
  fromLevel: number;
  toLevel: number;
  levelsGained: number;
  wallSinceRunStartMs: number;
  wallSincePreviousAchievementMs: number;
  tickerActiveSinceRunStartMs: number;
  tickerActiveSincePreviousAchievementMs: number;
  acceptedMoves: number;
  acceptedMoveDelta: number;
  score: number;
  scoreDelta: number;
}
declare global { interface Window { __levelTiming?: LevelTimingRow[] } }
export const LEVEL_TIMING_LIMIT = 500;
/** Ticker-active time is the session's supplied advance time, not measured foreground real time. */
export function recordLevelTiming(session: Pick<PlaySession, 'state' | 'activeMilliseconds' | 'observePlayback'>,
  runId: number, emit: (row: LevelTimingRow) => void, now: () => number = Date.now): void {
  const start = now(), activeStart = session.activeMilliseconds, startingLevel = session.state.director.level;
  let previousWall = start, previousActive = activeStart;
  let previousMoves = session.state.director.acceptedMoves, previousScore = session.state.score;
  const seen = new WeakSet<LevelUpFrame>();
  const record = (frame?: LevelUpFrame) => {
    try {
      if (frame && seen.has(frame)) return;
      if (frame) seen.add(frame);
      const wall = now(), active = session.activeMilliseconds;
      const moves = session.state.director.acceptedMoves, score = session.state.score;
      const fromLevel = frame?.fromLevel ?? startingLevel, toLevel = frame?.level ?? startingLevel;
      emit({ event: frame ? 'visible-level-up' : 'run-start', runId, timestamp: new Date(wall).toISOString(),
        startingLevel, fromLevel, toLevel, levelsGained: toLevel - fromLevel,
        wallSinceRunStartMs: wall - start, wallSincePreviousAchievementMs: wall - previousWall,
        tickerActiveSinceRunStartMs: active - activeStart, tickerActiveSincePreviousAchievementMs: active - previousActive,
        acceptedMoves: moves, acceptedMoveDelta: moves - previousMoves, score, scoreDelta: score - previousScore });
      previousWall = wall; previousActive = active; previousMoves = moves; previousScore = score;
    } catch { /* Diagnostics must never interrupt play. */ }
  };
  record();
  session.observePlayback({ advance: () => {}, clear: () => {}, levelUp: record });
}
let runSequence = 0;
export function attachLevelTiming(session: PlaySession): void {
  if (!import.meta.env.DEV || typeof window === 'undefined'
    || (typeof __FACEBOOK__ !== 'undefined' && __FACEBOOK__)
    || new URLSearchParams(window.location.search).get('levelTiming') !== '1') return;
  recordLevelTiming(session, ++runSequence, row => {
    const rows = window.__levelTiming ??= [];
    rows.push(row);
    if (rows.length > LEVEL_TIMING_LIMIT) rows.splice(0, rows.length - LEVEL_TIMING_LIMIT);
    persistLevelTiming(row);
    try { console.info('[levelTiming]', JSON.stringify(row)); } catch { /* Console may be unavailable. */ }
  });
}
