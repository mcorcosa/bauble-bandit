import { Container, Graphics, Rectangle } from 'pixi.js';
import { BANDIT_TEAL } from './BaubleBanditLayout';
import { wardrobeText } from './WardrobeControl';

export function wardrobeNewBadge(x: number, y: number, width = 38): Container {
  const badge = new Container({ label: 'wardrobe-new', eventMode: 'none' });
  badge.position.set(x, y);
  const ink = wardrobeText('New', 0, 0, 13, 0xfff8eb);
  ink.anchor.x = .5;
  badge.addChild(new Graphics().roundRect(-width / 2, -9, width, 18, 9).fill(0xa4393c), ink);
  return badge;
}

export function campaignWardrobeEntry(parent: Container, x: number, y: number, hasNew: boolean, open?: () => void): void {
  const button = parent.addChild(new Container({ label: 'control:Wardrobe', eventMode: open ? 'static' : 'none' }));
  button.position.set(x, y);
  button.hitArea = new Rectangle(-27, -27, 54, 54);
  button.accessible = !!open;
  button.accessibleTitle = button.accessibleHint = hasNew ? 'Cat Wardrobe, new items' : 'Cat Wardrobe';
  button.accessiblePointerEvents = 'none';
  if (open) {
    button.cursor = 'pointer';
    button.on('pointertap', open);
  }
  const hanger = new Graphics({ eventMode: 'none' })
    .moveTo(-2, -4).quadraticCurveTo(-2, -8, 2, -7).quadraticCurveTo(6, -6, 3, -3).lineTo(0, -1)
    .lineTo(-9, 4).quadraticCurveTo(-10, 6, -8, 6).lineTo(8, 6)
    .quadraticCurveTo(10, 6, 9, 4).lineTo(0, -1).stroke({ width: 1.8, color: BANDIT_TEAL, cap: 'round', join: 'round' });
  hanger.position.set(hasNew ? -9 : 0, -10);
  button.addChild(hanger);
  if (hasNew) button.addChild(wardrobeNewBadge(13, -10, 28)).scale.set(.8);
}
