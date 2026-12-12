import { Container, Graphics } from 'pixi.js';
import { WardrobeControl, wardrobeText } from './WardrobeControl';

export function wardrobeNewBadge(x: number, y: number, width = 38): Container {
  const badge = new Container({ label: 'wardrobe-new', eventMode: 'none' });
  badge.position.set(x, y);
  const ink = wardrobeText('New', 0, 0, 13, 0xfff8eb);
  ink.anchor.x = .5;
  badge.addChild(new Graphics().roundRect(-width / 2, -9, width, 18, 9).fill(0xa4393c), ink);
  return badge;
}

export function campaignWardrobeEntry(parent: Container, hasNew: boolean, enabled: boolean, open: () => void): void {
  const button = new WardrobeControl('control:Wardrobe', 251, 644, 123, 33, hasNew ? 13 : 14.5, open);
  button.update({ caption: 'Wardrobe', enabled, hint: hasNew ? 'Cat Wardrobe, new items' : 'Cat Wardrobe',
    captionOffset: hasNew ? -8 : 9 });
  const hanger = new Graphics({ eventMode: 'none' })
    .moveTo(-2, -4).quadraticCurveTo(-2, -8, 2, -7).quadraticCurveTo(6, -6, 3, -3).lineTo(0, -1)
    .lineTo(-9, 4).quadraticCurveTo(-10, 6, -8, 6).lineTo(8, 6)
    .quadraticCurveTo(10, 6, 9, 4).lineTo(0, -1).stroke({ width: 1.7, color: 0x245c50, cap: 'round', join: 'round' });
  hanger.position.set(hasNew ? 12 : 17, 16);
  button.addChild(hanger);
  if (hasNew) button.addChild(wardrobeNewBadge(103, 16.5, 33));
  parent.addChild(button);
}
