import { CanvasTextMetrics, Container, Graphics, Text } from 'pixi.js';
import { campaignLessonInstruction } from '../application/CampaignLessonProgress';
import type { CampaignAttempt, Shift } from '../domain';
import { CAMPAIGN_BOOSTERS, BOOSTER_KINDS } from '../domain/boosters';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK } from './BaubleBanditLayout';
import { campaignRailPanel } from './BaubleCampaignHud';
import type { LayoutRect } from './layout';

export function hasCampaignLesson(attempt: CampaignAttempt): boolean {
  return campaignLessonInstruction(attempt) !== undefined;
}

export function campaignLesson(attempt: CampaignAttempt, hint?: Shift): { title: string; detail: string } {
  const { level } = attempt;
  if (level <= 2) {
    const direction = hint?.axis === 'row' ? (hint.offset > 0 ? 'right' : 'left')
      : hint?.axis === 'column' ? (hint.offset > 0 ? 'down' : 'up') : undefined;
    const goal = attempt.goals[0];
    const objective = goal.color ? `Collect ${goal.target} ${goal.color} baubles.`
      : goal.kind === 'stars' ? `Collect ${goal.target} stars.` : `Score ${goal.target.toLocaleString('en')} points.`;
    return {
      title: hint ? `Drag a whole ${hint.axis} ${direction}` : 'Drag a whole row or column',
      detail: `Join 3+ of one color edge to edge.\n${objective}`,
    };
  }
  if (level === 9) return { title: 'Chain boosters', detail: 'Catch a booster in another blast\nto fire them both.' };
  const kind = BOOSTER_KINDS.find(kind => CAMPAIGN_BOOSTERS[kind].level === level)!;
  const { name } = CAMPAIGN_BOOSTERS[kind];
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
  private readonly diagram = this.root.addChild(new Graphics());
  private readonly title = this.text('campaign-lesson-title', 19, '700');
  private readonly detail = this.text('campaign-lesson-detail', 16, '600');
  private landscape = false;
  private textWidth = 0;

  constructor(private readonly showMatch: boolean) {
    if (!showMatch) return;
    // Three edge-connected pieces in a corner. The joins make the L readable at small sizes.
    this.diagram.moveTo(11, 0).lineTo(-11, 0).lineTo(-11, 22)
      .stroke({ width: 7, color: 0xc36669, cap: 'round', join: 'round' });
    for (const [x, y] of [[-11, 0], [11, 0], [-11, 22]]) {
      this.diagram.circle(x, y, 10).fill(0xa73548).stroke({ width: 1.25, color: 0x7d2637 })
        .circle(x - 2, y - 3, 3.2).fill({ color: 0xffd5bf, alpha: .8 });
    }
  }

  private text(label: string, fontSize: number, fontWeight: '600' | '700') {
    return this.root.addChild(new Text({ label, anchor: .5, style: {
      fontFamily: BANDIT_FONT, fontSize, fontWeight, fill: BANDIT_INK, align: 'center', lineHeight: fontSize + 2,
    } }));
  }

  layout({ x, y, width, height }: LayoutRect, landscape = false): void {
    this.landscape = landscape;
    this.textWidth = width - 16;
    this.root.position.set(x, y);
    this.plate.clear();
    this.diagram.visible = this.showMatch;
    if (landscape) {
      campaignRailPanel(this.plate, 0, 0, width, height, 16);
      this.title.position.set(width / 2, this.showMatch ? 18 : 30);
      this.detail.position.set(width / 2, this.showMatch ? 90 : 85);
      this.diagram.position.set(width / 2, 48);
      this.diagram.scale.set(.67);
      this.title.style.lineHeight = this.showMatch ? 17 : 23;
      this.detail.style.lineHeight = this.showMatch ? 17 : 22;
      this.fitText(this.title, this.showMatch ? 15 : 19);
      this.fitText(this.detail, this.showMatch ? 14 : 16);
      return;
    }
    this.plate.roundRect(0, 0, width, height, 16).fill(0xfff8eb).stroke({ color: 0xd4b489, width: 1 });
    this.diagram.scale.set(1);
    this.title.style.fontSize = 19;
    this.title.style.lineHeight = 21;
    this.detail.style.fontSize = 16;
    this.detail.style.lineHeight = 18;
    const center = this.showMatch ? (width + 51) / 2 : width / 2;
    this.title.position.set(center, height / 2 - 20);
    this.detail.position.set(center, height / 2 + 11);
    this.diagram.position.set(35, height / 2 - 10);
  }

  update(attempt: CampaignAttempt, hint?: Shift): void {
    const { title, detail } = campaignLesson(attempt, hint);
    const heading = this.landscape ? title.replace(' · ', ' ·\n') : title;
    const body = this.landscape && this.showMatch ? detail.replace(' color edge', ' color\nedge') : detail;
    if (this.title.text !== heading) {
      this.title.text = heading;
      if (this.landscape) this.fitText(this.title, this.showMatch ? 15 : 19);
    }
    if (this.detail.text !== body) {
      this.detail.text = body;
      if (this.landscape) this.fitText(this.detail, this.showMatch ? 14 : 16);
    }
  }

  private fitText(text: Text, fontSize: number): void {
    text.style.fontSize = fontSize;
    const { width } = CanvasTextMetrics.measureText(text.text, text.style);
    if (width > this.textWidth) text.style.fontSize = fontSize * this.textWidth / width;
  }
}
