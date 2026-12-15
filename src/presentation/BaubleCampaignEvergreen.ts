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

  constructor(header: Texture, art: NonNullable<typeof perimeter>) {
    super({ label: 'campaign-paper-frame', eventMode: 'none' });
    this.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.paper = this.addChild(new TilingSprite({ texture: art.paper }));
    this.addChild(new Sprite({ texture: header, label: 'campaign-evergreen' }));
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
