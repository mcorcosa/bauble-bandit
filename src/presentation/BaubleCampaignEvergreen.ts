import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { LOGICAL_SCREEN } from './layout';

const CORNERS = [
  { name: 'top-left', right: false, bottom: false },
  { name: 'bottom-right', right: true, bottom: true },
  { name: 'bottom-left', right: false, bottom: true },
] as const;

export async function loadCampaignEvergreen(): Promise<() => Container> {
  const corners = await Promise.all(CORNERS.map(async corner => ({
    ...corner,
    texture: await Assets.load<Texture>(`${BAUBLE_ASSETS}evergreen/${corner.name}.webp`),
  })));

  return () => {
    const background = new Container({ label: 'campaign-evergreen', eventMode: 'none' });
    for (const { name, right, bottom, texture } of corners) {
      const sprite = new Sprite({ texture, label: `evergreen:${name}` });
      sprite.anchor.set(right ? 1 : 0, bottom ? 1 : 0);
      sprite.position.set(right ? LOGICAL_SCREEN.width : 0, bottom ? LOGICAL_SCREEN.height : 0);
      // The packed textures include the intended edge crop at 3× logical resolution.
      sprite.scale.set(1 / 3);
      background.addChild(sprite);
    }
    return background;
  };
}
