import { Container, Graphics, Rectangle, Text, type Sprite } from 'pixi.js';
import type { PlaySession } from '../application/PlaySession';
import { SCORE_PUNCH_MS } from '../application/ScorePlayback';
import { levelMultiplier } from '../domain';
import { PUBLIC_TITLE } from '../branding';
import type { BrandArt } from './BrandArt';
import { BANDIT_CREAM, BANDIT_INK, BANDIT_LAYOUT, BANDIT_TEAL } from './BaubleBanditLayout';
import type { LayoutRect } from './layout';
import type { PolarArt } from './PolarArt';

export const BANDIT_FONT = ['Rowshift Fredoka', 'Arial', 'sans-serif'];

export function banditVignette(art: PolarArt): { root: Container; cat: Sprite } {
  const root = new Container();
  root.label = 'bandit-vignette';
  root.eventMode = 'none';
  const tree = art.sprite('bandit_tree', 87, 123);
  tree.position.set(346, 74);
  tree.alpha = .84;
  const shadow = art.sprite('tile_shadow_soft', 235, 84);
  shadow.position.set(283, 179);
  shadow.alpha = .8;
  const cat = art.sprite('companion_bandit', 203, 165.4);
  cat.position.set(283, 132);
  root.addChild(tree, shadow, cat);
  return { root, cat };
}

function pill(bounds: LayoutRect): Graphics {
  const { x, y, width, height } = bounds;
  return new Graphics()
    .roundRect(x, y + 2, width, height, height / 2).fill({ color: 0x64473b, alpha: .14 })
    .roundRect(x, y, width, height, height / 2).fill(BANDIT_TEAL)
    .roundRect(x + 1, y + 1, width - 2, height - 2, height / 2).stroke({ color: BANDIT_INK, width: 1 });
}

function text(value: string, x: number, y: number, size: number, fill = BANDIT_INK): Text {
  const label = new Text({ text: value, style: { fontFamily: BANDIT_FONT, fontWeight: '600', fontSize: size, fill, align: 'center' } });
  label.anchor.set(.5);
  label.position.set(x, y);
  label.eventMode = 'none';
  return label;
}

export class BaubleBanditHud {
  readonly root = new Container();
  private readonly cat: Sprite;
  private readonly score: Text;
  private readonly level: Text;
  private readonly count: Text;
  private readonly fill: Graphics;
  private readonly hint = new Container();
  private readonly hintHalo: Graphics;
  private readonly hintAd: Text;
  private readonly feedback: Text;
  private readonly glints: Graphics;
  private readonly reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private scoreRevision = -1;
  private progressRevision = -1;

  constructor(private readonly session: PlaySession, art: PolarArt, brand?: BrandArt) {
    this.root.label = 'bauble-bandit-hud';
    const { root, cat } = banditVignette(art);
    this.cat = cat;
    this.root.addChild(root);
    const title = brand?.logo('horizontal', 98, 60, 164, 80) ?? text(PUBLIC_TITLE.replace(' ', '\n'), 97, 60, 34);
    this.root.addChild(title);

    const { score, level, progress } = BANDIT_LAYOUT;
    this.score = text('', score.x + score.width / 2, score.y + score.height / 2, 20, BANDIT_CREAM);
    this.score.label = 'primary-score';
    this.level = text('', level.x + level.width / 2, level.y + level.height / 2, 15, BANDIT_CREAM);
    this.level.label = 'level-number';
    this.count = text('', progress.x + progress.width / 2, progress.y - 7, 11);
    this.count.label = 'star-progress-count';
    const track = new Graphics().roundRect(0, 0, progress.width, progress.height, 3).fill(0xdfd5c6);
    track.label = 'star-progress';
    track.position.set(progress.x, progress.y);
    this.fill = new Graphics().roundRect(0, 0, progress.width, progress.height, 3).fill(0xbc802b);
    this.fill.position.copyFrom(track.position);
    this.fill.label = 'star-progress-fill';
    this.root.addChild(pill(score), this.score, pill(level), this.level, track, this.fill, this.count);

    const { x, y, width, height } = BANDIT_LAYOUT.controls.hint;
    const face = new Graphics()
      .roundRect(0, 2, width, height, 20).fill({ color: 0x76513a, alpha: .16 })
      .roundRect(0, 0, width, height, 20).fill(BANDIT_CREAM).stroke({ color: 0xd9c4a8, width: 1 });
    const bulb = new Graphics().circle(26, 19, 8).fill(0xffc763).stroke({ color: 0xb67124, width: 1 })
      .roundRect(23, 24, 6, 6, 2).fill(0xd38c37)
      .moveTo(13, 16).lineTo(16, 17).moveTo(19, 8).lineTo(21, 11)
      .moveTo(27, 6).lineTo(27, 9).moveTo(35, 9).lineTo(33, 12).moveTo(39, 16).lineTo(36, 17)
      .stroke({ color: 0xc68532, width: 1.6, cap: 'round' });
    this.hintHalo = new Graphics().roundRect(-1, -1, width + 2, height + 2, 21).stroke({ color: 0xb77527, width: 2 });
    this.hintAd = text('AD', 40, 29, 8, BANDIT_INK);
    this.hint.addChild(face, bulb, text('Hint', 26, 41, 15), this.hintAd, this.hintHalo);
    this.hint.position.set(x, y);
    this.hint.eventMode = 'static';
    this.hint.hitArea = new Rectangle(0, 0, width, height);
    this.hint.cursor = 'pointer';
    this.hint.on('pointertap', () => { void session.requestHint(); });
    this.hint.on('pointerover', () => { face.tint = 0xf1dfc4; });
    this.hint.on('pointerout', () => { face.tint = 0xffffff; });
    this.root.addChild(this.hint);

    this.feedback = text('', 183, 633, 13);
    this.feedback.style.wordWrap = true;
    this.feedback.style.wordWrapWidth = 162;
    this.feedback.label = 'companion-feedback';
    this.glints = new Graphics().star(186, 158, 4, 5, 1.4).star(196, 146, 4, 3, 1).fill(0xc98938);
    this.glints.eventMode = 'none';
    this.root.addChild(this.glints, this.feedback);
    this.update();
  }

  update(): void {
    const { session } = this;
    const score = session.scoreDisplay;
    if (this.scoreRevision !== score.revision) {
      this.scoreRevision = score.revision;
      this.score.text = 'Score ' + score.displayed.toLocaleString('en-US');
      this.score.style.fontSize = Math.min(20, 248 / this.score.text.length);
    }
    const p = session.progression;
    if (this.progressRevision !== p.revision) {
      this.progressRevision = p.revision;
      this.level.text = 'Level ' + p.level;
      this.level.style.fontSize = Math.min(15, 123 / this.level.text.length);
      this.count.text = `★ ${p.stars}/${p.required}   ×${levelMultiplier(p.level)}`;
    }
    this.fill.visible = p.fill > 0;
    this.fill.scale.x = p.fill;

    const hint = !!session.frame.hint;
    this.hintHalo.visible = hint || session.hintAttention;
    this.hintHalo.alpha = hint ? 1 : .22 + session.hintUrgency * .78;
    this.hintAd.visible = session.state.director.level >= 3 && session.reentryMovesRemaining === 0;
    this.hint.label = this.hintAd.visible ? 'control:Hint: Watch ad' : 'control:Hint';
    this.hint.alpha = session.hintPending ? .65 : 1;
    const reaction = session.feedback.find(message => message.kind !== 'score');
    this.feedback.text = session.fullscreenPending ? 'Ad in progress…'
      : session.hintMessage || (session.reentryMovesRemaining > 0 ? `${session.reentryMovesRemaining} moves: free Hint · no new ice`
        : reaction?.text ?? (hint ? 'Follow the arrow' : score.pulse > 0 ? 'Nice match!' : 'Slide a row or column'));
    const age = SCORE_PUNCH_MS - score.pulse;
    const bounce = score.pulse > 0 ? Math.sin(Math.PI * age / SCORE_PUNCH_MS) : 0;
    this.cat.y = 132 - (this.reduced ? 0 : 2.4 * bounce);
    this.glints.visible = score.pulse > 0 || p.celebration > 0;
    this.glints.alpha = this.reduced ? 1 : Math.max(bounce, p.celebration > 0 ? .8 : 0);
  }
}
