import { Container, Graphics, GraphicsContext, Mesh, MeshGeometry, Sprite, Texture } from 'pixi.js';
import { eventDuration, type PlayFrame } from '../application/PlaySession';
import { SIZE, type Board, type Piece, type ResolutionEvent } from '../domain';
import { boardPoint, screenPoint, StampPose } from './BakedDepth';
import { breaksBaubleShell, SHELL_GONE_MS, SHELL_SPLIT_MS } from './baubleBreakTiming';
import { BOARD_CELL } from './layout';

type XY = readonly [x: number, y: number];
const FRAME = 180;
const JOINT: XY = [.50, .52];
// Each cut curves through the visible ceramic before continuing into the
// transparent padding. Only the portion on the ceramic receives a glint.
const seams: readonly (readonly XY[])[] = [
  [JOINT, [.46, .45], [.47, .40], [.53, .34], [.54, .27], [.50, .20], [.50, .15], [.54, 0]],
  [JOINT, [.56, .55], [.62, .52], [.68, .47], [.74, .46], [.80, .48], [1, .43]],
  [JOINT, [.54, .61], [.50, .66], [.47, .71], [.48, .77], [.53, .83], [.46, 1]],
  [JOINT, [.43, .50], [.37, .53], [.31, .57], [.24, .56], [.19, .54], [0, .57]],
];
const surfaceSeams = seams.map(seam => seam.slice(0, -1));
const branches: readonly (readonly XY[])[] = [
  [[.53,.34], [.60,.31], [.63,.27]], [[.68,.47], [.70,.39], [.73,.37]],
  [[.47,.71], [.39,.73], [.36,.77]], [[.31,.57], [.30,.64], [.26,.68]],
];
const corners: readonly XY[] = [[1, 0], [1, 1], [0, 1], [0, 0]];
const pivots: readonly XY[] = [[.71, .26], [.71, .74], [.27, .75], [.27, .28]];
const MATCH_CONFIRM_KEYS = [[0, 1, 1], [36, 1.10, .82], [70, 1.15, 1.13], [SHELL_SPLIT_MS, 1.055, 1.055]] as const;
const MAX_SHELL_SPARKS = 6;
const SPARK_BUDGET = 72;

function trace(context: GraphicsContext, path: readonly XY[], pivot: XY, offset = 0): void {
  const [x, y] = path[0];
  context.moveTo((x - pivot[0]) * FRAME + offset, (y - pivot[1]) * FRAME + offset);
  for (const [px, py] of path.slice(1)) context.lineTo((px - pivot[0]) * FRAME + offset, (py - pivot[1]) * FRAME + offset);
}

function crackLines(stage: number): GraphicsContext {
  const crack = new GraphicsContext();
  const paths = surfaceSeams.map(seam => seam.slice(0, Math.ceil((seam.length - 1) * stage / 3) + 1));
  if (stage === 3) paths.push(...branches.map(branch => [...branch]));
  for (const [offset, color, width, alpha] of [[1.1, 0xffefd7, 1.8, .83], [0, 0x321f2b, 2.5, .82]]) {
    for (const path of paths) trace(crack, path, [.5, .5], offset);
    crack.stroke({ color, width, alpha, cap: 'round', join: 'round' });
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
    const rimGlint = new GraphicsContext();
    const edges = [surfaceSeams[i], surfaceSeams[(i + 1) % seams.length]];
    for (const path of edges) trace(rimGlint, path, [px, py], 1);
    rimGlint.stroke({ color: 0x462a29, width: 3.5, alpha: .58, cap: 'round', join: 'round' });
    for (const path of edges) trace(rimGlint, path, [px, py]);
    rimGlint.stroke({ color: 0xfff0d7, width: 1.9, alpha: .93, cap: 'round', join: 'round' });
    return {
      x: (px - .5) * FRAME,
      y: (py - .5) * FRAME,
      geometry,
      rimGlint,
    };
  });
}

/** Use the existing intact-shell beat: tighten, rebound, then meet the original split pose. */
function matchConfirmationScale(age: number): readonly [number, number] {
  const end = MATCH_CONFIRM_KEYS.findIndex(key => key[0] > age);
  if (end < 1) return [1.055, 1.055];
  const [startTime, sx, sy] = MATCH_CONFIRM_KEYS[end - 1], [endTime, ex, ey] = MATCH_CONFIRM_KEYS[end];
  const t = (age - startTime) / (endTime - startTime);
  const eased = t * t * (3 - 2 * t);
  return [sx + (ex - sx) * eased, sy + (ey - sy) * eased];
}

class ShellTile {
  readonly root = new Container({ label: 'baked-shell-tile', eventMode: 'none', visible: false });
  private readonly body = new Sprite({ texture: Texture.EMPTY, anchor: .5, label: 'baked-shell-whole', eventMode: 'none' });
  private readonly crack = new Graphics({ label: 'baked-crack-lines', eventMode: 'none' });
  private readonly parts: readonly Mesh[];
  private readonly rims: readonly Graphics[];
  private readonly sparks: readonly Graphics[];
  private size = 1;
  private direction = 1;
  piece?: Piece;

  constructor(private readonly shapes: ReturnType<typeof fragments>, private readonly cracks: readonly GraphicsContext[],
    sparkShape: GraphicsContext) {
    this.parts = shapes.map(({ geometry }) => new Mesh({
      geometry, texture: Texture.EMPTY, label: 'baked-shell-fragment', eventMode: 'none', visible: false,
    }));
    this.rims = shapes.map(({ rimGlint }) => new Graphics({ context: rimGlint, label: 'baked-rim-glint', visible: false }));
    this.sparks = Array.from({ length: MAX_SHELL_SPARKS }, () =>
      new Graphics({ context: sparkShape, label: 'baked-shell-spark', eventMode: 'none', visible: false }));
    this.root.addChild(this.body, ...this.parts, ...this.rims, this.crack, ...this.sparks);
  }

  start(texture: Texture, x: number, y: number, size: number, rotation: number, direction: number): void {
    this.body.texture = texture;
    for (const part of this.parts) part.texture = texture;
    this.root.position.set(x, y);
    this.root.rotation = rotation;
    this.size = size;
    this.direction = direction;
  }

  draw(age: number, confirm: boolean, sparkCount: number): void {
    const whole = age < SHELL_SPLIT_MS;
    this.body.label = 'baked-shell-whole';
    this.body.alpha = 1;
    this.body.visible = whole;
    this.crack.visible = whole && (!confirm || age >= 56);
    if (whole) {
      const strain = age / SHELL_SPLIT_MS;
      if (confirm) {
        const [sx, sy] = matchConfirmationScale(age);
        this.root.scale.set(this.size * sx, this.size * sy);
      } else this.root.scale.set(this.size * (1 + .055 * strain));
      const crackProgress = confirm ? Math.max(0, (age - 56) / (SHELL_SPLIT_MS - 56)) : strain;
      this.crack.context = this.cracks[Math.min(this.cracks.length - 1, Math.floor(crackProgress * this.cracks.length))];
      this.crack.alpha = .56 + .44 * crackProgress;
    } else {
      this.root.scale.set(this.size * 1.055);
    }
    const t = Math.max(0, (age - SHELL_SPLIT_MS) / (SHELL_GONE_MS - SHELL_SPLIT_MS));
    const travel = 1 - (1 - t) ** 2.2;
    this.parts.forEach((part, i) => {
      part.visible = !whole;
      const rim = this.rims[i];
      rim.visible = !whole;
      if (whole) return;
      const { x, y } = this.shapes[i];
      part.position.set(x * (1 + travel * 1.65), y * (1 + travel * 1.56) - 48 * t + 114 * t ** 2);
      part.rotation = this.direction * (i % 2 ? 1 : -1) * (i % 3 + 2.2) * t * .44;
      part.scale.set(1 - .40 * Math.sin(t * (2.8 + i * .48)) ** 2, 1 - .24 * t);
      part.alpha = Math.min(1, (1 - t) * 2.4);
      rim.position.copyFrom(part.position);
      rim.rotation = part.rotation;
      rim.scale.copyFrom(part.scale);
      rim.alpha = part.alpha * (.38 + .62 * Math.sin(Math.PI * Math.min(1, t * 1.17)));
    });
    this.sparks.forEach((spark, i) => {
      spark.visible = !whole && i < sparkCount && t < .92;
      if (!spark.visible) return;
      const angle = i * Math.PI * 2 / MAX_SHELL_SPARKS + this.direction * .33;
      const radius = 30 + (78 + (i % 3) * 10) * travel;
      spark.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius - 36 * t + 72 * t ** 2);
      spark.rotation = angle + Math.PI / 2;
      spark.scale.set(.65 + .3 * (i % 2), 1.1 + .6 * (1 - travel));
      spark.alpha = Math.min(1, t * 9) * (1 - t) ** 1.3;
    });
  }

  // The board withdraws cleared stamps at impact. Keep the newly exposed
  // painted body during the frozen clear's original hold/fade beat.
  drawThawed(age: number): void {
    this.body.label = 'baked-thawed-center';
    this.body.visible = true;
    this.body.alpha = age <= 180 ? 1 : Math.max(0, 1 - (age - 180) / (SHELL_GONE_MS - 180));
    this.root.scale.set(this.size * (.92 + .08 * Math.min(1, age / 50)));
    for (const child of this.root.children) if (child !== this.body) child.visible = false;
  }
}

/** Campaign-only fracture playback. Each part uses UVs from the actual bauble stamp. */
export class BakedShellBreak {
  readonly root = new Container({ label: 'baked-shell-breaks', eventMode: 'none', visible: false });
  private readonly shapes = fragments();
  private readonly cracks = [1, 2, 3].map(crackLines);
  private readonly sparkShape = new GraphicsContext().poly([0,-6, 2,0, 0,5, -2,0]).fill(0xffefd4);
  private readonly pose = new StampPose();
  private readonly pool: ShellTile[] = [];
  private batch: readonly { piece: Piece; index: number; confirm: boolean }[] = [];
  private event?: ResolutionEvent;
  private duration = 0;
  private sparksRemaining = SPARK_BUDGET;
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
    this.sparksRemaining = SPARK_BUDGET;
    let cracking = false;
    if (batchAge < SHELL_GONE_MS) {
      for (const { piece, index, confirm } of this.batch) {
        this.draw(active, piece, index, this.event!.cascade, batchAge, confirm);
        cracking ||= breaksBaubleShell(piece) && active.has(index);
      }
    }
    // Only the regular clear's own crack beat controls its earned-booster stamp.
    this.cracking = cracking && batchAge < SHELL_SPLIT_MS;

    if (fractures) {
      const { strike, age } = fractures;
      for (const { piece, cell, atMs } of strike.hits) {
        const hitAge = age - atMs;
        if (hitAge >= 0 && hitAge < SHELL_GONE_MS && (breaksBaubleShell(piece) || piece.locked && !piece.booster)) {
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
    for (const { geometry, rimGlint } of this.shapes) { geometry.destroy(); rimGlint.destroy(); }
    for (const crack of this.cracks) crack.destroy();
    this.sparkShape.destroy();
  }

  private start(board: Board, event: ResolutionEvent, earlyRemoved?: ReadonlySet<string>): void {
    this.event = event;
    this.duration = eventDuration(event);
    const ordinary = !event.boosterBlasts?.length && !event.removed.some(piece => piece.locked || piece.booster)
      && !event.added.some(piece => piece.booster);
    const matched = new Set(ordinary ? event.score?.groups.flatMap(group => group.ids) : []);
    this.batch = event.removed.flatMap(piece => {
      if (earlyRemoved?.has(piece.id) || piece.booster) return [];
      const index = board.cells.indexOf(piece.id);
      return index < 0 ? [] : [{ piece, index, confirm: matched.has(piece.id) }];
    });
  }

  private draw(active: Set<number>, piece: Piece, index: number, cascade: number, age: number, confirm = false): void {
    const texture = this.textures.get(`body-${piece.color}-2`);
    if (!texture) return;
    let tile = this.pool[index];
    if (!tile) {
      this.pool[index] = tile = new ShellTile(this.shapes, this.cracks, this.sparkShape);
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
    if (piece.locked) {
      tile.drawThawed(age);
      return;
    }
    const sparkCount = age >= SHELL_SPLIT_MS ? Math.min(this.sparksRemaining, 3 + Math.min(3, Math.max(0, cascade - 1))) : 0;
    this.sparksRemaining -= sparkCount;
    tile.draw(age, confirm, sparkCount);
  }
}
