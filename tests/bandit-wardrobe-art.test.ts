import { Assets, Container, Sprite, TextureSource } from 'pixi.js';
import { beforeAll, expect, it, vi } from 'vitest';
import { createAccessoryThumbnail, createWardrobeAttachments, loadWardrobeAccessoryArt } from '../src/presentation/BaubleWardrobeAccessories';
import { WARDROBE_ART, WARDROBE_ATLAS } from '../src/presentation/BaubleWardrobeAccessoryArt';

beforeAll(async () => {
  const { columns, cells, cellWidth, cellHeight } = WARDROBE_ATLAS;
  const source = new TextureSource({ width: columns * cellWidth, height: Math.ceil(cells/columns) * cellHeight });
  const load = vi.spyOn(Assets, 'load').mockResolvedValue({ source });
  try { await loadWardrobeAccessoryArt(); } finally { load.mockRestore(); }
});

it('uses the chin holdout for the worn bandana and the whole cloth for its thumbnail', () => {
  const id = 'midnight-bandana';
  const menu = createWardrobeAttachments('menu', { neck: id });
  const thumbnail = createAccessoryThumbnail(id, 32);
  const worn = (menu.root.children[0] as Container).children[0] as Sprite;
  const art = WARDROBE_ART[id];
  const { columns, cellHeight } = WARDROBE_ATLAS;
  expect(worn.texture.frame.y).toBe(Math.floor(art.wornCell/columns) * cellHeight);
  expect((thumbnail.children[0] as Sprite).texture.frame.y).toBe(Math.floor(art.cell/columns) * cellHeight);
  menu.root.destroy({ children: true });
  thumbnail.destroy({ children: true });
});

it('swings the star around the rivet while its fitted tail strap stays planted', () => {
  const tail = createWardrobeAttachments('campaign', { tail: 'stolen-star' });
  const strap = tail.root.children[0] as Container;
  const pendant = strap.children[1];
  const angle = strap.rotation;
  tail.update(120, false, 'settle');
  expect(strap.rotation).toBe(angle);
  expect(pendant.rotation).toBeGreaterThan(.05);
  tail.update(120, true, 'settle');
  expect(pendant.rotation).toBe(0);
  tail.root.destroy({ children: true });
});
