import { expect, it } from 'vitest';
import { BOARD_CELL, GAME_LAYOUT, LOGICAL_SCREEN, type LayoutRect } from '../src/presentation/layout';

function intersects(a: LayoutRect, b: LayoutRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

it('keeps gameplay touch controls inside the portrait canvas and clear of the board and each other', () => {
  const controls = Object.entries(GAME_LAYOUT.controls);
  for (const [name, bounds] of controls) {
    expect(intersects(bounds, GAME_LAYOUT.board), `${name} intersects playing board`).toBe(false);
    expect(intersects(bounds, GAME_LAYOUT.frame), `${name} intersects frame`).toBe(false);
    expect(bounds.width, `${name} touch width`).toBeGreaterThanOrEqual(44);
    expect(bounds.height, `${name} touch height`).toBeGreaterThanOrEqual(44);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(LOGICAL_SCREEN.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(LOGICAL_SCREEN.height);
  }
  for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
    expect(intersects(controls[i][1], controls[j][1]), `${controls[i][0]} intersects ${controls[j][0]}`).toBe(false);
  }
});

it('maximizes the portrait board while keeping instructions, notices, frame and restart separate', () => {
  expect(BOARD_CELL).toBe(60);
  expect(GAME_LAYOUT.board).toEqual({x:15,y:235,width:360,height:360});
  expect(GAME_LAYOUT.frame).toEqual({x:0,y:220,width:390,height:390});
  const {frame,board,instructions,notice}=GAME_LAYOUT;
  expect(frame.x).toBe(0); expect(frame.x+frame.width).toBe(LOGICAL_SCREEN.width);
  expect(board.x-frame.x).toBe(15);
  expect(board.y-frame.y).toBe(15);
  expect(instructions.y+instructions.height).toBeLessThanOrEqual(notice.y);
  expect(notice.y+notice.height).toBeLessThan(frame.y);
  expect(frame.y+frame.height).toBeLessThan(GAME_LAYOUT.controls.restart.y);
  for(const bounds of [board,frame,instructions,notice]) {
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x+bounds.width).toBeLessThanOrEqual(LOGICAL_SCREEN.width);
    expect(bounds.y+bounds.height).toBeLessThanOrEqual(LOGICAL_SCREEN.height);
  }
});
