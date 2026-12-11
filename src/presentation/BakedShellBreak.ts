import { Container, Graphics, GraphicsContext, Mesh, MeshGeometry, Sprite, Texture } from 'pixi.js';
import { eventDuration, type PlayFrame } from '../application/PlaySession';
import { SIZE, type Board, type ResolutionEvent } from '../domain';
import { boardPoint, screenPoint, StampPose } from './BakedDepth';
import { breaksBaubleShell, SHELL_GONE_MS, SHELL_SPLIT_MS } from './baubleBreakTiming';
import { BOARD_CELL } from './layout';

type XY = readonly [x: number, y: number];
const FRAME = 180;
const JOINT: XY = [.50, .52];
const seams: readonly (readonly XY[])[] = [
  [JOINT, [.45, .42], [.55, .34], [.49, .22], [.54, 0]],
  [JOINT, [.61, .55], [.66, .47], [.79, .49], [1, .43]],
  [JOINT, [.53, .61], [.43, .68], [.54, .80], [.46, 1]],
  [JOINT, [.38, .49], [.33, .58], [.21, .54], [0, .57]],
];
const corners: readonly XY[] = [[1, 0], [1, 1], [0, 1], [0, 0]];
const pivots: readonly XY[] = [[.71, .26], [.71, .74], [.27, .75], [.27, .28]];

function crackLines(segments: number): GraphicsContext {
  const crack = new GraphicsContext();
  for (const [offset, color, width] of [[2.3, 0xffeacb, 3.2], [0, 0x351b29, 5.2]]) {
    for (const seam of seams) {
      crack.moveTo((JOINT[0] - .5) * FRAME + offset, (JOINT[1] - .5) * FRAME);
      for (const [x, y] of seam.slice(1, segments + 1)) crack.lineTo((x - .5) * FRAME + offset, (y - .5) * FRAME);
    }
    crack.stroke({ color, width, cap: 'round', join: 'round' });
  }
  return crack;
}

/** Split the stamp along the same seams drawn over it while it is whole. */
function fragments() {
  return pivots.map(([px, py], i) => {
    const rim = [...seams[i], corners[i], ...seams[(i + 1) % seams.length].slice(1).reverse()];
    const vertices = [[px, py], ...rim];
    const geometry = new MeshGeometry({
      positions: new Float32Array(vertices.flatMap(([x, y]) => [(x - px) * FRAME, (y - py) * FRAME])),
      uvs: new Float32Array(vertices.flat()),
      indices: new Uint32Array(rim.flatMap((_, j) => [0, j + 1, (j + 1) % rim.length + 1])),
    });
    // Draw these shards individually to avoid oversized atlas streaks on ANGLE D3D11.
    geometry.batchMode = 'no-batch';
    return {
      x: (px - .5) * FRAME,
      y: (py - .5) * FRAME,
      geometry,
    };
  });
}

class ShellTile {
  readonly root = new Container({ label: 'baked-shell-tile', eventMode: 'none' });
  private readonly body = new Sprite({ texture: Texture.EMPTY, anchor: .5, label: 'baked-shell-whole', eventMode: 'none' });
  private readonly crack = new Graphics({ label: 'baked-crack-lines', eventMode: 'none' });
  private readonly parts: readonly Mesh[];
  private size = 1;
  private direction = 1;

  constructor(private readonly shapes: ReturnType<typeof fragments>, private readonly cracks: readonly GraphicsContext[]) {
    this.parts = shapes.map(({ geometry }) => new Mesh({
      geometry, texture: Texture.EMPTY, label: 'baked-shell-fragment', eventMode: 'none', visible: false,
    }));
    this.root.addChild(this.body, ...this.parts, this.crack);
  }

  start(texture: Texture, x: number, y: number, size: number, rotation: number, direction: number): void {
    this.body.texture = texture;
    for (const part of this.parts) part.texture = texture;
    this.root.position.set(x, y);
    this.root.rotation = rotation;
    this.size = size;
    this.direction = direction;
  }

  draw(age: number): void {
    const whole = age < SHELL_SPLIT_MS;
    this.body.visible = whole;
    this.crack.visible = whole;
    if (whole) {
      const strain = age / SHELL_SPLIT_MS;
      this.root.scale.set(this.size * (1 + .055 * strain));
      this.crack.context = this.cracks[Math.min(this.cracks.length - 1, Math.floor(strain * this.cracks.length))];
    } else {
      this.root.scale.set(this.size * 1.055);
    }
    const t = Math.max(0, (age - SHELL_SPLIT_MS) / (SHELL_GONE_MS - SHELL_SPLIT_MS));
    const travel = 1 - (1 - t) ** 2.2;
    this.parts.forEach((part, i) => {
      part.visible = !whole;
      if (whole) return;
      const { x, y } = this.shapes[i];
      part.position.set(x * (1 + travel * 2.1), y * (1 + travel * 1.9) - 48 * t + 114 * t ** 2);
      part.rotation = this.direction * (i % 2 ? 1 : -1) * (i % 3 + 2.2) * t * .44;
      part.scale.set(1 - .30 * Math.sin(t * (2.8 + i * .48)) ** 2, 1 - .2 * t);
      part.alpha = Math.min(1, (1 - t) * 2.4);
    });
  }
}

/** Campaign-only fracture playback. Each part uses UVs from the actual bauble stamp. */
export class BakedShellBreak {
  readonly root = new Container({ label: 'baked-shell-breaks', eventMode: 'none', visible: false });
  private readonly shapes = fragments();
  private readonly cracks = [1, 2, 3].map(crackLines);
  private readonly pose = new StampPose();
  private readonly pool: ShellTile[] = [];
  private count = 0;
  private event?: ResolutionEvent;
  private duration = 0;
  cracking = false;

  constructor(private readonly textures: ReadonlyMap<string, Texture>, private readonly density: number) {}

  update(frame: PlayFrame, reduced: boolean): void {
    const transition = frame.transition;
    if (reduced || !transition || transition.anticipation) {
      this.reset();
      return;
    }
    const { event, progress } = transition;
    let age: number;
    if (event.type === 'clear') {
      if (event !== this.event) this.start(frame.board, event);
      age = this.duration * progress;
    } else if (event.type === 'gravity' && this.event?.cascade === event.cascade) {
      age = this.duration + progress * eventDuration(event);
    } else {
      this.reset();
      return;
    }
    this.root.visible = this.count > 0 && age < SHELL_GONE_MS;
    this.cracking = this.root.visible && age < SHELL_SPLIT_MS;
    if (this.root.visible) for (let i = 0; i < this.count; i++) this.pool[i].draw(age);
  }

  reset(): void {
    this.event = undefined;
    this.root.visible = this.cracking = false;
  }

  destroy(): void {
    this.root.destroy({ children: true });
    for (const { geometry } of this.shapes) geometry.destroy();
    for (const crack of this.cracks) crack.destroy();
  }

  private start(board: Board, event: ResolutionEvent): void {
    this.event = event;
    this.duration = eventDuration(event);
    this.count = 0;
    for (const piece of event.removed) {
      if (!breaksBaubleShell(piece)) continue;
      const index = board.cells.indexOf(piece.id);
      const texture = this.textures.get(`body-${piece.color}-2`);
      if (index < 0 || !texture) continue;
      const world = boardPoint((index % SIZE + .5) * BOARD_CELL, (Math.floor(index / SIZE) + .5) * BOARD_CELL, 0);
      const screen = screenPoint(world);
      this.pose.face(world);
      const axis = screenPoint(this.pose.atRight(10, world));
      const slot = this.count++;
      let tile = this.pool[slot];
      if (!tile) {
        this.pool[slot] = tile = new ShellTile(this.shapes, this.cracks);
        this.root.addChild(tile.root);
      }
      tile.root.visible = true;
      tile.start(texture, screen.x, screen.y, screen.scale / this.density,
        Math.atan2(axis.y - screen.y, axis.x - screen.x), (index + event.cascade) % 2 ? 1 : -1);
    }
    for (let i = this.count; i < this.pool.length; i++) this.pool[i].root.visible = false;
  }
}
