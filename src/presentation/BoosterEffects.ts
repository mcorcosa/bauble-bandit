import { Graphics } from 'pixi.js';
import type { PlayFrame } from '../application/PlaySession';
import type { ResolutionEvent } from '../domain';
import { BOARD_CELL } from './layout';
import type { BoardProjection } from './BaubleBoardPerspective';

const STYLES = {
  bomb: { dark: 0x7d3619, light: 0xffc267, inset: 3 },
  crossburst: { dark: 0x4c3278, light: 0xe7ccff, inset: 6 },
  'color-sweep': { dark: 0x14595a, light: 0x99f3e5, inset: 9 },
} as const;

export class BoosterEffects {
  readonly root = new Graphics({ label: 'booster-blast', eventMode: 'none', zIndex: 1.5 });
  private lastEvent?: ResolutionEvent;
  private lastProjection?: BoardProjection;

  update(transition: PlayFrame['transition'], reduced: boolean, projection?: BoardProjection): void {
    const event = transition?.event;
    const blasts = event?.boosterBlasts;
    this.root.visible = !!blasts && !transition?.anticipation;
    if (!blasts || !transition) return;
    if (event !== this.lastEvent || projection !== this.lastProjection) {
      this.lastEvent = event;
      this.lastProjection = projection;
      this.root.clear();
      for (const blast of blasts) {
        const { inset, light, dark } = STYLES[blast.kind];
        for (const { row, column } of blast.cells) {
          const x = column * BOARD_CELL + inset, y = row * BOARD_CELL + inset;
          const size = BOARD_CELL - 2 * inset;
          if (projection) {
            this.root.poly([[x, y], [x + size, y], [x + size, y + size], [x, y + size]].flatMap(([px, py]) => {
              const { x, y } = projection.project(px, py);
              return [x, y];
            }));
          } else this.root.roundRect(x, y, size, size, 10);
          this.root.fill({ color: light, alpha: .24 }).stroke({ color: dark, width: 4.5 }).stroke({ color: light, width: 2.7 });
        }
        const x = (blast.origin.column + .5) * BOARD_CELL, y = (blast.origin.row + .5) * BOARD_CELL;
        const origin = projection?.project(x, y) ?? { x, y, scale: 1 };
        this.root.circle(origin.x, origin.y, 18 * origin.scale).stroke({ color: light, width: 3 });
      }
    }
    this.root.alpha = reduced ? .9 : Math.min(1, .32 + 3 * transition.progress, 3 * (1 - transition.progress));
  }
}
