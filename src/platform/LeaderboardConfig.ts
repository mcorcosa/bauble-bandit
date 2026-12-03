export const FACEBOOK_LEADERBOARD_NAME = 'Penguin Pop Party High Scores';

/** Facebook has a contextual board; standalone builds keep their local records source. */
export function configuredLeaderboardName(isFacebook: boolean): string | undefined {
  return isFacebook ? FACEBOOK_LEADERBOARD_NAME : undefined;
}
