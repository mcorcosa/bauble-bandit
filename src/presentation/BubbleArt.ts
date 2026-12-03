import { DOMAdapter, Texture } from 'pixi.js';
import { PolarArt, PENGUIN_TEXTURES, type AssetSpec } from './PolarArt';

const COLORS: Readonly<Record<string, string>> = {
  red: '#ef3e48', orange: '#ff861b', yellow: '#f6d62b', green: '#32c96a',
  blue: '#3049c8', purple: '#9c50ec', cyan: '#2ce2d5', pink: '#f454ae', gray: '#84929d',
};
type Paint = (context: CanvasRenderingContext2D, width: number, height: number) => void;
type Finish = 'polished' | 'matte' | 'satin' | 'wet' | 'glass' | 'frosted' | 'soap' | 'pearl';
const FINISHES: Readonly<Record<string, Finish>> = {
  red: 'polished', orange: 'matte', yellow: 'satin', green: 'wet',
  blue: 'glass', purple: 'frosted', cyan: 'soap', pink: 'pearl', gray: 'satin',
};

function tint(hex: string, amount: number): string {
  const rgb = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
  return `rgb(${rgb.map(value => Math.round(amount > 0 ? value + (255 - value) * amount : value * (1 + amount))).join(',')})`;
}

function softLight(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, color); glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
}

function reflection(ctx: CanvasRenderingContext2D, opacity: number, narrow = false): void {
  const shine = ctx.createLinearGradient(31, 18, 58, 47);
  shine.addColorStop(0, `rgba(255,255,255,${opacity})`); shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath(); ctx.ellipse(44, 32, narrow ? 20 : 17, narrow ? 5 : 9, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = shine; ctx.fill();
}

function paintBubble(ctx: CanvasRenderingContext2D, hex: string, finish: Finish): void {
  const rough = finish === 'matte' || finish === 'frosted';
  // Every finish retains the same circular volume and upper-left illumination.
  ctx.beginPath(); ctx.arc(64, 64, 54, 0, Math.PI * 2);
  const volume = ctx.createRadialGradient(43, 35, rough ? 10 : 3, 64, 64, 57);
  volume.addColorStop(0, tint(hex, rough ? 0.25 : finish === 'pearl' ? 0.46 : 0.57));
  volume.addColorStop(0.3, tint(hex, rough ? 0.08 : 0.18));
  volume.addColorStop(0.65, hex); volume.addColorStop(0.93, tint(hex, rough ? -0.2 : -0.31));
  volume.addColorStop(1, tint(hex, rough ? -0.3 : -0.48));
  ctx.globalAlpha = finish === 'soap' ? 0.8 : 1;
  ctx.fillStyle = volume; ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = rough ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.25)';
  ctx.lineWidth = rough ? 1 : 1.5; ctx.stroke();
  ctx.save(); ctx.clip();

  if (finish === 'polished') {
    reflection(ctx, 0.92);
    softLight(ctx, 73, 97, 30, 12, 'rgba(255,255,255,.16)');
  } else if (finish === 'matte' || finish === 'frosted') {
    softLight(ctx, 42, 35, 39, 36, `rgba(255,255,255,${finish === 'frosted' ? 0.19 : 0.07})`);
    // Fixed fine grain is baked once; no gameplay RNG or per-frame work.
    for (let y = 13; y < 116; y += 3) for (let x = 13; x < 116; x += 3) {
      const value = (x * 73 + y * 151 + x * y * 7) % 101;
      if (value < 36) {
        ctx.fillStyle = value < 18 ? 'rgba(255,255,255,.055)' : 'rgba(18,25,40,.045)';
        ctx.fillRect(x, y, finish === 'frosted' ? 1.2 : 0.8, 0.8);
      }
    }
  } else if (finish === 'satin') {
    softLight(ctx, 41, 34, 30, 24, 'rgba(255,255,255,.48)');
    softLight(ctx, 76, 89, 27, 18, 'rgba(255,255,255,.09)');
  } else if (finish === 'wet') {
    reflection(ctx, 1, true);
    softLight(ctx, 44, 33, 27, 16, 'rgba(255,255,255,.2)');
    // Small lens-like beads distinguish the wet coating at mobile size.
    for (const [x, y, radius] of [[83, 45, 4.8], [74, 81, 3.8], [93, 68, 2.8]]) {
      const bead = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, radius);
      bead.addColorStop(0, 'rgba(255,255,255,.65)'); bead.addColorStop(0.35, 'rgba(255,255,255,.05)');
      bead.addColorStop(1, 'rgba(9,60,35,.3)');
      ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fillStyle = bead; ctx.fill();
      ctx.beginPath(); ctx.arc(x - radius * 0.25, y - radius * 0.3, radius * 0.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fill();
    }
  } else if (finish === 'glass') {
    reflection(ctx, 1);
    ctx.beginPath(); ctx.arc(64, 64, 48, -1.12, -0.32);
    ctx.strokeStyle = 'rgba(235,248,255,.65)'; ctx.lineWidth = 2.5; ctx.stroke();
    softLight(ctx, 74, 101, 26, 10, 'rgba(182,229,255,.4)');
  } else if (finish === 'soap') {
    reflection(ctx, 0.7, true);
    ctx.beginPath(); ctx.arc(64, 64, 51, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(222,255,255,.55)'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.beginPath(); ctx.arc(64, 64, 48, 0.2, 1.75);
    ctx.strokeStyle = 'rgba(247,180,231,.48)'; ctx.lineWidth = 2; ctx.stroke();
    softLight(ctx, 83, 94, 26, 10, 'rgba(215,255,251,.3)');
  } else {
    // Broad overlapping soft reflections give pearl a milky, dimensional sheen.
    softLight(ctx, 40, 33, 27, 23, 'rgba(255,249,231,.56)');
    softLight(ctx, 68, 44, 31, 23, 'rgba(189,232,255,.2)');
    softLight(ctx, 77, 93, 29, 15, 'rgba(255,219,166,.26)');
  }
  if (!rough && finish !== 'soap') {
    ctx.beginPath(); ctx.arc(64, 64, 48, 0.3, 1.65);
    ctx.strokeStyle = `rgba(255,255,255,${finish === 'satin' || finish === 'pearl' ? 0.09 : 0.23})`;
    ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
}

/** Centered translucent symbol; body/shackle bounds [46,42,82,86] on a128px texture. */
export function paintBubbleLock(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(198,235,255,.07)'; ctx.fill();
  ctx.strokeStyle = 'rgba(217,245,255,.85)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); ctx.globalAlpha = 0.38;
  ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#e2f7ff';
  ctx.beginPath(); ctx.moveTo(53, 62); ctx.lineTo(53, 53);
  ctx.arc(64, 53, 11, Math.PI, 0); ctx.lineTo(75, 62); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(46, 58, 36, 28, 6);
  ctx.fillStyle = 'rgba(226,247,255,.18)'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(64, 70, 2.3, 0, Math.PI * 2);
  ctx.moveTo(64, 71); ctx.lineTo(64, 77); ctx.stroke();
  ctx.restore();
}

/** Small, deterministic canvas textures; no downloads, image generation or per-frame painting. */
export function createBubbleArt(): PolarArt {
  const specs: AssetSpec[] = [], textures: Record<string, Texture> = {};
  const add = (id: string, width: number, height: number, paint: Paint, caps?: [number, number, number, number]) => {
    const canvas = DOMAdapter.get().createCanvas(width, height);
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!context) throw new Error('Bubble artwork could not initialize.');
    paint(context, width, height);
    textures[id] = Texture.from(canvas);
    specs.push({ id, file: `procedural:${id}`, width, height, anchor: [0.5, 0.5],
      ...(caps ? { nineSlice: { left: caps[0], top: caps[1], right: caps[2], bottom: caps[3] } } : {}) });
  };
  for (const [color, hex] of Object.entries(COLORS))
    add(PENGUIN_TEXTURES[color], 128, 128, ctx => paintBubble(ctx, hex, FINISHES[color]));
  add('tile_shadow_soft', 128, 128, ctx => {
    ctx.save(); ctx.translate(64, 113); ctx.scale(1, 0.23);
    const shadow = ctx.createRadialGradient(0, 0, 1, 0, 0, 48);
    shadow.addColorStop(0, 'rgba(0,0,0,.6)'); shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadow; ctx.fillRect(-48, -48, 96, 96); ctx.restore();
  });
  add('lock_overlay_ice', 128, 128, paintBubbleLock);
  add('bg_polar_night_portrait', 390, 680, (ctx, w, h) => {
    const background = ctx.createLinearGradient(0, 0, w, h);
    background.addColorStop(0, '#172b43'); background.addColorStop(0.55, '#111c30'); background.addColorStop(1, '#111b2b');
    ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);
    const light = ctx.createRadialGradient(310, 110, 0, 310, 110, 330);
    light.addColorStop(0, 'rgba(57,155,180,.1)'); light.addColorStop(1, 'rgba(57,155,180,0)');
    ctx.fillStyle = light; ctx.fillRect(0, 0, w, h);
  });
  add('board_glass_ice', 390, 390, ctx => {
    ctx.beginPath(); ctx.roundRect(15, 15, 360, 360, 14); ctx.fillStyle = 'rgba(7,15,29,.26)'; ctx.fill();
  });
  add('board_frame_ice', 390, 390, ctx => {
    ctx.beginPath(); ctx.roundRect(15, 15, 360, 360, 14);
    ctx.strokeStyle = 'rgba(156,202,225,.2)'; ctx.lineWidth = 1.2; ctx.stroke();
  });
  const surface = (fill: string, stroke: string, radius = 20): Paint => (ctx, w, h) => {
    ctx.beginPath(); ctx.roundRect(2, 2, w - 4, h - 4, radius);
    ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
  };
  add('panel_frosted_9s', 128, 128, surface('#15263b', '#354c65'), [28, 28, 28, 28]);
  add('button_ice_wide_9s', 256, 96, surface('#223d54', '#4d758d'), [28, 28, 28, 28]);
  add('score_panel_frosted_9s', 256, 96, surface('#192d43', '#314a62'), [28, 28, 28, 28]);
  add('toast_frosted_9s', 256, 64, surface('#1d354a', '#35546c', 14), [20, 20, 20, 20]);
  for (const [id, icon] of [['button_home', 'back'], ['button_ice_square', 'pause'], ['button_retry', 'retry']] as const) {
    add(id, 96, 96, (ctx, w, h) => {
      if (icon !== 'retry') surface('#223d54', '#4d758d')(ctx, w, h);
      ctx.strokeStyle = '#e4f3ff'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      if (icon === 'back') { ctx.moveTo(55, 30); ctx.lineTo(37, 48); ctx.lineTo(55, 66); }
      else if (icon === 'pause') { ctx.moveTo(37, 32); ctx.lineTo(37, 64); ctx.moveTo(59, 32); ctx.lineTo(59, 64); }
      else { ctx.arc(48, 48, 24, -0.7, 4.8); ctx.moveTo(49, 19); ctx.lineTo(56, 26); ctx.lineTo(46, 29); }
      ctx.stroke();
    });
  }
  return new PolarArt({ version: 1, nominalDensity: 2, assets: specs }, textures, 'bubbles', true);
}
