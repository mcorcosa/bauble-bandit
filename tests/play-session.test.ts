import { describe, expect, it } from 'vitest';
import { PlaySession, applyEvent, eventAnticipationMs, eventDuration } from '../src/application/PlaySession';
import { attemptShift, legalMoves, type Shift } from '../src/domain';

function drag(s: PlaySession, move: Shift) {
  const x = move.axis === 'column' ? move.index + 0.5 : 0.5;
  const y = move.axis === 'row' ? move.index + 0.5 : 0.5;
  s.begin(1, x, y);
  s.move(1, x + (move.axis === 'row' ? move.offset : 0), y + (move.axis === 'column' ? move.offset : 0));
  s.end(1);
}

describe('play session integration', () => {
  it('replays an explicitly supplied seed and identical command deterministically', () => {
    const a = new PlaySession(72), b = new PlaySession(72);
    const move = legalMoves(a.state.board)[0];
    drag(a, move); drag(b, move); a.update(100000); b.update(100000);
    expect(a.state).toEqual(b.state);
    expect(a.frame).toEqual(b.frame);
  });
  it('restarts a stable seeded board and locks one axis/line after the threshold', () => {
    const s = new PlaySession();
    expect(s.state).toEqual(new PlaySession().state);
    s.begin(7, 2.5, 3.5); s.move(7, 2.55, 3.55);
    expect(s.frame.preview).toBeUndefined();
    s.move(7, 2.8, 3.6); s.move(7, 3.1, 5.5);
    expect(s.frame.preview).toEqual({ shift: { axis: 'row', index: 3, offset: 1 }, offset: 0.6000000000000001 });
    expect(s.begin(8, 1, 1)).toBe(false);
    s.move(8, 0, 0); s.end(8);
    expect(s.frame.preview?.shift.axis).toBe('row');
  });
  it.each([0.2, -0.2, 1.6, -1.6])('snaps signed drag %s to the nearest nonzero integer', offset => {
    const s = new PlaySession(), before = s.state;
    drag(s, { axis: 'column', index: 2, offset });
    const snapped = Math.sign(offset) * Math.max(1, Math.round(Math.abs(offset)));
    s.update(129);
    expect(s.frame.preview?.offset).toBeCloseTo(offset + (snapped - offset) * 129 / 130);
    expect(s.state).toEqual(attemptShift(before, { axis: 'column', index: 2, offset: snapped }).state);
  });
  it('animates a rejected full wrap back without consuming RNG or IDs', () => {
    const s = new PlaySession(), before = s.state;
    drag(s, { axis: 'row', index: 2, offset: 6 });
    expect(s.locked).toBe(true); expect(s.state).toBe(before);
    s.update(130); expect(s.frame.preview?.offset).toBe(6);
    s.update(100); expect(s.frame.preview?.offset).toBe(3);
    s.update(100); expect(s.locked).toBe(false);
    expect(s.state).toBe(before); expect(s.frame.board).toBe(before.board);
  });
  it('replays every domain event from intermediate boards and locks input through the last event', () => {
    const s = new PlaySession(), before = s.state;
    const move = legalMoves(before.board)[0], result = attemptShift(before, move);
    drag(s, move);
    expect(s.state).toEqual(result.state); expect(s.begin(2, 1, 1)).toBe(false);
    s.update(130);
    let board = applyEvent(before.board, result.events[0]);
    for (const event of result.events.slice(1)) {
      if (eventDuration(event) === 0) { board = applyEvent(board, event); continue; }
      if(eventAnticipationMs(event))s.update(eventAnticipationMs(event));
      expect(s.locked).toBe(true);
      expect(s.frame.board).toEqual(board);
      expect(s.frame.transition?.event).toEqual(event);
      board = applyEvent(board, event);
      expect(s.frame.transition?.after).toEqual(board);
      s.update(eventDuration(event));
    }
    expect(s.locked).toBe(false); expect(s.frame.board).toEqual(result.state.board);
  });
  it('cancels on pause without changing authority and freezes accepted playback until resume', () => {
    const s = new PlaySession(), before = s.state;
    s.begin(1, 1.5, 1.5); s.move(1, 2.3, 1.5); s.pause();
    s.end(1); expect(s.frame.preview).toBeUndefined(); expect(s.state).toBe(before);
    expect(s.begin(1, 1, 1)).toBe(false); s.resume();
    drag(s, legalMoves(s.state.board)[0]); s.update(170);
    const frame = s.frame, accepted = s.state;
    s.pause(); s.update(10000); expect(s.frame).toEqual(frame); expect(s.state).toBe(accepted);
    s.resume(); s.update(10000); expect(s.locked).toBe(false);
  });
  it('teardown cancels gestures/queues permanently and isolates subsequent sessions', () => {
    const s = new PlaySession(); drag(s, legalMoves(s.state.board)[0]);
    const state = s.state; s.destroy(); s.resume(); s.update(10000);
    expect(s.locked).toBe(true); expect(s.begin(1, 1, 1)).toBe(false); expect(s.state).toBe(state);
    const next = new PlaySession(); expect(next.locked).toBe(false);
  });
});
