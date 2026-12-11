import replays from './campaign-winning-replays.json';
import archive from './campaign-booster-revision-archive.json';
import starQuotaArchive from './campaign-star-quota-revision-archive.json';
import lateScoreArchive from './campaign-late-color-revision-archive.json';
import earlyScoreArchive from './campaign-early-color-revision-archive.json';
import moveBudgetArchive from './campaign-move-budget-archive.json';

const historicalBoosterProofs = new Map(archive.map(({ proof }) => [proof.level, proof]));
const revisionEightProofs = new Map(starQuotaArchive.map(proof => [proof.level, proof]));
const historicalLateScores = new Map(lateScoreArchive.map(proof => [proof.level, proof]));
const historicalEarlyScores = new Map(earlyScoreArchive.map(proof => [proof.level, proof]));
const historicalBudgets = new Map(moveBudgetArchive.map(({ proof }) => [proof.level, proof]));

export const beforeBudgetProof = (level: number) => historicalBudgets.get(level) ?? replays[level - 1];
export const beforeEarlyColorProof = (level: number) => historicalEarlyScores.get(level) ?? beforeBudgetProof(level);
export const beforeLateColorProof = (level: number) => historicalLateScores.get(level) ?? beforeEarlyColorProof(level);
export const beforeStarQuotaProof = (level: number) => revisionEightProofs.get(level) ?? beforeLateColorProof(level);
export const preBoostersProof = (level: number) => historicalBoosterProofs.get(level) ?? beforeStarQuotaProof(level);
