import { advanceDirector, applyPressure, attemptShift, createGame, legalMoves, nextRandom } from '../../src/domain';
import { isLockPlacementEligible } from '../../src/domain/lock-eligibility';
import { BALANCE_CHOOSER_SALT, BALANCE_SEED_SOURCE } from './balance-simulation';

/** Capture multiple horizons from one run per seed, preserving the established chooser. */
export function simulateLockBalance(seedCount = 200, horizons: readonly number[] = [30, 100]) {
  if (!Number.isSafeInteger(seedCount) || seedCount < 1 || !horizons.length || horizons.some(n => !Number.isSafeInteger(n) || n < 1)) throw new Error('Invalid simulation horizons');
  const totals = horizons.map(maxMoves => ({ maxMoves, acceptedMoves: 0, eligibleMoves: 0, lockPlacements: 0, pressureReadySkillfulMoves: 0, skillDeferrals: 0, otherReadySkillfulDeferrals: 0, terminalGames: 0, comboMoves: 0, cascadeTotal: 0 }));
  let source = BALANCE_SEED_SOURCE;
  for (let sample = 0; sample < seedCount; sample++) {
    source = nextRandom(source).seed;
    let game = createGame(source, undefined, { maxColors: 8 }), chooser = (source ^ BALANCE_CHOOSER_SALT) >>> 0;
    for (let turn = 0; turn < Math.max(...horizons) && !game.gameOver; turn++) {
      const moves = legalMoves(game.board), random = nextRandom(chooser); chooser = random.seed;
      const result = attemptShift(game, moves[Math.floor(random.value * moves.length)]);
      if (!result.accepted) throw new Error('Legal move was rejected');
      const clears = result.events.filter(e => e.type === 'clear');
      const eligible = isLockPlacementEligible(clears.map(e => e.score!));
      const lockPlacements = result.events.filter(e => e.type === 'lock').length;
      const advanced = advanceDirector(game.director);
      const pending = applyPressure(advanced.director, {
        totalCleared: clears.reduce((sum, e) => sum + e.removed.length, 0),
        cascadeCount: clears.length,
        locksCleared: clears.reduce((sum, e) => sum + e.removed.filter(p => p.locked).length, 0),
      });
      // Count threshold/grace/cap-ready skillful moves; safety is deliberately not
      // attempted for ineligible moves, so this is not a claim every one could lock.
      const lockedCountAfterClears = Object.values(result.state.board.pieces).filter(p => p.locked).length - lockPlacements;
      const skillfulPending = !eligible && advanced.placementAllowed && pending.lockTarget !== null && pending.pressure >= pending.lockTarget && lockedCountAfterClears < pending.lockCap;
      const eligibilityEnforced = 'lockEligible' in result;
      if (lockPlacements > 1) throw new Error('Invalid placement count');
      if (eligibilityEnforced && result.lockEligible !== eligible) throw new Error('Incorrect eligibility result');
      if (eligibilityEnforced && !eligible && lockPlacements) throw new Error('Lock placed after skillful clear');
      for (const total of totals) if (turn < total.maxMoves) {
        total.acceptedMoves++; total.eligibleMoves += Number(eligible); total.lockPlacements += lockPlacements;
        total.pressureReadySkillfulMoves += Number(skillfulPending);
        total.skillDeferrals += Number(skillfulPending && lockPlacements === 0 && eligibilityEnforced);
        total.otherReadySkillfulDeferrals += Number(skillfulPending && lockPlacements === 0 && !eligibilityEnforced);
        total.comboMoves += Number(result.cascades >= 2); total.cascadeTotal += result.cascades;
      }
      game = result.state;
    }
    for (const total of totals) if (game.gameOver && game.director.acceptedMoves <= total.maxMoves) total.terminalGames++;
  }
  return totals.map(total => ({
    seedSource: BALANCE_SEED_SOURCE, chooserSalt: BALANCE_CHOOSER_SALT, seedCount, ...total,
    eligibleRate: total.eligibleMoves / total.acceptedMoves,
    locksPerRun: total.lockPlacements / seedCount,
    locksPer100Moves: 100 * total.lockPlacements / total.acceptedMoves,
    gameOverRate: total.terminalGames / seedCount,
    comboRate: total.comboMoves / total.acceptedMoves,
    meanCascadeDepth: total.cascadeTotal / total.acceptedMoves,
  }));
}
