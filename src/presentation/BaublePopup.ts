import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK } from './BaubleBanditLayout';
import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { LOGICAL_SCREEN } from './layout';

export const POPUP_PAPER = 0xffefd7;
export const POPUP_EDGE = 0xd8bc90;

/** Persistent frame shared by campaign overlays. The screen behind it stays mounted. */
export class BaublePopup {
  readonly wallet: Container;
  private readonly balance: Text;
  private readonly coin = walletCoin();
  private readonly closeButton: Container;
  private readonly backdrop: Graphics;
  private readonly frame: Graphics;
  private closeEnabled = true;

  constructor(private readonly root: Container, title: string, resolution: number, walletLabel: string, close: () => void) {
    root.eventMode = 'static';
    this.backdrop = root.addChild(new Graphics({ eventMode: 'none' }));
    this.frame = root.addChild(new Graphics({ eventMode: 'none' }));
    const heading = this.text(title, 26, BANDIT_INK, resolution);
    heading.position.set(23, 30);
    root.addChild(heading, new Graphics({ eventMode: 'none' }).roundRect(245, 16, 119, 32, 16).fill(0xf6e5c4));
    this.wallet = root.addChild(new Container({ label: walletLabel, eventMode: 'none' }));
    this.wallet.position.set(304.5, 32);
    this.wallet.tabIndex = -1;
    this.balance = this.wallet.addChild(this.text('', 18, 0x613b19, resolution));
    this.balance.label = 'coin-balance';
    this.balance.anchor.x = .5;
    this.wallet.addChild(this.coin);

    this.closeButton = root.addChild(new Container({ label: 'control:Close' }));
    this.closeButton.position.set(35, 612);
    this.closeButton.hitArea = new Rectangle(0, 0, 320, 52);
    this.closeButton.accessibleTitle = this.closeButton.accessibleHint = 'Close';
    this.closeButton.accessiblePointerEvents = 'none';
    this.closeButton.addChild(new Graphics()
      .roundRect(0, 2, 320, 51, 14).fill({ color: 0x614936, alpha: .15 })
      .roundRect(0, 0, 320, 51, 14).fill(0xfff8e9).stroke({ color: POPUP_EDGE, width: 1.3 }));
    const closeCaption = this.closeButton.addChild(this.text('Close', 17, BANDIT_INK, resolution));
    closeCaption.anchor.x = .5;
    closeCaption.position.set(160, 26);
    const activate = () => { if (this.closeEnabled) close(); };
    this.closeButton.on('pointertap', activate);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      activate();
    };
    globalThis.addEventListener?.('keydown', escape);
    root.once('destroyed', () => globalThis.removeEventListener?.('keydown', escape));
    this.setCloseEnabled(true);
    this.layout(LOGICAL_SCREEN.height);
  }

  layout(height: number, viewport = new Rectangle(0, 0, LOGICAL_SCREEN.width, height)): void {
    this.root.hitArea = viewport;
    this.backdrop.clear().rect(viewport.x, viewport.y, viewport.width, viewport.height).fill({ color: 0x113c36, alpha: .78 });
    this.frame.clear().roundRect(8, 10, 374, height - 20, 23).fill(POPUP_PAPER).stroke({ color: POPUP_EDGE, width: 1.5 });
    this.closeButton.y = height - 68;
  }

  setBalance(balance: number): void {
    this.balance.text = coinAmount(balance);
    this.balance.x = this.balance.width / 2 + 12;
    this.wallet.x = 303.5 - this.balance.width / 2;
    describeAmount(this.wallet, 'Wallet balance, ' + spokenCoins(balance));
  }

  setCloseEnabled(enabled: boolean): void {
    this.closeEnabled = enabled;
    this.closeButton.accessible = enabled;
    this.closeButton.eventMode = enabled ? 'static' : 'none';
    this.closeButton.cursor = enabled ? 'pointer' : 'default';
    this.closeButton.alpha = enabled ? 1 : .55;
  }

  private text(text: string, fontSize: number, fill: number, resolution: number): Text {
    const label = new Text({ text, resolution, eventMode: 'none',
      style: { fontFamily: BANDIT_FONT, fontSize, fontWeight: '700', fill } });
    label.anchor.y = .5;
    return label;
  }
}
