export const FIRST_CLEAR_BASE_COINS = 20;

export interface CampaignClearReward {
  readonly coins: number;
  readonly scoreCoins: number;
  readonly moveCoins: number;
}

/** Use the settled score, including combos, and the number of unspent moves on a first clear. */
export function campaignClearReward(score: number, movesRemaining: number): CampaignClearReward {
  const scoreCoins = Math.floor(score / 500);
  const moveCoins = movesRemaining * 2;
  return { coins: FIRST_CLEAR_BASE_COINS + scoreCoins + moveCoins, scoreCoins, moveCoins };
}
