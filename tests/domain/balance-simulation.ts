import { attemptShift, createGame, legalMoves, nextRandom, type GameState } from '../../src/domain';

export const BALANCE_SEED_SOURCE = 0x726f7773;
export const BALANCE_CHOOSER_SALT = 0x43484f49;

/** Real domain play, independent seeded move chooser, natural termination, no rescue. */
export function simulateBalance(factory: (seed: number) => GameState = createGame, seedCount = 200, maxMoves = 30) {
  if (!Number.isSafeInteger(seedCount) || seedCount < 1 || !Number.isSafeInteger(maxMoves) || maxMoves < 1) throw new Error('Invalid simulation size');
  let source = BALANCE_SEED_SOURCE, acceptedMoves = 0, comboMoves = 0, cascadeTotal = 0, terminalGames = 0;
  const depths: Record<number, number> = {};
  let startingColors = 0, maxColors = 0, refillRerolls = 0;
  for (let sample = 0; sample < seedCount; sample++) {
    source = nextRandom(source).seed;
    let game = factory(source), chooser = (source ^ BALANCE_CHOOSER_SALT) >>> 0;
    startingColors = game.director.activeColors;
    maxColors = game.director.maxColors; refillRerolls = game.refillRerolls;
    for (let turn = 0; turn < maxMoves && !game.gameOver; turn++) {
      const moves = legalMoves(game.board);
      if (!moves.length) throw new Error('Nonterminal board has no moves');
      const random = nextRandom(chooser); chooser = random.seed;
      const result = attemptShift(game, moves[Math.floor(random.value * moves.length)]);
      if (!result.accepted) throw new Error('Legal move was rejected');
      acceptedMoves++;
      cascadeTotal += result.cascades;
      if (result.cascades >= 2) comboMoves++;
      depths[result.cascades] = (depths[result.cascades] ?? 0) + 1;
      game = result.state;
    }
    if (game.gameOver) terminalGames++;
  }
  return {
    seedSource: BALANCE_SEED_SOURCE, chooserSalt: BALANCE_CHOOSER_SALT,
    seedCount, maxMoves, startingColors, maxColors, refillRerolls, acceptedMoves, comboMoves, cascadeTotal, terminalGames,
    comboRate: comboMoves / acceptedMoves, meanCascadeDepth: cascadeTotal / acceptedMoves, depths,
  };
}
