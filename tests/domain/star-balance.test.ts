import { expect,it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { STAR_LEVEL_TUNING } from '../../src/domain';
import { simulateStarBalance } from './star-balance-simulation';
it('observes bounded lock/star/level cadence under the same deterministic chooser', {timeout:120000},()=>{
  if(process.env.CAPTURE_LOCK_QUEUE) {if(process.env.CAPTURE_LOCK_QUEUE!=='after') throw new Error('Before capture is immutable');writeFileSync('tests/domain/lock-queue-'+process.env.CAPTURE_LOCK_QUEUE+'.json',JSON.stringify(simulateStarBalance(9,20,200),null,2)+'\n');return;}
  const tier=process.env.CAPTURE_STAR_TIER;
  if(tier && tier !== 'after') throw new Error('The flat-three before capture is immutable historical evidence');
  if(tier) {
    const observation={cadence:STAR_LEVEL_TUNING.spawnEveryMovesByLevel,starCap:STAR_LEVEL_TUNING.starCap,allocation:'Newly created refill identities only',...simulateStarBalance(9,20,200)};
    writeFileSync('tests/domain/star-tier-after.json',JSON.stringify(observation,null,2)+'\n');
    return;
  }
  if(process.env.CAPTURE_STAR_RARITY) throw new Error('Rarity captures are immutable historical evidence; use CAPTURE_STAR_TIER=after');
  const capture=process.env.CAPTURE_STAR_BALANCE==='1';
  const seedCount=capture?50:10,maxMoves=capture?100:60;
  const observations=[simulateStarBalance(8,seedCount,maxMoves),simulateStarBalance(9,seedCount,maxMoves)];
  const current=observations[1];
  expect(current.spawned).toBeGreaterThan(0);expect(current.collected).toBeGreaterThan(0);expect(current.levelUps).toBeGreaterThan(0);
  expect(current.locks).toBeGreaterThan(0);expect(current.spawned).toBeLessThanOrEqual(current.acceptedMoves);
  expect(Object.values(current.finalLevels).reduce((n,count)=>n+count,0)).toBe(seedCount);
  if(capture) writeFileSync('tests/domain/star-balance-observations.json',JSON.stringify({method:'Uniform seeded legal-move chooser; natural game over; historical 8-color control vs star-led 9-color Classic. Observations, not human-quality proof.',observations},null,2)+'\n');
});
