import { Assets, Rectangle, Sprite, Texture } from 'pixi.js';
import { PUBLIC_TITLE } from '../branding';
import { BAUBLE_ASSETS } from './BaubleBanditArt';

/** North Pole ribbon logos for the campaign header, loading screen and dialogs. */
export const BRAND_IMAGES = {
  square: { file: 'north-pole-square.webp', width: 512, height: 512, frame: { x: 0, y: 0, width: 512, height: 512 } },
  horizontal: { file: 'north-pole-horizontal.webp', width: 750, height: 320, frame: { x: 0, y: 0, width: 750, height: 320 } },
} as const;
export type BrandVariant = keyof typeof BRAND_IMAGES;

export class BrandArt {
  readonly textures: Record<BrandVariant, Texture>;
  constructor(images: Record<BrandVariant, Texture>) {
    for(const variant of Object.keys(BRAND_IMAGES) as BrandVariant[]) {
      const spec=BRAND_IMAGES[variant],image=images[variant];
      if(image.width!==spec.width||image.height!==spec.height)throw new Error('Logo artwork dimensions do not match: '+variant);
      image.source.autoGenerateMipmaps = true;
      image.source.mipmapFilter = 'linear';
    }
    this.textures = Object.fromEntries((Object.keys(BRAND_IMAGES) as BrandVariant[]).map(variant => {
      const spec = BRAND_IMAGES[variant], image = images[variant];
      return [variant, new Texture({ source: image.source, frame: new Rectangle(spec.frame.x, spec.frame.y, spec.frame.width, spec.frame.height) })];
    })) as Record<BrandVariant, Texture>;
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
    // Assets owns the shared image sources; this instance owns just its cropped views.
    for (const texture of Object.values(this.textures)) if (!texture.destroyed) texture.destroy(false);
  }
}
export async function loadBrandArt(load: (url: string) => Promise<Texture> = url => Assets.load<Texture>(url)): Promise<BrandArt> {
  const [square, horizontal] = await Promise.all([load(BAUBLE_ASSETS + BRAND_IMAGES.square.file), load(BAUBLE_ASSETS + BRAND_IMAGES.horizontal.file)]);
  return new BrandArt({ square, horizontal });
}
