import { Texture, TextureSource } from 'pixi.js';
import { BrandArt, BRAND_IMAGES } from '../src/presentation/BrandArt';
export function brandFixture(): BrandArt {
  return new BrandArt({
    stacked:new Texture({source:new TextureSource({width:BRAND_IMAGES.stacked.width,height:BRAND_IMAGES.stacked.height})}),
    horizontal:new Texture({source:new TextureSource({width:BRAND_IMAGES.horizontal.width,height:BRAND_IMAGES.horizontal.height})}),
  });
}
