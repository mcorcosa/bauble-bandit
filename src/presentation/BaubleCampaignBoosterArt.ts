import { Assets, type Texture } from 'pixi.js';
import bomb from '../../scripts/assets/booster-sandbox/bauble-bomb.png';
import crossburst from '../../scripts/assets/booster-sandbox/crossburst.png';
import colorSweep from '../../scripts/assets/booster-sandbox/color-sweep.png';

export async function loadCampaignBoosterArt() {
  const textures = await Assets.load<Texture>([bomb, crossburst, colorSweep]);
  return { bomb: textures[bomb], crossburst: textures[crossburst], 'color-sweep': textures[colorSweep] };
}
