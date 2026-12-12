import type { Graphics } from 'pixi.js';
import { BANDIT_CAMPAIGN_LAYOUT } from './BaubleBanditLayout';
import type { BoardProjection } from './BaubleBoardPerspective';
import { GAME_LAYOUT, type LayoutRect } from './layout';

/** Extend the tray's side lines through the HUD while holding its screen-space row heights. */
export function campaignUiX(projection: BoardProjection | undefined, x: number, y: number): number {
  if (!projection) return x;
  const board = BANDIT_CAMPAIGN_LAYOUT.board;
  const scale = board.width / GAME_LAYOUT.board.width;
  const planeY = projection.unproject(GAME_LAYOUT.board.width / 2, (y - board.y) / scale).y;
  return board.x + scale * projection.project((x - board.x) / scale, planeY).x;
}

interface Point { x: number; y: number }

export function campaignUiCorners(projection: BoardProjection, { x, y, width, height }: LayoutRect, originX = 0, originY = 0): Point[] {
  return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]
    .map(point => ({ x: campaignUiX(projection, point.x, point.y) - originX, y: point.y - originY }));
}

/** Round the projected corners in screen space, so labels and corner radii stay upright. */
export function campaignUiPanel(graphics: Graphics, bounds: LayoutRect, radius: number, projection?: BoardProjection, originX = 0, originY = 0): Graphics {
  if (!projection) return graphics.roundRect(bounds.x - originX, bounds.y - originY, bounds.width, bounds.height, radius);
  const corners = campaignUiCorners(projection, bounds, originX, originY);
  const towards = (from: Point, to: Point): Point => {
    const fraction = Math.min(.5, radius / Math.hypot(to.x - from.x, to.y - from.y));
    return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
  };
  corners.forEach((corner, index) => {
    const before = towards(corner, corners[(index + 3) % 4]);
    const after = towards(corner, corners[(index + 1) % 4]);
    if (index === 0) graphics.moveTo(before.x, before.y); else graphics.lineTo(before.x, before.y);
    graphics.quadraticCurveTo(corner.x, corner.y, after.x, after.y);
  });
  return graphics.closePath();
}
