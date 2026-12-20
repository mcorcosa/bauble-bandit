import { Container, Graphics, Text } from 'pixi.js';
import type { PlayFrame } from '../application/PlaySession';
import { FROZEN_BUBBLE_MS } from '../application/BlockedLinePlayback';
import type { BoardProjection } from './BaubleBoardPerspective';
/** One reusable board-local speech bubble, anchored to the nearest lock and clamped inside the board. */
export class FrozenBubble {
  readonly root = new Container();
  private readonly tail = new Graphics().poly([-7, 15, 0, 24, 9, 15]).fill(0xfff8eb).stroke({color:0x68a9c7,width:1.5});
  constructor() {
    this.root.label = 'frozen-speech'; this.root.eventMode = 'none'; this.root.zIndex = 5; this.root.visible = false;
    const panel = new Graphics().roundRect(-59, -17, 118, 34, 14).fill(0xfff8eb).stroke({color:0x68a9c7,width:1.5});
    const text = new Text({text:'I’m frozen',style:{fontFamily:['Rowshift Fredoka','Arial','sans-serif'],fontWeight:'500',fontSize:18,fill:0x36566b,align:'center'}});
    text.label = 'frozen-speech-text'; text.anchor.set(.5);
    this.root.addChild(this.tail, panel, text);
  }
  update({board, blocked}:PlayFrame, projection?: BoardProjection, showSpeech = true):void {
    const cell = blocked ? board.cells.indexOf(blocked.nearestId) : -1;
    this.root.visible = showSpeech && cell >= 0 && !!blocked && blocked.elapsed < FROZEN_BUBBLE_MS;
    if (!this.root.visible || !blocked) return;
    const centerX = (cell % 6 + .5) * 60, centerY = (Math.floor(cell / 6) + .5) * 60;
    const anchor = projection?.project(centerX, centerY);
    const x = anchor?.x ?? centerX, y = anchor?.y ?? centerY;
    const below = y < 75;
    this.root.position.set(Math.max(61, Math.min(299, x)), Math.max(20, Math.min(340, y + (below ? 54 : -54))));
    this.tail.x = Math.max(-43, Math.min(43, x - this.root.x)); this.tail.scale.y = below ? -1 : 1;
    this.root.alpha = Math.min(1, (FROZEN_BUBBLE_MS - blocked.elapsed) / 180);
  }
}
