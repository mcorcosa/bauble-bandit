import { Assets, NineSliceSprite, Sprite, Texture } from 'pixi.js';
import type { SkinId } from './skinPreference';

export const PENGUIN_TEXTURES: Readonly<Record<string, string>> = Object.freeze({
  red: 'piece_red', orange: 'piece_orange', yellow: 'piece_yellow', green: 'piece_green',
  blue: 'piece_blue', purple: 'piece_purple', cyan: 'piece_cyan', pink: 'piece_pink', gray: 'piece_grey',
});
export const POLAR_IDS = Object.freeze([...Object.values(PENGUIN_TEXTURES), 'tile_shadow_soft', 'lock_overlay_ice',
  'bg_polar_night_portrait', 'board_glass_ice', 'board_frame_ice', 'panel_frosted_9s',
  'button_ice_wide_9s', 'button_ice_square', 'button_home', 'button_retry', 'score_panel_frosted_9s', 'toast_frosted_9s']);
export interface AssetSpec {
  id: string; file: string; width: number; height: number; anchor: [number, number]; displaySize?: number;
  nineSlice?: { left: number; top: number; right: number; bottom: number };
}
export interface PolarManifest { version: number; nominalDensity: number; assets: AssetSpec[] }

/** Loaded textures are shared and owned by the Pixi cache, never by a screen/sprite. */
export class PolarArt {
  constructor(readonly manifest: PolarManifest, private readonly textures: Readonly<Record<string, Texture>>,
    readonly skin: SkinId = 'penguins', private readonly ownsTextures = false,
    private readonly ownedTextureList?: readonly Texture[]) {}
  destroy(): void {
    for (const texture of this.ownedTextureList ?? (this.ownsTextures ? Object.values(this.textures) : []))
      if (!texture.destroyed) texture.destroy(true);
  }
  spec(id: string): AssetSpec {
    const spec = this.manifest.assets.find(asset => asset.id === id);
    if (!spec) throw new Error(`Missing polar asset: ${id}`);
    return spec;
  }
  texture(id: string): Texture {
    const texture = this.textures[id];
    if (!texture) throw new Error(`Polar texture is not loaded: ${id}`);
    return texture;
  }
  penguin(color: string): Texture {
    const id = PENGUIN_TEXTURES[color];
    if (!id) throw new Error(`No penguin texture for ${color}`);
    return this.texture(id);
  }
  sprite(id: string, width: number, height = width): Sprite {
    const sprite = new Sprite(this.texture(id));
    sprite.label = id; sprite.anchor.set(...this.spec(id).anchor);
    sprite.width = width; sprite.height = height; sprite.eventMode = 'none';
    return sprite;
  }
  slice(id: string, width: number, height: number): NineSliceSprite {
    const caps = this.spec(id).nineSlice;
    if (!caps) throw new Error(`Polar texture has no slice caps: ${id}`);
    const density = this.manifest.nominalDensity;
    const sprite = new NineSliceSprite({ texture: this.texture(id), width: width * density, height: height * density,
      leftWidth: caps.left, topHeight: caps.top, rightWidth: caps.right, bottomHeight: caps.bottom });
    sprite.label = id; sprite.scale.set(1 / density); sprite.eventMode = 'none';
    return sprite;
  }
}

/** No ambient/network work occurs until the composition root explicitly preloads. */
export async function loadPolarArt(load: (url: string) => Promise<unknown> = url => Assets.load(url)): Promise<PolarArt> {
  const base = `${import.meta.env.BASE_URL}assets/good-v1/`;
  const manifest = await load(`${base}manifest.json`) as PolarManifest;
  // CHZ-022 promotes the existing grey reserve to the ninth runtime color.
  const runtime = manifest.assets?.filter(asset => POLAR_IDS.includes(asset.id));
  if (manifest.version !== 1 || manifest.nominalDensity !== 2 || !Array.isArray(manifest.assets) ||
      runtime.length !== POLAR_IDS.length || new Set(manifest.assets.map(asset => asset.id)).size !== manifest.assets.length ||
      POLAR_IDS.some(id => !runtime.some(asset => asset.id === id))) throw new Error('Invalid good-v1 manifest');
  const entries = await Promise.all(runtime.map(async spec => {
    const texture = await load(`${base}${spec.file}`) as Texture;
    if (!(texture instanceof Texture) || texture.width !== spec.width || texture.height !== spec.height) {
      throw new Error(`Polar texture size mismatch: ${spec.id}`);
    }
    return [spec.id, texture] as const;
  }));
  return new PolarArt(manifest, Object.fromEntries(entries));
}
