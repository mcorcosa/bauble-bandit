import { Container, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js';
import { BANDIT_PAPER, LANDSCAPE_CAMPAIGN } from './BaubleBanditLayout';
import { CampaignEvergreen, caughtLightsStage, landscapeMascotMask, LIGHTS_SCALE, loadCampaignEvergreen } from './BaubleCampaignEvergreen';
import type { BoardProjection } from './BaubleBoardPerspective';
import { campaignUiPanel } from './BaubleCampaignPerspective';
import { LOGICAL_SCREEN, type LayoutRect } from './layout';

const gradient = (top: number, bottom: number) => new FillGradient({ start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: top }, { offset: 1, color: bottom }] });
const GOLD_EDGE = 0xd9ab61;
const panelFill = gradient(0xfffaf0, 0xf6e6cb);
const primaryFill = gradient(0x2d8077, 0x17645f);
const secondaryFill = gradient(0xfffbf1, 0xf0dfc0);

export function boughShellPanel(panel: Graphics, { x, y, width, height }: LayoutRect): void {
  panel.roundRect(x, y + 4, width, height, 17).fill({ color: 0xa87843, alpha: .20 })
    .roundRect(x, y, width, height, 17).fill(panelFill).stroke({ color: GOLD_EDGE, width: 1.3 })
    .roundRect(x + 5, y + 5, width - 10, height - 10, 13).stroke({ color: 0xfffcf4, width: 1, alpha: .82 });
}

export function boughShellButton(button: Graphics, bounds: LayoutRect, secondary: boolean, projection?: BoardProjection): void {
  campaignUiPanel(button, { ...bounds, y: bounds.y + 2 }, 9, projection, bounds.x, bounds.y)
    .fill({ color: 0x986633, alpha: .22 });
  campaignUiPanel(button, bounds, 9, projection, bounds.x, bounds.y)
    .fill(secondary ? secondaryFill : primaryFill).stroke({ color: secondary ? GOLD_EDGE : 0x165b55, width: 1.25 });
  const inset = { x: bounds.x + 3, y: bounds.y + 3, width: bounds.width - 6, height: bounds.height - 6 };
  campaignUiPanel(button, inset, 7, projection, bounds.x, bounds.y).stroke({ color: 0xfff8e6, alpha: secondary ? .9 : .29, width: .85 });
}

export function boughShellLayout(landscape: boolean, height: number) {
  const frame = landscape ? LANDSCAPE_CAMPAIGN.screen : LOGICAL_SCREEN;
  return { frame, x: landscape ? 477 : 0, y: landscape ? (frame.height - height) / 2 : Math.max(175, (frame.height - height + 100) / 2) };
}

/** Use the spare shell space to keep 54-unit actions near 44 CSS pixels on compact screens. */
export function fitBoughShellPanel(landscape: boolean, panelHeight: number, width: number, height: number,
  content: { x: number; y: number; scale: number }) {
  const layout = boughShellLayout(landscape, panelHeight);
  const panelWidth = LOGICAL_SCREEN.width;
  const target = Math.min(44 / 54, (width - 16) / (panelWidth * (landscape ? 1.65 : 1)),
    (height - 16) / (panelHeight + 4));
  const scale = Math.max(content.scale, target);
  const centerX = content.x + (layout.x + panelWidth / 2) * content.scale;
  const centerY = content.y + (layout.y + panelHeight / 2) * content.scale;
  const clamp = (center: number, size: number, available: number) =>
    Math.max(8, Math.min(available - size - 8, center - size / 2));
  const x = scale === content.scale ? content.x + layout.x * scale : clamp(centerX, panelWidth * scale, width);
  const y = scale === content.scale ? content.y + layout.y * scale : clamp(centerY, (panelHeight + 4) * scale, height);
  return { x: (x - content.x) / content.scale, y: (y - content.y) / content.scale,
    scale: scale / content.scale };
}

export type BoughShellTextures = { createStage: () => Container; header: Texture };
export async function loadBoughShellArt(stage = loadCampaignEvergreen()): Promise<BoughShellTextures> {
  const createStage = await stage;
  const header = caughtLightsStage();
  if (!header) throw new Error('Campaign header artwork is unavailable.');
  return { createStage, header };
}

/** Use the original paper perimeter and the registered cat/tree crop on route screens. */
export class BoughShellBackdrop extends Container {
  private readonly base = this.addChild(new Graphics({ eventMode: 'none' }));
  private stage?: CampaignEvergreen;
  private mascot?: Container;
  private matte?: Sprite;

  constructor(textures?: BoughShellTextures) {
    super({ label: 'bough-shell-backdrop', eventMode: 'none' });
    if (textures) this.setArtwork(textures);
  }

  setArtwork(textures: BoughShellTextures): void {
    if (this.stage) return;
    const stage = textures.createStage();
    if (!(stage instanceof CampaignEvergreen)) { stage.destroy({ children: true }); return; }
    this.stage = this.addChild(stage);
    this.mascot = this.addChild(new Container({ label: 'shell-mascot', eventMode: 'none' }));
    const image = this.mascot.addChild(new Sprite({ texture: textures.header, eventMode: 'none' }));
    image.scale.set(LIGHTS_SCALE.x, LIGHTS_SCALE.y);
    this.matte = this.mascot.addChild(landscapeMascotMask());
    this.mascot.mask = this.matte;
  }

  layout(width: number, height: number, x: number, y: number, landscape: boolean,
    enlargedPanel?: { x: number; y: number }): void {
    this.base.clear().rect(x, y, width, height).fill(BANDIT_PAPER);
    if (!this.stage || !this.mascot || !this.matte) return;
    this.stage.setLandscape(landscape);
    this.stage.hideHeader();
    this.stage.fitViewport(width, height, x + width / 2, y + height / 2);
    let scale = (landscape ? 330 : 235) / this.matte.width;
    let centerX = landscape ? 237 : LOGICAL_SCREEN.width / 2;
    let centerY = landscape ? LANDSCAPE_CAMPAIGN.screen.height / 2 : 113;
    if (enlargedPanel) {
      // Move the existing illustration into the space beside/above the larger controls.
      if (landscape) {
        scale = Math.min(scale, Math.max(1, enlargedPanel.x - x - 28) / this.matte.width);
        centerX = Math.min(centerX, enlargedPanel.x - 16 - this.matte.width * scale / 2);
      } else {
        scale = Math.min(scale, Math.max(1, enlargedPanel.y - y - 28) / this.matte.height);
        centerY = Math.min(centerY, enlargedPanel.y - 16 - this.matte.height * scale / 2);
      }
    }
    this.mascot.scale.set(scale);
    this.mascot.position.set(centerX - (this.matte.x + this.matte.width / 2) * scale,
      centerY - (this.matte.y + this.matte.height / 2) * scale);
  }
}
