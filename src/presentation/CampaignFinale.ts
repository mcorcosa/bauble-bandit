import { Assets, Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { LANDSCAPE_CAMPAIGN } from './BaubleBanditLayout';
import { BoughShellBackdrop, boughShellLayout, type BoughShellTextures } from './BoughShellArt';
import { LOGICAL_SCREEN } from './layout';

export const CAMPAIGN_FINALE_PANEL_HEIGHT = 342;
const FINALE_ART_ASPECT = 1280 / 777;

/** Center the full illustration and panel stack in the available portrait viewport. */
export function finalePortraitPanelY(width: number, height: number, top: number, panelScale: number): number {
  const panelHeight = (CAMPAIGN_FINALE_PANEL_HEIGHT + 4) * panelScale;
  const artHeight = Math.min(237, Math.max(1, width - 24) / FINALE_ART_ASPECT,
    Math.max(1, height - panelHeight - 24));
  const gap = 8;
  return top + Math.max(8, (height - panelHeight - artHeight - gap) / 2) + artHeight + gap;
}

export function loadCampaignFinaleArt(): Promise<Texture> {
  return Assets.load<Texture>(BAUBLE_ASSETS + 'initial-polish/campaign-finale.webp');
}

/** A dedicated scene on the original paper perimeter, with a fallback while the finale art loads. */
export class CampaignFinaleBackdrop extends BoughShellBackdrop {
  private illustration?: Sprite;

  constructor(textures?: BoughShellTextures) {
    super(textures);
    this.label = 'campaign-finale-backdrop';
  }

  setFinaleArt(texture: Texture): void {
    if (this.illustration) return;
    this.illustration = this.addChild(new Sprite({ texture, anchor: .5, label: 'campaign-finale-art', eventMode: 'none' }));
  }

  override layout(width: number, height: number, x: number, y: number, landscape: boolean,
    enlargedPanel?: { x: number; y: number }): void {
    super.layout(width, height, x, y, landscape, enlargedPanel);
    if (!this.illustration) return;
    const fallback = this.getChildByLabel('shell-mascot');
    if (fallback) fallback.visible = false;
    const panel = enlargedPanel ?? boughShellLayout(landscape, CAMPAIGN_FINALE_PANEL_HEIGHT);
    // On wide screens the tree and cat occupy the column beside the victory card.
    // In portrait, the full silhouette fits immediately above it.
    const left = landscape ? Math.max(x + 12, panel.x - 464) : x + 12;
    const right = landscape ? panel.x - 16 : x + width - 12;
    const top = landscape ? y + 20 : Math.max(y + 8, panel.y - 245);
    const bottom = landscape ? y + height - 20 : panel.y - 8;
    const availableWidth = Math.max(1, Math.min(landscape ? 450 : 390, right - left));
    const availableHeight = Math.max(1, Math.min(landscape ? 340 : 237, bottom - top));
    const { texture } = this.illustration;
    const scale = Math.min(availableWidth / texture.width, availableHeight / texture.height);
    this.illustration.scale.set(scale);
    this.illustration.position.set(landscape ? right - availableWidth / 2 : LOGICAL_SCREEN.width / 2,
      landscape ? LANDSCAPE_CAMPAIGN.screen.height / 2 : bottom - availableHeight / 2);
  }
}
