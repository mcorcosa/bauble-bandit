import './pixi-filter-context';
import { Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { CampaignFinaleBackdrop, CAMPAIGN_FINALE_PANEL_HEIGHT, finalePortraitPanelY } from '../src/presentation/CampaignFinale';
import { boughShellLayout, fitBoughShellPanel } from '../src/presentation/BoughShellArt';
import { fitViewport } from '../src/presentation/BaubleBanditLayout';

describe('campaign finale illustration layout', () => {
  test.each([[320, 568], [390, 844], [500, 500], [568, 320], [821, 462]])
    ('keeps the complete scene inside the viewport and beside the actions at %sx%s', (width, height) => {
      const landscape = width >= height * 1.24;
      const frame = boughShellLayout(landscape, CAMPAIGN_FINALE_PANEL_HEIGHT).frame;
      const content = fitViewport(width, height, frame);
      const panel = fitBoughShellPanel(landscape, CAMPAIGN_FINALE_PANEL_HEIGHT, width, height, content);
      const viewport = { x: -content.x / content.scale, y: -content.y / content.scale,
        width: width / content.scale, height: height / content.scale };
      if (!landscape) panel.y = finalePortraitPanelY(viewport.width, viewport.height, viewport.y, panel.scale);
      const scene = new CampaignFinaleBackdrop();
      const texture = new Texture({ source: new TextureSource({ width: 1280, height: 777 }) });
      try {
        scene.setFinaleArt(texture);
        scene.setFinaleArt(texture);
        scene.layout(viewport.width, viewport.height, viewport.x, viewport.y, landscape, panel);
        const art = scene.getChildByLabel('campaign-finale-art') as Sprite;
        const b = art.getBounds();
        expect(scene.children.filter(child => child.label === 'campaign-finale-art')).toHaveLength(1);
        expect(art.width / art.height).toBeCloseTo(1280 / 777);
        expect(b.minX).toBeGreaterThan(viewport.x);
        expect(b.maxX).toBeLessThan(viewport.x + viewport.width);
        expect(b.minY).toBeGreaterThan(viewport.y);
        expect(b.maxY).toBeLessThan(viewport.y + viewport.height);
        expect(CAMPAIGN_FINALE_PANEL_HEIGHT * panel.scale + panel.y).toBeLessThan(viewport.y + viewport.height);
        if (landscape) expect(b.maxX).toBeLessThan(panel.x);
        else expect(b.maxY).toBeLessThan(panel.y);
      } finally { scene.destroy({ children: true }); texture.destroy(true); }
    });
});
