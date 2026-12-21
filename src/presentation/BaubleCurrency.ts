import { Graphics, type Container } from 'pixi.js';
import { gameLocale } from '../localization/GameLocale';

export const coinAmount = (value: number): string => gameLocale.number(value);
export const spokenCoins = (value: number): string => gameLocale.text(value === 1 ? '{count} coin' : '{count} coins', { count: coinAmount(value) });

/** The origin is the centre of the mark, including when used as a flight target. */
export function walletCoin(): Graphics {
  return new Graphics({ label: 'wallet-coin', eventMode: 'none' })
    .circle(0, .6, 8).fill(0xc38331)
    .circle(0, -.5, 7.6).fill(0xffdb7d).stroke({ color: 0xbb7a2c, width: 1 })
    .circle(0, -.5, 5.5).stroke({ color: 0xd89538, width: .9 })
    .poly([0,-4.5, 1.4,-1.7, 4,-.5, 1.4,.8, 0,3.5, -1.4,.8, -4,-.5, -1.4,-1.7]).fill(0xb77b2d);
}

export function describeAmount(node: Container, description: string): void {
  node.accessible = true;
  node.accessibleType = 'section';
  node.accessiblePointerEvents = 'none';
  node.accessibleHint = description;
  // Pixi copies the hint when it mounts the DOM element. Keep a mounted wallet in sync.
  node._accessibleDiv?.setAttribute('aria-label', description);
}
