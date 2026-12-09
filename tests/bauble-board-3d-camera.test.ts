import { Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
import { CampaignPlayback } from '../src/application/CampaignPlayback';
import { createCampaignAttempt, SIZE } from '../src/domain';
import { createBaubleBoardCamera, placeBaubleBoardPoint } from '../src/presentation/BaubleBoard3D';
import { BAUBLE_CAMERA, BAUBLE_PERSPECTIVE as projection, baubleSwipeScissor } from '../src/presentation/BaubleBoardPerspective';
import { BOARD_CELL as CELL, GAME_LAYOUT } from '../src/presentation/layout';

const EDGE = GAME_LAYOUT.board.width;

test('a moving lane can redraw less than half the board while covering its full projected run', () => {
  for (const axis of ['row', 'column'] as const) for (let index = 0; index < SIZE; index++) {
    const { left, top, right, bottom } = baubleSwipeScissor(projection, axis, index);
    expect((right - left) * (bottom - top)).toBeLessThan(EDGE ** 2 / 2);
    expect(Math.min(left, top)).toBeGreaterThanOrEqual(0);
    expect(Math.max(right, bottom)).toBeLessThanOrEqual(EDGE);
    const lane = (index + .5) * CELL;
    for (const cross of [lane - 26, lane + 26]) for (const along of [0, EDGE]) {
      const { x, y } = projection.project(axis === 'row' ? along : cross, axis === 'row' ? cross : along);
      expect(x).toBeGreaterThanOrEqual(left);
      expect(x).toBeLessThanOrEqual(right);
      expect(y).toBeGreaterThanOrEqual(top);
      expect(y).toBeLessThanOrEqual(bottom);
    }
  }
});

test('all cell centers round-trip and agree with the Three.js camera at tray, body, and badge depth', () => {
  const camera = createBaubleBoardCamera();
  expect(camera.isPerspectiveCamera).toBe(true);
  expect(camera.position.y).toBeLessThan(0);
  expect(camera.fov).toBeCloseTo(BAUBLE_CAMERA.fov);
  const position = new Vector3();
  const anchors = Array.from({ length: SIZE ** 2 }, (_, index) => [(index % SIZE + .5) * CELL, (Math.floor(index / SIZE) + .5) * CELL]);
  anchors.push([0, 0], [EDGE, EDGE], [-9, 2.5 * CELL], [3.5 * CELL, EDGE + 9]);
  for (const [x, y] of anchors) {
    const screen = projection.project(x, y);
    const recovered = projection.unproject(screen.x, screen.y);
    expect(recovered.x).toBeCloseTo(x, 8);
    expect(recovered.y).toBeCloseTo(y, 8);
    for (const z of [-32, 0, 15, 42, 44.2]) {
      placeBaubleBoardPoint(position, x, y, z);
      position.project(camera);
      expect((position.x + 1) * EDGE / 2).toBeCloseTo(screen.x, 8);
      expect((1 - position.y) * EDGE / 2).toBeCloseTo(screen.y, 8);
    }
  }
});

test('lane steps and wraps use projected edges, with a genuine taper and a near row that covers more pixels', () => {
  const laneWidth = (y: number) => projection.project(EDGE, y).x - projection.project(0, y).x;
  const ratio = laneWidth(CELL / 2) / laneWidth(EDGE - CELL / 2);
  expect(ratio).toBeGreaterThan(.88);
  expect(ratio).toBeLessThan(.93);
  for (const y of [0, CELL / 2, EDGE - CELL / 2, EDGE]) {
    const left = projection.project(CELL, y).x - projection.project(0, y).x;
    const right = projection.project(EDGE, y).x - projection.project(EDGE - CELL, y).x;
    expect(left).toBeCloseTo(right, 8);
    expect(left * SIZE).toBeCloseTo(laneWidth(y), 8);
    expect(projection.project(EDGE + 7, y).x - projection.project(7, y).x).toBeCloseTo(laneWidth(y), 8);
  }
  for (const x of [0, CELL / 2, EDGE - CELL / 2, EDGE]) {
    const top = projection.project(x, CELL).y - projection.project(x, 0).y;
    const bottom = projection.project(x, EDGE).y - projection.project(x, EDGE - CELL).y;
    expect(bottom).toBeGreaterThan(top);
    const wrapped = projection.project(x, -6);
    expect(projection.unproject(wrapped.x, wrapped.y).y).toBeCloseTo(-6, 8);
  }
});

test.each([
  { axis: 'row', index: 0, offset: 3, start: [3, 3], end: [3 + 3 * CELL, 3] },
  { axis: 'row', index: 5, offset: -3, start: [EDGE - 3, EDGE - 3], end: [EDGE - 3 - 3 * CELL, EDGE - 3] },
  { axis: 'column', index: 0, offset: -3, start: [3, EDGE - 3], end: [3, EDGE - 3 - 3 * CELL] },
  { axis: 'column', index: 5, offset: 3, start: [EDGE - 3, 3], end: [EDGE - 3, 3 + 3 * CELL] },
])('maps near-corner multi-cell $axis $index to its logical swipe', ({ axis, index, offset, start, end }) => {
  const submit = vi.fn();
  const playback = new CampaignPlayback(createCampaignAttempt(1), () => true, submit);
  const toCell = ([x, y]: number[]) => {
    const screen = projection.project(x, y);
    const logical = projection.unproject(screen.x, screen.y);
    return [logical.x / CELL, logical.y / CELL] as const;
  };
  expect(playback.begin(1, ...toCell(start))).toBe(true);
  playback.move(1, ...toCell(end));
  expect(playback.frame.preview?.offset).toBeCloseTo(offset, 8);
  playback.end(1);
  expect(submit).toHaveBeenCalledWith({ axis, index, offset });
});
