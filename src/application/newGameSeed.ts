let fallbackCounter = 0;

/** One unbiased uint32 draw per game; zero is valid domain input. */
export function newGameSeed(): number {
  try {
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    // Legacy/unavailable crypto only: vary rapid starts without Math.random.
    fallbackCounter = (fallbackCounter + 1) >>> 0;
    return ((Date.now() ^ Math.floor((globalThis.performance?.now() ?? 0) * 1000)) + fallbackCounter) >>> 0 || 1;
  }
}
