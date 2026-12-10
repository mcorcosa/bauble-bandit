import { Container, Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { attemptCampaignShift, createCampaignAttempt, type Shift } from '../src/domain';
import { CollectionFeedback } from '../src/presentation/CollectionFeedback';

const opening: Shift = { axis: 'row', index: 2, offset: 1 };

function fixture(reduced: boolean) {
  const attempt = createCampaignAttempt(1);
  const playback = new CampaignPlayback(attempt, () => true, () => {}, reduced);
  const scene = new Container();
  const board = scene.addChild(new Container());
  const icon = scene.addChild(new Container());
  const count = scene.addChild(new Container());
  const check = scene.addChild(new Graphics());
  const feedback = new CollectionFeedback([{ icon, count, check }], reduced);
  scene.addChild(feedback.hudFx);
  playback.observePresentation(feedback);
  return { attempt, playback, feedback, board };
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
    let priorFlight = false;
    let creditedAt: number | undefined;
    while (playback.replaying && ms < 3000) {
      playback.update(5);
      ms += 5;
      feedback.draw(board);
      const displayed = feedback.view(playback.state);
      const flight = feedback.hudFx.children.some(node => node.visible && node.label === 'collection-particle');
      if (displayed.goals[0].collected === 3) creditedAt ??= reduced ? 0 : ms;
      if (priorFlight && !flight) finalArrival = ms;
      if (flight) {
        flew = true;
        expect(displayed.goals[0].collected).toBe(3);
        expect(displayed.movesRemaining).toBe(3);
      }
      if (playback.replaying) expect(playback.begin(1, 2, 2)).toBe(false);
      priorFlight = flight;
    }

    expect(flew).toBe(!reduced);
    expect(creditedAt).toBeDefined();
    if (!reduced) expect(creditedAt!).toBeLessThan(finalArrival);
    expect(ms - finalArrival).toBeGreaterThanOrEqual(995);
    expect(ms - finalArrival).toBeLessThanOrEqual(1005);
    expect(playback.state).toBe(move.state);
    expect(feedback.view(playback.state).goals[0].collected).toBe(3);
    expect(playback.replaying).toBe(false);
  });

  it('presents a loaded win immediately', () => {
    const won = attemptCampaignShift(createCampaignAttempt(1), opening);
    if (!won.accepted) throw new Error('The authored opening shift must win');
    const playback = new CampaignPlayback(won.state, () => true, () => {});
    const feedback = new CollectionFeedback([], false);
    playback.observePresentation(feedback);
    expect(playback.replaying).toBe(false);
    expect(feedback.view(playback.state)).toBe(won.state);
    expect(playback.begin(1, 2, 2)).toBe(false);
  });
});
