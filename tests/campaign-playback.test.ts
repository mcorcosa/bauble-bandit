import { expect, test, vi } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain';
import { LEGACY_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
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
  expect(submit).toHaveBeenCalledExactlyOnceWith({ axis: 'row', index: 2, offset: 1 });
  expect(playback.state).toBe(state);
});

test('replays the confirmed diffs and exposes goals and outcome only on the settled final board', () => {
  const opening = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION);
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

test('a presented campaign swipe eases into the same committed clear without extending the replay', () => {
  const state = createCampaignAttempt(1);
  const shift = { axis: 'row', index: 2, offset: 1 } as const;
  const move = attemptCampaignShift(state, shift);
  if (!move.accepted) throw new Error('Invalid authored move');
  const playback = new CampaignPlayback(state, () => true, () => {});
  const clear = vi.fn();
  playback.observePresentation({ start: () => {}, advance: () => {}, waitingForWin: false, clear });
  playback.replay(move, shift);
  playback.update(32.5);
  expect(playback.frame.preview?.offset).toBe(.15625);
  playback.update(97.5);
  expect(playback.frame.transition?.event.type).toBe('clear');
  expect(clear).toHaveBeenCalledOnce();
});

test('a rejected drag returns to the same identity and reduced motion removes its rollback animation', () => {
  const state = createCampaignAttempt(2);
  const shift: Shift = { axis: 'column', index: 2, offset: -1 };
  const motion = new CampaignPlayback(state, () => true, () => {});
  expect(motion.begin(1, 2.5, 2.5)).toBe(true);
  motion.move(1, 2.5, 1.5);
  motion.end(1);
  motion.reject(shift, 'no-match');
  expect(motion.replaying).toBe(true);
  motion.update(100);
  expect(motion.frame.preview?.offset).toBe(-.5);
  motion.update(100);
  expect(motion.frame.board).toBe(state.board);

  const reduced = new CampaignPlayback(state, () => true, () => {}, true);
  expect(reduced.begin(1, 2.5, 2.5)).toBe(true);
  reduced.move(1, 2.5, 1.5);
  reduced.end(1);
  reduced.reject(shift, 'no-match');
  expect(reduced.replaying).toBe(false);
  expect(reduced.frame.board).toBe(state.board);
});

test('reduced motion holds the pending swipe and starts the committed clear on the shifted board', () => {
  const state = createCampaignAttempt(1);
  const shift = { axis: 'row', index: 2, offset: 1 } as const;
  const turn = attemptCampaignShift(state, shift);
  if (!turn.accepted) throw new Error('Invalid authored move');
  const reduced = new CampaignPlayback(state, () => true, () => {}, true);
  const clear = vi.fn();
  reduced.observePlayback({ advance: () => {}, clear });
  expect(reduced.begin(1, .2, 2.2)).toBe(true);
  reduced.move(1, 1.15, 2.2);
  reduced.end(1);
  expect(reduced.frame.preview?.offset).toBeCloseTo(.95);
  expect(clear).not.toHaveBeenCalled();
  reduced.replay(turn, shift);
  expect(reduced.frame.preview).toBeUndefined();
  expect(reduced.frame.transition?.event.type).toBe('clear');
  expect(reduced.frame.board.cells[12]).toBe(state.board.cells[17]);
  expect(clear).toHaveBeenCalledOnce();
  expect(reduced.state).toBe(state);
});

test('a frozen swipe uses resistance feedback without holding or translating the frozen tile', () => {
  const state = createCampaignAttempt(21);
  const lock = state.board.cells.findIndex(id => id && state.board.pieces[id].locked);
  const lane = Math.floor(lock / 6);
  const shift = { axis: 'row', index: lane, offset: 1 } as const;
  const submit = vi.fn();
  const playback = new CampaignPlayback(state, () => true, submit);
  expect(playback.begin(1, .2, lane + .2)).toBe(true);
  playback.move(1, 1.15, lane + .2);
  expect(playback.frame.preview).toBeUndefined();
  playback.end(1);
  expect(submit).toHaveBeenCalledExactlyOnceWith(shift);
  expect(playback.frame.preview).toBeUndefined();
  playback.reject(shift, 'locked');
  playback.update(80);
  expect(playback.frame.blocked?.direction).toBe(1);
  const projected = projectTiles(playback.frame);
  expect(projected.find(tile => tile.id === state.board.cells[lock])?.x).toBe(lock % 6);
  const movable = lane * 6 + (lock + 1) % 6;
  expect(projected.find(tile => tile.id === state.board.cells[movable])?.x).toBeGreaterThan(movable % 6);
});
