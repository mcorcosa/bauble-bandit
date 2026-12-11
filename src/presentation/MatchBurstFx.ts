import { Container, Graphics } from 'pixi.js';
import type { PlayFrame } from '../application/PlaySession';
import type { BoardProjection } from './BaubleBoardPerspective';

/** At most nine disjoint groups of four fit on the board. All geometry is cached. */
export class MatchBurstFx {
  readonly root = new Container();
  private readonly pool = Array.from({ length: 9 }, () => {
    const view = new Container();
    const ring = new Graphics().circle(0, 0, 1).stroke({ color: 0xffffff, width: .035 });
    const echo = new Graphics().circle(0, 0, 1).stroke({ color: 0xffe8a3, width: .025 });
    const sparks = Array.from({ length: 12 }, (_, i) => {
      const spark = new Graphics().poly([0, -6, 2, -2, 6, 0, 2, 2, 0, 6, -2, 2, -6, 0, -2, -2]).fill(i % 2 ? 0xffffff : 0xffd66b);
      view.addChild(spark); return spark;
    });
    view.addChildAt(ring, 0); view.addChildAt(echo, 1);
    view.visible = false; this.root.addChild(view);
    return { view, ring, echo, sparks };
  });

  constructor() { this.root.eventMode = 'none'; this.root.label = 'match-bursts'; }

  update(frame: PlayFrame, reduced: boolean, projection?: BoardProjection): void {
    for (const slot of this.pool) slot.view.visible = false;
    const transition = frame.transition;
    if (reduced || !transition || transition.anticipation || transition.event.type !== 'clear') return;
    const t = Math.max(0, Math.min(1, transition.progress));
    let slotIndex = 0;
    for (const group of transition.event.score?.groups ?? []) {
      const ids = transition.earlyRemoved ? group.ids.filter(id => !transition.earlyRemoved!.has(id)) : group.ids;
      if (ids.length < 4) continue;
      const slot = this.pool[slotIndex++];
      if (!slot) break;
      const big = ids.length >= 5;
      let x = 0, y = 0;
      for (const id of ids) {
        const cell = frame.board.cells.indexOf(id);
        x += (cell % 6 + .5) * 60; y += (Math.floor(cell / 6) + .5) * 60;
      }
      x /= ids.length; y /= ids.length;
      const anchor = projection?.project(x, y);
      slot.view.position.set(anchor?.x ?? x, anchor?.y ?? y);
      slot.view.scale.set(anchor?.scale ?? 1);
      slot.view.visible = t > 0 && t < 1;
      const spread = 1 - (1 - t) ** 3;
      const fade = Math.sin(Math.PI * t) * (1 - t * .4);
      slot.ring.tint = big ? 0xffd56a : 0x9aefff;
      slot.ring.scale.set(18 + (big ? 100 : 72) * spread);
      slot.ring.alpha = fade * .85;
      slot.echo.visible = big;
      slot.echo.scale.set(12 + 76 * Math.max(0, (t - .15) / .85));
      slot.echo.alpha = fade * .65;
      const count = big ? 12 : 8;
      for (let i = 0; i < slot.sparks.length; i++) {
        const spark = slot.sparks[i]; spark.visible = i < count;
        const angle = i / count * Math.PI * 2 - Math.PI / 2 + (big ? .18 * t : 0);
        const radius = 22 + (big ? 112 : 78) * spread;
        spark.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius + 16 * t * t);
        spark.rotation = angle + t * (big ? 2 : 1);
        spark.scale.set((big ? 1.3 : .85) * (1 - t * .7));
        spark.alpha = fade;
        spark.tint = big ? (i % 2 ? 0xffffff : 0xffd56a) : (i % 2 ? 0xffffff : 0x9aefff);
      }
    }
  }
}
