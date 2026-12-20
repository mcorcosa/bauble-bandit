import { expect, test } from 'vitest';
import { BoughPerformance } from '../src/presentation/BoughPerformance';

function rig() {
  const performance = new BoughPerformance();
  const values = new Map<string, number>();
  const paint = { draw(take: string, value: number) { values.set(take,value); } };
  const advance = (ms: number, reduced = false, outcome: 'playing'|'won'|'retry' = 'playing') => {
    for (let age=0; age<ms; age+=10) performance.update(paint,10,reduced,false,outcome);
  };
  return { performance, values, advance };
}

test('the blink opens into the original gaze and a board impact brings the gaze back', () => {
  const { performance, values, advance }=rig();
  advance(2190);
  expect(values.get('blink')).toBeGreaterThan(.9);
  advance(370);
  expect(values.get('blink')).toBe(0);
  performance.impact(true);
  advance(220);
  expect(values.get('watch')).toBeGreaterThan(.9);
  advance(1000);
  expect(values.get('ear')).toBe(0);
});

test('success releases through neutral into innocence and a retry settles into a frown', () => {
  const { values, advance }=rig();
  advance(500,false,'won');
  expect(values.get('proud')).toBe(1);
  advance(1200,false,'won');
  expect(values.get('innocent')).toBeCloseTo(.9);
  expect(values.get('proud')).toBe(0);
  advance(500,false,'retry');
  expect(values.get('sorry')).toBeCloseTo(.94);
});

test('reduced motion draws the static stage during play and a single held result face', () => {
  const { performance, values, advance }=rig();
  performance.impact(true);
  advance(2200,true);
  expect([...values.values()].every(value => value===0)).toBe(true);
  advance(1,true,'won');
  const held=[...values.entries()];
  advance(3000,true,'won');
  expect([...values.entries()]).toEqual(held);
});
