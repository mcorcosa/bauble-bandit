import { DOMAdapter, Sprite, Texture } from 'pixi.js';
import { GAME_LAYOUT } from './layout';

/** A single cached surface. The rim never participates in masking or wrap occlusion. */
export function createBaubleBoardGround(): Sprite {
  const edge = GAME_LAYOUT.board.width;
  const density = 2;
  const canvas = DOMAdapter.get().createCanvas(edge * density, edge * density);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(density, density);

  const rounded = (inset: number, radius: number) => {
    ctx.beginPath();
    ctx.roundRect(inset, inset, edge - inset * 2, edge - inset * 2, radius);
  };
  // Keep the soft underside within the board's existing bounds.
  rounded(2, 24);
  ctx.fillStyle = 'rgba(126,79,34,.10)';
  ctx.fill();
  rounded(3, 23);
  const rim = ctx.createLinearGradient(0, 3, edge * .3, edge - 3);
  rim.addColorStop(0, '#fff8e8');
  rim.addColorStop(.15, '#f4dfbb');
  rim.addColorStop(.68, '#e8c799');
  rim.addColorStop(1, '#cba371');
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.lineWidth = .75;
  ctx.strokeStyle = '#d9ab61';
  ctx.stroke();

  rounded(5, 21);
  ctx.lineWidth = .6;
  ctx.strokeStyle = 'rgba(255,253,237,.85)';
  ctx.stroke();
  rounded(8, 18);
  const lining = ctx.createLinearGradient(0, 8, 0, edge - 8);
  lining.addColorStop(0, '#f1dcc0');
  lining.addColorStop(.16, '#fae9d0');
  lining.addColorStop(.65, '#fae7cd');
  lining.addColorStop(1, '#f3ddbd');
  ctx.fillStyle = lining;
  ctx.fill();
  ctx.lineWidth = .7;
  ctx.strokeStyle = 'rgba(164,117,59,.34)';
  ctx.stroke();

  ctx.save();
  rounded(8.5, 18);
  ctx.clip();
  const recess = ctx.createLinearGradient(0, 8, 0, 25);
  recess.addColorStop(0, 'rgba(136,91,40,.16)');
  recess.addColorStop(1, 'rgba(136,91,40,0)');
  ctx.fillStyle = recess;
  ctx.fillRect(8, 8, edge - 16, 18);
  const softness = ctx.createRadialGradient(edge * .43, edge * .36, 24, edge * .43, edge * .36, edge * .7);
  softness.addColorStop(0, 'rgba(255,250,231,.35)');
  softness.addColorStop(1, 'rgba(231,193,142,.06)');
  ctx.fillStyle = softness;
  ctx.fillRect(8, 8, edge - 16, edge - 16);
  ctx.restore();

  rounded(9, 17);
  ctx.lineWidth = .55;
  ctx.strokeStyle = 'rgba(255,250,228,.6)';
  ctx.stroke();
  const ground = new Sprite({ texture: Texture.from(canvas), label: 'board-ground', eventMode: 'none' });
  ground.width = ground.height = edge;
  return ground;
}
