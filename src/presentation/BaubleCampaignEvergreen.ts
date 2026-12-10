import { Assets, Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { LOGICAL_SCREEN } from './layout';

// The reference is framed at 912 × 1622. The board and its hit regions keep
// their logical coordinates, while the paper, lettering and sculpted wells fit around them.
export const LIGHTS_SCALE = { x: LOGICAL_SCREEN.width / 912, y: LOGICAL_SCREEN.height / 1622 };
let stage: Texture | undefined;

export function caughtLightsStage(): Texture | undefined { return stage; }

export function caughtLightsBackground(texture: Texture): Sprite {
  const sprite = new Sprite({ texture, label: 'campaign-evergreen', eventMode: 'none' });
  sprite.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
  return sprite;
}

export async function loadCampaignEvergreen(): Promise<() => Sprite> {
  const texture = await Assets.load<Texture>(BAUBLE_ASSETS + 'caught-lights/stage.webp');
  stage = texture;
  return () => caughtLightsBackground(texture);
}
