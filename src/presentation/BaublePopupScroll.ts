import { BufferImageSource, Container, FederatedEvent, FederatedPointerEvent, Graphics, Rectangle, Sprite, Texture, type FederatedWheelEvent } from 'pixi.js';
import { POPUP_PAPER } from './BaublePopup';

// Both edges use the same premultiplied white alpha ramp, tinted to match the popup.
const edgeRamp = new Texture({ source: new BufferImageSource({
  resource: Uint8Array.from([255, 202, 96, 25, 0].flatMap(alpha => [alpha, alpha, alpha, alpha])),
  width: 1, height: 5, format: 'rgba8unorm', alphaMode: 'premultiplied-alpha', scaleMode: 'linear',
}) });

interface ScrollLayout {
  label: string;
  x: number;
  y: number;
  width: number;
  rowHeight: number;
  visibleRows: number;
  prominentScrollbar?: boolean;
  bough?: boolean;
}

function pointerTime(event: FederatedPointerEvent): number {
  const native = event.nativeEvent;
  return native && 'timeStamp' in native ? native.timeStamp : event.timeStamp;
}

/** Row-snapped wheel, keyboard and drag scrolling for popup lists. */
export class BaublePopupScroll {
  readonly content = new Container();
  private readonly viewport: Container;
  private readonly feather: Container;
  private readonly mask: Graphics;
  private readonly bottomFeather: Sprite;
  private readonly scrollbar = new Graphics({ eventMode: 'none' });
  private readonly thumb = new Graphics({ eventMode: 'none' });
  private rows = 0;
  private offset = 0;
  private drag?: { pointer: number; x: number; y: number; offset: number; lastY: number; lastTime: number; velocity: number };
  private settle?: { start: number; end: number; elapsed: number; duration: number };
  private wheelIdle = 0;
  private wheelStart = 0;
  private thumbTravel = 0;
  private dragged = false;

  acceptsTap(event: FederatedEvent): boolean {
    // Pixi's keyboard-accessibility button dispatches a generic event with no pointer gesture.
    return !this.dragged || (event instanceof FederatedEvent && !(event instanceof FederatedPointerEvent));
  }

  isRowVisible(row: number): boolean {
    const { rowHeight } = this.layout;
    return row * rowHeight >= this.offset && (row + 1) * rowHeight <= this.offset + this.height;
  }

  constructor(root: Container, private readonly layout: ScrollLayout, private readonly reducedMotion: boolean,
    private readonly onFirstRow?: (first: number) => void) {
    const { label, x, y, width } = layout;
    this.viewport = root.addChild(new Container({ label: label + '-scroll', eventMode: 'static' }));
    this.viewport.position.set(x, y);
    this.viewport.hitArea = new Rectangle(0, 0, width, this.height);
    this.mask = root.addChild(new Graphics().rect(x, y, width, this.height).fill(0xffffff));
    this.viewport.mask = this.mask;
    this.viewport.addChild(this.content);
    this.feather = this.viewport.addChild(new Container({ label: label + '-edge-feather', eventMode: 'none' }));
    const makeEdge = (bottom: boolean) => {
      const edge = this.feather.addChild(new Sprite({ texture: edgeRamp, tint: layout.bough ? 0x0b291e : POPUP_PAPER, eventMode: 'none' }));
      edge.width = width;
      edge.height = 16;
      if (bottom) {
        edge.y = this.height;
        edge.scale.y *= -1;
      }
      return edge;
    };
    makeEdge(false);
    this.bottomFeather = makeEdge(true);
    root.addChild(this.scrollbar, this.thumb);
    this.viewport.on('wheel', this.wheel).on('pointerdowncapture', this.startDrag)
      .on('globalpointermove', this.moveDrag).on('pointerup', this.release)
      .on('pointerupoutside', this.release).on('pointercancel', this.release);
    globalThis.addEventListener?.('blur', this.cancelDrag);
    globalThis.addEventListener?.('pointercancel', this.cancelDrag);
    root.once('destroyed', () => {
      globalThis.removeEventListener?.('blur', this.cancelDrag);
      globalThis.removeEventListener?.('pointercancel', this.cancelDrag);
    });
  }

  setVisibleRows(visibleRows: number): void {
    if (visibleRows === this.layout.visibleRows) return;
    this.stopMotion();
    this.layout.visibleRows = visibleRows;
    const { x, y, width, rowHeight } = this.layout;
    this.viewport.hitArea = new Rectangle(0, 0, width, this.height);
    this.mask.clear().rect(x, y, width, this.height).fill(0xffffff);
    this.bottomFeather.y = this.height;
    this.offset = Math.round(this.offset / rowHeight) * rowHeight;
    this.setRows(this.rows);
  }

  setRows(rows: number, reset = false): void {
    this.rows = rows;
    this.scrollbar.clear();
    this.thumb.clear();
    const { x, y, width } = this.layout;
    const prominent = this.layout.prominentScrollbar;
    const barWidth = prominent ? 5 : 3;
    const length = Math.max(prominent ? 44 : 24, this.height * this.height / (this.maxScroll + this.height));
    this.thumbTravel = this.height - length;
    if (this.maxScroll) {
      this.scrollbar.roundRect(x + width + 2, y, barWidth, this.height, barWidth / 2).fill(this.layout.bough ? 0x365040 : 0xe4ccaa);
      this.thumb.roundRect(x + width + 2, y, barWidth, length, barWidth / 2).fill(this.layout.bough ? 0xc3a36a : prominent ? 0xb5824c : 0x937956);
    }
    if (reset) this.stopMotion();
    this.scrollTo(reset ? 0 : this.offset);
  }

  handleKey(key: string): boolean {
    const { rowHeight, visibleRows } = this.layout;
    const row = Math.round(this.offset / rowHeight);
    const target = key === 'ArrowDown' ? row + 1 : key === 'ArrowUp' ? row - 1
      : key === 'PageDown' ? row + visibleRows : key === 'PageUp' ? row - visibleRows
      : key === 'Home' ? 0 : key === 'End' ? Infinity : undefined;
    if (target === undefined) return false;
    this.stopMotion();
    this.scrollTo(target * rowHeight);
    return true;
  }

  goToRow(row: number): void {
    this.stopMotion();
    this.scrollTo(row * this.layout.rowHeight);
  }

  update(ms: number): void {
    if (this.wheelIdle > 0) {
      this.wheelIdle = Math.max(0, this.wheelIdle - ms);
      if (!this.wheelIdle) {
        const { rowHeight } = this.layout;
        const delta = this.offset - this.wheelStart;
        const sameRow = Math.round(this.offset / rowHeight) === Math.round(this.wheelStart / rowHeight);
        this.settleScroll(sameRow && Math.abs(delta) >= 12 ? Math.sign(delta) * rowHeight : 0);
      }
    } else if (this.settle) {
      const motion = this.settle;
      motion.elapsed += ms;
      const t = Math.min(1, motion.elapsed / motion.duration);
      this.scrollTo(motion.end + (motion.start - motion.end) * (1 - t) ** 3);
      if (t === 1) this.settle = undefined;
    }
  }

  private get height(): number { return this.layout.visibleRows * this.layout.rowHeight; }
  private get maxScroll(): number { return Math.max(0, this.rows - this.layout.visibleRows) * this.layout.rowHeight; }

  private scrollTo(offset: number): void {
    this.offset = Math.max(0, Math.min(this.maxScroll, offset));
    this.content.y = -this.offset;
    const phase = this.offset % this.layout.rowHeight;
    const inkCrossing = Math.min(phase, this.layout.rowHeight - 8 - phase);
    this.feather.visible = inkCrossing > 0;
    this.feather.alpha = Math.max(0, Math.min(1, inkCrossing / 8));
    this.thumb.y = this.maxScroll ? this.thumbTravel * this.offset / this.maxScroll : 0;
    this.onFirstRow?.(Math.floor(this.offset / this.layout.rowHeight));
  }

  private stopMotion(): void {
    if (this.drag) this.dragged = true;
    this.drag = this.settle = undefined;
    this.wheelIdle = 0;
  }

  private settleScroll(travel: number): void {
    const { rowHeight } = this.layout;
    const end = Math.max(0, Math.min(this.maxScroll, Math.round((this.offset + travel) / rowHeight) * rowHeight));
    const distance = Math.abs(end - this.offset);
    if (this.reducedMotion || distance < 1) {
      this.scrollTo(end);
      this.settle = undefined;
    } else {
      this.settle = { start: this.offset, end, elapsed: 0, duration: Math.min(390, 150 + distance * .6) };
    }
  }

  private readonly wheel = (event: FederatedWheelEvent): void => {
    if (this.drag || !event.deltaY) return;
    const scale = this.viewport.getGlobalTransform().d || 1;
    const units = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? this.height : 1 / scale;
    if (!this.wheelIdle) this.wheelStart = this.offset;
    this.settle = undefined;
    this.scrollTo(this.offset + event.deltaY * units);
    this.wheelIdle = this.offset > 0 && this.offset < this.maxScroll ? 110 : 0;
  };

  private readonly startDrag = (event: FederatedPointerEvent): void => {
    if (this.drag) { this.dragged = true; return; }
    const p = this.viewport.toLocal(event.global);
    this.dragged = !!this.settle || this.wheelIdle > 0;
    this.settle = undefined;
    this.wheelIdle = 0;
    this.drag = { pointer: event.pointerId, x: p.x, y: p.y, offset: this.offset,
      lastY: p.y, lastTime: pointerTime(event), velocity: 0 };
  };

  private readonly moveDrag = (event: FederatedPointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.pointer !== event.pointerId) return;
    const p = this.viewport.toLocal(event.global);
    if (Math.hypot(p.y - drag.y, p.x - drag.x) > 5) this.dragged = true;
    if (!this.dragged) return;
    const time = pointerTime(event);
    const dt = Math.max(1, time - drag.lastTime);
    const speed = Math.max(-3, Math.min(3, (drag.lastY - p.y) / dt));
    drag.velocity += (speed - drag.velocity) * (1 - Math.exp(-dt / 42));
    drag.lastTime = time;
    drag.lastY = p.y;
    this.scrollTo(drag.offset + drag.y - p.y);
  };

  private readonly release = (event: FederatedPointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.drag = undefined;
    if (!this.dragged) return;
    const idle = pointerTime(event) - drag.lastTime;
    const coast = !this.reducedMotion && event.type !== 'pointercancel' && idle <= 90 && Math.abs(drag.velocity) > .4;
    this.settleScroll(coast ? drag.velocity * 115 : 0);
  };

  private readonly cancelDrag = (event: Event): void => {
    if (!this.drag || ('pointerId' in event && event.pointerId !== this.drag.pointer)) return;
    this.drag = undefined;
    this.dragged = true;
    this.settleScroll(0);
  };
}
