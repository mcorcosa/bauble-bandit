import { Texture, TextureSource } from 'pixi.js';
import { BrandArt, BRAND_IMAGES } from '../src/presentation/BrandArt';
export function brandFixture(): BrandArt {
  return new BrandArt({
    square:new Texture({source:new TextureSource({width:BRAND_IMAGES.square.width,height:BRAND_IMAGES.square.height})}),
    horizontal:new Texture({source:new TextureSource({width:BRAND_IMAGES.horizontal.width,height:BRAND_IMAGES.horizontal.height})}),
  });
}
