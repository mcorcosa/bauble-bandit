import { expect, test } from 'vitest';
import { attemptCampaignShift, createCampaignAttempt, type CampaignAttempt, type Shift } from '../src/domain';
import { clearReaction, finishedOneShort, reactionPose, type BoardReaction } from '../src/presentation/catBoardReactions';

function shift(state: CampaignAttempt, axis: Shift['axis'], index: number, offset: number) {
  const result = attemptCampaignShift(state, { axis, index, offset });
  if (!result.accepted) throw new Error(result.reason);
  return result;
}

test('reads the displayed clears on the actual ice, cascade and booster chain practice boards', () => {
  const sequence = (result: ReturnType<typeof shift>) => result.events.filter(e => e.type === 'clear').map(clearReaction);
  expect(sequence(shift(createCampaignAttempt(21), 'column', 1, 1))).toEqual(['ice']);
  expect(sequence(shift(createCampaignAttempt(10), 'column', 1, -1))).toContain('combo');
  const opening = shift(createCampaignAttempt(9), 'column', 2, 1).state;
  const chain = shift(opening, 'row', 2, -1).state;
  expect(sequence(shift(chain, 'row', 3, -1))).toEqual(['chain', 'combo']);
  expect(sequence(shift(chain, 'row', 4, -1))).toEqual([undefined]);
});

test('one short requires a spent move, a still playable board, and exactly one outstanding item', () => {
  let state = createCampaignAttempt(2);
  for (const [axis, index, offset] of [['row',1,3], ['row',4,-1], ['column',3,-1], ['row',5,2]] as const) {
    const next = shift(state, axis, index, offset).state;
    expect(finishedOneShort(state, next)).toBe(false);
    state = next;
  }
  const last = shift(state, 'row', 3, 3).state;
  expect(finishedOneShort(state, last)).toBe(true);
  expect(finishedOneShort(last, last)).toBe(false);
  expect(finishedOneShort(state, {...last, outcome: {status:'won'}})).toBe(false);
});

test.each<[BoardReaction, string, string, number]>([
  ['ice', 'blink', 'bulb', 500], ['chain', 'bulb', 'clamp', 800],
  ['near-miss', 'pounce', 'pocket', 600], ['combo', 'pounce-right', 'milestone', 550],
])('%s anticipates, holds one registered face and settles', (name, entry, peak, hold) => {
  const previous = {expression:'doze', amount:.7} as const;
  expect(reactionPose(name,0,false,previous)).toEqual(previous);
  expect(reactionPose(name,110,false)?.expression).toBe(entry);
  expect(reactionPose(name,hold,false)).toEqual({expression:peak,amount:1});
  expect(reactionPose(name,1600,false)).toBeUndefined();
  expect(reactionPose(name,0,true)).toEqual({expression:peak,amount:1});
  expect(reactionPose(name,415,true)).toEqual(reactionPose(name,0,true));
  expect(reactionPose(name,425,true)).toBeUndefined();
});
