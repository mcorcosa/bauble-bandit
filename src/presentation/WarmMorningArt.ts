import { Assets, type Texture } from 'pixi.js';
import { PolarArt } from './PolarArt';
import { loadSoftPenguinArt } from './SoftPenguinArt';

/** Original companion PNG only; animation never loads generated replacement artwork. */
export async function loadWarmMorningArt(): Promise<PolarArt> {
  const companion = await Assets.load<Texture>(`${import.meta.env.BASE_URL}assets/warm-morning-v1/companion.png`);
  const base = await loadSoftPenguinArt();
  const specs = [...base.manifest.assets, { id: 'companion_warm', file: 'companion.png', width: companion.width,
    height: companion.height, anchor: [.5, .5] as [number, number] }];
  const textures = Object.fromEntries(base.manifest.assets.map(spec => [spec.id, base.texture(spec.id)]));
  class WarmArt extends PolarArt { override destroy(): void { base.destroy(); } }
  return new WarmArt({ ...base.manifest, assets: specs }, { ...textures, companion_warm: companion }, 'soft-penguins');
}
