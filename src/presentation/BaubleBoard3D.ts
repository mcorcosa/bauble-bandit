import { CanvasSource, DOMAdapter, Rectangle, Texture } from 'pixi.js';
import {
  Color, DirectionalLight, DynamicDrawUsage, HemisphereLight, InstancedBufferAttribute, InstancedMesh,
  Euler, Matrix4, Mesh, MeshBasicMaterial, MeshPhongMaterial, MeshStandardMaterial, NeutralToneMapping,
  Object3D, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Scene, Vector3, WebGLRenderer,
  type BufferGeometry, type Material,
} from 'three';
import { eventDuration, type PlayFrame } from '../application/PlaySession';
import { BLOCKER_STRESS_MS, type BlockerBreakPlayback } from '../application/BlockerBreakPlayback';
import { DEFAULT_COLORS, SIZE, type ResolutionEvent } from '../domain';
import {
  BAUBLE_BODY_Y, BAUBLE_TRAY_DEPTH,
  baubleContactPaint, baubleFragments, baubleGeometry, baublePaintAtlas, baublePreviewLight, starGeometry, trayGeometry, trayLipGeometry,
} from './BaubleBoard3DArt';
import { baubleFracture, baubleFracturePattern, baubleShardPath, baubleShardPose, MAX_PARTICLES_PER_BAUBLE, type FracturePattern } from './BaubleFracture';
import { BaubleShardParticles } from './BaubleShardParticles';
import { BAUBLE_MATERIALS } from './BaubleBanditArt';
import { BAUBLE_CAMERA, BAUBLE_PERSPECTIVE, baubleSwipeScissor, boardPlaneScale, type BoardProjection, type BoardScissor } from './BaubleBoardPerspective';
import { COLLECTIBLE_STAR_COLORS } from './CollectibleStarArt';
import { BOARD_CELL as CELL, GAME_LAYOUT } from './layout';
import { TILE_POOL_SIZE, type TileProjection } from './playProjection';
import { BanditCatLayer, CAT_ATLAS_HEIGHT, type CampaignCatLayer } from './BanditCatLayer';
import { loadBanditCatRig, type BanditCatRig } from './BanditCatRig';
import { baubleScoreGlyphs } from './BaubleScoreGlyphs';
import { MATCH_SCORE_POOL_SIZE, type MatchScoreLabel } from './MatchScores';
import { baubleRenderDensity } from './BaubleRenderBudget';
import { baubleIceGeometry, baubleIceLockGeometry, baubleIceMaterial, baubleIcePose } from './BaubleIceArt';

const EDGE = GAME_LAYOUT.board.width;
const HALF_EDGE = EDGE / 2;
const TRAY_SURFACE = -32;
const CONVEYOR_DEPTH = 63;
const COLOR_INDEX: ReadonlyMap<string, number> = new Map(DEFAULT_COLORS.map((color, i) => [color, i]));
const PREVIEW_COLORS = DEFAULT_COLORS.map(color => new Color(BAUBLE_MATERIALS[color].lit));
const SCORE_DEPTH = 104;
const SCORE_FACE_TINT = new Color(0xffefd7);

/** Move from a board address along the viewing ray to any parallel depth plane. */
export function placeBaubleBoardPoint(out: Vector3, x: number, y: number, z: number): void {
  const scale = boardPlaneScale(z);
  const worldY = (HALF_EDGE - y) * BAUBLE_CAMERA.boardHeightScale;
  out.set((x - HALF_EDGE) * scale, BAUBLE_CAMERA.y + (worldY - BAUBLE_CAMERA.y) * scale, z);
}

export function createBaubleBoardCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(BAUBLE_CAMERA.fov, 1, 50, 1400);
  camera.setViewOffset(EDGE, EDGE, 0, BAUBLE_CAMERA.viewOffsetY, EDGE, EDGE);
  camera.position.set(0, BAUBLE_CAMERA.y, BAUBLE_CAMERA.z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

/** Use the same board corners as Pixi, before the high-resolution buffer is downsampled. */
function boardClipPlanes(camera: PerspectiveCamera): Plane[] {
  const corners = [[0, 0], [EDGE, 0], [EDGE, EDGE], [0, EDGE]].map(([x, y]) => {
    const point = new Vector3();
    placeBaubleBoardPoint(point, x, y, 0);
    return point;
  });
  const center = new Vector3();
  return corners.map((corner, index) => {
    const plane = new Plane().setFromCoplanarPoints(camera.position, corner, corners[(index + 1) % corners.length]);
    return plane.distanceToPoint(center) >= 0 ? plane : plane.negate();
  });
}

export interface CampaignBoardLayer {
  readonly texture: Texture;
  readonly mascot?: CampaignCatLayer;
  readonly projection: BoardProjection;
  update(frame: PlayFrame, tiles: readonly TileProjection[], density: number, reduced: boolean, scores: readonly MatchScoreLabel[],
    iceBreaks?: BlockerBreakPlayback): boolean;
  flush(): void;
  detach(): void;
  destroy(): void;
}

type FractureTile = {
  x: number; y: number; color: number; seed: number;
  fracture: ReturnType<typeof baubleFracture>; pattern: FracturePattern;
};
type Clear = {
  event: ResolutionEvent;
  duration: number;
  shellCount: 4 | 5;
  tiles: Map<string, FractureTile>;
};

function shardDirection(direction: number, inward: number): number {
  return inward ? .6 * direction + inward : direction;
}

/** Use the built-in lighting, with one ink atlas, opacity, and preview controls per instance. */
function instancePaint(material: Material, kind: 'plain' | 'shell' | 'score' = 'plain'): void {
  const atlas = kind === 'shell';
  material.transparent = true;
  material.alphaTest = .005;
  material.customProgramCacheKey = () => 'bauble-' + kind;
  material.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec4 instancePaint;\nvarying vec3 tileEffects;\n${shader.vertexShader}`
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        tileEffects = instancePaint.xzw;
        ${atlas ? 'vMapUv = (vMapUv + vec2(mod(instancePaint.y, 3.0), 2.0 - floor(instancePaint.y / 3.0))) / 3.0;' : ''}`);
    shader.fragmentShader = `varying vec3 tileEffects;\n${shader.fragmentShader}`
      .replace('#include <clipping_planes_fragment>', 'if (tileEffects.z <= 0.0) {\n#include <clipping_planes_fragment>\n}')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= tileEffects.x;\n#include <alphatest_fragment>');
    if (atlas) shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - .34 * smoothstep(.17, .85, tileEffects.z);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * tileEffects.y * .48;');
    if (kind === 'score') {
      shader.vertexShader = `varying float scoreFace;\n${shader.vertexShader}`
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nscoreFace = pow(max(0.0, normal.z), 6.0);');
      shader.fragmentShader = `varying float scoreFace;\n${shader.fragmentShader}`
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.79, 0.61), scoreFace * 0.82);');
    }
  };
}

class Batch {
  readonly mesh: InstancedMesh;
  private readonly paint: InstancedBufferAttribute;

  constructor(scene: Scene, geometry: BufferGeometry, material: Material | Material[], order: number, capacity = TILE_POOL_SIZE) {
    this.paint = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('instancePaint', this.paint);
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.renderOrder = order;
    // Projections include wrap copies and incoming pieces just beyond the camera bounds.
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  add(pose: Object3D, alpha: number, color = 0, glow = 0, tuck = 0): number {
    pose.updateMatrix();
    const index = this.mesh.count++;
    this.mesh.setMatrixAt(index, pose.matrix);
    this.paint.setXYZW(index, alpha, color, glow, tuck);
    return index;
  }

  upload(): void {
    if (!this.mesh.count) return;
    for (const attribute of [this.mesh.instanceMatrix, this.mesh.instanceColor, this.paint]) {
      if (!attribute) continue;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.mesh.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  destroy(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

function sameTiles(previous: readonly TileProjection[] | undefined, tiles: readonly TileProjection[]): boolean {
  return previous?.length === tiles.length && tiles.every((tile, i) => {
    const old = previous[i];
    return tile.id === old.id && tile.color === old.color && tile.starred === old.starred
      && tile.locked === old.locked && tile.lockAlpha === old.lockAlpha && tile.blockedAge === old.blockedAge
      && tile.x === old.x && tile.y === old.y && tile.alpha === old.alpha && tile.scale === old.scale
      && tile.stretchX === old.stretchX && tile.stretchY === old.stretchY && tile.rotation === old.rotation
      && tile.wrap?.travel === old.wrap?.travel && tile.wrap?.tuck === old.wrap?.tuck
      && tile.wrap?.insetX === old.wrap?.insetX && tile.wrap?.insetY === old.wrap?.insetY
      && tile.matchGlow === old.matchGlow;
  });
}

function sameScoreLabels(previous: readonly MatchScoreLabel[], scores: readonly MatchScoreLabel[]): boolean {
  return previous.length === scores.length && scores.every((score, i) => {
    const old = previous[i];
    return score.text === old.text && score.color === old.color && score.size === old.size && score.alpha === old.alpha
      && score.x === old.x && score.y === old.y && score.scaleX === old.scaleX && score.scaleY === old.scaleY && score.rotation === old.rotation;
  });
}

export async function prepareBaubleBoard3D(): Promise<() => CampaignBoardLayer | undefined> {
  const rig = await loadBanditCatRig().catch(() => undefined);
  return () => createBaubleBoard3D(rig);
}

export function createBaubleBoard3D(rig?: BanditCatRig): CampaignBoardLayer | undefined {
  const options = { alpha: true, antialias: true, preserveDrawingBuffer: true } as const;
  let renderer: WebGLRenderer | undefined;
  try {
    const canvas = DOMAdapter.get().createCanvas(EDGE, EDGE) as HTMLCanvasElement;
    const context = canvas.getContext('webgl2', options) as WebGL2RenderingContext | null;
    if (!context) { rig?.dispose(); return undefined; }
    renderer = new WebGLRenderer({ canvas, context, ...options });
    return new BaubleBoard3D(renderer, canvas, rig);
  } catch {
    rig?.dispose();
    renderer?.forceContextLoss();
    renderer?.dispose();
    return undefined;
  }
}

class BaubleBoard3D implements CampaignBoardLayer {
  readonly texture: Texture;
  readonly mascot?: BanditCatLayer;
  readonly projection = BAUBLE_PERSPECTIVE;
  private readonly source: CanvasSource;
  private readonly scene = new Scene();
  private readonly camera = createBaubleBoardCamera();
  private readonly clipping = boardClipPlanes(this.camera);
  private readonly pose = new Object3D();
  private readonly facing = new Matrix4();
  private readonly tileCenter = new Vector3();
  private readonly badgeAnchor = new Vector3();
  private readonly fragmentFacing = new Quaternion();
  private readonly fragmentRotation = new Euler();
  private readonly fragmentCenter = new Vector3();
  private readonly scoreCenter = new Vector3();
  private readonly scoreTint = new Color();
  private readonly paint = baublePaintAtlas();
  private readonly contactPaint = baubleContactPaint();
  private readonly previewPaint = baublePreviewLight();
  private readonly shellMaterial = new MeshPhongMaterial({
    map: this.paint, shininess: 25, specular: 0x665956, vertexColors: true,
  });
  private readonly shadowMaterial = new MeshBasicMaterial({ map: this.contactPaint, depthWrite: false, toneMapped: false });
  private readonly previewMaterial = new MeshBasicMaterial({ map: this.previewPaint, depthWrite: false, toneMapped: false });
  private readonly iceMaterial = baubleIceMaterial(this.clipping);
  private readonly iceLockMaterial = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly scoreMaterial = new MeshStandardMaterial({ roughness: .46, vertexColors: true });
  private readonly trayFace = new MeshBasicMaterial({ color: 0xf9f0e5, toneMapped: false });
  private readonly trayRim = new MeshStandardMaterial({ color: 0xe9d4bb, roughness: 1 });
  private readonly lipMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: .87 });
  private readonly cream = new MeshBasicMaterial({ color: COLLECTIBLE_STAR_COLORS.cream, toneMapped: false });
  private readonly edge = new MeshBasicMaterial({ color: COLLECTIBLE_STAR_COLORS.edge, toneMapped: false });
  private readonly gold = new MeshStandardMaterial({ color: COLLECTIBLE_STAR_COLORS.gold, roughness: .69 });
  private readonly tray = new Mesh(trayGeometry(EDGE), [this.trayFace, this.trayRim]);
  private readonly trayLip = new Mesh(trayLipGeometry(EDGE), this.lipMaterial);
  private readonly body = new Batch(this.scene, baubleGeometry(), this.shellMaterial, 1);
  private readonly shadow = new Batch(this.scene, new PlaneGeometry(57, 22), this.shadowMaterial, 0);
  private readonly previewLight = new Batch(this.scene, new PlaneGeometry(79, 74), this.previewMaterial, .5);
  private readonly ice = new Batch(this.scene, baubleIceGeometry(), this.iceMaterial, 2.3);
  private readonly iceLock = new Batch(this.scene, baubleIceLockGeometry(), this.iceLockMaterial, 4.5);
  private readonly starRim = new Batch(this.scene, starGeometry(9.8, 1.5), this.cream, 3);
  private readonly star = new Batch(this.scene, starGeometry(8, 1), [this.gold, this.edge], 4);
  private readonly shells = { 4: this.createFragments(4), 5: this.createFragments(5) };
  private readonly particles = new BaubleShardParticles(this.scene, SIZE ** 2 * MAX_PARTICLES_PER_BAUBLE, this.clipping);
  private readonly scoreGlyphs = new Map(baubleScoreGlyphs().map(({ character, advance, geometry }) => [character, {
    advance, batch: new Batch(this.scene, geometry, this.scoreMaterial, 6, MATCH_SCORE_POOL_SIZE * (character === '+' ? 1 : 16)),
  }]));
  private readonly batches = [this.body, this.shadow, this.previewLight, this.ice, this.iceLock, this.starRim, this.star,
    ...Object.values(this.shells).flatMap(parts => parts.map(part => part.batch)),
    ...Array.from(this.scoreGlyphs.values(), glyph => glyph.batch)];
  private lastTiles?: readonly TileProjection[];
  private lastScores: readonly MatchScoreLabel[] = [];
  private lastPreview?: PlayFrame['preview'];
  private lastIceStress = false;
  private clear?: Clear;
  private density = 1;
  private atlasDirty = false;
  private atlasHeight = EDGE;
  private failed = false;
  private readonly contextLost = () => { this.failed = true; };

  constructor(private readonly renderer: WebGLRenderer, private readonly canvas: HTMLCanvasElement, rig?: BanditCatRig) {
    this.source = new CanvasSource({ resource: canvas, transparent: true, scaleMode: 'linear' });
    this.texture = new Texture({ source: this.source, frame: new Rectangle(0, 0, EDGE, EDGE), dynamic: true });
    if (rig) this.mascot = new BanditCatLayer(renderer, this.source, rig,
      () => !this.failed && !renderer.getContext().isContextLost(), () => { this.atlasDirty = true; });
    placeBaubleBoardPoint(this.tray.position, 0, EDGE, TRAY_SURFACE);
    this.tray.position.z -= BAUBLE_TRAY_DEPTH;
    this.tray.scale.x = boardPlaneScale(TRAY_SURFACE);
    this.tray.scale.y = this.tray.scale.x * BAUBLE_CAMERA.boardHeightScale;
    this.trayLip.position.z = BAUBLE_TRAY_DEPTH;
    this.tray.add(this.trayLip);
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.12;
    this.scene.add(this.tray, new HemisphereLight(0xfff8ef, 0xd7c8b9, 1.55));
    const key = new DirectionalLight(0xfff3e5, 2.0);
    key.position.set(-105, 120, 110);
    const fill = new DirectionalLight(0xf4f8ff, .69);
    fill.position.set(85, -45, 80);
    const rim = new DirectionalLight(0xffeee0, .64);
    rim.position.set(70, 95, -64);
    this.scene.add(key, fill, rim);
    instancePaint(this.shellMaterial, 'shell');
    instancePaint(this.scoreMaterial, 'score');
    for (const material of [this.shadowMaterial, this.previewMaterial, this.cream, this.gold, this.edge, this.iceLockMaterial]) instancePaint(material);
    renderer.localClippingEnabled = true;
    for (const material of [this.shellMaterial, this.shadowMaterial, this.previewMaterial, this.cream, this.gold, this.edge, this.iceLockMaterial]) material.clippingPlanes = this.clipping;
    renderer.setClearColor(0, 0);
    renderer.debug.onShaderError = () => { this.failed = true; };
    canvas.addEventListener('webglcontextlost', this.contextLost);
    this.warmEffectShaders();
  }

  private warmEffectShaders(): void {
    // Submit the real instanced materials before input is enabled. Compiling
    // alone can leave Three's first-use link checks on the first clearing frame.
    const { batch } = this.scoreGlyphs.get('+')!;
    batch.mesh.setColorAt(batch.add(this.pose, 1), SCORE_FACE_TINT);
    this.previewLight.mesh.setColorAt(this.previewLight.add(this.pose, 1), PREVIEW_COLORS[0]);
    this.ice.add(this.pose, 1);
    this.iceLock.add(this.pose, 1);
    this.particles.add(this.pose.position, PREVIEW_COLORS[0], 1, 0, 0, false);
    this.particles.upload(EDGE);
    const warmBatches = [batch, this.previewLight, this.ice, this.iceLock];
    for (const effect of warmBatches) effect.upload();
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, 0, 1, 1);
    this.renderer.render(this.scene, this.camera);
    for (const effect of warmBatches) effect.mesh.count = 0;
    this.particles.reset();
    this.particles.upload(EDGE);
  }

  flush(): void {
    if (!this.atlasDirty || this.failed) return;
    this.atlasDirty = false;
    // Resize emits an upload itself. Let both scissored scenes finish first.
    try {
      if (!this.source.resize(EDGE, this.atlasHeight, this.density)) this.source.update();
    } catch { this.failed = true; }
  }

  private createFragments(count: 4 | 5) {
    return baubleFragments(count).map(({ geometry, angle, pivot }) => ({
      angle, pivot, batch: new Batch(this.scene, geometry, this.shellMaterial, 2),
    }));
  }

  update(frame: PlayFrame, tiles: readonly TileProjection[], density: number, reduced: boolean, scores: readonly MatchScoreLabel[] = [],
    iceBreaks?: BlockerBreakPlayback): boolean {
    if (this.failed || this.renderer.getContext().isContextLost()) return false;
    try {
      const tier = baubleRenderDensity(density);
      const height = EDGE + (this.mascot ? CAT_ATLAS_HEIGHT : 0);
      const resized = tier !== this.density || height !== this.atlasHeight;
      if (resized) {
        this.density = tier;
        this.atlasHeight = height;
        this.renderer.setPixelRatio(tier);
        this.renderer.setSize(EDGE, height, false);
        this.mascot?.invalidate();
      }
      const hadClear = !!this.clear;
      const shatterAge = this.shatterAge(frame, reduced);
      const stressingIce = iceBreaks?.bursts.some(burst => burst.active && burst.age < BLOCKER_STRESS_MS) ?? false;
      const changingIce = stressingIce || this.lastIceStress;
      if (!resized && !hadClear && !changingIce && shatterAge === undefined && sameTiles(this.lastTiles, tiles)
        && sameScoreLabels(this.lastScores, scores)) return true;
      const { preview } = frame;
      const lane = !resized && !hadClear && !changingIce && shatterAge === undefined && preview && this.lastPreview
        && preview.shift.axis === this.lastPreview.shift.axis && preview.shift.index === this.lastPreview.shift.index
        && !scores.length && !this.lastScores.length && !tiles.some(tile => tile.matchGlow) && !this.lastTiles?.some(tile => tile.matchGlow)
        ? baubleSwipeScissor(this.projection, preview.shift.axis, preview.shift.index) : undefined;
      this.lastTiles = tiles;
      this.lastScores = scores;
      this.lastPreview = preview;
      this.lastIceStress = stressingIce;
      for (const { mesh } of this.batches) mesh.count = 0;
      this.particles.reset();
      for (const tile of tiles) {
        const shattering = shatterAge !== undefined && this.clear!.tiles.has(tile.id);
        const ice = tile.locked && !shattering ? baubleIcePose(tile.lockAlpha, reduced, iceBreaks?.forId(tile.id)?.age, tile.blockedAge) : undefined;
        this.addTile(tile, shattering, lane, ice);
      }
      if (shatterAge !== undefined) this.addFragments(shatterAge, reduced);
      for (const score of scores) this.addScore(score, reduced);
      for (const batch of this.batches) batch.upload();
      this.particles.upload(EDGE * tier);
      const offset = this.mascot ? CAT_ATLAS_HEIGHT : 0;
      this.renderer.setScissorTest(true);
      this.renderer.setViewport(0, offset, EDGE, EDGE);
      if (lane) this.renderer.setScissor(lane.left, offset + EDGE - lane.bottom, lane.right - lane.left, lane.bottom - lane.top);
      else this.renderer.setScissor(0, offset, EDGE, EDGE);
      this.renderer.render(this.scene, this.camera);
      if (this.failed || this.renderer.getContext().isContextLost()) return false;
      this.atlasDirty = true;
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  private addTile(tile: TileProjection, shattering: boolean, lane?: BoardScissor, ice?: ReturnType<typeof baubleIcePose>): void {
    const color = COLOR_INDEX.get(tile.color);
    const x = (tile.x + .5) * CELL, y = (tile.y + .5) * CELL;
    if (lane && !tile.wrap) {
      const center = this.projection.project(x, y);
      if (center.x + 52 < lane.left || center.x - 52 > lane.right || center.y + 52 < lane.top || center.y - 52 > lane.bottom) return;
    }
    const tuck = tile.wrap?.tuck ?? 0;
    if (color === undefined || tile.alpha <= .005 || x < -CELL || x > EDGE + CELL || y < -CELL || y > EDGE + CELL) return;
    // The below-deck return outside the tray has no opaque surface in front of it.
    // At the crossing itself the real rail and deck occlude the bauble.
    if (tile.wrap && (x < 0 || x > EDGE || y < 0 || y > EDGE)) return;
    const sx = tile.scale * tile.stretchX, sy = tile.scale * tile.stretchY;
    const glow = tile.matchGlow ?? 0;
    const insetX = tile.wrap?.insetX ?? 0, insetY = tile.wrap?.insetY ?? 0;
    const travel = tile.wrap?.travel ?? 0;
    const bentX = x + insetX * CELL;
    const bentY = y + insetY * CELL;
    const turn = Math.sin(Math.PI * travel / 2);
    const roll = -tile.rotation + Math.sign(insetX) * .44 * turn;
    // Lead with a visible dip while the shell is above the deck. Near-edge column travel
    // already moves toward the viewer, so bend it inward as the shell drops in depth.
    const dipY = bentY + (insetY < 0 ? -6 : 14) * turn ** 2;
    placeBaubleBoardPoint(this.tileCenter, bentX, dipY, 0);
    this.tileCenter.z = -tuck * CONVEYOR_DEPTH;
    const pose = this.pose;
    if (!shattering) {
      pose.scale.set(sx, sy, tile.scale);
      pose.rotation.set(0, 0, 0);
      placeBaubleBoardPoint(pose.position, bentX + 3.5, bentY + 22, TRAY_SURFACE + 1.6);
      this.shadow.add(pose, tile.alpha * (1 - .8 * tuck));
      if (glow > .005) {
        pose.scale.set(1, 1, 1);
        placeBaubleBoardPoint(pose.position, bentX, bentY + 6, TRAY_SURFACE + 2.1);
        const index = this.previewLight.add(pose, .47 * glow * tile.alpha);
        this.previewLight.mesh.setColorAt(index, PREVIEW_COLORS[color]);
      }
      pose.position.copy(this.tileCenter);
      const insideIce = 1 - .08 * (ice?.alpha ?? 0);
      pose.scale.set(sx * insideIce, sy * insideIce, tile.scale * insideIce);
      this.face(pose.position, pose.quaternion);
      pose.rotateX(Math.sign(insetY) * .49 * turn);
      pose.rotateZ(roll);
      this.body.add(pose, tile.alpha, color, glow, tuck);
      if (ice) {
        this.face(this.tileCenter, pose.quaternion);
        pose.rotateX(.21);
        pose.rotateY(-.22);
        pose.rotateZ(roll);
        pose.scale.set(sx, sy, tile.scale).multiplyScalar(ice.scale);
        this.ice.add(pose, tile.alpha * ice.alpha, ice.stress, ice.flash);
        const z = this.tileCenter.z + 36;
        placeBaubleBoardPoint(pose.position, bentX + 18 * sx, dipY + 17 * sy, z);
        this.face(pose.position, pose.quaternion);
        pose.scale.setScalar(tile.scale * boardPlaneScale(z));
        this.iceLock.add(pose, tile.alpha * ice.alpha);
      }
    }
    if (tile.starred) {
      // Move the raised marker along its screen-space ray, preserving the Pixi badge anchor.
      const c = Math.cos(roll), s = -Math.sin(roll);
      const screen = this.badgeAnchor.copy(this.tileCenter).project(this.camera);
      const scale = this.projection.project(bentX, dipY).scale;
      const badge = this.projection.unproject((screen.x + 1) * HALF_EDGE + 18 * scale * (sx * c + sy * s),
        (1 - screen.y) * HALF_EDGE + 18 * scale * (sx * s - sy * c));
      for (const [part, raised] of [[this.starRim, 42], [this.star, 44.2]] as const) {
        const z = this.tileCenter.z + raised * (1 - tuck);
        placeBaubleBoardPoint(pose.position, badge.x, badge.y, z);
        this.face(pose.position, pose.quaternion);
        pose.rotateZ(roll);
        pose.scale.set(sx, sy, tile.scale).multiplyScalar(boardPlaneScale(z));
        part.add(pose, tile.alpha, 0, 0, tuck);
      }
    }
  }

  private face(position: Vector3, rotation: Quaternion): void {
    rotation.setFromRotationMatrix(this.facing.lookAt(this.camera.position, position, this.camera.up));
  }

  private addScore(score: MatchScoreLabel, reduced: boolean): void {
    const glyphs = Array.from(score.text, character => this.scoreGlyphs.get(character)!);
    const advance = glyphs.reduce((width, glyph) => width + glyph.advance, 0);
    const anchor = this.projection.project(score.x, score.y);
    const left = this.projection.project(0, score.y).x;
    const right = this.projection.project(EDGE, score.y).x;
    const size = Math.min(score.size * 1.12, (right - left - 12) / (advance * score.scaleX));
    const halfWidth = advance * size * score.scaleX / 2 + 5;
    const x = Math.max(left + halfWidth, Math.min(right - halfWidth, anchor.x));
    const point = this.projection.unproject(x, anchor.y);
    placeBaubleBoardPoint(this.scoreCenter, point.x, point.y, SCORE_DEPTH);
    const pose = this.pose;
    this.face(this.scoreCenter, pose.quaternion);
    pose.rotateZ(-score.rotation);
    pose.rotateX(-.20);
    pose.rotateY(reduced ? -.23 : -.33 - score.rotation);
    const em = size * boardPlaneScale(SCORE_DEPTH) / anchor.scale;
    pose.scale.set(em * score.scaleX, em * score.scaleY, em);
    this.scoreTint.setHex(score.color).lerp(SCORE_FACE_TINT, .075);
    let cursor = -advance / 2;
    for (const glyph of glyphs) {
      pose.position.set(cursor * pose.scale.x, 0, 0).applyQuaternion(pose.quaternion).add(this.scoreCenter);
      const index = glyph.batch.add(pose, score.alpha);
      glyph.batch.mesh.setColorAt(index, this.scoreTint);
      cursor += glyph.advance;
    }
  }

  private shatterAge(frame: PlayFrame, reduced: boolean): number | undefined {
    const transition = frame.transition;
    if (transition?.event.type === 'clear' && !transition.anticipation) {
      const { event, progress } = transition;
      if (this.clear?.event !== event) {
        const groups = event.score?.groups ?? [];
        const simultaneous = Math.max(1, groups.length);
        const largest = Math.max(3, ...groups.map(group => group.ids.length));
        const fractures = new Map<string, Pick<FractureTile, 'fracture' | 'pattern'>>();
        for (const [i, group] of groups.entries()) {
          const cells = group.ids.map(id => frame.board.cells.indexOf(id)).filter(index => index >= 0);
          if (!cells.length) continue;
          const fracture = baubleFracture(group.ids.length, simultaneous, event.cascade);
          const pattern = baubleFracturePattern(cells, event.cascade, i);
          for (const id of group.ids) fractures.set(id, { fracture, pattern });
        }
        const tiles: Clear['tiles'] = new Map();
        for (const piece of event.removed) {
          const index = frame.board.cells.indexOf(piece.id), color = COLOR_INDEX.get(piece.color);
          if (index >= 0 && color !== undefined) tiles.set(piece.id, {
            x: (index % SIZE + .5) * CELL, y: (Math.floor(index / SIZE) + .5) * CELL, color, seed: index,
            ...(fractures.get(piece.id) ?? {
              fracture: baubleFracture(3, simultaneous, event.cascade),
              pattern: baubleFracturePattern([index], event.cascade, 0),
            }),
          });
        }
        this.clear = { event, duration: eventDuration(event), shellCount: baubleFracture(largest, simultaneous, event.cascade).shellCount, tiles };
      }
      return this.clear.duration * progress;
    }
    if (this.clear && !reduced && transition?.event.type === 'gravity' && transition.event.cascade === this.clear.event.cascade) {
      return this.clear.duration + eventDuration(transition.event) * transition.progress;
    }
    this.clear = undefined;
    return undefined;
  }

  private addFragments(age: number, reduced: boolean): void {
    if (!this.clear) return;
    const pieces = this.shells[reduced ? 4 : this.clear.shellCount];
    const reducedOpacity = 1 - Math.max(0, (age / Math.min(210, this.clear.duration) - .18) / .82);
    if (reduced && reducedOpacity <= .005) return;
    const pose = this.pose;
    for (const tile of this.clear.tiles.values()) {
      const { reach, lifetimeMs } = tile.fracture;
      if (!reduced && age >= lifetimeMs) continue;
      placeBaubleBoardPoint(this.fragmentCenter, tile.x, tile.y, 0);
      this.face(this.fragmentCenter, this.fragmentFacing);
      // Angle the spray inward at the outside cells to keep the breakup readable.
      const biasX = tile.x < CELL ? .64 : tile.x > EDGE - CELL ? -.64 : 0;
      const biasY = tile.y < CELL ? -.64 : tile.y > EDGE - CELL ? .64 : 0;
      const hop = biasY < 0 ? 3 : 14;
      const drop = biasY > 0 ? 5 : 18;
      for (const [i, { angle, pivot, batch }] of pieces.entries()) {
        const dx = Math.cos(angle), dy = Math.sin(angle);
        if (reduced) {
          pose.position.set(pivot.x + dx * 2, BAUBLE_BODY_Y + pivot.y + dy * 2, pivot.z);
          pose.position.applyQuaternion(this.fragmentFacing).add(this.fragmentCenter);
          pose.quaternion.copy(this.fragmentFacing);
          pose.scale.setScalar(1);
          batch.add(pose, reducedOpacity, tile.color);
          continue;
        }
        const { progress, scatter, scale, glint } = baubleShardPose(age, lifetimeMs, i + tile.seed, false);
        if (scale <= .035) continue;
        const path = baubleShardPath(tile.pattern, angle, progress, scatter);
        const travel = reach * (.71 + .12 * ((i + tile.seed) % 4)) * path.spread;
        pose.position.set(pivot.x + shardDirection(path.x, biasX) * travel,
          BAUBLE_BODY_Y + pivot.y + shardDirection(path.y, biasY) * travel + hop * path.lift - drop * progress ** 2,
          pivot.z + 27 * path.depth - 8 * progress);
        pose.position.applyQuaternion(this.fragmentFacing).add(this.fragmentCenter);
        this.fragmentRotation.set((dy * 1.65 + .55) * scatter, -dx * 1.75 * scatter,
          path.turn + (i % 2 ? 1 : -1) * progress * 1.3);
        pose.quaternion.setFromEuler(this.fragmentRotation).premultiply(this.fragmentFacing);
        pose.scale.setScalar(scale);
        batch.add(pose, 1, tile.color, .55 * glint);
      }
      if (!reduced) this.addShardParticles(age, tile, biasX, biasY);
    }
  }

  private addShardParticles(age: number, tile: FractureTile, biasX: number, biasY: number): void {
    const { particleCount, reach, lifetimeMs } = tile.fracture;
    const pose = this.pose;
    const hop = biasY < 0 ? 5 : 21;
    const drop = biasY > 0 ? 7 : 22;
    for (let i = 0; i < particleCount; i++) {
      const angle = 2 * Math.PI * i / particleCount + tile.seed * 2.39996 + .28 * (i % 2);
      const { progress, scatter, scale, glint } = baubleShardPose(age, lifetimeMs, i + tile.seed, true);
      if (scale <= .035) continue;
      const path = baubleShardPath(tile.pattern, angle, progress, scatter);
      const travel = 8 + reach * (1.05 + .15 * ((i + tile.seed) % 5)) * path.spread;
      pose.position.set(shardDirection(path.x, biasX) * travel,
        shardDirection(path.y, biasY) * travel + hop * path.lift - drop * progress ** 2, 20 + 36 * path.depth - 4 * progress);
      pose.position.applyQuaternion(this.fragmentFacing).add(this.fragmentCenter);
      const size = scale * (10 + 2.4 * (i % 4));
      this.particles.add(pose.position, PREVIEW_COLORS[tile.color], size, angle - 7 * progress + path.turn,
        glint * (i % 3 === 0 ? 1 : .47), i % 2 === 0);
    }
  }

  detach(): void {
    this.clear = undefined;
    this.lastTiles = undefined;
    this.lastScores = [];
    this.lastPreview = undefined;
    this.lastIceStress = false;
    this.mascot?.detach();
  }

  destroy(): void {
    this.canvas.removeEventListener('webglcontextlost', this.contextLost);
    this.mascot?.destroy();
    for (const batch of this.batches) batch.destroy();
    this.particles.destroy();
    this.tray.geometry.dispose();
    this.trayLip.geometry.dispose();
    for (const material of [this.shellMaterial, this.shadowMaterial, this.previewMaterial, this.iceMaterial, this.iceLockMaterial, this.scoreMaterial,
      this.trayFace, this.trayRim, this.lipMaterial, this.cream, this.gold, this.edge]) material.dispose();
    this.paint.dispose();
    this.contactPaint.dispose();
    this.previewPaint.dispose();
    this.texture.destroy(true);
    this.renderer.forceContextLoss();
    this.renderer.dispose();
    this.scene.clear();
  }
}
