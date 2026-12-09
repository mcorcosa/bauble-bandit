import { Assets, DOMAdapter, Texture } from 'pixi.js';
import { DEFAULT_COLORS } from '../domain';
import { PENGUIN_TEXTURES, PolarArt, type AssetSpec } from './PolarArt';

export const BAUBLE_ASSETS = `${import.meta.env.BASE_URL}assets/bauble-bandit/`;

export const BAUBLE_MATERIALS = {
  red:    { body: 0xcc3835, lit: '#ec5758', shade: '#94221f', paint: '#f57976', marking: 'rings' },
  orange: { body: 0xdf6a24, lit: '#f98e4c', shade: '#a94b17', paint: '#ffb378', marking: 'petals' },
  yellow: { body: 0xe9ad28, lit: '#fac94e', shade: '#b67c19', paint: '#ffda67', marking: 'star' },
  green:  { body: 0x397d3b, lit: '#62a55f', shade: '#24572b', paint: '#8ec773', marking: 'bands' },
  blue:   { body: 0x34699f, lit: '#5d8fc4', shade: '#20486c', paint: '#7fa8dc', marking: 'wave' },
  purple: { body: 0x8d4676, lit: '#b76f9f', shade: '#60304f', paint: '#ce91b9', marking: 'zigzag' },
  cyan:   { body: 0x2d9d94, lit: '#5ac5bb', shade: '#1b7069', paint: '#82d2c9', marking: 'dots' },
  pink:   { body: 0xdf6476, lit: '#f5889d', shade: '#ac454f', paint: '#fba2af', marking: 'scallops' },
  gray:   { body: 0x6a7477, lit: '#929c9f', shade: '#454c4e', paint: '#b9bdbd', marking: 'diamonds' },
} as const satisfies Record<typeof DEFAULT_COLORS[number], { body: number; lit: string; shade: string; paint: string; marking: string }>;

type Material = typeof BAUBLE_MATERIALS[keyof typeof BAUBLE_MATERIALS];
export const BAUBLE_COLORS = Object.fromEntries(DEFAULT_COLORS.map(color => [color, BAUBLE_MATERIALS[color].body]));

const BODY_X = 64, BODY_Y = 68, RX = 57, RY = 56;
const TAU = Math.PI * 2;

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

export function paintBaubleMarking(ctx: CanvasRenderingContext2D, { marking, paint }: Material): void {
  ctx.fillStyle = ctx.strokeStyle = paint;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  switch (marking) {
    case 'rings':
      ellipse(ctx, 64, 67, 29, 29);
      ctx.stroke();
      ellipse(ctx, 64, 67, 8.5, 8.5);
      ctx.fill();
      break;
    case 'wave':
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-2, 65);
      ctx.bezierCurveTo(48, 108, 78, 35, 132, 66);
      ctx.stroke();
      break;
    case 'zigzag':
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(15, 75);
      for (let peak = 1; peak <= 6; peak++) ctx.lineTo(15 + peak * 16.3, peak % 2 ? 59 : 75);
      ctx.stroke();
      break;
    case 'bands':
      ctx.lineWidth = 7.5;
      for (const y of [76, 94]) {
        ctx.beginPath();
        ctx.moveTo(-5, y + 15);
        ctx.quadraticCurveTo(68, y - 25, 133, y - 36);
        ctx.stroke();
      }
      break;
    case 'star':
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = i * Math.PI / 5 - Math.PI / 2;
        const radius = i % 2 ? 13.5 : 27;
        ctx.lineTo(64 + Math.cos(angle) * radius, 68 + Math.sin(angle) * radius);
      }
      ctx.closePath();
      ctx.lineWidth = 2.5;
      ctx.fill();
      ctx.stroke();
      break;
    case 'petals':
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate(64, 67);
        ctx.rotate(i * Math.PI / 2 + Math.PI / 4);
        ellipse(ctx, 0, -14, 6, 13);
        ctx.fill();
        ctx.restore();
      }
      ellipse(ctx, 64, 67, 3, 3);
      ctx.fill();
      break;
    case 'dots':
      for (const [x, y] of [[64, 51], [43, 67], [85, 67], [64, 83]]) {
        ellipse(ctx, x, y, 7.5, 7.5);
        ctx.fill();
      }
      break;
    case 'scallops':
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-4, 67);
      for (let x = -4; x < 132; x += 34) ctx.quadraticCurveTo(x + 17, 89, x + 34, 67);
      ctx.stroke();
      break;
    case 'diamonds':
      for (const x of [39, 64, 89]) {
        const radius = x === 64 ? 10.5 : 9;
        ctx.beginPath();
        ctx.moveTo(x, 68 - radius * 1.28);
        ctx.lineTo(x + radius, 68);
        ctx.lineTo(x, 68 + radius * 1.28);
        ctx.lineTo(x - radius, 68);
        ctx.closePath();
        ctx.fill();
      }
      break;
  }
}

function paintBauble(ctx: CanvasRenderingContext2D, material: Material): void {
  ctx.save();
  ellipse(ctx, BODY_X, BODY_Y, RX, RY);
  const glaze = ctx.createRadialGradient(36, 34, 6, 64, 60, 71);
  const base = `#${material.body.toString(16).padStart(6, '0')}`;
  glaze.addColorStop(0, material.lit);
  glaze.addColorStop(.64, base);
  glaze.addColorStop(1, material.shade);
  ctx.fillStyle = glaze;
  ctx.fill();
  ctx.clip();
  const depth = ctx.createLinearGradient(35, 40, 96, 123);
  depth.addColorStop(0, 'rgba(95,50,24,0)');
  depth.addColorStop(.65, 'rgba(95,50,24,0)');
  depth.addColorStop(1, 'rgba(40,26,24,.14)');
  ctx.fillStyle = depth;
  ctx.fillRect(0, 0, 128, 128);

  ctx.save();
  ctx.translate(37, 39);
  ctx.rotate(-.63);
  ctx.scale(1, .76);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
  light.addColorStop(0, 'rgba(255,245,235,.28)');
  light.addColorStop(.44, 'rgba(255,245,235,.14)');
  light.addColorStop(1, 'rgba(255,245,226,0)');
  ctx.fillStyle = light;
  ctx.fillRect(-30, -30, 60, 60);
  ctx.restore();
  paintBaubleMarking(ctx, material);
  ctx.restore();

  const cap = ctx.createLinearGradient(58, 2, 62, 16);
  cap.addColorStop(0, material.lit);
  cap.addColorStop(.46, base);
  cap.addColorStop(1, material.shade);
  ctx.beginPath();
  ctx.roundRect(46, 2, 36, 14, 7);
  ctx.fillStyle = cap;
  ctx.fill();
}

function paintShadow(ctx: CanvasRenderingContext2D): void {
  ctx.translate(67, 116);
  ctx.scale(1, .22);
  const shadow = ctx.createRadialGradient(0, 0, 10, 0, 0, 54);
  shadow.addColorStop(0, 'rgba(75,47,37,.58)');
  shadow.addColorStop(.62, 'rgba(75,47,37,.30)');
  shadow.addColorStop(1, 'rgba(75,47,37,0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(-54, -54, 108, 108);
}

function paintLock(ctx: CanvasRenderingContext2D): void {
  ellipse(ctx, 64, 68, 54, 53);
  ctx.fillStyle = 'rgba(204,241,245,.13)';
  ctx.fill();
  ctx.strokeStyle = '#406c78';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#e6fbff';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  ellipse(ctx, 93, 94, 19, 19);
  ctx.fillStyle = '#244f5d';
  ctx.fill();
  ctx.strokeStyle = '#e6fbff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(88, 94);
  ctx.lineTo(88, 89);
  ctx.arc(93, 89, 5, Math.PI, 0);
  ctx.lineTo(98, 94);
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(85, 92, 16, 11, 2);
  ctx.fillStyle = '#e6fbff';
  ctx.fill();
  ctx.fillStyle = '#244f5d';
  ctx.fillRect(92, 96, 2, 4);
}

/** Canvas art is painted once into the existing tile texture contract. */
export async function loadBaubleBanditArt(): Promise<PolarArt> {
  const files = { companion_bandit: 'cat.webp', bandit_tree: 'tree.webp' };
  const entries = await Promise.all(Object.entries(files).map(async ([id, file]) =>
    [id, file, await Assets.load<Texture>(BAUBLE_ASSETS + file)] as const));
  const specs: AssetSpec[] = [];
  const textures: Record<string, Texture> = {};
  const owned: Texture[] = [];
  const register = (id: string, file: string, texture: Texture) => {
    textures[id] = texture;
    specs.push({ id, file, width: texture.width, height: texture.height, anchor: [.5, .5] });
  };
  for (const [id, file, texture] of entries) register(id, file, texture);
  const paint = (id: string, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const canvas = DOMAdapter.get().createCanvas(192, 192);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) throw new Error('Bauble artwork could not initialize.');
    ctx.scale(1.5, 1.5);
    draw(ctx);
    const texture = Texture.from(canvas);
    owned.push(texture);
    register(id, `procedural:${id}`, texture);
  };
  for (const color of DEFAULT_COLORS) paint(PENGUIN_TEXTURES[color], ctx => paintBauble(ctx, BAUBLE_MATERIALS[color]));
  paint('tile_shadow_soft', paintShadow);
  paint('lock_overlay_ice', paintLock);
  return new PolarArt({ version: 1, nominalDensity: 3, assets: specs }, textures, 'bauble-bandit', false, owned);
}
