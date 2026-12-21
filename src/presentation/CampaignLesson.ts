import { CanvasTextMetrics, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { campaignLessonInstruction } from '../application/CampaignLessonProgress';
import { SIZE, type CampaignAttempt, type Shift } from '../domain';
import { campaignOpeningCue } from '../domain/campaignDifficulty';
import { gameLocale } from '../localization/GameLocale';
import { CAMPAIGN_BOOSTERS, BOOSTER_KINDS, type BoosterKind } from '../domain/boosters';
import { BANDIT_INK } from './BaubleBanditLayout';
import { campaignRailPanel } from './BaubleCampaignHud';
import type { LayoutRect } from './layout';
import type { PolarArt } from './PolarArt';
import { baubleGoalTexture } from './BaubleBanditArt';
import { CampaignLessonDemo } from './CampaignLessonDemo';

const seenLessons = new WeakMap<PolarArt, Set<BoosterKind>>();
type LessonFrame = { deltaMS: number; reduced: boolean; active: boolean; fresh?: boolean;
  boosterArt?: Readonly<Record<BoosterKind, Texture>> };

export function hasCampaignLesson(attempt: CampaignAttempt): boolean {
  return campaignLessonInstruction(attempt) !== undefined;
}

export function campaignLesson(attempt: CampaignAttempt, hint?: Shift): { title: string; detail: string } {
  const { level } = attempt;
  if (level <= 2) {
    const direction = hint?.axis === 'row' ? (hint.offset > 0 ? 'right' : 'left')
      : hint?.axis === 'column' ? (hint.offset > 0 ? 'down' : 'up') : undefined;
    const minimum = gameLocale.digits(3) + '+';
    return {
      title: gameLocale.text('Slide to match {count}', { count: gameLocale.rtl ? '\u2066' + minimum + '\u2069' : minimum }),
      detail: hint ? gameLocale.text(`${hint.axis === 'row' ? 'Row' : 'Column'} ${direction} · {count} ${Math.abs(hint.offset) === 1 ? 'space' : 'spaces'}`, { count: gameLocale.digits(Math.abs(hint.offset)) })
        : gameLocale.text('Same color, touching sides.'),
    };
  }
  if (level === 9) return { title: gameLocale.text('Chain boosters'), detail: gameLocale.text('Blast one booster with another.') };
  const kind = BOOSTER_KINDS.find(kind => CAMPAIGN_BOOSTERS[kind].level === level)!;
  const name = kind === 'crossburst' ? 'Cross' : CAMPAIGN_BOOSTERS[kind].name;
  const effect = kind === 'bomb' ? 'Match it to blast nearby.'
    : kind === 'crossburst' ? 'Match it to clear row + column.' : 'Match it to clear its color.';
  return {
    title: gameLocale.text('{name} · Match {count} to craft', { name: gameLocale.text(name), count: gameLocale.digits(5 + BOOSTER_KINDS.indexOf(kind)) }),
    detail: gameLocale.text(effect),
  };
}

export class CampaignLesson {
  readonly root = new Container({ label: 'campaign-lesson', eventMode: 'none' });
  private readonly plate = this.root.addChild(new Graphics());
  private readonly diagram = this.root.addChild(new Graphics({ label: 'campaign-match-diagram' }));
  private readonly title = this.text('campaign-lesson-title', 22, '700');
  private readonly detail = this.text('campaign-lesson-detail', 20, '600');
  private landscape = false;
  private textWidth = 0;
  private readonly textures = new Map<string, Texture | undefined>();
  private diagramKey = '';
  private diagramBoard?: CampaignAttempt['board'];
  private diagramHint?: Shift;
  private demo?: CampaignLessonDemo;
  private introduced?: BoosterKind;
  private bounds?: LayoutRect;

  constructor(private readonly showMatch: boolean, private readonly art?: PolarArt) {
    this.root.once('destroyed', () => this.textures.forEach(texture => texture?.destroy()));
  }

  private renderDiagram(attempt: CampaignAttempt, hint: Shift): void {
    const row = hint.axis === 'row';
    const lane = Array.from({ length: SIZE }, (_, index) => {
      const cell = row ? hint.index * SIZE + index : index * SIZE + hint.index;
      return attempt.board.pieces[attempt.board.cells[cell]!]?.color ?? 'gray';
    });
    const goal = attempt.goals.find(entry => entry.color)?.color;
    const key = [hint.axis, hint.index, hint.offset, goal, ...lane].join('/');
    if (key === this.diagramKey) return;
    this.diagramKey = key;
    const g = this.diagram;
    g.clear();
    for (const child of g.removeChildren()) child.destroy();

    const pitch = row ? 12 : 8;
    const token = row ? 11 : 7.5;
    const extent = pitch * SIZE / 2;
    const separation = 25;
    const palette: Record<string, number> = {
      red: 0xb52b43, blue: 0x256eaa, yellow: 0xe6b330, orange: 0xe57d28, green: 0x59853c,
      purple: 0x8150a0, cyan: 0x319fa5, pink: 0xd96d9c, gray: 0x8e969c,
    };
    const position = (along: number, across: number) => row ? [along, across] : [across, along];
    for (const [state, across] of [[0, -separation / 2], [1, separation / 2]] as const) {
      const [x, y] = position(0, across);
      const w = row ? extent * 2 + 3 : token + 4;
      const h = row ? token + 4 : extent * 2 + 3;
      g.roundRect(x - w / 2, y - h / 2, w, h, 3).fill(state ? 0xfff4db : 0xf3e7d2)
        .stroke({ color: state ? 0xbb9257 : 0xd7b88c, width: .75 });
      for (let index = 0; index < SIZE; index++) {
        const source = state ? (index - hint.offset + SIZE) % SIZE : index;
        const color = lane[source];
        const [cx, cy] = position((index + .5 - SIZE / 2) * pitch, across);
        if (!this.textures.has(color)) this.textures.set(color, this.art && baubleGoalTexture(this.art, color));
        const texture = this.textures.get(color);
        const opacity = color === goal ? 1 : state ? .58 : .38;
        if (texture) {
          const sprite = g.addChild(new Sprite({ texture, anchor: .5, label: `campaign-match-ornament:${color}`, eventMode: 'none' }));
          sprite.position.set(cx, cy);
          sprite.scale.set(token / Math.max(texture.width, texture.height));
          sprite.alpha = opacity;
        } else {
          g.circle(cx, cy, token / 2).fill({ color: palette[color] ?? palette.gray, alpha: opacity });
        }
      }
    }
    // One full-lane arrow, with the offset evidenced by the two wrapped orders.
    const sign = Math.sign(hint.offset);
    const start = position(-sign * (extent - 4), 0);
    const end = position(sign * (extent - 4), 0);
    const wing = (side: number) => position(sign * (extent - 11), side * 4);
    const a = wing(-1), b = wing(1);
    g.moveTo(start[0], start[1]).lineTo(end[0], end[1])
      .moveTo(a[0], a[1]).lineTo(end[0], end[1]).lineTo(b[0], b[1])
      .stroke({ color: BANDIT_INK, width: 2.5, cap: 'round', join: 'round' });
  }

  private text(label: string, fontSize: number, fontWeight: '600' | '700') {
    return this.root.addChild(new Text({ label, anchor: .5, style: {
      fontFamily: gameLocale.fonts(), fontSize, fontWeight, fill: BANDIT_INK, align: 'center', lineHeight: fontSize + 2,
    } }));
  }

  layout({ x, y, width, height }: LayoutRect, landscape = false): void {
    this.bounds = { x, y, width, height };
    this.landscape = landscape;
    this.textWidth = width - (this.showMatch ? 108 : this.demo ? 122 : 22);
    this.root.position.set(x, y);
    this.plate.clear();
    this.diagram.visible = this.showMatch;
    campaignRailPanel(this.plate, 0, 0, width, height, 8);
    this.diagram.scale.set(1);
    this.title.style.lineHeight = 25;
    this.detail.style.lineHeight = 22;
    const center = this.showMatch ? (width + 92) / 2 : this.demo ? (width + 110) / 2 : width / 2;
    this.title.position.set(center, height / 2 - 13);
    this.detail.position.set(center, height / 2 + 12);
    this.diagram.position.set(48, height / 2);
    this.demo?.root.position.set(57, height / 2);
    this.fitText(this.title, landscape ? 23 : 22);
    this.fitText(this.detail, 20);
  }

  update(attempt: CampaignAttempt, hint?: Shift, frame?: LessonFrame): void {
    const instruction = campaignLessonInstruction(attempt);
    if (instruction && instruction !== 'match' && instruction !== 'chain' && this.introduced !== instruction) {
      this.introduced = instruction;
      let seen = this.art && seenLessons.get(this.art);
      if (this.art && !seen) seenLessons.set(this.art, seen = new Set());
      const fresh = !!frame?.fresh && !seen?.has(instruction) && this.root.visible;
      seen?.add(instruction);
      this.demo = new CampaignLessonDemo(instruction, fresh, this.art, frame?.boosterArt);
      this.root.addChildAt(this.demo.root, 2);
      if (this.bounds) this.layout(this.bounds, this.landscape);
    }
    if (!this.root.visible) return;
    this.demo?.advance(frame?.deltaMS ?? 0, !!frame?.reduced, !!frame?.active);
    if (this.showMatch) {
      if (this.diagramBoard !== attempt.board) {
        this.diagramBoard = attempt.board;
        this.diagramHint = campaignOpeningCue(attempt)?.shift;
      }
      this.diagramHint = hint ?? this.diagramHint;
      if (this.diagramHint) this.renderDiagram(attempt, this.diagramHint);
      this.diagram.visible = !!this.diagramHint;
    }
    const { title, detail } = campaignLesson(attempt, hint ?? this.diagramHint);
    const heading = this.demo?.showUnlock && this.introduced
      ? gameLocale.text('{name} unlocked!', { name: gameLocale.text(this.introduced === 'crossburst' ? 'Cross' : CAMPAIGN_BOOSTERS[this.introduced].name) }) : title;
    const body = detail.replace('\n', ' ');
    if (this.title.text !== heading) {
      this.title.text = heading;
      this.fitText(this.title, this.landscape ? 23 : 22);
    }
    if (this.detail.text !== body) {
      this.detail.text = body;
      this.fitText(this.detail, 20);
    }
  }

  private fitText(text: Text, fontSize: number): void {
    text.style.fontSize = fontSize;
    const { width, height } = CanvasTextMetrics.measureText(text.text, text.style);
    const fit = Math.min(1, this.textWidth / Math.max(1, width), gameLocale.language !== 'en' ? 25 / Math.max(1, height) : 1);
    if (fit < 1) text.style.fontSize = fontSize * fit;
  }
}
