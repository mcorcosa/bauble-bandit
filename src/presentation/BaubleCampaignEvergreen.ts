import { Assets, Container, Rectangle, Sprite, Texture, TilingSprite } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import type { TreeLightArt } from './CaughtLightsWin';
import { loadCatGestureArt } from './CampaignCatGestures';
import { LOGICAL_SCREEN } from './layout';

// The reference is framed at 912 × 1622. The board and its hit regions keep
// their logical coordinates, while the paper, lettering and sculpted wells fit around them.
export const LIGHTS_SCALE = { x: LOGICAL_SCREEN.width / 912, y: LOGICAL_SCREEN.height / 1622 };
let stage: Texture | undefined;
let perimeter: { paper: Texture; top: Texture; end: Texture; left: Texture; right: Texture } | undefined;
let winArt: TreeLightArt | undefined;
let gestureArt: Awaited<ReturnType<typeof loadCatGestureArt>> | undefined;

// Crop and feather the cat, prop and tree from the authored campaign header.
// The same transform registers the animated face and the tree lights.
export const LANDSCAPE_MASCOT_CROP = { x: 431, y: 21, width: 512, height: 360 } as const;
let mascotMask: Texture | undefined;
export function landscapeMascotMask(): Sprite {
  if (!mascotMask) {
    const canvas = document.createElement('canvas');
    canvas.width = 494;
    canvas.height = 338;
    const context = canvas.getContext('2d')!;
    context.filter = 'blur(8px)';
    context.fillStyle = 'white';
    context.fill(new Path2D('M 0 249 Q 11 219 39 207 L 25 139 Q 17 95 59 96 L 119 111 Q 142 47 179 51 Q 203 48 216 85 L 236 77 Q 264 90 284 99 L 323 125 L 331 99 L 345 84 L 361 76 L 336 63 L 351 31 L 366 29 L 373 1 L 405 -5 L 423 36 L 435 46 L 433 66 L 419 82 Q 436 96 439 118 L 454 144 L 444 162 L 464 186 L 459 200 L 475 229 L 473 254 Q 456 281 414 284 L 340 297 Q 296 334 229 333 L 91 339 Q 39 348 0 322 Z'));
    mascotMask = Texture.from(canvas);
  }
  const mask = new Sprite({ texture: mascotMask, label: 'campaign-mascot-matte', eventMode: 'none' });
  mask.position.set(LANDSCAPE_MASCOT_CROP.x * LIGHTS_SCALE.x, LANDSCAPE_MASCOT_CROP.y * LIGHTS_SCALE.y);
  mask.setSize(LANDSCAPE_MASCOT_CROP.width * LIGHTS_SCALE.x, LANDSCAPE_MASCOT_CROP.height * LIGHTS_SCALE.y);
  return mask;
}

export function caughtLightsWinArt(): TreeLightArt | undefined { return winArt; }
export function caughtLightsGestureArt() { return gestureArt; }

export function caughtLightsStage(): Texture | undefined { return stage; }

export class CampaignEvergreen extends Container {
  private readonly paper: TilingSprite;
  private readonly top: Sprite;
  private readonly left: Sprite;
  private readonly right: Sprite;
  private readonly accent: Sprite;
  private readonly end: Sprite;
  private readonly header: Sprite;

  constructor(header: Texture, art: NonNullable<typeof perimeter>) {
    super({ label: 'campaign-paper-frame', eventMode: 'none' });
    this.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.paper = this.addChild(new TilingSprite({ texture: art.paper }));
    this.header = this.addChild(new Sprite({ texture: header, label: 'campaign-evergreen' }));
    this.top = this.addChild(new Sprite(art.top));
    this.left = this.addChild(new Sprite(art.left));
    this.left.anchor.set(0, 1);
    this.right = this.addChild(new Sprite(art.right));
    this.right.anchor.set(1, 1);
    this.accent = this.addChild(new Sprite(art.left));
    this.accent.anchor.set(0, 1);
    this.accent.rotation = Math.PI;
    this.accent.scale.set(.84);
    this.end = this.addChild(new Sprite(art.end));
    this.fitViewport(LOGICAL_SCREEN.width, LOGICAL_SCREEN.height);
  }

  setLandscape(landscape: boolean): void {
    this.header.visible = this.end.visible = !landscape;
    this.top.scale.set(landscape ? .62 : 1);
    this.left.scale.set(landscape ? .77 : 1);
    this.right.scale.set(landscape ? .77 : 1);
  }

  fitViewport(width: number, height: number, centerX = LOGICAL_SCREEN.width / 2, centerY = LOGICAL_SCREEN.height / 2): void {
    const w = width / LIGHTS_SCALE.x, h = height / LIGHTS_SCALE.y;
    const x = centerX / LIGHTS_SCALE.x - w / 2, y = centerY / LIGHTS_SCALE.y - h / 2;
    this.paper.position.set(x, y);
    this.paper.setSize(w, h);
    this.paper.tilePosition.set(-x, -y);
    this.top.position.set(x, y);
    this.left.position.set(x, y + h);
    this.right.position.set(x + w, y + h);
    this.accent.position.set(x + w, y);
    const accentRoom = Math.max((w - 912 - 48) / 200, (h - 1622 - 72) / 220);
    this.accent.alpha = Math.max(0, Math.min(1, accentRoom));
    this.end.position.set(x, y + 273);
  }
}

export function caughtLightsBackground(texture: Texture): Container {
  if (perimeter) return new CampaignEvergreen(texture, perimeter);
  const sprite = new Sprite({ texture, label: 'campaign-evergreen', eventMode: 'none' });
  sprite.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
  return sprite;
}

export async function loadCampaignEvergreen(): Promise<() => Container> {
  const load = (file: string) => Assets.load<Texture>(BAUBLE_ASSETS + 'caught-lights/' + file);
  const [texture, halo, topper, gestures, paper, trim] = await Promise.all([
    load('expressions/header.webp'), load('win-halo.png'), load('win-topper.webp'),
    loadCatGestureArt(), load('viewport/paper.webp'), load('viewport/trim.webp'),
  ]);
  const piece = (x: number, y: number, width: number, height: number) =>
    new Texture({ source: trim.source, frame: new Rectangle(x, y, width, height) });
  perimeter ??= { paper, top: piece(0, 0, 568, 275),
    end: piece(348, 280, 72, 40), left: piece(155, 280, 181, 132), right: piece(0, 430, 266, 172) };
  winArt = { halo, topper };
  gestureArt = gestures;
  stage = texture;
  return () => caughtLightsBackground(texture);
}
