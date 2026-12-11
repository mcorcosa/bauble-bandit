import { Container, Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type CampaignAttempt, type Piece, type ResolutionEvent, type Shift } from '../src/domain';
import { CollectionFeedback } from '../src/presentation/CollectionFeedback';

const opening: Shift = { axis: 'row', index: 2, offset: 1 };

function fixture(reduced: boolean, attempt = createCampaignAttempt(1)) {
  const playback = new CampaignPlayback(attempt, () => true, () => {}, reduced);
  const scene = new Container();
  const board = scene.addChild(new Container());
  const slots = attempt.goals.map(() => ({
    icon: scene.addChild(new Container()), count: scene.addChild(new Container()), check: scene.addChild(new Graphics()),
  }));
  const feedback = new CollectionFeedback(slots, reduced);
  scene.addChild(feedback.hudFx);
  playback.observePresentation(feedback);
  return { attempt, playback, feedback, board };
}

function clearWave(id: string, colors: readonly string[], scored = 0, missing = false) {
  const removed: Piece[] = colors.map((color, column) => ({
    id: id + column, color, kind: 'base', footprint: [{ row: 0, column }], starred: column === 0,
  }));
  const cells = Array.from({ length: 36 }, (_, i) => missing ? null : removed[i]?.id ?? null);
  const board = { cells, pieces: Object.fromEntries(removed.map(piece => [piece.id, piece])) };
  const event: ResolutionEvent = { type: 'clear', cascade: 1, removed, added: [], cells: [], movements: [], scoreDelta: scored };
  return { board, event };
}

function settled(attempt: CampaignAttempt, collected: readonly number[]) {
  return {
    ...attempt, movesRemaining: attempt.movesRemaining - 1,
    goals: attempt.goals.map((goal, slot) => ({ ...goal, collected: collected[slot] })),
  };
}

describe('baked campaign collection presentation', () => {
  it.each([false, true])('credits the clear once and gates a fresh win (reduced motion %s)', reduced => {
    const { attempt, playback, feedback, board } = fixture(reduced);
    const move = attemptCampaignShift(attempt, opening);
    if (!move.accepted) throw new Error('The authored opening shift must win');
    playback.replay(move, opening);
    expect(feedback.view(playback.state).movesRemaining).toBe(3);

    let ms = 0;
    let finalArrival = 0;
    let flew = false;
    let priorCredit = 0;
    const credits: number[] = [];
    while (playback.replaying && ms < 4500) {
      playback.update(5);
      ms += 5;
      feedback.draw(board);
      const displayed = feedback.view(playback.state);
      const flight = feedback.hudFx.children.some(node => node.visible && node.label === 'collection-particle');
      const { collected } = displayed.goals[0];
      const pulse = feedback.hudFx.children.some(node => node.visible && node.label === 'collection-slot-pulse');
      if (collected !== priorCredit) {
        expect(pulse).toBe(true);
        credits.push(collected);
        priorCredit = collected;
        if (collected === 3) finalArrival = ms;
      }
      if (flight) {
        expect(feedback.winAge).toBeUndefined();
        expect(feedback.hudFx.getChildByLabel('campaign-win-ribbon')).toBeNull();
        if (!flew) {
          expect(collected).toBe(0);
          expect(pulse).toBe(false);
        }
        flew = true;
        expect(collected).toBeLessThan(3);
        expect(displayed.movesRemaining).toBe(3);
      }
      if (playback.replaying) expect(playback.begin(1, 2, 2)).toBe(false);
    }

    expect(flew).toBe(!reduced);
    expect(credits).toEqual(reduced ? [3] : [1, 2, 3]);
    expect(ms - finalArrival).toBeGreaterThanOrEqual(1995);
    expect(ms - finalArrival).toBeLessThanOrEqual(2005);
    expect(feedback.winAge).toBeUndefined();
    expect(board.alpha).toBe(1);
    const ribbon = feedback.takeWinRibbon();
    expect(ribbon?.visible).toBe(true);
    expect(feedback.takeWinRibbon()).toBeUndefined();
    expect(playback.state).toBe(move.state);
    expect(feedback.view(playback.state).goals[0].collected).toBe(3);
    expect(playback.replaying).toBe(false);
  });

  it('carries staggered color credits across board settlement and a rapid next turn', () => {
    const opening = createCampaignAttempt(1);
    const attempt: CampaignAttempt = { ...opening, goals: [
      { color: 'red', target: 3, collected: 0 }, { color: 'blue', target: 7, collected: 0 },
      { kind: 'points', target: 700, collected: 0 }, { kind: 'stars', target: 5, collected: 0 },
    ] };
    const { feedback, board } = fixture(false, attempt);
    const first = settled(attempt, [2, 1, 200, 2]);
    feedback.start(attempt, first);
    const red = clearWave('first-red', ['red', 'red'], 125);
    feedback.clear(red.board, red.event);
    feedback.clear(red.board, red.event);
    feedback.advance(115);
    const blue = clearWave('first-blue', ['blue'], 75);
    feedback.clear(blue.board, blue.event);
    const goals = (state: CampaignAttempt) => feedback.view(state).goals.map(goal => goal.collected);
    expect(goals(first)).toEqual([0, 0, 200, 2]);

    feedback.advance(285);
    const second = settled(first, [4, 2, 500, 3]);
    feedback.start(first, second);
    const more = clearWave('second', ['red', 'red', 'blue'], 300);
    feedback.clear(more.board, more.event);
    expect(goals(second)).toEqual([0, 0, 500, 3]);
    feedback.advance(250);
    feedback.draw(board);
    expect(goals(second)).toEqual([1, 0, 500, 3]);
    expect(feedback.hudFx.children.filter(node => node.visible && node.label === 'collection-particle')).toHaveLength(4);
    feedback.advance(70);
    expect(goals(second)).toEqual([2, 0, 500, 3]);
    feedback.advance(50);
    expect(goals(second)).toEqual([2, 1, 500, 3]);
    feedback.advance(280);
    expect(feedback.view(second)).toBe(second);
    expect(feedback.view(second).goals.map(goal => Math.min(goal.target, goal.collected))).toEqual([3, 2, 500, 3]);
  });

  it('delivers bundled and unrenderable credits at the slot without exceeding the goal', () => {
    const opening = createCampaignAttempt(1);
    const attempt: CampaignAttempt = { ...opening, goals: [{ color: 'red', target: 57, collected: 0 }] };
    const { feedback, board } = fixture(false, attempt);
    const committed = settled(attempt, [60]);
    feedback.start(attempt, committed);
    for (let wave = 0; wave < 10; wave++) {
      const { board, event } = clearWave('wave-' + wave + '-', Array(6).fill('red'), 0, wave === 9);
      feedback.clear(board, event);
    }
    feedback.advance(450);
    feedback.draw(board);
    expect(feedback.hudFx.children.filter(node => node.visible && node.label === 'collection-particle')).toHaveLength(36);
    expect(feedback.view(committed).goals[0].collected).toBe(0);
    feedback.advance(195);
    feedback.draw(board);
    expect(feedback.view(committed).goals[0].collected).toBe(29);
    expect(feedback.hudFx.children.some(node => node.visible && node.label === 'collection-slot-pulse')).toBe(true);
    feedback.advance(300);
    expect(feedback.view(attempt).goals[0].collected).toBe(57);
    expect(feedback.view(committed)).toBe(committed);
  });

  it('keeps ribbon resources unallocated on an ordinary non-winning turn', () => {
    const { attempt, playback, feedback, board } = fixture(false);
    const shift: Shift = { axis: 'column', index: 3, offset: -1 };
    const move = attemptCampaignShift(attempt, shift);
    if (!move.accepted || move.state.outcome.status !== 'playing') throw new Error('Expected a non-winning shift');
    playback.replay(move, shift);
    playback.update(3000);
    feedback.draw(board);
    expect(feedback.hudFx.getChildByLabel('campaign-win-ribbon')).toBeNull();
    expect(board.alpha).toBe(1);
  });

  it('presents a loaded win immediately', () => {
    const won = attemptCampaignShift(createCampaignAttempt(1), opening);
    if (!won.accepted) throw new Error('The authored opening shift must win');
    const playback = new CampaignPlayback(won.state, () => true, () => {});
    const feedback = new CollectionFeedback([], false);
    playback.observePresentation(feedback);
    expect(playback.replaying).toBe(false);
    expect(feedback.winAge).toBeUndefined();
    expect(feedback.view(playback.state)).toBe(won.state);
    expect(playback.begin(1, 2, 2)).toBe(false);
  });
});
