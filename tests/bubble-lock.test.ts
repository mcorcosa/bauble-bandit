import { expect, it } from 'vitest';
import { paintBubbleLock } from '../src/presentation/BubbleArt';

it('draws a substantially larger centered translucent padlock, without an opaque bottom badge', () => {
  const shapes: { bounds: number[]; alpha: number }[] = [];
  let alpha = 1; const stack: number[] = [];
  const context = {
    get globalAlpha() { return alpha; }, set globalAlpha(value: number) { alpha = value; },
    save: () => { stack.push(alpha); }, restore: () => { alpha = stack.pop()!; },
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, fill: () => {}, stroke: () => {},
    arc: (x: number, y: number, radius: number) => { shapes.push({ bounds: [x-radius,y-radius,x+radius,y+radius], alpha }); },
    roundRect: (x: number, y: number, width: number, height: number) => { shapes.push({ bounds: [x,y,x+width,y+height], alpha }); },
  } as unknown as CanvasRenderingContext2D;
  paintBubbleLock(context);
  const symbol = shapes.filter(shape => shape.alpha < 1);
  expect(symbol.length).toBeGreaterThan(1);
  const left = Math.min(...symbol.map(s => s.bounds[0])), top = Math.min(...symbol.map(s => s.bounds[1]));
  const right = Math.max(...symbol.map(s => s.bounds[2])), bottom = Math.max(...symbol.map(s => s.bounds[3]));
  expect([(left+right)/2,(top+bottom)/2]).toEqual([64,64]);
  expect(right-left).toBeGreaterThan(8*3); expect(bottom-top).toBeGreaterThan(10*3);
  expect(symbol.every(shape => shape.alpha > 0 && shape.alpha < 0.5)).toBe(true);
  // Only the thin enclosing ring is painted outside the translucent symbol group.
  expect(shapes.filter(shape => shape.alpha === 1).map(shape => shape.bounds)).toEqual([[6,6,122,122]]);
  expect(context.globalAlpha).toBe(1);
});
