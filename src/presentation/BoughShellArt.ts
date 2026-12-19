import { Assets, Container, FillGradient, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { BOUGH_GOLD, BOUGH_PINE, LANDSCAPE_CAMPAIGN } from './BaubleBanditLayout';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import type { BoardProjection } from './BaubleBoardPerspective';
import { campaignUiPanel } from './BaubleCampaignPerspective';
import { LOGICAL_SCREEN, type LayoutRect } from './layout';

const gradient = (top: number, bottom: number) => new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: top }, { offset: 1, color: bottom }] });
const panelFill = gradient(0x103629, 0x061d16);
const primaryFill = gradient(0x36774d, 0x16432d);
const secondaryFill = gradient(0x173b2b, 0x09251a);

export function boughShellPanel(panel: Graphics, { x, y, width, height }: LayoutRect): void {
  panel.roundRect(x, y + 3, width, height, 17).fill({ color: 0x03120b, alpha: .38 })
    .roundRect(x, y, width, height, 17).fill(panelFill).stroke({ color: BOUGH_GOLD, width: 1.4 })
    .roundRect(x + 5, y + 5, width - 10, height - 10, 13).stroke({ color: BOUGH_GOLD, width: .75, alpha: .45 });
}

export function boughShellButton(button: Graphics, bounds: LayoutRect, secondary: boolean, projection?: BoardProjection): void {
  campaignUiPanel(button, { ...bounds, y: bounds.y + 2 }, 9, projection, bounds.x, bounds.y)
    .fill({ color: 0x03130a, alpha: .42 });
  campaignUiPanel(button, bounds, 9, projection, bounds.x, bounds.y)
    .fill(secondary ? secondaryFill : primaryFill).stroke({ color: BOUGH_GOLD, alpha: secondary ? .73 : 1, width: 1.25 });
  const inset = { x: bounds.x + 3, y: bounds.y + 3, width: bounds.width - 6, height: bounds.height - 6 };
  campaignUiPanel(button, inset, 7, projection, bounds.x, bounds.y).stroke({ color: BOUGH_GOLD, alpha: .22, width: .7 });
}

export function boughShellLayout(landscape: boolean, height: number) {
  const frame = landscape ? LANDSCAPE_CAMPAIGN.screen : LOGICAL_SCREEN;
  return { frame, x: landscape ? 477 : 0, y: landscape ? (frame.height - height) / 2 : Math.max(175, (frame.height - height + 100) / 2) };
}

export type BoughShellTextures = { landscape: Texture; portrait: Texture };
export async function loadBoughShellArt(): Promise<BoughShellTextures> {
  const [landscape, portrait] = await Promise.all([
    Assets.load<Texture>(BAUBLE_ASSETS + 'under-bough/shell-landscape.webp'),
    Assets.load<Texture>(BAUBLE_ASSETS + 'under-bough/portrait.webp'),
  ]);
  return { landscape, portrait };
}

/** The actual cat painting, with quiet edge extensions for unusual host aspect ratios. */
export class BoughShellBackdrop extends Container {
  private readonly base = this.addChild(new Graphics({ eventMode: 'none' }));
  private landscapeArt?: ReturnType<BoughShellBackdrop['artwork']>;
  private portraitArt?: ReturnType<BoughShellBackdrop['artwork']>;

  constructor(textures?: BoughShellTextures) {
    super({ label: 'bough-shell-backdrop', eventMode: 'none' });
    if (textures) this.setArtwork(textures);
  }

  setArtwork(textures: BoughShellTextures): void {
    if (this.landscapeArt) return;
    this.landscapeArt = this.artwork(textures.landscape);
    this.portraitArt = this.artwork(textures.portrait);
  }

  private artwork(texture: Texture) {
    const root = this.addChild(new Container({ eventMode: 'none' }));
    const image = root.addChild(new Sprite({ texture, eventMode: 'none' }));
    const sample = (x: number, y: number, w: number, h: number) => {
      const edge = new Texture({ source: texture.source, frame: new Rectangle(x, y, w, h) });
      this.once('destroyed', () => edge.destroy());
      return root.addChild(new Sprite({ texture: edge, eventMode: 'none' }));
    };
    return { root, image, right: sample(texture.width - 1, 0, 1, texture.height),
      bottom: sample(0, texture.height - 1, texture.width, 1), corner: sample(texture.width - 1, texture.height - 1, 1, 1) };
  }

  layout(width: number, height: number, x: number, y: number, landscape: boolean): void {
    this.base.clear().rect(x, y, width, height).fill(BOUGH_PINE);
    if (!this.landscapeArt || !this.portraitArt) return;
    this.landscapeArt.root.visible = landscape;
    this.portraitArt.root.visible = !landscape;
    const { image, right, bottom, corner } = landscape ? this.landscapeArt : this.portraitArt;
    const aspect = image.texture.width / image.texture.height;
    const artWidth = landscape ? height * aspect : Math.max(width * 1.22, height * aspect);
    const artHeight = artWidth / aspect;
    const place = (sprite: Sprite, left: number, top: number, w: number, h: number) => {
      sprite.visible = w > 0 && h > 0;
      if (sprite.visible) { sprite.position.set(left, top); sprite.setSize(w, h); }
    };
    place(image, x, y, artWidth, artHeight);
    place(right, x + artWidth, y, width - artWidth, artHeight);
    place(bottom, x, y + artHeight, artWidth, height - artHeight);
    place(corner, x + artWidth, y + artHeight, width - artWidth, height - artHeight);
  }
}
