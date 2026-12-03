import { Assets, DOMAdapter, Texture } from 'pixi.js';
import { PolarArt, PENGUIN_TEXTURES, type AssetSpec } from './PolarArt';

type Paint = (context: CanvasRenderingContext2D, width: number, height: number) => void;

/** Raster characters use Pixi's asset cache; this skin owns only its small procedural UI textures. */
export async function loadSoftPenguinArt(load: (url: string) => Promise<unknown> = url => Assets.load(url)): Promise<PolarArt> {
  const entries = await Promise.all(Object.values(PENGUIN_TEXTURES).map(async id => {
    const texture = await load(`${import.meta.env.BASE_URL}assets/soft-penguins-v1/${id}.png`) as Texture;
    if (!(texture instanceof Texture) || texture.width !== 128 || texture.height !== 128)
      throw new Error(`Soft Penguins texture size mismatch: ${id}`);
    return [id, texture] as const;
  }));
  return createSoftPenguinArt(Object.fromEntries(entries));
}

export function createSoftPenguinArt(characters: Readonly<Record<string, Texture>>): PolarArt {
  const specs: AssetSpec[] = Object.values(PENGUIN_TEXTURES).map(id => ({ id, file: `${id}.png`, width: 128, height: 128, anchor: [0.5, 0.5] }));
  const textures: Record<string, Texture> = { ...characters }, owned: Texture[] = [];
  const add = (id: string, width: number, height: number, paint: Paint, cap?: number) => {
    const canvas = DOMAdapter.get().createCanvas(width, height);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) throw new Error('Soft Penguins artwork could not initialize.');
    paint(ctx, width, height);
    const texture = Texture.from(canvas); textures[id] = texture; owned.push(texture);
    specs.push({ id, file: `procedural:${id}`, width, height, anchor: [0.5, 0.5],
      ...(cap ? { nineSlice: { left: cap, top: cap, right: cap, bottom: cap } } : {}) });
  };
  try {
    add('bg_polar_night_portrait', 390, 680, (ctx, w, h) => {
      ctx.fillStyle = '#faf7f2'; ctx.fillRect(0, 0, w, h);
    });
    add('board_glass_ice', 390, 390, ctx => {
      ctx.beginPath(); ctx.roundRect(15, 15, 360, 360, 14); ctx.fillStyle = '#eceef1'; ctx.fill();
      ctx.save(); ctx.clip(); ctx.beginPath();
      for (let i = 1; i < 6; i++) {
        ctx.moveTo(15 + i * 60, 15); ctx.lineTo(15 + i * 60, 375);
        ctx.moveTo(15, 15 + i * 60); ctx.lineTo(375, 15 + i * 60);
      }
      ctx.strokeStyle = '#dce0e6'; ctx.lineWidth = 0.55; ctx.stroke(); ctx.restore();
    });
    add('board_frame_ice', 4, 4, () => {});
    add('tile_shadow_soft', 128, 128, ctx => {
      ctx.save(); ctx.translate(64, 117); ctx.scale(1, 0.17);
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 43);
      shadow.addColorStop(0, 'rgba(37,41,50,.22)'); shadow.addColorStop(1, 'rgba(37,41,50,0)');
      ctx.fillStyle = shadow; ctx.fillRect(-43, -43, 86, 86); ctx.restore();
    });
    // A clear ice block encloses the whole character; quiet bevels carry the depth.
    add('lock_overlay_ice', 128, 128, ctx => {
      ctx.beginPath(); ctx.roundRect(4, 4, 120, 120, 14);
      ctx.fillStyle = 'rgba(214,240,252,.06)'; ctx.fill();
      ctx.strokeStyle = 'rgba(91,153,186,.68)'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.save(); ctx.clip();
      // Bright narrow upper rim, darker right/lower bevel; the face stays almost clear.
      ctx.beginPath(); ctx.moveTo(6, 16); ctx.lineTo(17, 5); ctx.lineTo(122, 5);
      ctx.lineTo(113, 13); ctx.lineTo(17, 13); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,.82)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(116, 14); ctx.lineTo(123, 6); ctx.lineTo(123, 112);
      ctx.lineTo(112, 123); ctx.lineTo(6, 123); ctx.lineTo(14, 116); ctx.lineTo(113, 116);
      ctx.closePath(); ctx.fillStyle = 'rgba(58,121,154,.42)'; ctx.fill();
      ctx.beginPath(); ctx.roundRect(8, 12, 108, 106, 10);
      ctx.strokeStyle = 'rgba(238,251,255,.85)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(17, 33); ctx.lineTo(29, 21);
      ctx.moveTo(22, 40); ctx.lineTo(29, 33);
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    });
    const surface = (fill: string, stroke: string, radius: number): Paint => (ctx, w, h) => {
      ctx.beginPath(); ctx.roundRect(2, 2, w - 4, h - 4, radius);
      ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
    };
    add('panel_frosted_9s', 128, 128, surface('#faf7f2', '#dce0e6', 20), 24);
    add('button_ice_wide_9s', 256, 96, surface('#faf7f2', '#92969c', 44), 44);
    add('score_panel_frosted_9s', 128, 64, () => {}, 12);
    add('toast_frosted_9s', 128, 64, surface('#e7ebef', '#d3d9e0', 14), 16);
    for (const id of ['button_ice_square', 'button_home', 'button_retry']) add(id, 96, 96, () => {});
    return new PolarArt({ version: 1, nominalDensity: 2, assets: specs }, textures, 'soft-penguins', false, owned);
  } catch (error) {
    for (const texture of owned) texture.destroy(true);
    throw error;
  }
}
