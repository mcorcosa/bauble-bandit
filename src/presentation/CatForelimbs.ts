import { Container, Mesh, PlaneGeometry, Rectangle, Sprite, Texture } from 'pixi.js';
import { CAT_GESTURE_ART } from './catGestureFrames';

type Reach = { palm: number; reachX: number; reachY: number; wrist: number; roll: number; grip: number; tail: number };
const { width, height } = CAT_GESTURE_ART;
const smooth = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

// Source detail coordinates. The wrist lies at the center of the cream toes.
const shoulderX = 241, shoulderY = 232, wristX = 181, wristY = 321;
const dx = wristX - shoulderX, dy = wristY - shoulderY, length = Math.hypot(dx, dy);
const axisX = dx / length, axisY = dy / length;

/** A stationary belly, a rolling sphere with a following paw, and a continuous
 * reaching limb. Its transverse cross-sections rotate along a curved centerline. */
export class CatForelimbs {
  private readonly torso: Mesh;
  private readonly rear: Mesh;
  private readonly arm: Mesh;
  private readonly pads: Mesh;
  private readonly toes: Sprite;
  private readonly ball: Sprite;
  private readonly rest: Float32Array;
  private readonly weights: Float32Array;

  constructor(root: Container, atlas: Texture, tailWeight: (stageX: number, stageY: number) => number) {
    const textures = Array.from({ length: 6 }, (_, i) => new Texture({
      source: atlas.source,
      frame: new Rectangle(i % 3 * width, Math.floor(i / 3) * height, width, height),
    }));
    const mesh = (i: number, label: string) => new Mesh({
      texture: textures[i], label, geometry: new PlaneGeometry({ width, height, verticesX: 65, verticesY: 55 }),
    });
    this.torso = mesh(0, 'campaign-cat-torso');
    this.rear = mesh(2, 'campaign-cat-holding-arm');
    this.arm = mesh(3, 'campaign-cat-reaching-arm');
    this.pads = new Mesh({ texture: textures[5], geometry: this.arm.geometry, label: 'campaign-cat-paw-pads' });
    this.ball = new Sprite({ texture: textures[1], label: 'campaign-cat-bauble' });
    this.toes = new Sprite({ texture: textures[4], label: 'campaign-cat-holding-paw' });
    this.ball.pivot.set(97 - 26, 293 - 31);
    this.toes.pivot.set(96 - 26, 238 - 31);
    this.toes.position.copyFrom(this.toes.pivot);
    this.ball.position.copyFrom(this.ball.pivot);
    root.addChild(this.rear, this.torso, this.ball, this.arm, this.pads);
    this.rest = Float32Array.from(this.torso.geometry.getBuffer('aPosition').data);
    this.weights = new Float32Array(this.rest.length * 2);
    for (let i = 0, k = 0; i < this.rest.length; i += 2, k += 4) {
      const x = this.rest[i] + 26, y = this.rest[i + 1] + 31;
      this.weights[k] = tailWeight(x + 390, y + 35);
      this.weights[k + 1] = 1 - smooth((x - 119) / 52);
      this.weights[k + 2] = ((x - shoulderX) * axisX + (y - shoulderY) * axisY) / length;
      this.weights[k + 3] = -(x - shoulderX) * axisY + (y - shoulderY) * axisX;
    }
    const geometries = [this.torso.geometry, this.rear.geometry, this.arm.geometry];
    root.once('destroyed', () => {
      for (const geometry of geometries) geometry.destroy();
      for (const texture of textures) texture.destroy();
    });
  }

  bringHoldingPawForward(root: Container) { root.addChild(this.toes); }

  draw(p: Reach) {
    this.pads.visible = p.palm > 0;
    this.pads.alpha = p.palm;
    const ballX = 52 * p.roll, ballY = -3.8 * p.roll;
    this.ball.position.set(this.ball.pivot.x + ballX, this.ball.pivot.y + ballY);
    this.ball.rotation = .15 * p.roll;
    const handX = ballX + 6 * p.grip, handY = ballY + 5 * p.grip;
    this.toes.position.set(this.toes.pivot.x + handX, this.toes.pivot.y + handY);
    this.toes.rotation = .10 * p.roll + .13 * p.grip;
    const handCos = Math.cos(this.toes.rotation) - 1, handSin = Math.sin(this.toes.rotation);

    const aimX = dx + p.reachX, aimY = dy + p.reachY;
    const span = Math.hypot(aimX, aimY);
    const normalX = -aimY / span, normalY = aimX / span;
    // Foreshortening leaves a little volume on the outside of the elbow.
    const bend = -Math.min(span * .13, Math.max(0, length - span) * .28);
    const torso = this.torso.geometry.getBuffer('aPosition'), rear = this.rear.geometry.getBuffer('aPosition');
    const arm = this.arm.geometry.getBuffer('aPosition');
    for (let i = 0, k = 0; i < this.rest.length; i += 2, k += 4) {
      const ox = this.rest[i], oy = this.rest[i + 1], x = ox + 26, y = oy + 31;
      const tail = this.weights[k] * p.tail, hand = this.weights[k + 1];
      torso.data[i] = ox - 18 * tail;
      torso.data[i + 1] = oy + 7 * tail;
      rear.data[i] = ox + hand * (handCos * (x - 96) - handSin * (y - 238) + handX);
      rear.data[i + 1] = oy + hand * (handSin * (x - 96) + handCos * (y - 238) + handY);

      // Vertex cells outside the illustrated sleeve have zero coverage.
      if (x < 134 || x > 277 || y < 189 || y > 350) continue;
      const along = this.weights[k + 2], side = this.weights[k + 3];
      // The final third keeps its native length, preserving the three rounded
      // toes. Shortening is distributed along the orange sleeve.
      const transition = Math.max(0, Math.min(.24, along - .56));
      const distalLength = Math.max(0, along - .80) + transition * transition / .48;
      const shaftLength = (along - distalLength) / .68;
      const longitudinal = shaftLength * (span - .32 * length) + distalLength * length;
      const t = Math.max(0, Math.min(1, along / .80));
      const depth = bend * Math.sin(Math.PI * t) ** 2;
      const endTurn = p.wrist * .20 * smooth((along - .44) / .42);
      const u = longitudinal - span, v = side + depth;
      const turnedU = Math.cos(endTurn) * u - Math.sin(endTurn) * v + span;
      const turnedV = Math.sin(endTurn) * u + Math.cos(endTurn) * v;
      arm.data[i] = shoulderX + aimX / span * turnedU + normalX * turnedV - 26;
      arm.data[i + 1] = shoulderY + aimY / span * turnedU + normalY * turnedV - 31;
    }
    torso.update();
    rear.update();
    arm.update();
  }
}
