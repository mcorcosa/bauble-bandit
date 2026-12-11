import { Assets, Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import type { TreeLightArt } from './CaughtLightsWin';
import { loadCatGestureArt } from './CampaignCatGestures';
import { LOGICAL_SCREEN } from './layout';

// The reference is framed at 912 × 1622. The board and its hit regions keep
// their logical coordinates, while the paper, lettering and sculpted wells fit around them.
export const LIGHTS_SCALE = { x: LOGICAL_SCREEN.width / 912, y: LOGICAL_SCREEN.height / 1622 };
let stage: Texture | undefined;
let winArt: TreeLightArt | undefined;
let gestureArt: Awaited<ReturnType<typeof loadCatGestureArt>> | undefined;

export function caughtLightsWinArt(): TreeLightArt | undefined { return winArt; }
export function caughtLightsGestureArt() { return gestureArt; }

export function caughtLightsStage(): Texture | undefined { return stage; }

export function caughtLightsBackground(texture: Texture): Sprite {
  const sprite = new Sprite({ texture, label: 'campaign-evergreen', eventMode: 'none' });
  sprite.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
  return sprite;
}

export async function loadCampaignEvergreen(): Promise<() => Sprite> {
  const load = (file: string) => Assets.load<Texture>(BAUBLE_ASSETS + 'caught-lights/' + file);
  const [texture, expression, halo, topper, gestures] = await Promise.all([
    load('stage.webp'), load('win-expression.webp'), load('win-halo.png'), load('win-topper.webp'),
    loadCatGestureArt(),
  ]);
  winArt = { expression, halo, topper };
  gestureArt = gestures;
  stage = texture;
  return () => caughtLightsBackground(texture);
}
