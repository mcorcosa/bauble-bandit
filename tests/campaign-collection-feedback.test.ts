import { Container, Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type CampaignAttempt, type Piece, type ResolutionEvent, type Shift } from '../src/domain';
import { LEGACY_CAMPAIGN_REVISION } from '../src/domain/campaignDifficulty';
import { CollectionFeedback } from '../src/presentation/CollectionFeedback';
import { SHELL_SPARK_MS } from '../src/presentation/baubleBreakTiming';

const opening: Shift = { axis: 'row', index: 2, offset: 1 };

function fixture(reduced: boolean, attempt = createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION), christmas = false) {
  const playback = new CampaignPlayback(attempt, () => true, () => {}, reduced);
  const scene = new Container();
  const board = scene.addChild(new Container());
  const slots = attempt.goals.map(goal => ({
    icon: scene.addChild(goal.color ? new Sprite(Texture.WHITE) : new Container()),
    count: scene.addChild(new Container()), check: scene.addChild(new Graphics()),
  }));
  const feedback = new CollectionFeedback(slots, reduced, christmas);
  scene.addChild(feedback.hudFx);
  playback.observePresentation(feedback);
  return { attempt, playback, feedback, board, slots };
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
  it('gives ordinary Key hits fourteen particles and a longer fade without changing Bell, ice, or reduced motion', () => {
    function measure(source: 'crossburst' | 'bomb', reduced = false, locked = false) {
      const { attempt, feedback, board: view } = fixture(reduced);
      const { board, event } = clearWave('density', ['green']);
      feedback.start(attempt, attempt);
      const piece = { ...event.removed[0], locked };
      feedback.strikeHits(board, event, [{ piece, cell: { row: 0, column: 0 }, atMs: 100, source, dx: 1, dy: 0 }]);
      const emitted = new Set<Container>();
      let start = -1;
      let end = 0;
      for (let age = 0; age <= 800; age += 2) {
        feedback.draw(view);
        for (const particle of feedback.boardFx.children) {
          if (!particle.visible || particle.alpha < .05 || !particle.label.startsWith('collection-') ||
            particle.label === 'collection-impacts') continue;
          emitted.add(particle);
          if (start < 0) start = age;
          end = age;
        }
        feedback.advance(2);
      }
      return { count: emitted.size, start, span: end - start };
    }
    const bell = measure('bomb');
    const key = measure('crossburst');
    expect(bell.count).toBe(9);
    expect(key.count).toBe(14);
    expect(key.start).toBe(SHELL_SPARK_MS);
    expect(key.span - bell.span).toBeGreaterThanOrEqual(100);
    expect(key.span - bell.span).toBeLessThanOrEqual(150);
    expect(measure('crossburst', false, true)).toEqual({ ...bell, start: 0 });
    expect(measure('crossburst', true)).toEqual(measure('bomb', true));
    expect(measure('crossburst', true).count).toBe(1);
  });

  it('keeps shell sparks on the split beat and credits each timed hit on particle arrival', () => {
    const opening = createCampaignAttempt(1);
    const attempt: CampaignAttempt = { ...opening, goals: [
      { color: 'red', target: 3, collected: 0 }, { kind: 'stars', target: 1, collected: 0 },
      { kind: 'points', target: 400, collected: 0 },
    ] };
    const { feedback, board: view, slots } = fixture(false, attempt);
    slots[0].icon.position.set(32, 24);
    slots[1].icon.position.set(94, 24);
    slots[0].count.position.set(32, 42);
    slots[1].count.position.set(94, 42);
    const committed = settled(attempt, [3, 1, 400]);
    const { board, event } = clearWave('hit', ['red', 'red', 'red'], 400);
    const first = { piece: event.removed[0], cell: { row: 0, column: 0 }, atMs: 100, source: 'crossburst', dx: 1, dy: 0 } as const;
    const second = { piece: event.removed[1], cell: { row: 0, column: 1 }, atMs: 160, source: 'crossburst', dx: 1, dy: 0 } as const;
    const goals = () => feedback.view(attempt).goals.map(goal => goal.collected);
    const counterScales = () => slots.map(({ count }) => count.scale.y);
    feedback.start(attempt, committed);
    feedback.strikeHits(board, event, [first]);
    feedback.draw(view);
    const visible = () => feedback.boardFx.children.filter(node => node.visible && node.label === 'collection-shell-shard').length;
    expect(visible()).toBe(0);
    feedback.strikeHits(board, event, [first]);
    feedback.draw(view);
    expect(visible()).toBe(0);
    expect(goals()).toEqual([0, 0, 0]);

    feedback.advance(60);
    feedback.strikeHits(board, event, [second]);
    feedback.clear(board, event);
    feedback.clear(board, event);
    feedback.draw(view);
    expect(goals()).toEqual([0, 0, 400]);
    expect(counterScales()).toEqual([1, 1, 1]);
    feedback.advance(SHELL_SPARK_MS - 61);
    feedback.draw(view);
    expect(visible()).toBe(0);
    feedback.advance(1);
    feedback.draw(view);
    expect(visible()).toBe(8);
    feedback.advance(454 - SHELL_SPARK_MS);
    feedback.draw(view);
    expect(goals()).toEqual([0, 0, 400]);
    expect(counterScales()).toEqual([1, 1, 1]);
    const flights = feedback.hudFx.children.filter(n => n.label === 'collection-particle' && n.visible);
    for (const { icon } of slots.slice(0, 2)) {
      expect(flights.some(mote => Math.hypot(mote.x - icon.x, mote.y - icon.y) < 1)).toBe(true);
    }
    feedback.advance(1);
    feedback.draw(view);
    expect(goals()).toEqual([1, 1, 400]);
    expect(counterScales()).toEqual([1, 1, 1]);
    expect(feedback.hudFx.children.filter(n => n.label === 'collection-slot-pulse' && n.visible)).toHaveLength(2);
    feedback.advance(34);
    feedback.draw(view);
    expect(counterScales()).toEqual([1, 1, 1]);
    feedback.advance(26);
    feedback.draw(view);
    expect(goals()).toEqual([2, 1, 400]);
    expect(counterScales()).toEqual([1, 1, 1]);
    feedback.advance(34);
    feedback.draw(view);
    expect(counterScales()).toEqual([1, 1, 1]);
    feedback.advance(184);
    feedback.draw(view);
    expect(goals()).toEqual([3, 1, 400]);
    feedback.advance(150);
    feedback.draw(view);
    expect(counterScales()).toEqual([1, 1, 1]);
  });

  it('keeps the number steady through impacts, motion preference changes and effect removal', () => {
    const { attempt, feedback, board, slots } = fixture(false);
    const count = slots[0].count;
    feedback.start(attempt, settled(attempt, [2]));
    const wave = clearWave('red', ['red', 'red']);
    feedback.clear(wave.board, wave.event);
    feedback.advance(SHELL_SPARK_MS + 455);
    feedback.advance(34);
    feedback.draw(board);
    expect(count.scale.y).toBe(1);

    feedback.draw(board, true);
    expect([count.scale.x, count.scale.y]).toEqual([1, 1]);
    feedback.draw(board, false);
    expect(count.scale.y).toBe(1);

    feedback.advance(34);
    feedback.advance(34);
    feedback.draw(board);
    expect(count.scale.y).toBe(1);
    feedback.hudFx.removeFromParent();
    expect([count.scale.x, count.scale.y]).toEqual([1, 1]);
  });

  it.each(['crossburst', 'color-sweep'] as const)('keeps the reduced-motion %s win gated until the batch clear', kind => {
    const { attempt, feedback } = fixture(true);
    const committed: CampaignAttempt = { ...settled(attempt, [3]), outcome: { status: 'won' } };
    const wave = clearWave('winning-hit', ['red', 'red', 'red']);
    const event: ResolutionEvent = { ...wave.event, boosterBlasts: [{ kind, origin: { row: 0, column: 0 }, cells: [] }] };
    feedback.start(attempt, committed, [event]);
    feedback.strikeHits(wave.board, event, event.removed.map((piece, column) => ({
      piece, cell: { row: 0, column }, atMs: 100, source: kind, dx: 1, dy: 0,
    })));
    feedback.advance(90);
    expect(feedback.view(attempt).goals[0].collected).toBe(3);
    expect(feedback.winAge).toBeUndefined();
    expect(feedback.waitingForWin).toBe(true);
    feedback.clear(wave.board, event);
    expect(feedback.winAge).toBe(0);
    feedback.advance(2000);
    expect(feedback.waitingForWin).toBe(false);
  });

  it.each([false, true])('credits the clear once and gates a fresh win (reduced motion %s)', reduced => {
    const { attempt, playback, feedback, board, slots } = fixture(reduced);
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
      if (reduced) expect(slots[0].count.scale.y).toBe(1);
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
    expect(goals(first)).toEqual([0, 0, 200, 0]);

    feedback.advance(285);
    const second = settled(first, [4, 2, 500, 3]);
    feedback.start(first, second);
    const more = clearWave('second', ['red', 'red', 'blue'], 300);
    feedback.clear(more.board, more.event);
    expect(goals(second)).toEqual([0, 0, 500, 0]);
    feedback.advance(250);
    feedback.draw(board);
    expect(goals(second)).toEqual([1, 0, 500, 1]);
    const pickups = feedback.hudFx.children.filter(node => node.visible && node.label === 'collection-particle');
    expect(pickups.filter(node => node.getChildByLabel('collection-pickup-bauble')?.visible)).toHaveLength(4);
    expect(pickups.filter(node => node.getChildByLabel('collection-pickup-star')?.visible)).toHaveLength(2);
    feedback.advance(70);
    expect(goals(second)).toEqual([2, 0, 500, 1]);
    feedback.advance(50);
    expect(goals(second)).toEqual([2, 1, 500, 2]);
    feedback.advance(280);
    expect(feedback.view(second)).toBe(second);
    expect(feedback.view(second).goals.map(goal => Math.min(goal.target, goal.collected))).toEqual([3, 2, 500, 3]);
  });

  it.each([1, 3])('carries intact goal art with a tapered, bounded trail on cascade %i', cascade => {
    const { attempt, feedback, board: view, slots } = fixture(false);
    const { board, event } = clearWave('pickup', ['red']);
    const committed = settled(attempt, [1]);
    feedback.start(attempt, committed);
    feedback.clear(board, { ...event, cascade });
    const active = (label: string) => feedback.hudFx.children.filter(node => node.visible && node.label === label);
    feedback.advance(SHELL_SPARK_MS + 45 + 190);
    feedback.draw(view);
    const pickup = active('collection-particle')[0];
    const bauble = pickup.getChildByLabel('collection-pickup-bauble') as Sprite;
    expect(bauble.visible).toBe(true);
    expect(bauble.texture).toBe((slots[0].icon as Sprite).texture);
    expect(bauble.width).toBeGreaterThan(32);
    expect(pickup.children.filter(node => node.visible && node.label === 'collection-pickup-trail')).toHaveLength(cascade === 1 ? 4 : 6);
    const ribbon = pickup.children.filter(node => node.visible && node.label === 'collection-pickup-ribbon');
    expect(ribbon).toHaveLength(5);
    expect(ribbon.map(node => node.scale.y)).toEqual([...ribbon.map(node => node.scale.y)].sort((a, b) => b - a));
    expect(pickup.getChildByLabel('collection-pickup-glimmer')?.visible).toBe(true);
    expect(feedback.view(attempt).goals[0].collected).toBe(0);
    feedback.advance(220);
    feedback.draw(view);
    expect(active('collection-particle')).toHaveLength(0);
    expect(active('collection-pickup-contact')).toHaveLength(cascade === 1 ? 6 : 8);
    expect(feedback.view(attempt).goals[0].collected).toBe(1);
    expect(slots[0].count.scale.x).toBe(1);
    feedback.advance(174);
    feedback.draw(view);
    expect(active('collection-pickup-contact')).toHaveLength(0);
  });

  it('borrows the star objective texture for the flight without changing the pickup size or owning the atlas', () => {
    const texture = new Texture({ source: new TextureSource({ width: 66, height: 66 }) });
    const scene = new Container();
    const icon = scene.addChild(new Sprite({ texture, label: 'campaign-star-badge' }));
    const feedback = new CollectionFeedback([{ icon, count: scene.addChild(new Container()), check: new Graphics() }], false);
    scene.addChild(feedback.hudFx);
    const attempt = createCampaignAttempt(35);
    const { board, event } = clearWave('satin-star', ['cyan']);
    feedback.start(attempt, settled(attempt, [1]));
    feedback.clear(board, event);
    feedback.advance(SHELL_SPARK_MS + 220);
    feedback.draw(scene);
    const pickup = feedback.hudFx.children.find(node => node.visible && node.label === 'collection-particle')!;
    const star = pickup.getChildByLabel('collection-pickup-star') as Sprite;
    expect(star.texture).toBe(icon.texture);
    expect(star.width).toBeGreaterThan(39);
    expect(star.width).toBeLessThanOrEqual(47);
    scene.destroy({ children: true });
    expect(texture.destroyed).toBe(false);
    texture.destroy(true);
  });

  it.each([false, true])('starts a fresh win only after the final ordinary star delivery (reduced motion %s)', reduced => {
    const opening = createCampaignAttempt(1);
    const attempt: CampaignAttempt = { ...opening, goals: [{ kind: 'stars', target: 1, collected: 0 }] };
    const { feedback, board: view } = fixture(reduced, attempt);
    const committed: CampaignAttempt = { ...settled(attempt, [1]), outcome: { status: 'won' } };
    const { board, event } = clearWave('win-star', ['blue']);
    feedback.start(attempt, committed);
    feedback.clear(board, event);
    feedback.advance(reduced ? 89 : SHELL_SPARK_MS + 454);
    feedback.draw(view);
    const pickup = feedback.hudFx.children.find(node => node.visible && node.label === 'collection-particle');
    expect(!!pickup?.getChildByLabel('collection-pickup-star')?.visible).toBe(!reduced);
    expect(feedback.view(committed).goals[0].collected).toBe(0);
    expect(feedback.winAge).toBeUndefined();
    feedback.advance(1);
    feedback.draw(view);
    expect(feedback.view(committed).goals[0].collected).toBe(1);
    expect(feedback.waitingForWin).toBe(true);
    expect(feedback.winAge).toBe(0);
    expect(feedback.hudFx.children.some(node => node.visible && node.label === 'collection-pickup-contact')).toBe(!reduced);
    expect(feedback.hudFx.children.some(node => node.visible && node.label === 'collection-slot-pulse')).toBe(true);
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
    const won = attemptCampaignShift(createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION), opening);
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

it.each([false, true])('uses the final winning clear as the Christmas origin and settles once (reduced = %s)', reduced => {
  const { attempt, playback, feedback, board } = fixture(reduced, createCampaignAttempt(1, LEGACY_CAMPAIGN_REVISION), true);
  const move = attemptCampaignShift(attempt, opening);
  if (!move.accepted) throw new Error('Expected winning swipe');
  playback.replay(move, opening);
  let first = undefined as typeof feedback.christmasClear;
  let age = 0;
  while (playback.replaying && age < 4000) {
    playback.update(5); age += 5; feedback.draw(board);
    if (!first && feedback.christmasClear) first = feedback.christmasClear;
  }
  expect(first?.points).toHaveLength(3);
  expect(new Set(first?.points.map(p => p.x + ':' + p.y)).size).toBe(3);
  expect(feedback.christmasAge).toBeGreaterThanOrEqual(reduced ? 180 : 1240);
  expect(feedback.waitingForWin).toBe(false);
  expect(feedback.takeWinRibbon()).toBeUndefined();
  expect(playback.state).toBe(move.state);
  expect(playback.replaying).toBe(false);
});
