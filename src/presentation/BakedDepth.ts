import { BAUBLE_CAMERA, boardPlaneScale } from './BaubleBoardPerspective';
import { GAME_LAYOUT } from './layout';

type Vector = { x: number; y: number; z: number };
const half = GAME_LAYOUT.board.width / 2;
const distance = Math.hypot(BAUBLE_CAMERA.y, BAUBLE_CAMERA.z);
const sin = -BAUBLE_CAMERA.y / distance, cos = BAUBLE_CAMERA.z / distance;
const focal = half / Math.tan(BAUBLE_CAMERA.fov * Math.PI / 360);
const center = half - BAUBLE_CAMERA.viewOffsetY;
const vec = (x: number, y: number, z: number): Vector => ({ x, y, z });
const sum = (a: Vector, b: Vector, scaleA: number, scaleB: number) =>
  vec(a.x * scaleA + b.x * scaleB, a.y * scaleA + b.y * scaleB, a.z * scaleA + b.z * scaleB);
const length = ({ x, y, z }: Vector) => Math.hypot(x, y, z);
const unit = (v: Vector) => { const n = length(v); return vec(v.x / n, v.y / n, v.z / n); };
const cross = (a: Vector, b: Vector) => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);

/** Reproduce the pinned camera's projected atlas stamps with scalar perspective math. */
export function boardPoint(x: number, y: number, z: number): Vector {
  const scale = boardPlaneScale(z);
  const worldY = (half - y) * BAUBLE_CAMERA.boardHeightScale;
  return vec((x - half) * scale, BAUBLE_CAMERA.y + (worldY - BAUBLE_CAMERA.y) * scale, z);
}

export function screenPoint({ x, y, z }: Vector) {
  const depth = distance + y * sin - z * cos;
  return { x: half + focal * x / depth, y: center - focal * (y * cos + z * sin) / depth,
    scale: distance / depth };
}

export class StampPose {
  right = vec(1, 0, 0);
  up = vec(0, 1, 0);
  forward = vec(0, 0, 1);
  position = vec(0, 0, 0);
  width = 1;
  height = 1;

  face(position: Vector): void {
    this.forward = unit(vec(-position.x, BAUBLE_CAMERA.y - position.y, BAUBLE_CAMERA.z - position.z));
    this.right = unit(vec(this.forward.z, 0, -this.forward.x));
    this.up = cross(this.forward, this.right);
  }

  rotateX(angle: number): void {
    const c = Math.cos(angle), s = Math.sin(angle), up = this.up;
    this.up = sum(up, this.forward, c, s);
    this.forward = sum(up, this.forward, -s, c);
  }

  rotateY(angle: number): void {
    const c = Math.cos(angle), s = Math.sin(angle), right = this.right;
    this.right = sum(right, this.forward, c, -s);
    this.forward = sum(right, this.forward, s, c);
  }

  rotateZ(angle: number): void {
    const c = Math.cos(angle), s = Math.sin(angle), right = this.right;
    this.right = sum(right, this.up, c, s);
    this.up = sum(right, this.up, -s, c);
  }

  atRight(distance: number, position = this.position): Vector {
    return sum(position, this.right, 1, distance);
  }
}

// The baked glyph palette uses linear-light interpolation before RGB quantization.
const channels = (color: number) => [color >> 16 & 255, color >> 8 & 255, color & 255];
const linear = (channel: number) => {
  const s = channel / 255;
  return s < .04045 ? s * .0773993808 : (s * .9478672986 + .0521327014) ** 2.4;
};
const rgb = (l: number) => Math.round(255 * (l < .0031308 ? l * 12.92 : 1.055 * l ** .41666 - .055));
const scoreCream = channels(0xffefd7).map(linear);
export function bakedScoreColor(color: number): number {
  return channels(color).reduce((hex, channel, i) => (hex << 8) | rgb(.925 * linear(channel) + .075 * scoreCream[i]), 0);
}
