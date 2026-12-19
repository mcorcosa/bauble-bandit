import { CanvasTextMetrics, Container, Graphics, Sprite, Text } from 'pixi.js';
import { campaignLessonInstruction } from '../application/CampaignLessonProgress';
import type { CampaignAttempt, Shift } from '../domain';
import { CAMPAIGN_BOOSTERS, BOOSTER_KINDS } from '../domain/boosters';
import { BOUGH_FONT, BOUGH_INK } from './BaubleBanditLayout';
import { campaignRailPanel } from './BaubleCampaignHud';
import type { LayoutRect } from './layout';
import type { PolarArt } from './PolarArt';
import { baubleGoalTexture } from './BaubleBanditArt';

export function hasCampaignLesson(attempt: CampaignAttempt): boolean {
  return campaignLessonInstruction(attempt) !== undefined;
}

export function campaignLesson(attempt: CampaignAttempt, hint?: Shift): { title: string; detail: string } {
  const { level } = attempt;
  if (level <= 2) {
    const direction = hint?.axis === 'row' ? (hint.offset > 0 ? 'right' : 'left')
      : hint?.axis === 'column' ? (hint.offset > 0 ? 'down' : 'up') : undefined;
    return {
      title: 'Slide to match 3+',
      detail: hint ? `${hint.axis === 'row' ? 'Row' : 'Column'} ${direction} · ${Math.abs(hint.offset)} ${Math.abs(hint.offset) === 1 ? 'space' : 'spaces'}`
        : 'Same color, touching sides.',
    };
  }
  if (level === 9) return { title: 'Chain boosters', detail: 'Catch a booster in another blast\nto fire them both.' };
  const kind = BOOSTER_KINDS.find(kind => CAMPAIGN_BOOSTERS[kind].level === level)!;
  const name = kind === 'crossburst' ? 'Cross' : CAMPAIGN_BOOSTERS[kind].name;
  const effect = kind === 'bomb' ? 'blast nearby baubles'
    : kind === 'crossburst' ? 'clear its row and column' : 'clear all baubles of its color';
  return {
    title: `${name} · Match ${5 + BOOSTER_KINDS.indexOf(kind)} to craft`,
    detail: `Match the ${name} to\n${effect}.`,
  };
}

export class CampaignLesson {
  readonly root = new Container({ label: 'campaign-lesson', eventMode: 'none' });
  private readonly plate = this.root.addChild(new Graphics());
  private readonly diagram = this.root.addChild(new Graphics({ label: 'campaign-match-diagram' }));
  private readonly title = this.text('campaign-lesson-title', 19, '700');
  private readonly detail = this.text('campaign-lesson-detail', 16, '600');
  private landscape = false;
  private textWidth = 0;

  constructor(private readonly showMatch: boolean, art?: PolarArt) {
    if (!showMatch) return;
    // A real 2x2 corner: three same-color baubles meet along two shared sides.
    for (const [x, y] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
      const matched = x !== 12 || y !== 12;
      this.diagram.roundRect(x - 11.5, y - 11.5, 23, 23, 4)
        .fill(matched ? 0x254735 : 0x15382c)
        .stroke({ color: matched ? 0xb77b4b : 0x50725d, width: 1 });
    }
    this.diagram.moveTo(12, -12).lineTo(-12, -12).lineTo(-12, 12)
      .stroke({ width: 7, color: 0xc58b54, cap: 'round', join: 'round' });
    const red = art && baubleGoalTexture(art, 'red');
    const gray = art && baubleGoalTexture(art, 'gray');
    if (red) this.root.once('destroyed', () => red.destroy());
    if (gray) this.root.once('destroyed', () => gray.destroy());
    for (const [x, y] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
      const matched = x !== 12 || y !== 12;
      const texture = matched ? red : gray;
      if (texture) {
        const ornament = this.diagram.addChild(new Sprite({ texture, anchor: .5, label: 'campaign-match-ornament', eventMode: 'none' }));
        ornament.position.set(x, y);
        ornament.scale.set(21 / Math.max(texture.width, texture.height));
        if (!matched) ornament.alpha = .55;
        continue;
      }
      this.diagram.roundRect(x - 3, y - 10, 6, 4, 1.5).fill(matched ? 0xdbac8f : 0xb6b8ad)
        .circle(x, y + 1, 8.5).fill(matched ? 0xa73548 : 0x9aaca1)
        .stroke({ width: 1.2, color: matched ? 0x7d2637 : 0x788b82 })
        .circle(x - 2, y - 2, 2.4).fill({ color: 0xfff0dc, alpha: .85 });
    }
  }

  private text(label: string, fontSize: number, fontWeight: '600' | '700') {
    return this.root.addChild(new Text({ label, anchor: .5, style: {
      fontFamily: BOUGH_FONT, fontSize, fontWeight, fill: BOUGH_INK, align: 'center', lineHeight: fontSize + 2,
    } }));
  }

  layout({ x, y, width, height }: LayoutRect, landscape = false): void {
    this.landscape = landscape;
    this.textWidth = width - (this.showMatch ? 83 : 22);
    this.root.position.set(x, y);
    this.plate.clear();
    this.diagram.visible = this.showMatch;
    campaignRailPanel(this.plate, 0, 0, width, height, 8);
    this.diagram.scale.set(1);
    this.title.style.lineHeight = landscape ? 25 : 21;
    this.detail.style.lineHeight = landscape ? 22 : 18;
    const center = this.showMatch ? (width + 62) / 2 : width / 2;
    this.title.position.set(center, height / 2 - 13);
    this.detail.position.set(center, height / 2 + 12);
    this.diagram.position.set(35, height / 2);
    this.fitText(this.title, landscape ? 23 : 19);
    this.fitText(this.detail, landscape ? 19 : 16);
  }

  update(attempt: CampaignAttempt, hint?: Shift): void {
    const { title, detail } = campaignLesson(attempt, hint);
    const heading = title;
    const body = detail.replace('\n', ' ');
    if (this.title.text !== heading) {
      this.title.text = heading;
      this.fitText(this.title, this.landscape ? 23 : 19);
    }
    if (this.detail.text !== body) {
      this.detail.text = body;
      this.fitText(this.detail, this.landscape ? 19 : 16);
    }
  }

  private fitText(text: Text, fontSize: number): void {
    text.style.fontSize = fontSize;
    const { width } = CanvasTextMetrics.measureText(text.text, text.style);
    if (width > this.textWidth) text.style.fontSize = fontSize * this.textWidth / width;
  }
}
