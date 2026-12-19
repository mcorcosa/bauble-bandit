import { expect, test } from 'vitest';
import { createCampaignPlaytest, MAX_PLAYTEST_ATTEMPTS } from '../scripts/campaign-playtest';
import { campaignProgress, emptyCampaignSave } from '../src/application/CampaignProgress';
import type { CampaignSnapshot } from '../src/application/CampaignSession';
import { attemptCampaignShift, createCampaignAttempt, type CampaignAttempt, type Shift } from '../src/domain';
import { CAMPAIGN_FIRST_SWIPES_REVISION, LEGACY_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import replays from './domain/campaign-winning-replays.json';

const row = (index: number, offset: number): Shift => ({ axis: 'row', index, offset });
const column = (index: number, offset: number): Shift => ({ axis: 'column', index, offset });
const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
const play = (moves: readonly Shift[], from = opening) => moves.reduce((state, shift) => {
  const turn = attemptCampaignShift(state, shift);
  if (!turn.accepted) throw new Error('Rejected playtest fixture move');
  return turn.state;
}, from);
const quickWin = play([row(2, 1)]);
const lastMoveWin = play([column(3, -1), row(0, 1), row(0, -1), row(0, -1)]);
const failure = play([column(3, -1), row(1, -1), row(0, -1), column(0, -1)]);

function snapshot(id: number, state: CampaignAttempt, budget = opening.movesRemaining): CampaignSnapshot {
  return {
    revision: id + budget - state.movesRemaining,
    resume: { kind: 'attempt', attempt: { id, state } },
    progress: campaignProgress(emptyCampaignSave()),
  };
}

test('records the real swipe count and revision for a current Level 1 win', () => {
  const capture = createCampaignPlaytest(memoryStorage());
  const start = createCampaignAttempt(1);
  const moves = replays[0].moves as Shift[];
  capture.record(snapshot(1, start, start.movesRemaining), false);
  capture.record(snapshot(1, play(moves.slice(0, 1), start), start.movesRemaining), false);
  expect(capture.jsonl()).toBe('');
  capture.record(snapshot(1, play(moves, start), start.movesRemaining), true);
  expect(JSON.parse(capture.jsonl())).toMatchObject({
    definitionRevision: CAMPAIGN_FIRST_SWIPES_REVISION, won: true, budget: 5, movesSpent: 2, movesLeft: 3,
  });
});

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } };
}

test('records natural terminal saves once, recovers a watched attempt on reload, and exports human stats', () => {
  const storage = memoryStorage();
  let capture = createCampaignPlaytest(storage);
  capture.record(snapshot(10, quickWin), false); // Terminal before opting into capture.
  capture.record(snapshot(20, opening), false); // Abandoned.
  capture.record(snapshot(30, opening), false); // Retried early.
  capture.record(snapshot(40, opening), false);
  expect(capture.jsonl()).toBe('');

  capture = createCampaignPlaytest(storage);
  capture.record(snapshot(40, quickWin), false); // Terminal committed just before reload.
  capture.record(snapshot(40, quickWin), true); // A later receipt can identify the same terminal move.
  capture.record(snapshot(50, lastMoveWin), true);
  capture.record(snapshot(60, failure), true);
  capture.record(snapshot(70, opening), false);
  const rows = capture.jsonl().trim().split('\n').map(line => JSON.parse(line));
  expect(rows.map(row => row.attemptId)).toEqual([40, 50, 60]);
  expect(rows[2]).toMatchObject({
    mode: 'human', level: 1, definitionRevision: 1, tuningRevision: 1, won: false,
    budget: 4, movesSpent: 4, movesLeft: 0, lossReason: 'out-of-moves',
    objectives: [{ kind: 'color', color: 'red', target: 3, collected: 0 }],
  });
  expect(capture.summary().aggregates).toEqual([{
    level: 1, definitionRevision: 1, tuningRevision: 1, mode: 'human',
    attempts: 3, wins: 2, winRatio: 2 / 3, movesLeftOnWins: { average: 1.5, min: 0, max: 3 },
  }]);
});

test('retains the newest bounded set of attempts and handles a group without wins', () => {
  const capture = createCampaignPlaytest(memoryStorage());
  for (let id = 1; id <= MAX_PLAYTEST_ATTEMPTS + 1; id++) capture.record(snapshot(id, failure), true);
  const rows = capture.jsonl().trim().split('\n').map(line => JSON.parse(line));
  expect(rows).toHaveLength(MAX_PLAYTEST_ATTEMPTS);
  expect(rows[0].attemptId).toBe(2);
  expect(capture.summary().aggregates[0]).toMatchObject({
    attempts: MAX_PLAYTEST_ATTEMPTS, wins: 0, winRatio: 0, movesLeftOnWins: null,
  });
});
