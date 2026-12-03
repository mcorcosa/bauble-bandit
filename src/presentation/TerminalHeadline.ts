import { Container, Text } from 'pixi.js';
import { terminalHeadline } from '../application/TerminalPlayback';
/** Two reusable score-style text layers; session clock reconstructs the complete pose after pause. */
export class TerminalHeadline {
  readonly root = new Container();
  constructor(private readonly reduced = false) {
    this.root.label = 'terminal-headline'; this.root.eventMode = 'none'; this.root.zIndex = 4; this.root.visible = false;
    const style = { fontFamily: ['Rowshift Fredoka', 'Arial', 'sans-serif'], fontWeight: '600' as const,
      fontSize: 44, fill: 0xffcb64, align: 'center' as const, wordWrap: true, wordWrapWidth: 290, lineHeight: 48 };
    const rim = new Text({ text: 'No moves left', style: { ...style, stroke: { color: 0xa9612e, width: 3.2 } } });
    const number = new Text({ text: 'No moves left', style: { ...style, stroke: { color: 0xfff3d1, width: 1.2 } } });
    rim.anchor.set(.5); number.anchor.set(.5); this.root.addChild(rim, number);
  }
  update(elapsed: number | undefined): void {
    const pose = terminalHeadline(elapsed, this.reduced);
    this.root.visible = pose.visible; this.root.alpha = pose.alpha;
    this.root.position.set(180, pose.y); this.root.scale.set(pose.scale);
  }
}
