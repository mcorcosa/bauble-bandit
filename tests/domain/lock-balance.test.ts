import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulateLockBalance } from './lock-balance-simulation';

test('200-seed lock policy preserves early balance and postpones ready skillful moves', { timeout: 120000 }, () => {
  const before = JSON.parse(readFileSync(new URL('./lock-balance-before.json', import.meta.url), 'utf8')) as ReturnType<typeof simulateLockBalance>;
  const recorded = JSON.parse(readFileSync(new URL('./lock-balance-after.json', import.meta.url), 'utf8')) as ReturnType<typeof simulateLockBalance>;
  const results = simulateLockBalance();
  assert.deepEqual(results, recorded);
  for (const key of ['acceptedMoves', 'eligibleMoves', 'lockPlacements', 'terminalGames', 'comboMoves', 'cascadeTotal'] as const) {
    assert.equal(results[0][key], before[0][key], `Initial 30 moves must preserve ${key}`);
  }
  const long = results[1];
  assert.ok(long.acceptedMoves > 10000);
  assert.ok(long.eligibleRate > 0 && long.eligibleRate < 1);
  assert.ok(long.lockPlacements > 0 && long.lockPlacements <= long.eligibleMoves);
  assert.ok(long.skillDeferrals > 0);
  assert.equal(long.skillDeferrals, long.pressureReadySkillfulMoves);
  assert.equal(long.otherReadySkillfulDeferrals, 0);
  assert.ok(long.gameOverRate < 1);
});
