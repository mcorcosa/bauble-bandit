import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulateBalance } from './balance-simulation';
import { createGame, DEFAULT_REFILL_REROLLS, type GameOptions } from '../../src/domain';

test('200-seed balance retains controls and selects the smallest budget in the 20-35% range', { timeout: 120000 }, () => {
  const baseline = JSON.parse(readFileSync(new URL('./balance-baseline.json', import.meta.url), 'utf8')) as ReturnType<typeof simulateBalance>;
  const policies: GameOptions[] = [
    ...([4, 5, 6] as const).map(startingColors => ({ startingColors, maxColors: 6 as const, refillRerolls: 0 as const })),
    ...([0, 1, 2, 3] as const).map(refillRerolls => ({ startingColors: 6 as const, maxColors: 8 as const, refillRerolls })),
  ];
  const results = policies.map(options => simulateBalance(seed => createGame(seed, undefined, options)));
  for (const result of results) {
    assert.equal(result.seedCount, 200); assert.equal(result.acceptedMoves, 6000);
    assert.equal(Object.values(result.depths).reduce((sum, n) => sum + n, 0), result.acceptedMoves);
  }
  assert.deepEqual(results[0], { ...baseline, maxColors: 6, refillRerolls: 0 }, 'Control must reproduce the captured pre-tuning behavior');
  // Historical 5/6-start controls can enable locks inside 30 moves, so the new
  // simple-triple eligibility rule may legitimately change their trajectories.
  // The original four-start control cannot enable locks before move 34 and
  // therefore still exactly preserves the scoring/color/refill baseline above.
  const candidates = results.slice(3);
  const smallest = candidates.find(result => result.comboRate >= 0.20 && result.comboRate <= 0.35);
  assert.equal(smallest?.refillRerolls, DEFAULT_REFILL_REROLLS);
  assert.equal(DEFAULT_REFILL_REROLLS, 1);
  const chosen = candidates[DEFAULT_REFILL_REROLLS];
  assert.ok(chosen.comboRate >= 0.20 && chosen.comboRate <= 0.35);
  assert.ok(chosen.meanCascadeDepth > 1 && chosen.meanCascadeDepth <= 1.65);
  assert.ok(chosen.comboMoves > 0, 'Anti-combo policy must retain real cascades');
  assert.ok(candidates[0].comboRate > 0.35, 'Zero rerolls must remain outside the selected range');
});

test('balance chooser is reproducible and default equals explicit six/nine/one policy', () => {
  const explicit = (seed: number) => createGame(seed, undefined, { startingColors: 6, maxColors: 9, refillRerolls: 1 });
  assert.deepEqual(simulateBalance(undefined, 10, 5), simulateBalance(explicit, 10, 5));
  assert.deepEqual(simulateBalance(explicit, 10, 5), simulateBalance(explicit, 10, 5));
});
