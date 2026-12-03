import { SIZE } from '../domain';

export interface LayoutRect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export const LOGICAL_SCREEN = { width: 390, height: 680 } as const;
export const BOARD_CELL = 60;
/** Shared by rendering and geometry checks; coordinates precede uniform screen scaling. */
export const GAME_LAYOUT = {
  board: { x: 15, y: 235, width: BOARD_CELL * SIZE, height: BOARD_CELL * SIZE },
  frame: { x: 0, y: 220, width: 390, height: 390 },
  level: { x: 35, y: 116, width: 320, height: 38 },
  instructions: { x: 24, y: 164, width: 342, height: 23 },
  notice: { x: 35, y: 190, width: 320, height: 26 },
  controls: {
    menu: { x: 24, y: 54, width: 96, height: 44 },
    pause: { x: 270, y: 54, width: 96, height: 44 },
    restart: { x: 35, y: 620, width: 320, height: 54 },
  },
} as const;
