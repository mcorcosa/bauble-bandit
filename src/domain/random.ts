/** xorshift32, with a fixed nonzero mapping for zero. */
export function nextRandom(seed: number): { readonly value: number; readonly seed: number } {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be a uint32');
  let x = seed || 0x9e3779b9;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  const next = x >>> 0;
  return { value: next / 0x100000000, seed: next };
}
