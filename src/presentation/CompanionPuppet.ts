import { Container, MeshPlane, type DestroyOptions } from 'pixi.js';
import type { PolarArt } from './PolarArt';
import { companionBreath, COMPANION_DANCE_MS } from './CompanionMotion';

export interface CompanionPose {
  age: number;
  speaking: boolean;
  reaction: number;
  reactionDuration: number;
  mood: 'cheer' | 'nod';
  combo: number;
  celebration?: number;
  joyElapsed?: number;
  joyPower?: number;
  dancing?: boolean;
}

/** Animate the original PNG's vertices; never replace or repaint its artwork. */
export class CompanionPuppet extends Container {
  private readonly image: MeshPlane;
  private readonly rest: Float32Array;
  private readonly weights: Float32Array;
  constructor(art: PolarArt, private readonly reduced = false) {
    super(); this.label = 'companion'; this.eventMode = 'none';
    const texture = art.texture('companion_warm');
    this.image = new MeshPlane({ texture, verticesX: 33, verticesY: 33 });
    this.image.label = 'companion-original-image'; this.image.eventMode = 'none';
    this.image.position.set(-texture.width / 2, -texture.height / 2);
    this.addChild(this.image);
    const data = this.image.geometry.getAttribute('aPosition').buffer.data;
    this.rest = new Float32Array(data);
    this.weights = new Float32Array(data.length / 2 * 4);
    const weight = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => {
      const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      return Math.max(0, 1 - q) ** 2;
    };
    for (let i = 0; i < this.rest.length; i += 2) {
      const x = this.rest[i] * 256 / texture.width, y = this.rest[i + 1] * 256 / texture.height, w = i / 2 * 4;
      this.weights[w] = weight(x, y, 56, 161, 29, 25);
      this.weights[w + 1] = weight(x, y, 205, 124, 22, 42);
      this.weights[w + 2] = weight(x, y, 126, 56, 36, 29);
      this.weights[w + 3] = weight(x, y, 142, 136, 17, 20);
    }
  }
  update(pose: CompanionPose): void {
    const positions = this.image.geometry.getAttribute('aPosition').buffer;
    const data = positions.data;
    data.set(this.rest);
    if (!this.reduced) {
      const t = pose.age / 1000, elapsed = pose.reactionDuration - pose.reaction;
      const joyTime = pose.joyElapsed ?? pose.celebration ?? elapsed;
      const duration = pose.dancing ? COMPANION_DANCE_MS : 900;
      const cheering = joyTime >= 0 && joyTime < duration && (pose.joyElapsed !== undefined || pose.celebration !== undefined || (pose.reaction > 0 && pose.mood === 'cheer'));
      const strength = (pose.joyPower ?? 1) * (pose.dancing ? Math.min(1, Math.max(0, (duration - joyTime) / 500)) : Math.max(0, 1 - joyTime / 900));
      const flap = Math.max(0, joyTime - 75) / 90;
      const breath = companionBreath(pose.age), follow = companionBreath(pose.age - 140);
      const left = cheering ? Math.sin(flap) * -.32 * strength : (follow - breath) * .28;
      const right = cheering ? Math.sin(flap) * .32 * strength : pose.age < 1800 ? Math.sin(t * 9) * .16 * (1 - pose.age / 1800) : (breath - follow) * .32;
      const tuft = (companionBreath(pose.age - 230) - breath) * .25;
      const mouth = pose.speaking ? Math.sin(t * 14) * .06 : 0;
      const sx = this.image.texture.width / 256, sy = this.image.texture.height / 256;
      const lc = Math.cos(left), ls = Math.sin(left), rc = Math.cos(right), rs = Math.sin(right), tc = Math.cos(tuft), ts = Math.sin(tuft);
      for (let i = 0; i < data.length; i += 2) {
        const x = this.rest[i] / sx, y = this.rest[i + 1] / sy, w = i / 2 * 4;
        const lx = x - 79, ly = y - 150, rx = x - 188, ry = y - 153, tx = x - 127, ty = y - 80;
        let dx = ((lc - 1) * lx - ls * ly) * this.weights[w]
          + ((rc - 1) * rx - rs * ry) * this.weights[w + 1]
          + ((tc - 1) * tx - ts * ty) * this.weights[w + 2];
        let dy = (ls * lx + (lc - 1) * ly) * this.weights[w]
          + (rs * rx + (rc - 1) * ry) * this.weights[w + 1]
          + (ts * tx + (tc - 1) * ty) * this.weights[w + 2]
          + (y - 118) * mouth * this.weights[w + 3];
        // Feet stay planted. The torso stretches up on inhale and eases down on exhale.
        const planted = Math.max(0, Math.min(1, (214 - y) / 55));
        dx -= (x - 130) * .028 * breath * planted;
        dy += (y - 214) * .052 * breath * planted;
        data[i] = this.rest[i] + dx * sx; data[i + 1] = this.rest[i + 1] + dy * sy;
      }
    }
    positions.update();
  }
  override destroy(options?: DestroyOptions): void {
    if (this.destroyed) return;
    const geometry = this.image.geometry;
    this.image.destroy({ texture: false, textureSource: false });
    geometry.destroy();
    super.destroy(options);
  }
}
