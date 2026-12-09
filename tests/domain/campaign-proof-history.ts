import replays from './campaign-winning-replays.json';
import archive from './campaign-booster-revision-archive.json';

const historicalBoosterProofs = new Map(archive.map(({ proof }) => [proof.level, proof]));

export const preBoostersProof = (level: number) => historicalBoosterProofs.get(level) ?? replays[level - 1];
