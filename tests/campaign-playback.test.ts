import { expect, test, vi } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain';
import { projectTiles } from '../src/presentation/playProjection';

test('locks to the touched axis, owns one pointer, and releases a one-cell wrap', () => {
  const submit = vi.fn();
  const state = createCampaignAttempt(1);
  const playback = new CampaignPlayback(state, () => true, submit);
  expect(playback.frame.hint?.shift).toEqual({ axis: 'row', index: 2, offset: 1 });
  expect(playback.begin(1, 4.5, 2.5)).toBe(true);
  expect(playback.begin(2, 4.5, 2.5)).toBe(false);
  playback.move(2, 5.5, 2.5);
  expect(playback.frame.preview).toBeUndefined();
  playback.move(1, 5.5, 2.5);
  expect(playback.frame.hint).toBeUndefined();
  expect(playback.frame.preview?.offset).toBe(1);
  const wrapped = projectTiles(playback.frame).filter(tile => tile.id === state.board.cells[17]);
  expect(wrapped.map(tile => tile.x)).toEqual([0, -6]);
  playback.end(1);
  expect(submit).toHaveBeenCalledExactlyOnceWith({ axis: 'row', index: 2, offset: 1 }, 1);
  expect(playback.state).toBe(state);
});

test('replays the confirmed diffs and exposes goals and outcome only on the settled final board', () => {
  const opening = createCampaignAttempt(1);
  const shift: Shift = { axis: 'row', index: 2, offset: 1 };
  const turn = attemptCampaignShift(opening, shift);
  if (!turn.accepted) throw new Error('Invalid authored move');
  const playback = new CampaignPlayback(opening, () => true, () => {});
  const clear = vi.fn();
  playback.observePlayback({ advance: () => {}, clear });
  playback.replay(turn, shift);
  playback.update(129);
  expect(playback.frame.preview?.shift).toEqual(shift);
  expect(playback.begin(2, .5, .5)).toBe(false);
  playback.update(1);
  expect(clear).toHaveBeenCalledTimes(turn.cascades);
  expect(playback.frame.transition?.event.type).toBe('clear');
  expect(playback.state).toBe(opening);
  playback.update(5000);
  expect(playback.frame.board).toEqual(turn.state.board);
  expect(playback.state.goals[0].collected).toBe(3);
  expect(playback.state.movesRemaining).toBe(3);
  expect(playback.state.outcome.status).toBe('won');
  expect(playback.replaying).toBe(false);
});

test('a rejected drag returns to the same identity and reduced motion removes its rollback animation', () => {
  const state = createCampaignAttempt(2);
  const shift: Shift = { axis: 'column', index: 2, offset: -1 };
  const motion = new CampaignPlayback(state, () => true, () => {});
  motion.reject(shift, -1);
  expect(motion.replaying).toBe(true);
  motion.update(100);
  expect(motion.frame.preview?.offset).toBe(-.5);
  motion.update(100);
  expect(motion.frame.board).toBe(state.board);

  const reduced = new CampaignPlayback(state, () => true, () => {}, true);
  reduced.reject(shift, -1);
  expect(reduced.replaying).toBe(false);
  expect(reduced.frame.board).toBe(state.board);
});
