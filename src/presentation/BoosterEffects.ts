import { Graphics } from 'pixi.js';
import type { PlayFrame } from '../application/PlaySession';
import type { ResolutionEvent } from '../domain';
import { BOARD_CELL } from './layout';

const STYLES = {
  bomb: { dark: 0x7d3619, light: 0xffc267, inset: 3 },
  crossburst: { dark: 0x4c3278, light: 0xe7ccff, inset: 6 },
  'color-sweep': { dark: 0x14595a, light: 0x99f3e5, inset: 9 },
} as const;

export class BoosterEffects {
  readonly root = new Graphics({ label: 'booster-blast', eventMode: 'none', zIndex: 1.5 });
  private lastEvent?: ResolutionEvent;

  update(transition: PlayFrame['transition'], reduced: boolean): void {
    const event = transition?.event;
    const blasts = event?.boosterBlasts;
    this.root.visible = !!blasts && !transition?.anticipation;
    if (!blasts || !transition) return;
    if (event !== this.lastEvent) {
      this.lastEvent = event;
      this.root.clear();
      for (const blast of blasts) {
        const { inset, light, dark } = STYLES[blast.kind];
        for (const { row, column } of blast.cells) {
          this.root.roundRect(column * BOARD_CELL + inset, row * BOARD_CELL + inset,
            BOARD_CELL - 2 * inset, BOARD_CELL - 2 * inset, 10)
            .fill({ color: light, alpha: .24 }).stroke({ color: dark, width: 4.5 }).stroke({ color: light, width: 2.7 });
        }
        const x = (blast.origin.column + .5) * BOARD_CELL, y = (blast.origin.row + .5) * BOARD_CELL;
        this.root.circle(x, y, 18).stroke({ color: light, width: 3 });
      }
    }
    this.root.alpha = reduced ? .9 : Math.min(1, .32 + 3 * transition.progress, 3 * (1 - transition.progress));
  }
}
