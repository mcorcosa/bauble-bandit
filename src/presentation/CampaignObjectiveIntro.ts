import { Container, Graphics, Text } from 'pixi.js';
import { gameLocale } from '../localization/GameLocale';
import { fitText } from './LocaleText';
import { BANDIT_CREAM, BANDIT_TEAL } from './BaubleBanditLayout';
import type { BaubleCampaignHud } from './BaubleCampaignHud';
import { LOGICAL_SCREEN } from './layout';

const HOLD = 800, FLIGHT = 520, STAGGER = 70;
const centerX = LOGICAL_SCREEN.width / 2, centerY = LOGICAL_SCREEN.height / 2;
const unit = (value: number) => Math.max(0, Math.min(1, value));
const mix = (from: number, to: number, t: number) => from + (to - from) * t;

interface FlyingItem {
  holder: Container; fromX: number; fromY: number; zoom: number;
}
interface FlyingGoal {
  chip: Graphics; items: FlyingItem[]; fromY: number; toX: number; toY: number;
}

/** Present the actual goal art above the board, then return it to its original HUD layer. */
export class CampaignObjectiveIntro {
  readonly root = new Container({ label: 'campaign-objective-intro', eventMode: 'none' });
  private readonly plate = this.root.addChild(new Container());
  private readonly goals: FlyingGoal[];
  private readonly borrowed: { node: Container; index: number }[] = [];
  private age = 0;
  private resolution = 1;

  constructor(private readonly hud: BaubleCampaignHud, level: number) {
    const slots = hud.checklistSlots;
    const height = 50 + 59 * slots.length, top = centerY - height / 2;
    this.plate.addChild(new Graphics()
      .roundRect(centerX - 100, top + 4, 200, height, 19).fill({ color: 0x775029, alpha: .18 })
      .roundRect(centerX - 100, top, 200, height, 19).fill(0xfff6e5).stroke({ color: 0xd9ab61, width: 2 })
      .roundRect(centerX - 96, top + 4, 192, height - 8, 15).stroke({ color: 0xddc69f, width: 1, alpha: .7 })
      .roundRect(centerX - 77, top + 11, 154, 28, 14).fill(BANDIT_TEAL));
    const heading = this.plate.addChild(new Text({ text: gameLocale.text(slots.length === 1 ? 'Level {level} goal' : 'Level {level} goals', { level: gameLocale.digits(level) }), anchor: .5,
      x: centerX, y: top + 25, style: { fontFamily: gameLocale.fonts(), fontSize: 18, fontWeight: '600', fill: BANDIT_CREAM } }));
    if (gameLocale.language !== 'en') fitText(heading, 146, 25);

    for (const { count, icon } of slots) {
      for (const node of [count, icon]) {
        this.borrowed.push({ node, index: hud.root.getChildIndex(node) });
      }
    }
    this.borrowed.sort((a, b) => a.index - b.index);
    this.goals = slots.map(({ count, icon }, i) => {
      const row = this.root.addChild(new Container({ label: 'campaign-intro-goal' }));
      const chip = row.addChild(new Graphics());
      const fromY = top + 45 + 59 * (i + .5);
      const items: FlyingItem[] = [];
      const fly = (node: Container, fromX: number, y: number, zoom: number) => {
        const holder = row.addChild(new Container());
        holder.addChild(node);
        const b = holder.getLocalBounds();
        holder.pivot.set(b.x + b.width / 2, b.y + b.height / 2);
        items.push({ holder, fromX, fromY: y, zoom });
      };
      const zoom = Math.min(33 / Number(count.style.fontSize), 112 / count.width);
      const numberWidth = count.width * zoom;
      const width = 45 + 8 + numberWidth;
      fly(icon, centerX - width / 2 + 22.5, fromY, 45 / icon.width);
      fly(count, centerX + 26.5, fromY, zoom);
      chip.roundRect(-width / 2 - 7, -25, width + 14, 50, 13).fill(0xfff6e5).stroke({color: 0xd9ab61, width: 1});
      const toX = items.reduce((x, item) => x + item.holder.pivot.x, 0) / items.length;
      const toY = items.reduce((y, item) => y + item.holder.pivot.y, 0) / items.length;
      return { chip, items, fromY, toX, toY };
    });
    this.advance(0);
  }

  advance(deltaMS: number, resolution = this.resolution): void {
    if (this.root.destroyed) return;
    this.resolution = resolution;
    this.age += Math.max(0, deltaMS);
    this.plate.alpha = 1 - unit((this.age - HOLD) / 210);
    for (const { node } of this.borrowed) {
      const sharp = Math.min(4, resolution * 2);
      if (node instanceof Text && node.resolution !== sharp) node.resolution = sharp;
    }
    this.goals.forEach(({ chip, items, fromY, toX, toY }, i) => {
      const t = unit((this.age - HOLD - i * STAGGER) / FLIGHT);
      const p = t * t * (3 - 2 * t), lift = 12 * Math.sin(Math.PI * p);
      chip.position.set(mix(centerX, toX, p), mix(fromY, toY, p) - lift);
      chip.scale.set(mix(1, .6, p));
      chip.alpha = (1 - this.plate.alpha) * (1 - unit((p - .55) / .4));
      for (const { holder, fromX, fromY: itemY, zoom } of items) {
        holder.position.set(mix(fromX, holder.pivot.x, p), mix(itemY, holder.pivot.y, p) - lift);
        holder.scale.set(mix(zoom, 1, p));
      }
    });
    if (this.age >= HOLD + FLIGHT + (this.goals.length - 1) * STAGGER) this.finish();
  }

  finish(): void {
    if (this.root.destroyed) return;
    for (const { node, index } of this.borrowed) {
      if (node instanceof Text) node.resolution = this.resolution;
      this.hud.root.addChildAt(node, index);
    }
    this.root.destroy({ children: true });
  }
}
