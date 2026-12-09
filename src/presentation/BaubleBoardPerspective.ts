import { BOARD_CELL, GAME_LAYOUT } from './layout';

const EDGE = GAME_LAYOUT.board.width;
const HALF = EDGE / 2;
const PITCH = 14 * Math.PI / 180;
const DISTANCE = 710;
const FOCAL_LENGTH = 648;
const CENTER_Y = 169;
const SIN = Math.sin(PITCH), COS = Math.cos(PITCH);

export const BAUBLE_CAMERA = {
  fov: 2 * Math.atan(HALF / FOCAL_LENGTH) * 180 / Math.PI,
  y: -DISTANCE * SIN,
  z: DISTANCE * COS,
  viewOffsetY: HALF - CENTER_Y,
  boardHeightScale: 1.075,
} as const;

export interface BoardScreenPoint { x: number; y: number; scale: number }
export interface BoardProjection {
  project(x: number, y: number): BoardScreenPoint;
  unproject(x: number, y: number): { x: number; y: number };
}

export interface BoardScissor {
  readonly left: number; readonly top: number; readonly right: number; readonly bottom: number;
}

/** Leave room for tilted caps, wrapping depth, and projected contact shadows. */
export function baubleSwipeScissor(projection: BoardProjection, axis: 'row' | 'column', index: number): BoardScissor {
  const center = (index + .5) * BOARD_CELL;
  if (axis === 'row') return {
    left: 0, right: EDGE,
    top: Math.max(0, Math.floor(projection.project(0, center - 56).y)),
    bottom: Math.min(EDGE, Math.ceil(projection.project(0, center + 65).y)),
  };
  const x = (column: number, row: number) => projection.project(column, row).x;
  return {
    top: 0, bottom: EDGE,
    left: Math.max(0, Math.floor(Math.min(x(center - 59, 0), x(center - 59, EDGE)))),
    right: Math.min(EDGE, Math.ceil(Math.max(x(center + 59, 0), x(center + 59, EDGE)))),
  };
}

// Canonical camera-plane homography and inverse, in board-local pixels with Y down.
export const BAUBLE_PERSPECTIVE: BoardProjection = {
  project(x, y) {
    const worldY = (HALF - y) * BAUBLE_CAMERA.boardHeightScale;
    const scale = FOCAL_LENGTH / (DISTANCE + SIN * worldY);
    return { x: HALF + (x - HALF) * scale, y: CENTER_Y - COS * worldY * scale, scale };
  },
  unproject(x, y) {
    const rise = (CENTER_Y - y) / FOCAL_LENGTH;
    const worldY = rise * DISTANCE / (COS - rise * SIN);
    const depth = DISTANCE + SIN * worldY;
    return { x: HALF + (x - HALF) * depth / FOCAL_LENGTH, y: HALF - worldY / BAUBLE_CAMERA.boardHeightScale };
  },
};

// At another depth on the same camera ray, the projected screen point stays fixed.
export function boardPlaneScale(z: number): number {
  return 1 - z / BAUBLE_CAMERA.z;
}
