import { CanvasSource, Rectangle, Texture } from 'pixi.js';
import { DirectionalLight, HemisphereLight, NoToneMapping, OrthographicCamera, Scene, type WebGLRenderer } from 'three';
import type { BanditCatRig } from './BanditCatRig';
import { BanditCatAnimation } from './BanditCatAnimation';
import type { CampaignCatLayer } from './CampaignBoardLayer';
export type { CampaignCatLayer } from './CampaignBoardLayer';

export const CAT_ATLAS_WIDTH = 216;
export const CAT_ATLAS_HEIGHT = 176;

/** A scissored scene shares the board context and texture source; Pixi composes
 * two atlas frames. The board camera and input mapper are unchanged.
 * Only the campaign HUD attaches this frame. Menu/Wardrobe can reuse the rig and
 * adapter later without changing their route or equip/save contracts.
 */
export class BanditCatLayer implements CampaignCatLayer {
  readonly texture: Texture;
  private readonly animation: BanditCatAnimation;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1.7, 1.7, 2.77, 0, .1, 20);
  private dirty = true;
  private failed = false;

  constructor(private readonly renderer: WebGLRenderer, source: CanvasSource, private readonly rig: BanditCatRig,
    private readonly healthy: () => boolean, private readonly changed: () => void = () => source.update()) {
    this.animation = new BanditCatAnimation(rig);
    this.texture = new Texture({ source, frame: new Rectangle(0, 360, CAT_ATLAS_WIDTH, CAT_ATLAS_HEIGHT), dynamic: true });
    this.camera.position.set(0, 0, 7); this.camera.lookAt(0, 0, 0); this.camera.updateMatrixWorld();
    this.scene.add(rig.root, new HemisphereLight(0xffffff, 0xffffff, Math.PI));
    const key = new DirectionalLight(0xffffff, 1); key.position.set(-3, 5, 6);
    const fill = new DirectionalLight(0xffffff, .25); fill.position.set(4, 2, 4);
    this.scene.add(key, fill);
  }

  invalidate(): void { this.dirty = true; }

  update(deltaMS: number, reduced: boolean): boolean {
    if (this.failed || !this.healthy()) return false;
    const changed = this.animation.update(deltaMS, reduced);
    if (!this.dirty && !changed) return true;
    const toneMapping = this.renderer.toneMapping;
    const exposure = this.renderer.toneMappingExposure;
    try {
      this.renderer.toneMapping = NoToneMapping;
      this.renderer.toneMappingExposure = 1;
      this.renderer.setScissorTest(true);
      this.renderer.setViewport(0, 0, CAT_ATLAS_WIDTH, CAT_ATLAS_HEIGHT);
      this.renderer.setScissor(0, 0, CAT_ATLAS_WIDTH, CAT_ATLAS_HEIGHT);
      this.renderer.render(this.scene, this.camera);
      if (!this.healthy()) return false;
      this.changed(); this.dirty = false;
      return true;
    } catch { this.failed = true; return false; }
    finally { this.renderer.toneMapping = toneMapping; this.renderer.toneMappingExposure = exposure; }
  }

  detach(): void { this.animation.reset(); this.dirty = true; }
  destroy(): void { this.rig.dispose(); this.texture.destroy(); this.scene.clear(); }
}
