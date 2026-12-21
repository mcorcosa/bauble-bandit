import { Container, Graphics, Text } from 'pixi.js';
import type { OpeningRetryGift } from '../application/CampaignRetryGift';
import { gameLocale } from '../localization/GameLocale';
import { fitText } from './LocaleText';
import { BANDIT_INK, type CampaignLayout } from './BaubleBanditLayout';
import type { BoardProjection } from './BaubleBoardPerspective';
import { comet, contactSparks, CROSS_LIGHT, RUBY_LIGHT, SPARK_GOLD } from './BoosterSparkArt';
import { BOARD_CELL } from './layout';
import type { TileProjection } from './playProjection';

const FLIGHT_START = 110;
const FLIGHT_END = 570;
const DURATION = 1430;
const unit = (value: number) => Math.max(0, Math.min(1, value));

export function retryGiftCaption(gift: OpeningRetryGift): string {
  return gameLocale.text(gift.kind === 'bomb' ? 'Free Blast Bell' : gift.kind === 'crossburst' ? 'Free Cross' : 'Free Swirl Lantern');
}

/** A temporary, input-transparent reminder of the gift already committed to the board. */
export class RetryGiftPresentation {
  readonly root = new Container({ label: 'campaign-retry-gift', eventMode: 'none' });
  private readonly chip = this.root.addChild(new Container({ label: 'campaign-retry-gift-chip' }));
  private readonly trace = this.root.addChild(new Graphics({ label: 'campaign-retry-gift-trail', eventMode: 'none' }));
  private readonly landing = this.root.addChild(new Graphics({ label: 'campaign-retry-gift-target', eventMode: 'none' }));
  private readonly head = this.root.addChild(new Graphics({ label: 'campaign-retry-gift-comet', visible: false, eventMode: 'none' })
    .circle(0, 0, 9).fill({ color: 0xffc64a, alpha: .22 })
    .circle(0, 0, 5).fill({ color: 0xffe6a3, alpha: .8 })
    .poly([0,-6, 1.6,-1.4, 5,0, 1.6,1.4, 0,6, -1.6,1.4, -5,0, -1.6,-1.4]).fill(0xfffdf0));
  private age = 0;
  private launched = false;
  private finished = false;
  private hiddenLogo?: { node: Container; visible: boolean };

  constructor(private readonly gift: OpeningRetryGift) {
    const text = retryGiftCaption(gift);
    this.chip.addChild(new Graphics().roundRect(-99, -9, 198, 20, 10).fill({ color: 0x795627, alpha: .19 })
      .roundRect(-99, -10, 198, 20, 10).fill(0xfff6df).stroke({ color: 0xc99747, width: 1.3 })
      .roundRect(-97, -8, 194, 16, 8).stroke({ color: 0xfffdf5, width: 1 }));
    const caption = this.chip.addChild(new Text({ label: 'campaign-retry-gift-caption', text, anchor: .5,
      style: { fontFamily: gameLocale.fonts(), fontSize: 18, fontWeight: '600', fill: BANDIT_INK } }));
    if (typeof window !== 'undefined') fitText(caption, 184, 20);
    caption.accessible = true;
    caption.accessibleType = 'section';
    caption.accessibleHint = gameLocale.text('{gift}, already placed on the board', { gift: text });
    caption.accessiblePointerEvents = 'none';
    this.root.visible = false;
    // Keep the light stencil out of the color batch on ANGLE.
    this.trace.context.batchMode = this.landing.context.batchMode = 'no-batch';
  }

  cancel(): void {
    this.finished = true;
    this.root.visible = false;
    this.restoreLogo();
  }

  private restoreLogo(): void {
    if (!this.hiddenLogo) return;
    if (!this.hiddenLogo.node.destroyed) this.hiddenLogo.node.visible = this.hiddenLogo.visible;
    this.hiddenLogo = undefined;
  }

  update(deltaMS: number, reduced: boolean, enabled: boolean,
    ui: { introActive: boolean; lessonActive: boolean; noticeActive: boolean; logo: Container | null },
    profile: CampaignLayout, board: Container, projection: BoardProjection | undefined,
    mascot: Container | null, tiles: readonly TileProjection[], react: (column: number) => void): void {
    if (this.finished || this.root.destroyed || !this.root.parent) return;
    const tile = tiles.find(candidate => candidate.id === this.gift.id && candidate.booster === this.gift.kind);
    if (!enabled || !tile) { this.cancel(); return; }
    // Let the existing objective presentation finish before showing any gift art.
    if (ui.introActive) { this.root.visible = false; this.restoreLogo(); return; }
    this.root.visible = true;
    this.chip.visible = !ui.noticeActive;
    const logo = !profile.landscape && ui.lessonActive && this.chip.visible ? ui.logo : null;
    if (logo) {
      if (this.hiddenLogo?.node !== logo) {
        this.restoreLogo();
        this.hiddenLogo = { node: logo, visible: logo.visible };
        logo.visible = false;
      }
      this.chip.position.copyFrom(this.root.toLocal(logo.toGlobal({ x: 0, y: 0 })));
      this.chip.scale.set(.84);
    } else {
      this.restoreLogo();
      this.chip.scale.set(1);
      this.chip.position.set(profile.landscape ? profile.lesson.x + 150 : 195,
        profile.landscape ? profile.lesson.y + profile.lesson.height + 24 :
          (profile.boardRect.y + profile.boardRect.height + profile.tray.y) / 2 - 3);
    }
    this.head.visible = false;
    this.trace.clear();
    this.landing.clear();
    if (!this.launched) {
      this.launched = true;
      if (!reduced) react(tile.x);
    }
    this.age += Math.max(0, Math.min(100, deltaMS));
    if (this.age >= DURATION) { this.cancel(); return; }

    const localX = (tile.x + .5) * BOARD_CELL, localY = (tile.y + .5) * BOARD_CELL;
    const anchor = projection?.project(localX, localY) ?? { x: localX, y: localY, scale: 1 };
    const target = this.root.toLocal(board.toGlobal(anchor));
    this.landing.position.copyFrom(target);
    const scale = anchor.scale * profile.boardScale;
    const start = mascot ? this.root.toLocal(mascot.toGlobal({ x: 208, y: 125 }))
      : { x: profile.landscape ? 262 : 208, y: 125 };
    const progress = unit((this.age - FLIGHT_START) / (FLIGHT_END - FLIGHT_START));
    this.chip.alpha = reduced ? 1 : 1 - unit((this.age - 1170) / 260);
    if (!reduced && progress < 1) {
      const point = (t: number) => {
        const eased = t * t * (3 - 2 * t);
        return { x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased - 29 * Math.sin(Math.PI * eased) };
      };
      const head = point(progress);
      const trail = Array.from({ length: 7 }, (_, i) => point(Math.max(0, progress - i * .027)));
      comet(this.trace, trail, 3.8 * scale);
      const tint = this.gift.kind === 'bomb' ? RUBY_LIGHT : this.gift.kind === 'crossburst' ? CROSS_LIGHT : 0x66c4be;
      for (let i = 2; i < trail.length; i += 2) {
        const spark = trail[i], side = i % 4 === 0 ? 1 : -1;
        this.trace.circle(spark.x + side * (i + 1) * scale, spark.y + (i - 3) * scale, 1.7 * scale)
          .fill({ color: tint, alpha: .8 - i * .07 });
      }
      this.head.position.copyFrom(head);
      this.head.scale.set(scale);
      this.head.visible = true;
    }
    if (reduced || progress >= 1) {
      const opacity = reduced ? .85 : 1 - unit((this.age - 1030) / 400);
      const radius = 27 * scale;
      this.landing.circle(0, 0, radius).stroke({ color: SPARK_GOLD, width: 5 * scale, alpha: opacity * .34 })
        .circle(0, 0, radius).stroke({ color: 0xffe6a3, width: 2 * scale, alpha: opacity });
      if (!reduced) contactSparks(this.landing, { x: 0, y: 0 }, this.age - FLIGHT_END, tile.x + tile.y * 6, false, scale);
    }
  }
}
