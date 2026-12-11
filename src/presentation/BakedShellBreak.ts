import { Container, Graphics, GraphicsContext, Mesh, MeshGeometry, Sprite, Texture } from 'pixi.js';
import { eventDuration, type PlayFrame } from '../application/PlaySession';
import { SIZE, type Board, type Piece, type ResolutionEvent } from '../domain';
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
  readonly root = new Container({ label: 'baked-shell-tile', eventMode: 'none', visible: false });
  private readonly body = new Sprite({ texture: Texture.EMPTY, anchor: .5, label: 'baked-shell-whole', eventMode: 'none' });
  private readonly crack = new Graphics({ label: 'baked-crack-lines', eventMode: 'none' });
  private readonly parts: readonly Mesh[];
  private size = 1;
  private direction = 1;
  piece?: Piece;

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
  private batch: readonly { piece: Piece; index: number }[] = [];
  private event?: ResolutionEvent;
  private duration = 0;
  cracking = false;

  constructor(private readonly textures: ReadonlyMap<string, Texture>, private readonly density: number) {}

  update(frame: PlayFrame, reduced: boolean): void {
    const transition = frame.transition;
    const fractures = frame.boosterStrike ?? frame.strikeFractures;
    if (reduced || (!transition && !fractures)) {
      if (this.root.visible || this.event) this.reset();
      return;
    }

    let batchAge = Infinity;
    if (transition?.event.type === 'clear' && !transition.anticipation) {
      if (transition.event !== this.event) this.start(frame.board, transition.event, transition.earlyRemoved);
      batchAge = this.duration * transition.progress;
    } else if (transition?.event.type === 'gravity' && this.event?.cascade === transition.event.cascade) {
      batchAge = this.duration + transition.progress * eventDuration(transition.event);
    } else {
      this.event = undefined;
      this.batch = [];
    }

    const active = new Set<number>();
    if (batchAge < SHELL_GONE_MS) {
      for (const { piece, index } of this.batch) this.draw(active, piece, index, this.event!.cascade, batchAge);
    }
    // Only the regular clear's own crack beat controls its earned-booster stamp.
    this.cracking = active.size > 0 && batchAge < SHELL_SPLIT_MS;

    if (fractures) {
      const { strike, age } = fractures;
      for (const { piece, cell, atMs } of strike.hits) {
        const hitAge = age - atMs;
        if (hitAge >= 0 && hitAge < SHELL_GONE_MS && breaksBaubleShell(piece)) {
          this.draw(active, piece, cell.row * SIZE + cell.column, strike.cascade, hitAge);
        }
      }
    }

    this.pool.forEach((tile, index) => { if (!active.has(index)) tile.root.visible = false; });
    this.root.visible = active.size > 0;
  }

  reset(): void {
    this.event = undefined;
    this.batch = [];
    this.pool.forEach(tile => { tile.root.visible = false; });
    this.root.visible = this.cracking = false;
  }

  destroy(): void {
    this.root.destroy({ children: true });
    for (const { geometry } of this.shapes) geometry.destroy();
    for (const crack of this.cracks) crack.destroy();
  }

  private start(board: Board, event: ResolutionEvent, earlyRemoved?: ReadonlySet<string>): void {
    this.event = event;
    this.duration = eventDuration(event);
    this.batch = event.removed.flatMap(piece => {
      if (earlyRemoved?.has(piece.id) || !breaksBaubleShell(piece)) return [];
      const index = board.cells.indexOf(piece.id);
      return index < 0 ? [] : [{ piece, index }];
    });
  }

  private draw(active: Set<number>, piece: Piece, index: number, cascade: number, age: number): void {
    const texture = this.textures.get(`body-${piece.color}-2`);
    if (!texture) return;
    let tile = this.pool[index];
    if (!tile) {
      this.pool[index] = tile = new ShellTile(this.shapes, this.cracks);
      this.root.addChild(tile.root);
    }
    if (!tile.root.visible || tile.piece !== piece) {
      const world = boardPoint((index % SIZE + .5) * BOARD_CELL, (Math.floor(index / SIZE) + .5) * BOARD_CELL, 0);
      const screen = screenPoint(world);
      this.pose.face(world);
      const axis = screenPoint(this.pose.atRight(10, world));
      tile.piece = piece;
      tile.start(texture, screen.x, screen.y, screen.scale / this.density,
        Math.atan2(axis.y - screen.y, axis.x - screen.x), (index + cascade) % 2 ? 1 : -1);
    }
    active.add(index);
    tile.root.visible = true;
    tile.draw(age);
  }
}
