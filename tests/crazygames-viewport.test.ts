import { Application, CanvasTextMetrics, Container } from 'pixi.js';
import './pixi-filter-context';
import { EventEmitter } from 'node:events';
import { afterEach, expect, test, vi } from 'vitest';
import { watchCrazyGamesViewport } from '../src/platform/CrazyGamesViewport';
import { PixiShell } from '../src/presentation/PixiShell';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(CanvasTextMetrics.measureText)?.mockRestore?.();
});

test('watches both safe-area size and same-size inset shifts, and protects context menus only while active', () => {
  const root = new EventTarget() as unknown as Element;
  const body = {} as Element;
  const style = { paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' };
  const host = Object.assign(new EventTarget(), { getComputedStyle: () => style }) as unknown as Window;
  const callbacks: (() => void)[] = [];
  const observeResize = vi.fn(), observeMutation = vi.fn();
  const disconnectResize = vi.fn(), disconnectMutation = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(update: () => void) { callbacks.push(update); }
    observe = observeResize;
    disconnect = disconnectResize;
  });
  vi.stubGlobal('MutationObserver', class {
    constructor(update: () => void) { callbacks.push(update); }
    observe = observeMutation;
    disconnect = disconnectMutation;
  });
  const apply = vi.fn();
  const stop = watchCrazyGamesViewport(root, body, host, apply);
  try {
    expect(apply).toHaveBeenLastCalledWith({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(observeResize).toHaveBeenCalledWith(body);
    expect(observeMutation).toHaveBeenCalledWith(root, { attributes: true, attributeFilter: ['class', 'style'] });
    style.paddingLeft = '30px';
    style.paddingRight = '10px';
    callbacks[0]();
    expect(apply).toHaveBeenLastCalledWith({ top: 0, right: 10, bottom: 0, left: 30 });
    // The opposing sides trade pixels without changing content width.
    style.paddingLeft = '10px';
    style.paddingRight = '30px';
    callbacks[1]();
    expect(apply).toHaveBeenLastCalledWith({ top: 0, right: 30, bottom: 0, left: 10 });
    callbacks[0]();
    expect(apply).toHaveBeenCalledTimes(3);
    style.paddingTop = '22px';
    host.dispatchEvent(new Event('resize'));
    expect(apply).toHaveBeenLastCalledWith({ top: 22, right: 30, bottom: 0, left: 10 });
    const menu = new Event('contextmenu', { cancelable: true });
    root.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    const pointer = new Event('pointerdown', { cancelable: true });
    root.dispatchEvent(pointer);
    expect(pointer.defaultPrevented).toBe(false);
  } finally {
    stop();
    expect(disconnectResize).toHaveBeenCalledOnce();
    expect(disconnectMutation).toHaveBeenCalledOnce();
    const menu = new Event('contextmenu', { cancelable: true });
    root.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(false);
  }
});

test('the fullscreen Pixi scene fits the safe rectangle and follows shifted insets and renderer resize', () => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: String(text).length * Number(style.fontSize) * .6,
    height: Number(style.fontSize) * 1.2,
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const stage = new Container();
  const screen = { width: 900, height: 500 };
  const renderer = Object.assign(new EventEmitter(), { resolution: 1 });
  const render = vi.fn();
  const app = { stage, screen, renderer, render, ticker: { add: vi.fn(), remove: vi.fn() } } as unknown as Application;
  const shell = new PixiShell(app);
  try {
    shell.menu(() => {}, () => {});
    const content = stage.children[0];
    shell.setViewportInsets({ top: 20, right: 35, bottom: 50, left: 45 });
    expect([stage.x, stage.y]).toEqual([45, 20]);
    expect(content.scale.x).toBeCloseTo(430 / 680);
    expect(content.x).toBeCloseTo((820 - 390 * content.scale.x) / 2);
    shell.setViewportInsets({ top: 50, right: 45, bottom: 20, left: 35 });
    expect([stage.x, stage.y]).toEqual([35, 50]);
    expect(content.scale.x).toBeCloseTo(430 / 680);
    screen.width = 390; screen.height = 844;
    renderer.emit('resize');
    expect(content.scale.x).toBeCloseTo(310 / 390);
    expect(render).toHaveBeenCalledTimes(2);
  } finally {
    shell.destroy();
  }
});
