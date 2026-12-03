import { afterEach, expect, it, vi } from 'vitest';
import { newGameSeed } from '../src/application/newGameSeed';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('uses full uint32 crypto draws unchanged, including zero and the maximum', () => {
  const values = [0, 0xffffffff, 72];
  const getRandomValues = vi.fn((buffer: Uint32Array) => { buffer[0] = values.shift()!; return buffer; });
  vi.stubGlobal('crypto', { getRandomValues });
  expect([newGameSeed(), newGameSeed(), newGameSeed()]).toEqual([0, 0xffffffff, 72]);
  expect(getRandomValues).toHaveBeenCalledTimes(3);
  expect(getRandomValues.mock.calls.every(([buffer]) => buffer instanceof Uint32Array && buffer.length === 1)).toBe(true);
});

it.each([undefined, { getRandomValues: () => { throw new Error('unavailable'); } }])('falls back to varying nonzero uint32s when crypto is unavailable', crypto => {
  vi.stubGlobal('crypto', crypto); vi.spyOn(Date, 'now').mockReturnValue(0); vi.stubGlobal('performance', { now: () => 0 });
  const a = newGameSeed(), b = newGameSeed();
  expect(a).not.toBe(b);
  for (const seed of [a, b]) { expect(Number.isInteger(seed)).toBe(true); expect(seed).toBeGreaterThan(0); expect(seed).toBeLessThanOrEqual(0xffffffff); }
});
