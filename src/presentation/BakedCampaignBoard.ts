import { Assets, Bounds, Container, DOMAdapter, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { DEFAULT_COLORS, SIZE, type ResolutionEvent } from '../domain';
import { BOOSTER_KINDS, type BoosterKind } from '../domain/boosters';
import type { PlayFrame } from '../application/PlaySession';
import { BLOCKER_STRESS_MS, type BlockerBreakPlayback } from '../application/BlockerBreakPlayback';
import { blockedLinePose } from '../application/BlockedLinePlayback';
import { BAUBLE_PERSPECTIVE, boardPlaneScale } from './BaubleBoardPerspective';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { BOARD_CELL as CELL, GAME_LAYOUT } from './layout';
import { lockPose } from './lockFeedback';
import type { TileProjection } from './playProjection';
import type { MatchScoreLabel } from './MatchScores';
import type { BoardGlassFrame, PixiCampaignBoardLayer } from './CampaignBoardLayer';
import { bakedScoreColor, boardPoint, screenPoint, StampPose } from './BakedDepth';
import { BakedShellBreak } from './BakedShellBreak';
import { createBaubleBoardGround } from './BaubleBoardGround';

const EDGE = GAME_LAYOUT.board.width;
const TRAY_SURFACE = -32;
const CONVEYOR_DEPTH = 63;
const SCORE_DEPTH = 104;
const SCORE_INK_INSET = 2;
const SCORE_UNDERPRINT_OFFSETS = [[-.8, 0], [.8, 0], [0, -.8], [0, .8]] as const;
const PREVIEW_SCALE_BOOST = .12;
const SHEEN_SIZE = 72;
const COLOR_INDEX: ReadonlyMap<string,number> = new Map(DEFAULT_COLORS.map((color,i)=>[color,i]));
// Light spill stays bright on cream; body/shade colors read as a contact shadow.
const PREVIEW_COLORS = [0xff385b, 0xff861c, 0xffce29, 0x68ce3e, 0x4095ff, 0xb456ef, 0x3bd7d1, 0xff84cf, 0xb8cde1];
const GLYPHS = [...'0123456789+'];
type AtlasFrame = { x: number; y: number; w: number; h: number };
interface BakedManifest {
  density: number;
  frames: Record<string, AtlasFrame>;
  boosterFrames: Record<string, AtlasFrame>;
  glyphColors: number[];
  glyphAdvances: Record<string, number>;
  glyphAnchorX?: number;
  glyphInk?: Record<string, AtlasFrame>;
}

function sameTiles(previous: readonly TileProjection[] | undefined, tiles: readonly TileProjection[]): boolean {
  return previous?.length === tiles.length && tiles.every((tile, i) => {
    const old = previous[i];
    return tile.id === old.id && tile.color === old.color && tile.booster === old.booster && tile.starred === old.starred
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

function baubleIcePose(lockProgress: number, reduced: boolean, breakAge?: number, blockedAge?: number) {
  if (breakAge !== undefined && breakAge >= BLOCKER_STRESS_MS) return undefined;
  const pose = lockPose(lockProgress, reduced);
  const stress = breakAge === undefined ? 0 : breakAge / BLOCKER_STRESS_MS;
  const blockedFlash = blockedAge === undefined ? 0 : blockedLinePose(blockedAge, reduced).flash;
  const tremor = reduced ? 0 : .022 * Math.sin(stress * Math.PI * 3);
  return { alpha: pose.alpha, scale: 1 + .38 * (pose.scale - 1) - tremor,
    stress, flash: Math.max(pose.flash, blockedFlash) };
}

function frameTexture(image: Texture, rect: AtlasFrame): Texture {
  return new Texture({ source: image.source, frame: new Rectangle(rect.x, rect.y, rect.w, rect.h) });
}

function validFrame(image: Texture, frame: AtlasFrame | undefined): boolean {
  return !!frame && [frame.x, frame.y, frame.w, frame.h].every(Number.isInteger) &&
    frame.x >= 0 && frame.y >= 0 && frame.w > 0 && frame.h > 0 &&
    frame.x + frame.w <= image.width && frame.y + frame.h <= image.height;
}

const boosterFrame = (kind: BoosterKind, color: string) => `booster-${kind}-${color}-2`;

// A whole stamp fades into the edge and reaches zero opacity before its wrapped copy takes over.
function wrapOcclusion(tuck: number): number {
  const progress = Math.max(0, Math.min(1, (tuck - .30) / .59));
  return 1 - progress * progress * (3 - 2 * progress);
}

function makePreviewSheen(): Texture {
  const canvas = DOMAdapter.get().createCanvas(SHEEN_SIZE * 2, SHEEN_SIZE * 2);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.scale(2, 2);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, 35);
  ctx.bezierCurveTo(20, 25, 30, 18, 43, 21);
  for (const [width, opacity] of [[9, .30], [5, .48], [2.4, .94]]) {
    const falloff = ctx.createLinearGradient(18, 35, 43, 20);
    falloff.addColorStop(0, 'rgba(255,230,192,0)');
    falloff.addColorStop(.46, `rgba(255,248,226,${opacity})`);
    falloff.addColorStop(1, 'rgba(255,248,226,0)');
    ctx.strokeStyle = falloff;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  return Texture.from(canvas);
}

/** One small white falloff, tinted per piece; rendered on the tray behind every body. */
function makePreviewPool(): Texture {
  const canvas = DOMAdapter.get().createCanvas(128, 128);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(.4, 'rgba(255,255,255,1)');
  gradient.addColorStop(.65, 'rgba(255,255,255,.75)');
  gradient.addColorStop(.85, 'rgba(255,255,255,.24)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return Texture.from(canvas);
}

class BakedSpriteBatch {
  private readonly sprites:Sprite[]=[];
  readonly mesh = {
    count:0,
    setColorAt:(index:number,color:number)=>{
      const sprite=this.sprites[index];
      if(this.key.startsWith('glyph-')) {
        const texture=this.textures.get(this.key+'-'+color);
        if(texture&&texture!==sprite.texture)sprite.texture=texture;
      } else sprite.tint=color;
    },
  };
  constructor(
    private readonly textures:ReadonlyMap<string,Texture>,
    private readonly layer:Container,
    private readonly key:string,
    private readonly density: number,
    private readonly defaultGlyphColor: number,
    private readonly dipped?:Container,
    private readonly anchorX = .5,
  ) {}
  add(pose:StampPose,alpha:number,color=0,glow=0,tuck=0,tilt=0,booster?:BoosterKind,id?:string):number {
    const index=this.mesh.count++;
    let sprite=this.sprites[index];
    const replacement=booster && boosterFrame(booster,DEFAULT_COLORS[color]);
    const key=replacement && this.textures.has(replacement) ? replacement : this.key==='body'
      ? 'body-'+DEFAULT_COLORS[color]+'-'+Math.max(0,Math.min(4,Math.round(tilt/.245)+2))
      : this.key==='ice' ? 'ice-'+Math.min(2,Math.round(glow/.45))
      : this.key.startsWith('glyph-') ? this.key+'-'+this.defaultGlyphColor : this.key;
    const texture=this.key.startsWith('glyph-')&&sprite?sprite.texture:this.textures.get(key)!;
    if(!sprite){
      sprite=this.sprites[index]=new Sprite({texture,anchor:{x:this.anchorX,y:.5},eventMode:'none'});
    }
    const parent=this.dipped&&tuck>.32?this.dipped:this.layer;
    if(sprite.parent!==parent)parent.addChild(sprite);
    if(sprite.texture!==texture)sprite.texture=texture;
    const point = screenPoint(pose.position);
    const glyph=this.key.startsWith('glyph-')?53:1;
    sprite.visible=true;
    sprite.position.set(point.x, point.y);
    if (this.key==='shadow'||this.key==='light') sprite.rotation = 0;
    else {
      const axis = screenPoint(pose.atRight(10));
      sprite.rotation = Math.atan2(axis.y - point.y, axis.x - point.x);
    }
    sprite.scale.set(pose.width*point.scale/(this.density*glyph),pose.height*point.scale/(this.density*glyph));
    const occlusion=this.key==='body'?wrapOcclusion(tuck):1;
    sprite.alpha=this.key==='shadow'?alpha*Math.max(0,Math.min(1,(351-sprite.y)/9)):alpha*occlusion;
    sprite.tint=this.key==='body'&&tuck>0?0xcfc2bc:0xffffff;
    if(id) sprite.label=`${id}:${key}`;
    return index;
  }
  upload():void {
    for(let i=this.mesh.count;i<this.sprites.length;i++)this.sprites[i].visible=false;
  }
  spriteAt(index: number): Sprite { return this.sprites[index]; }
  destroy():void { for(const sprite of this.sprites)sprite.destroy(); }
}

export async function loadBakedCampaignBoard(): Promise<() => PixiCampaignBoardLayer> {
  const base = `${BAUBLE_ASSETS}baked/`;
  const [manifest, board, boosters] = await Promise.all([
    fetch(base + 'manifest.json').then(async response => {
      if (!response.ok) throw new Error('Baked campaign manifest could not load.');
      return await response.json() as BakedManifest;
    }),
    Assets.load<Texture>(base + 'board.png'),
    Assets.load<Texture>(base + 'boosters.png'),
  ]);
  if (!Number.isFinite(manifest?.density) || manifest.density <= 0 ||
      !manifest.glyphColors?.length || GLYPHS.some(glyph => !(manifest.glyphAdvances?.[glyph] > 0))) {
    throw new Error('Invalid baked campaign manifest.');
  }
  const boardFrames = ['shadow', 'light', 'ice-0', 'ice-1', 'ice-2', 'ice-lock', 'star',
    ...DEFAULT_COLORS.flatMap(color => Array.from({ length: 5 }, (_, i) => `body-${color}-${i}`)),
    ...GLYPHS.flatMap(glyph => manifest.glyphColors.map(color => `glyph-${glyph}-${color}`))];
  const boosterFrames = BOOSTER_KINDS.flatMap(kind => DEFAULT_COLORS.map(color => boosterFrame(kind, color)));
  if (boardFrames.some(key => !validFrame(board, manifest.frames?.[key])) ||
      boosterFrames.some(key => !validFrame(boosters, manifest.boosterFrames?.[key]))) {
    throw new Error('Invalid baked campaign atlas frames.');
  }
  return () => {
    const frames = new Map(boardFrames.map(key => [key, frameTexture(board, manifest.frames[key])]));
    for (const key of boosterFrames) frames.set(key, frameTexture(boosters, manifest.boosterFrames[key]));
    return new BakedBoard(frames, manifest);
  };
}

class BakedBoard implements PixiCampaignBoardLayer {
  readonly root = new Container({ label: 'campaign-board-2d', eventMode: 'none' });
  readonly projection=BAUBLE_PERSPECTIVE;
  private readonly pose=new StampPose();
  private readonly ground = createBaubleBoardGround();
  private readonly shadows=new Container();
  private readonly glow = new Container({ label: 'baked-preview-halos' });
  private readonly dipped=new Container({label:'dipped-stamps'});
  private readonly bodyLayer=new Container({label:'baked-stamps'});
  private readonly sheenLayer = new Container({ label: 'baked-preview-sheen' });
  private readonly sheenSprites: Sprite[] = [];
  private sheenTexture?: Texture;
  private sheenCount = 0;
  private glassAge = 0;
  private idleActive = false;
  private idleId?: string;
  private idleLight = 0;
  private starLight = 0;
  private starGlintId?: string;
  private anticipationEvent?: ResolutionEvent;
  private anticipationIds = new Set<string>();
  private anticipation = 0;
  private touchId?: string;
  private touchPressure = 0;
  private swipeRoll = 0;
  private movingAxis?: 'row' | 'column';
  private movingIndex = 0;
  private readonly starGlints = new Container({ label: 'glass-star-glints', eventMode: 'none' });
  private readonly starGlintPool: Graphics[] = [];
  private starGlintCount = 0;
  private readonly iceLayer=new Container();
  private readonly starLayer=new Container({ label: 'baked-collectible-stars' });
  private readonly foreground = new Container({ label: 'baked-board-foreground', eventMode: 'none', renderable: false });
  private readonly scoreShadowLayer = new Container({ label: 'baked-score-separation' });
  private readonly scoreShadows: Sprite[] = [];
  private scoreShadowCount = 0;
  private readonly scoreLayer = new Container({ label: 'baked-score-labels' });
  private readonly scoreInk = new Bounds();
  private readonly scoreSprites: Sprite[] = [];
  private readonly shells: BakedShellBreak;
  private readonly body;
  private readonly shadow;
  private readonly previewLight;
  private readonly previewPoolTexture = makePreviewPool();
  private readonly ice;
  private readonly iceLock;
  private readonly star;
  private readonly scoreGlyphs;
  private readonly batches;
  private clear?:ResolutionEvent;
  private clearedIds = new Set<string>();
  private earnedBoosters = new Set<string>();
  private wasCracking = false;
  private lastTiles?:readonly TileProjection[];
  private lastScores:readonly MatchScoreLabel[]=[];
  private lastIceStress=false;
  private readonly density: number;

  constructor(private readonly textures: ReadonlyMap<string, Texture>, manifest: BakedManifest) {
    this.density = manifest.density;
    this.shells = new BakedShellBreak(textures, manifest.density);
    const crop=new Graphics().rect(0,0,EDGE,EDGE).fill(0xffffff);
    const foregroundCrop = new Graphics().rect(0,0,EDGE,EDGE).fill(0xffffff);
    foregroundCrop.context.batchMode = 'no-batch';
    this.foreground.addChild(this.starLayer,this.starGlints,this.scoreShadowLayer,this.scoreLayer,foregroundCrop);
    this.foreground.mask = foregroundCrop;
    this.root.addChild(this.ground,this.shadows,this.glow,this.dipped,this.bodyLayer,this.sheenLayer,this.shells.root,this.iceLayer,this.foreground,crop);
    this.root.mask=crop;
    const batch = (layer: Container, key: string, dipped?: Container, anchorX?: number) =>
      new BakedSpriteBatch(textures, layer, key, manifest.density, manifest.glyphColors[0], dipped, anchorX);
    this.body=batch(this.bodyLayer,'body',this.dipped);
    this.shadow=batch(this.shadows,'shadow');
    this.previewLight=new BakedSpriteBatch(new Map([['light', this.previewPoolTexture]]),this.glow,'light',2,manifest.glyphColors[0]);
    this.ice=batch(this.iceLayer,'ice');
    this.iceLock=batch(this.iceLayer,'ice-lock');
    // The exported star already includes its rim.
    this.star=batch(this.starLayer,'star');
    this.scoreGlyphs = new Map(Object.entries(manifest.glyphAdvances).map(([character, advance]) =>
      [character, { advance, ink: manifest.glyphInk?.[character],
        batch: batch(this.scoreLayer, 'glyph-' + character, undefined, manifest.glyphAnchorX) }]));
    this.batches=[this.body,this.shadow,this.previewLight,this.ice,this.iceLock,this.star,
      ...[...this.scoreGlyphs.values()].map(g=>g.batch)];
  }
  hasReplacement(kind: BoosterKind, color: string): boolean {
    return this.textures.has(boosterFrame(kind,color));
  }
  arrivalArt(kind: BoosterKind, color: string) {
    return { body: this.textures.get(boosterFrame(kind,color))!, star: this.textures.get('star')!, density: this.density };
  }
  update(frame:PlayFrame,tiles:readonly TileProjection[],_density:number,reduced:boolean,scores:readonly MatchScoreLabel[],iceBreaks?:BlockerBreakPlayback,glass?:BoardGlassFrame):boolean {
    this.shells.update(frame, reduced);
    const changedCrack = this.wasCracking !== this.shells.cracking;
    this.wasCracking = this.shells.cracking;
    const transition = frame.transition;
    const clear = transition?.event.type === 'clear' && !transition.anticipation ? transition.event : undefined;
    const changedClear = clear !== this.clear;
    if (changedClear) {
      this.clear = clear;
      this.clearedIds = new Set(clear?.removed.map(piece => piece.id));
      this.earnedBoosters = new Set(clear?.added.filter(piece => piece.booster).map(piece => piece.id));
    }
    const iceStress=iceBreaks?.bursts.some(burst=>burst.active&&burst.age<BLOCKER_STRESS_MS)??false;
    const glassChanged = this.advanceGlass(frame, tiles, reduced, glass);
    if(!glassChanged&&!changedClear&&!changedCrack&&!this.lastIceStress&&!iceStress&&sameTiles(this.lastTiles,tiles)&&sameScoreLabels(this.lastScores,scores))return true;
    this.lastIceStress=iceStress;
    this.lastTiles=tiles;
    this.lastScores=scores;
    for(const {mesh} of this.batches)mesh.count=0;
    this.sheenCount = 0;
    this.starGlintCount = 0;
    this.scoreShadowCount = 0;
    const directSwipe = reduced ? frame.preview?.shift : undefined;
    for (let tile of tiles) {
      if (this.clearedIds.has(tile.id) && !tile.starred) continue;
      if (this.shells.cracking && this.earnedBoosters.has(tile.id)) continue;
      if (directSwipe && (directSwipe.axis === 'row' ? tile.y : tile.x) === directSwipe.index) {
        // Direct reduced-motion dragging has no dip. Fade the stamp before its full-size edge reaches the tray crop.
        const center = (directSwipe.axis === 'row' ? tile.x : tile.y) + .5;
        const edge = Math.min(center, SIZE - center);
        const opacity = (edge - .36) / .14;
        if (opacity <= 0) continue;
        if (opacity < 1) tile = { ...tile, alpha: tile.alpha * opacity * opacity * (3 - 2 * opacity) };
      }
      const cleared = this.clearedIds.has(tile.id);
      if (frame.blocked && !tile.locked &&
        (frame.blocked.axis === 'row' ? tile.y : tile.x) === frame.blocked.index) {
        const recoil = blockedLinePose(frame.blocked.elapsed, reduced).offset * frame.blocked.direction * .7 / CELL;
        tile = { ...tile, x: tile.x - (frame.blocked.axis === 'row' ? recoil : 0),
          y: tile.y - (frame.blocked.axis === 'column' ? recoil : 0) };
      }
      const ice=tile.locked&&!cleared?baubleIcePose(tile.lockAlpha,reduced,iceBreaks?.forId(tile.id)?.age,tile.blockedAge):undefined;
      this.addTile(tile,cleared,ice,reduced);
    }
    for(const score of scores)this.addScore(score,reduced);
    for(const batch of this.batches)batch.upload();
    for (let i = this.sheenCount; i < this.sheenSprites.length; i++) this.sheenSprites[i].visible = false;
    for (let i = this.starGlintCount; i < this.starGlintPool.length; i++) this.starGlintPool[i].visible = false;
    for (let i = this.scoreShadowCount; i < this.scoreShadows.length; i++) this.scoreShadows[i].visible = false;
    this.foreground.renderable = this.star.mesh.count > 0 || scores.length > 0;
    return true;
  }
  detach():void {
    // Return the cached foreground to the board before the next play view attaches it.
    this.root.addChild(this.foreground);
    this.lastTiles=undefined;this.lastScores=[];this.clear=undefined;this.clearedIds.clear();this.shells.reset();
    this.glassAge = this.touchPressure = 0;
    this.touchId = this.idleId = undefined;
    this.idleActive = false;
  }
  destroy(): void {
    this.shells.destroy();
    this.ground.texture.destroy(true);
    this.foreground.removeFromParent();
    this.foreground.destroy({ children: true });
    this.root.destroy({ children: true });
    this.sheenTexture?.destroy(true);
    this.previewPoolTexture.destroy(true);
    for (const texture of this.textures.values()) texture.destroy();
  }

  private addTile(tile:TileProjection, cleared:boolean, ice?:ReturnType<typeof baubleIcePose>, reduced = false):void {
    const color = COLOR_INDEX.get(tile.color);
    const x = (tile.x + .5) * CELL, y = (tile.y + .5) * CELL;
    if (color === undefined || tile.alpha <= .005 || x < -CELL || x > EDGE + CELL || y < -CELL || y > EDGE + CELL) return;
    if (tile.wrap && (x < 0 || x > EDGE || y < 0 || y > EDGE)) return;
    const tuck = tile.wrap?.tuck ?? 0;
    const glow = tile.matchGlow ?? 0;
    const scale = tile.scale * (1 + PREVIEW_SCALE_BOOST * glow);
    const pressure = tile.id === this.touchId ? this.touchPressure : 0;
    const anticipation = this.anticipationIds.has(tile.id) ? this.anticipation : 0;
    const sx = scale * tile.stretchX * (1 + .045 * pressure + .025 * anticipation);
    const sy = scale * tile.stretchY * (1 - .055 * pressure - .025 * anticipation);
    const insetX = tile.wrap?.insetX ?? 0, insetY = tile.wrap?.insetY ?? 0;
    const blockedAge = tile.blockedAge ?? 180;
    const shake = !reduced && blockedAge < 180 ? 2 * Math.sin(blockedAge * .06) * (1 - blockedAge / 180) ** 2 : 0;
    const bentX = x + insetX * CELL + shake, bentY = y + insetY * CELL;
    const turn = Math.sin(Math.PI * (tile.wrap?.travel ?? 0) / 2);
    const moving = this.movingAxis && (this.movingAxis === 'row' ? tile.y : tile.x) === this.movingIndex;
    const roll = -tile.rotation + Math.sign(insetX) * .44 * turn + (moving ? this.swipeRoll : 0);
    const dipY = bentY + (insetY < 0 ? -6 : 14) * turn ** 2;
    const tileCenter = boardPoint(bentX, dipY, 0);
    tileCenter.z = -tuck * CONVEYOR_DEPTH;
    const pose = this.pose;
    if (!cleared) {
      pose.width = sx;
      pose.height = sy;
      pose.position = boardPoint(bentX + 3.5, bentY + 22, TRAY_SURFACE + 1.6);
      this.shadow.add(pose, tile.alpha * (1 - .8 * tuck) * wrapOcclusion(tuck));
      if (glow > .005) {
        pose.width = 1.9;
        pose.height = 1.3;
        pose.position = boardPoint(bentX, bentY + 14, TRAY_SURFACE + 2.1);
        const index = this.previewLight.add(pose, .9 * glow * tile.alpha * wrapOcclusion(tuck));
        const halo = this.previewLight.spriteAt(index);
        halo.tint = PREVIEW_COLORS[color];
        halo.label = `${tile.id}:preview-halo`;
      }
      pose.position = tileCenter;
      const insideIce = 1 - .08 * (ice?.alpha ?? 0);
      pose.width = sx * insideIce;
      pose.height = sy * insideIce;
      pose.face(tileCenter);
      pose.rotateX(Math.sign(insetY) * .49 * turn);
      pose.rotateZ(roll);
      const body = this.body.add(pose, tile.alpha, color, glow, tuck, Math.sign(insetY) * .49 * turn, tile.booster, tile.id);
      const idle = tile.id === this.idleId ? this.idleLight : 0;
      const fall = !tile.locked && !tile.booster ? Math.min(.25, Math.abs(tile.stretchY - 1) * 1.6) : 0;
      const reflection = Math.max(glow, idle, moving ? .17 + .14 * Math.abs(this.swipeRoll) / .065 : 0, fall, .3 * anticipation);
      if (reflection > .005) this.addPreviewSheen(this.body.spriteAt(body), tile, reflection);
      if (ice) {
        pose.face(tileCenter);
        pose.rotateX(.21);
        pose.rotateY(-.22);
        pose.rotateZ(roll);
        pose.width = sx * ice.scale;
        pose.height = sy * ice.scale;
        this.ice.add(pose, tile.alpha * ice.alpha, ice.stress, ice.flash);
        const z = tileCenter.z + 36;
        pose.position = boardPoint(bentX + 18 * sx, dipY + 17 * sy, z);
        pose.face(pose.position);
        pose.width = pose.height = tile.scale * boardPlaneScale(z);
        this.iceLock.add(pose, tile.alpha * ice.alpha);
      }
    }
    if (tile.starred) {
      const c = Math.cos(roll), s = -Math.sin(roll);
      const screen = screenPoint(tileCenter);
      const { scale } = this.projection.project(bentX, dipY);
      const badge = this.projection.unproject(screen.x + 18 * scale * (sx * c + sy * s),
        screen.y + 18 * scale * (sx * s - sy * c));
      const z = tileCenter.z + 44.2 * (1 - tuck);
      pose.position = boardPoint(badge.x, badge.y, z);
      pose.face(pose.position);
      pose.rotateZ(roll);
      pose.width = sx * boardPlaneScale(z);
      pose.height = sy * boardPlaneScale(z);
      const index = this.star.add(pose, tile.alpha * wrapOcclusion(tuck), 0, 0, tuck);
      if (this.starLight > .005 && tile.id === this.starGlintId) {
        const stamp = this.star.spriteAt(index);
        const glintIndex = this.starGlintCount++;
        const glint = this.starGlintPool[glintIndex] ??= new Graphics({ eventMode: 'none' })
          .poly([-4, 0, -1, -1, 0, -5, 1, -1, 4, 0, 1, 1, 0, 5, -1, 1]).fill(0xfff4ca);
        if (!glint.parent) this.starGlints.addChild(glint);
        glint.position.set(stamp.x - 3, stamp.y - 3);
        glint.scale.set(this.starLight * .7);
        glint.alpha = stamp.alpha * this.starLight * .8;
        glint.visible = true;
      }
    }
  }

  private advanceGlass(frame: PlayFrame, tiles: readonly TileProjection[], reduced: boolean, glass?: BoardGlassFrame): boolean {
    const wasActive = this.idleActive;
    const oldAnticipation = this.anticipation, oldAxis = this.movingAxis;
    const oldPressure = this.touchPressure, oldId = this.touchId;
    const touched = !reduced && !frame.preview && !frame.transition ? glass?.touchedId : undefined;
    if (touched) this.touchId = touched;
    const target = touched ? 1 : 0;
    const step = reduced ? 1 : Math.min(1, Math.max(0, glass?.deltaMS ?? 0) / 75);
    this.touchPressure += (target - this.touchPressure) * step;
    if (Math.abs(target - this.touchPressure) < .005) this.touchPressure = target;
    if (!this.touchPressure) this.touchId = undefined;
    const idle = !reduced && !frame.preview && !frame.transition && !frame.blocked && !frame.hint &&
      !frame.terminal && !frame.levelUp && !glass?.touchedId;
    this.glassAge = idle ? this.glassAge + Math.min(50, Math.max(0, glass?.deltaMS ?? 0)) : 0;
    const phase = this.glassAge % 8200;
    this.idleLight = phase > 4200 && phase < 4850 ? .22 * Math.sin((phase - 4200) / 650 * Math.PI) ** 2 : 0;
    this.starLight = phase > 6200 && phase < 6650 ? Math.sin((phase - 6200) / 450 * Math.PI) ** 2 : 0;
    this.idleActive = this.idleLight > 0 || this.starLight > 0;
    if (this.idleLight) {
      if (!this.idleId) {
        const normal = tiles.filter(tile => !tile.locked && !tile.starred && !tile.booster);
        this.idleId = normal[(Math.floor(this.glassAge / 8200) * 13 + 7) % normal.length]?.id;
      }
    } else this.idleId = undefined;
    if (this.starLight && !this.starGlintId) this.starGlintId = tiles.find(tile => tile.starred)?.id;
    if (!this.starLight) this.starGlintId = undefined;
    const anticipationEvent = frame.transition?.anticipation ? frame.transition.event : undefined;
    if (anticipationEvent !== this.anticipationEvent) {
      this.anticipationEvent = anticipationEvent;
      this.anticipationIds = new Set(anticipationEvent?.removed.map(piece => piece.id));
    }
    this.anticipation = !reduced && anticipationEvent ? Math.sin(frame.transition!.progress * Math.PI / 2) : 0;
    this.movingAxis = reduced ? undefined : frame.preview?.shift.axis;
    this.movingIndex = frame.preview?.shift.index ?? 0;
    this.swipeRoll = frame.preview && !reduced ? .065 * Math.sin(frame.preview.offset * Math.PI) : 0;
    return ((glass?.deltaMS ?? 0) > 0 && (wasActive || this.idleActive)) ||
      oldAnticipation !== this.anticipation || oldAxis !== this.movingAxis ||
      oldPressure !== this.touchPressure || oldId !== this.touchId;
  }

  private addPreviewSheen(body: Sprite, tile: TileProjection, glow: number): void {
    const texture = this.sheenTexture ??= makePreviewSheen();
    const index = this.sheenCount++;
    const sheen = this.sheenSprites[index] ??= new Sprite({ texture, anchor: .5, eventMode: 'none' });
    const parent = body.parent === this.dipped ? this.dipped : this.sheenLayer;
    if (sheen.parent !== parent) parent.addChild(sheen);
    // Keep the reflection on the narrower center of shaped boosters.
    const compact = tile.booster ? .68 : 1;
    const sx = body.scale.x * body.texture.width / texture.width;
    const sy = body.scale.y * body.texture.height / texture.height;
    const lower = tile.booster ? 3 * body.scale.y * body.texture.height / SHEEN_SIZE : 0;
    sheen.position.set(body.x - Math.sin(body.rotation) * lower, body.y + Math.cos(body.rotation) * lower);
    sheen.scale.set(sx * compact, sy * compact);
    sheen.rotation = body.rotation;
    sheen.alpha = body.alpha * glow;
    sheen.label = `${tile.id}:preview-sheen`;
    sheen.visible = true;
  }

  private addScore(score:MatchScoreLabel, reduced:boolean):void {
    const glyphs = Array.from(score.text, character => this.scoreGlyphs.get(character)!);
    const advance = glyphs.reduce((width, glyph) => width + glyph.advance, 0);
    const anchor = this.projection.project(score.x, score.y);
    const left = this.projection.project(0, score.y).x;
    const right = this.projection.project(EDGE, score.y).x;
    const size = Math.min(score.size * 1.12, (right - left - 12) / (advance * score.scaleX));
    const halfWidth = advance * size * score.scaleX / 2 + 5;
    const x = Math.max(left + halfWidth, Math.min(right - halfWidth, anchor.x));
    const point = this.projection.unproject(x, anchor.y);
    const scoreCenter = boardPoint(point.x, point.y, SCORE_DEPTH);
    const pose = this.pose;
    pose.face(scoreCenter);
    pose.rotateZ(-score.rotation);
    pose.rotateX(-.20);
    pose.rotateY(reduced ? -.23 : -.33 - score.rotation);
    const em = size * boardPlaneScale(SCORE_DEPTH) / anchor.scale;
    pose.width = em * score.scaleX;
    pose.height = em * score.scaleY;
    const color = bakedScoreColor(score.color);
    this.scoreInk.clear();
    this.scoreSprites.length = 0;
    let cursor = -advance / 2;
    for (const glyph of glyphs) {
      pose.position = pose.atRight(cursor * pose.width, scoreCenter);
      const index = glyph.batch.add(pose, score.alpha);
      glyph.batch.mesh.setColorAt(index, color);
      if (glyph.ink) {
        const sprite = glyph.batch.spriteAt(index);
        const { x, y, w, h } = glyph.ink;
        const left = x - sprite.anchor.x * sprite.texture.width;
        const top = y - sprite.anchor.y * sprite.texture.height;
        sprite.updateLocalTransform();
        this.scoreInk.addFrame(left, top, left + w, top + h, sprite.localTransform);
        this.scoreSprites.push(sprite);
      }
      cursor += glyph.advance;
    }
    if (this.scoreSprites.length === glyphs.length && glyphs.length) this.fitScoreInk();
    for (const sprite of this.scoreSprites) {
      for (const [x, y] of SCORE_UNDERPRINT_OFFSETS) {
        const index = this.scoreShadowCount++;
        const shadow = this.scoreShadows[index] ??= new Sprite({ eventMode: 'none', tint: 0x3e2a26 });
        if (!shadow.parent) this.scoreShadowLayer.addChild(shadow);
        shadow.texture = sprite.texture;
        shadow.anchor.copyFrom(sprite.anchor);
        shadow.position.set(sprite.x + x, sprite.y + y + .2);
        shadow.scale.copyFrom(sprite.scale);
        shadow.rotation = sprite.rotation;
        shadow.alpha = sprite.alpha * .95;
        shadow.visible = true;
      }
    }
  }

  private fitScoreInk(): void {
    const { minX, minY, maxX, maxY, width, height } = this.scoreInk;
    const high = EDGE - SCORE_INK_INSET;
    if (minX >= SCORE_INK_INSET && minY >= SCORE_INK_INSET && maxX <= high && maxY <= high) return;

    // Board-plane advance ignores each stamp's perspective, bevel and rotation.
    // Fit the projected ink as one word, leaving the tile and particle clips alone.
    const available = high - SCORE_INK_INSET;
    const scale = Math.min(1, available / width, available / height);
    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
    const halfWidth = width * scale / 2, halfHeight = height * scale / 2;
    const x = Math.max(SCORE_INK_INSET + halfWidth, Math.min(high - halfWidth, centerX));
    const y = Math.max(SCORE_INK_INSET + halfHeight, Math.min(high - halfHeight, centerY));
    for (const sprite of this.scoreSprites) {
      sprite.position.set(x + (sprite.x - centerX) * scale, y + (sprite.y - centerY) * scale);
      if (scale < 1) sprite.scale.set(sprite.scale.x * scale, sprite.scale.y * scale);
    }
  }
}
