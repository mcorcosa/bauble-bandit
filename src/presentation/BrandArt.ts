import { Assets, Sprite, Texture } from 'pixi.js';
import { PUBLIC_TITLE } from '../branding';
import { BAUBLE_ASSETS } from './BaubleBanditArt';

/** The same emblem fits both layout slots without changing its aspect ratio. */
export const BRAND_IMAGE = { file: 'bye-bye-baubles.webp', width: 640, height: 421 } as const;
type BrandVariant = 'square' | 'horizontal';

export class BrandArt {
  readonly textures: Record<BrandVariant, Texture>;
  constructor(image: Texture) {
    if (image.width !== BRAND_IMAGE.width || image.height !== BRAND_IMAGE.height) throw new Error('Logo artwork dimensions do not match');
    image.source.autoGenerateMipmaps = true;
    image.source.mipmapFilter = 'linear';
    const emblem = new Texture({ source: image.source });
    this.textures = { square: emblem, horizontal: emblem };
  }
  logo(variant: BrandVariant, x: number, y: number, width: number, height: number): Sprite {
    const sprite = new Sprite(this.textures[variant]);
    sprite.label = 'public-logo:' + variant; sprite.accessibleTitle = PUBLIC_TITLE;
    sprite.accessible = true;
    sprite.accessibleType = 'section';
    sprite.accessibleHint = PUBLIC_TITLE;
    sprite.accessiblePointerEvents = 'none';
    sprite.anchor.set(.5); sprite.position.set(x, y); sprite.eventMode = 'none';
    sprite.scale.set(Math.min(width / sprite.texture.width, height / sprite.texture.height));
    return sprite;
  }
  destroy(): void {
    // Assets retains the source when the shell releases its view.
    this.textures.horizontal.destroy(false);
  }
}
export async function loadBrandArt(load: (url: string) => Promise<Texture> = url => Assets.load<Texture>(url)): Promise<BrandArt> {
  return new BrandArt(await load(BAUBLE_ASSETS + BRAND_IMAGE.file));
}
