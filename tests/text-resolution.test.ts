import { Application, CanvasTextMetrics, Container, Text } from 'pixi.js';
import './pixi-filter-context';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PixiShell } from '../src/presentation/PixiShell';
import { GAME_OVER_HOLD_MS, PlaySession } from '../src/application/PlaySession';

beforeEach(() => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: String(text).length * Number(style.fontSize) * .6,
    height: Number(style.fontSize) * 1.2,
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
});
afterEach(() => vi.mocked(CanvasTextMetrics.measureText).mockRestore());

function fixture(width = 780, height = 1360, resolution = 1) {
  const listeners = new Set<{ resolutionChange(): void }>();
  const resolutionChange = {
    add: (listener: { resolutionChange(): void }) => listeners.add(listener),
    remove: (listener: { resolutionChange(): void }) => listeners.delete(listener),
    contains: (listener: { resolutionChange(): void }) => listeners.has(listener),
    emit: (_resolution: number) => { for (const listener of listeners) listener.resolutionChange(); },
  };
  const stage = new Container(), renderer = Object.assign(new EventEmitter(), { resolution, runners: { resolutionChange } });
  const screen = { width, height };
  const app = { stage, screen, renderer, ticker: { add: vi.fn(), remove: vi.fn() } } as unknown as Application;
  return { stage, screen, renderer, shell: new PixiShell(app) };
}
function texts(container: Container): Text[] {
  return container.children.flatMap(child => child instanceof Text ? [child] : child instanceof Container ? texts(child) : []);
}
function expectResolution(f: ReturnType<typeof fixture>, expected: number) {
  const labels = texts(f.stage);
  expect(labels.length).toBeGreaterThan(3);
  for (const label of labels) {
    expect(label.resolution ?? f.renderer.resolution, `${label.text} raster density`).toBe(expected);
  }
}

it('rasterizes real shell labels and nested button text at the enlarged logical layout scale', () => {
  const f = fixture();
  f.shell.menu(() => {}, () => {});
  expect(f.stage.children[0].scale.x).toBe(2);
  expectResolution(f, 2);
  expect(texts(f.stage).some(text => text.text === 'Bye Bye Baubles')).toBe(true);
  f.shell.destroy();
});

it('updates existing text on resize/DPI changes and applies the current density to later HUD/overlay text', () => {
  const f = fixture(390, 680);
  f.shell.menu(() => {}, () => {});
  expectResolution(f, 1);
  f.renderer.resolution = 2; f.renderer.runners.resolutionChange.emit(2);
  expectResolution(f, 2);
  f.screen.width = 780; f.screen.height = 1360; f.renderer.resolution = 2;
  f.renderer.emit('resize');
  expectResolution(f, 4);
  const session = new PlaySession({ ...new PlaySession().state, gameOver: true });
  session.update(GAME_OVER_HOLD_MS);
  f.shell.board(session, () => {}, () => {}, () => {});
  expect(texts(f.stage).some(text => text.text === 'No moves left')).toBe(true);
  expectResolution(f, 4);
  f.screen.width = 390; f.screen.height = 680; f.renderer.resolution = 1;
  f.renderer.emit('resize');
  expectResolution(f, 1);
  f.shell.destroy();
  expect(f.renderer.runners.resolutionChange.contains(f.shell)).toBe(false);
});

it('bounds text texture density on extreme high-DPI viewports while retaining fractional responsive sizing', () => {
  const f = fixture(3900, 6800, 2);
  f.shell.menu(() => {}, () => {});
  expectResolution(f, 4);
  f.screen.width = 585; f.screen.height = 1020; f.renderer.resolution = 1;
  f.renderer.emit('resize');
  expect(f.stage.children[0].scale.x).toBe(1.5);
  expectResolution(f, 2);
  f.shell.destroy();
});
