import { Container, Graphics } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { CampaignPlayback, OUT_OF_MOVES_HOLD_MS } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain';
import { CAMPAIGN_LENGTH_REVISION } from '../src/domain/campaignDifficulty';
import { CollectionFeedback } from '../src/presentation/CollectionFeedback';

const levelTwoSetup: readonly Shift[] = [
  { axis: 'row', index: 4, offset: -1 }, { axis: 'row', index: 4, offset: 2 },
  { axis: 'column', index: 3, offset: 1 }, { axis: 'row', index: 0, offset: 1 },
  { axis: 'column', index: 1, offset: 1 }, { axis: 'row', index: 2, offset: -2 },
  { axis: 'column', index: 5, offset: -2 },
];
const finalSwipe: Shift = { axis: 'column', index: 0, offset: -2 };

function finalMove() {
  const before = levelTwoSetup.reduce((state, shift) => {
    const turn = attemptCampaignShift(state, shift);
    if (!turn.accepted) throw new Error('Rejected fixture swipe');
    return turn.state;
  }, createCampaignAttempt(2, CAMPAIGN_LENGTH_REVISION));
  const turn = attemptCampaignShift(before, finalSwipe);
  if (!turn.accepted) throw new Error('Rejected final fixture swipe');
  expect(before.movesRemaining).toBe(1);
  expect(turn.cascades).toBe(2);
  expect(turn.state.outcome).toEqual({ status: 'retry', reason: 'out-of-moves' });
  return { before, turn };
}

test.each([false, true])('holds a final-move loss after cascades and objective arrivals (reduced motion: %s)', reduced => {
  const { before, turn } = finalMove();
  const submit = vi.fn();
  const settled = vi.fn();
  const playback = new CampaignPlayback(before, () => true, submit, reduced, settled);
  const feedback = new CollectionFeedback(before.goals.map(() => ({
    icon: new Container(), count: new Container(), check: new Graphics(),
  })), reduced);
  const clear = vi.fn();
  playback.observePlayback({ advance() {}, clear });
  playback.observePresentation(feedback);
  playback.replay(turn, finalSwipe);

  let waitedForArrivals = false;
  for (let frames = 0; frames < 250 && playback.outOfMovesAge === undefined; frames++) {
    waitedForArrivals ||= feedback.waitingForObjectiveArrivals;
    expect(playback.replaying).toBe(true);
    playback.update(16);
  }
  expect(waitedForArrivals).toBe(true);
  expect(clear).toHaveBeenCalledTimes(2);
  expect(playback.state).toBe(turn.state);
  expect(playback.frame.transition).toBeUndefined();
  expect(feedback.waitingForObjectiveArrivals).toBe(false);
  expect(feedback.view(playback.state).goals).toEqual(turn.state.goals);
  expect(playback.outOfMovesAge).toBe(0);
  expect(playback.begin(1, .5, .5)).toBe(false);
  playback.update(OUT_OF_MOVES_HOLD_MS - 1);
  expect(playback.replaying).toBe(true);
  expect(settled).not.toHaveBeenCalled();
  playback.update(1);
  playback.update(16);
  expect(playback.replaying).toBe(false);
  expect(playback.outOfMovesAge).toBeUndefined();
  expect(playback.begin(2, .5, .5)).toBe(false);
  expect(submit).not.toHaveBeenCalled();
  expect(settled).toHaveBeenCalledOnce();
  feedback.hudFx.destroy({ children: true });
  feedback.boardFx.destroy({ children: true });
});

test('skips the zero-cue on terminal restore, a last-move win, or a no-match loss', () => {
  const { before, turn } = finalMove();
  const restored = new CampaignPlayback(turn.state, () => true, () => {});
  expect(restored.replaying).toBe(false);
  expect(restored.outOfMovesAge).toBeUndefined();

  for (const outcome of [{ status: 'won' }, { status: 'retry', reason: 'no-legal-shifts' }] as const) {
    const playback = new CampaignPlayback(before, () => true, () => {});
    const move = { ...turn, state: { ...turn.state, movesRemaining: outcome.status === 'won' ? 0 : 1, outcome } };
    playback.replay(move, finalSwipe);
    playback.update(5000);
    expect(playback.state.outcome).toEqual(outcome);
    expect(playback.replaying).toBe(false);
    expect(playback.outOfMovesAge).toBeUndefined();
  }
});

test('keeps waiting when the last objective arrival outlasts the board replay', () => {
  const { before, turn } = finalMove();
  const playback = new CampaignPlayback(before, () => true, () => {});
  const presentation = { start() {}, advance() {}, clear() {}, waitingForWin: false, waitingForObjectiveArrivals: true };
  playback.observePresentation(presentation);
  playback.replay(turn, finalSwipe);
  playback.update(5000);
  expect(playback.state).toBe(turn.state);
  expect(playback.replaying).toBe(true);
  expect(playback.outOfMovesAge).toBeUndefined();
  presentation.waitingForObjectiveArrivals = false;
  playback.update(16);
  expect(playback.replaying).toBe(true);
  expect(playback.outOfMovesAge).toBe(0);
});
