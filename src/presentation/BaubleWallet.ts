import { Container, Graphics, Text } from 'pixi.js';
import { gameLocale } from '../localization/GameLocale';
import { coinAmount, describeAmount, spokenCoins, walletCoin } from './BaubleCurrency';
import { fitText } from './LocaleText';

export const WALLET_ROLL_MS = 600;
const CHANGE_MS = 1650;
const INK = 0x775021, GREEN = 0x286b38, RED = 0xa62e41;

/** Presentation state only. The committed balance is always supplied by the campaign. */
export class WalletMotion {
  from: number;
  target: number;
  delta = 0;
  age = CHANGE_MS;
  reduced = false;
  revision = 0;

  constructor(balance: number) { this.from = this.target = balance; }
  get active(): boolean { return this.age < CHANGE_MS; }
  get progress(): number { return this.reduced ? 1 : Math.min(1, this.age / WALLET_ROLL_MS); }

  set(balance: number, reduced: boolean, animate = true, accumulate = false): void {
    if (balance === this.target) return;
    const change = balance - this.target;
    this.from = this.target;
    this.target = balance;
    this.delta = animate ? (accumulate && this.active && Math.sign(this.delta) === Math.sign(change) ? this.delta + change : change) : 0;
    this.age = animate ? 0 : CHANGE_MS;
    this.reduced = reduced;
    this.revision++;
  }

  advance(ms: number, reduced: boolean): void {
    this.reduced ||= reduced;
    this.age = Math.min(CHANGE_MS, this.age + Math.max(0, ms));
  }
}

interface WalletStyle {
  label: string;
  amountLabel?: string;
  size: number;
  maxAmountWidth: number;
  resolution: number;
  deltaBelow?: boolean;
  deltaLeft?: boolean;
  maxDeltaWidth?: number;
  activeLift?: number;
}

/** Shared glass-and-brass wallet. Its origin remains the coin landing point. */
export class WalletCounter extends Container {
  private readonly plate = this.addChild(new Graphics({ label: 'wallet-plate', eventMode: 'none' }));
  readonly amount: Text;
  private readonly coin = this.addChild(walletCoin());
  private readonly digits = this.addChild(new Container({ label: 'wallet-odometer', eventMode: 'none' }));
  private readonly clip = this.addChild(new Graphics({ eventMode: 'none' }));
  private readonly changePlate = this.addChild(new Graphics({ label: 'wallet-delta-plate', eventMode: 'none' }));
  private readonly change: Text;
  private columns: Text[][] = [];
  private seen = -1;
  private highlighted = false;
  private centerX = 0;
  private centerY = 0;
  private plateWidth = 0;

  constructor(readonly motion: WalletMotion, private readonly appearance: WalletStyle) {
    super({ label: appearance.label, eventMode: 'none' });
    this.amount = this.addChild(this.text('', appearance.size));
    this.amount.label = appearance.amountLabel ?? 'coin-balance';
    this.amount.anchor.set(1, .5);
    this.coin.scale.set(appearance.size >= 22 ? 1.25 : .95);
    this.change = this.addChild(this.text('', appearance.size >= 22 && !appearance.deltaBelow ? appearance.size * .9 : Math.max(13, appearance.size * .72)));
    this.change.label = 'wallet-delta';
    this.change.anchor.set(.5);
    this.digits.mask = this.clip;
    this.sync();
  }

  private text(value: string, size: number): Text {
    return new Text({ text: value, resolution: this.appearance.resolution, eventMode: 'none',
      style: { fontFamily: gameLocale.fonts(), fontSize: size, fontWeight: '700', fill: INK } });
  }

  place(x: number, y: number): void {
    this.centerX = x; this.centerY = y;
    this.position.set(x - (this.appearance.deltaLeft ? this.plateWidth : this.plateWidth / 2) + 13,
      y - (this.motion.active ? this.appearance.activeLift ?? 0 : 0));
  }

  setBalance(balance: number, reduced: boolean, animate = true, accumulate = false): void {
    this.motion.set(balance, reduced, animate, accumulate);
    this.sync();
  }

  advance(ms: number, reduced: boolean): void {
    this.motion.advance(ms, reduced);
    this.sync();
  }

  sync(): void {
    const { motion, appearance } = this;
    if (this.seen !== motion.revision) {
      this.seen = motion.revision;
      this.amount.text = coinAmount(motion.target);
      fitText(this.amount, appearance.maxAmountWidth, appearance.size * 1.3);
      describeAmount(this, gameLocale.text('Wallet balance, {amount}', { amount: spokenCoins(motion.target) }));
      const start = appearance.size >= 22 ? 18 : 13;
      const rollWidth = this.buildDigits();
      // Borrow can remove a leading digit and separator. Reserve both strings
      // until the next real change and use the same final right edge throughout.
      const width = Math.max(this.amount.width, rollWidth);
      this.amount.x = start + width;
      this.digits.position.set(this.amount.x - rollWidth, 0);
      this.clip.clear().rect(start - 1, -appearance.size * .66, width + 2, appearance.size * 1.32).fill(0xffffff);
      this.plateWidth = this.amount.x + 22;
      this.place(this.centerX, this.centerY);
      this.change.text = (motion.delta >= 0 ? '+' : '−') + coinAmount(Math.abs(motion.delta));
      fitText(this.change, appearance.maxDeltaWidth ?? 88, appearance.deltaBelow ? 18 : appearance.size >= 22 ? 24 : 20);
      this.highlighted = !motion.active;
    }
    if (this.highlighted !== motion.active) {
      this.highlighted = motion.active;
      this.place(this.centerX, this.centerY);
      const tone = motion.delta >= 0 ? GREEN : RED;
      const height = appearance.size >= 22 ? 29 : 26;
      this.plate.clear().roundRect(-13, -height / 2 + 2, this.plateWidth, height, height / 2)
        .fill({ color: 0xa57b40, alpha: .14 })
        .roundRect(-13, -height / 2, this.plateWidth, height, height / 2)
        .fill(motion.active ? motion.delta >= 0 ? 0xe7f5df : 0xffe6e5 : 0xfff7e8)
        .stroke({ color: motion.active ? tone : 0xd9ab61, width: 1 });
      this.change.style.fill = tone;
      this.change.visible = this.changePlate.visible = motion.active;
      const width = this.change.width + 12;
      const chipHeight = appearance.size >= 22 && !appearance.deltaBelow ? 24 : 18;
      this.change.position.set(appearance.deltaBelow ? this.plateWidth / 2 - 13 : appearance.deltaLeft ? -18 - width / 2 : this.plateWidth - 13 + 5 + width / 2,
        appearance.deltaBelow ? height / 2 + 15 : 0);
      this.changePlate.clear().roundRect(this.change.x - width / 2, this.change.y - chipHeight / 2, width, chipHeight, chipHeight / 2)
        .fill(motion.delta >= 0 ? 0xe7f5df : 0xffe6e5).stroke({ color: tone, width: .8 });
    }
    const progress = motion.progress;
    const rolling = motion.active && progress < 1 && this.columns.length > 0;
    this.amount.renderable = !rolling;
    this.digits.visible = rolling;
    if (rolling) {
      // Accelerate into a mostly even mechanical rotation, then ease into the latch.
      const ramp = .16, span = 1 - ramp;
      const t = progress < ramp ? progress ** 2 / (2 * ramp * span) : progress > span
        ? 1 - (1 - progress) ** 2 / (2 * ramp * span) : (progress - ramp / 2) / span;
      const distance = appearance.size * 1.35 * Math.sign(motion.delta);
      for (const column of this.columns) {
        const step = t * (column.length - 1);
        for (const [index, glyph] of column.entries()) {
          glyph.visible = Math.abs(index - step) < 1;
          glyph.y = distance * (index - step);
        }
      }
    }
  }

  private buildDigits(): number {
    for (const child of this.digits.removeChildren()) child.destroy();
    this.columns = [];
    if (!this.motion.active || this.motion.reduced) return 0;
    const old = Array.from(coinAmount(this.motion.from));
    const next = Array.from(coinAmount(this.motion.target));
    const digits = Array.from({ length: 10 }, (_, i) => gameLocale.digits(i));
    const direction = Math.sign(this.motion.delta);
    const length = Math.max(old.length, next.length);
    let x = 0;
    for (let i = 0; i < length; i++) {
      const a = old[i - length + old.length] ?? '', b = next[i - length + next.length] ?? '';
      const start = digits.indexOf(a), end = digits.indexOf(b);
      const count = (10 + direction * (end - start)) % 10;
      const values = a === b ? [a] : start >= 0 && end >= 0
        ? Array.from({ length: count + 1 }, (_, step) => digits[(start + direction * step + 10) % 10]) : [a, b];
      const column = values.map(value => this.digits.addChild(this.text(value, this.appearance.size)));
      const width = Math.max(...column.map(glyph => glyph.width));
      for (const glyph of column) {
        glyph.anchor.set(.5);
        glyph.x = x + width / 2;
      }
      this.columns.push(column);
      x += width;
    }
    const scale = Math.min(this.amount.scale.x, this.appearance.maxAmountWidth / Math.max(x, 1));
    this.digits.scale.set(scale);
    return x * scale;
  }
}
