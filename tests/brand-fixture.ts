import { Texture, TextureSource } from 'pixi.js';
import { BrandArt, BRAND_IMAGE } from '../src/presentation/BrandArt';
export function brandFixture(): BrandArt {
  return new BrandArt(new Texture({ source: new TextureSource({ width: BRAND_IMAGE.width, height: BRAND_IMAGE.height }) }));
}
