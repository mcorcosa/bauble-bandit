import { expect, test } from 'vitest';
import { campaignClearReward } from '../src/application/CampaignReward';

test('calculates the full first-clear reward even when the last move wins', () => {
  expect(campaignClearReward(4_200, 0)).toEqual({ coins: 28, scoreCoins: 8, moveCoins: 0 });
  expect(campaignClearReward(125_999, 13)).toEqual({ coins: 297, scoreCoins: 251, moveCoins: 26 });
});

test('adds one coin at each complete 500 points and two coins per unused move', () => {
  expect([0, 499, 500, 999, 1_000].map(score => campaignClearReward(score, 0).coins)).toEqual([20, 20, 21, 21, 22]);
  expect([0, 1, 2, 3].map(moves => campaignClearReward(1_000, moves).coins)).toEqual([22, 24, 26, 28]);
});
