import { expect, it } from 'vitest';
import { WARM_COPY, WarmCompanionCopy } from '../src/presentation/WarmCompanionCopy';

it('rotates every compact pool deterministically without immediate repeats', () => {
  for (const kind of Object.keys(WARM_COPY) as (keyof typeof WARM_COPY)[]) {
    const a = new WarmCompanionCopy(), b = new WarmCompanionCopy();
    let previous = '';
    for (let i = 0; i < WARM_COPY[kind].length * 3; i++) {
      const text = a.next(kind);
      expect(text).toBe(b.next(kind)); expect(text).not.toBe(previous);
      expect(text.split('\n').length).toBeLessThanOrEqual(2);
      for (const line of text.split('\n')) expect(line.length).toBeLessThanOrEqual(22);
      previous = text;
    }
  }
});
it('rotates terminal support copy', () => {
  const copy = new WarmCompanionCopy();
  expect(copy.next('terminal')).toBe('What a run!');
  expect(copy.next('terminal')).toBe('Thanks for playing!');
});
