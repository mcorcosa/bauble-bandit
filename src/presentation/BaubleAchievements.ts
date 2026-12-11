import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import type { CampaignAchievementView } from '../application/CampaignBoot';
import type { CampaignAchievementEntry } from '../application/CampaignAchievements';
import { BANDIT_FONT } from './BaubleBanditHud';
import { BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import { LOGICAL_SCREEN } from './layout';

const PAPER = 0xfff8e9, EDGE = 0xd8bc90, GOLD = 0x86551b;
const number = new Intl.NumberFormat('en');

function medal(x: number, y: number, size: number): Graphics {
  const art = new Graphics({ eventMode: 'none' })
    .poly([-11,4, -14,20, -7,17, -3,22, 0,7]).fill(0x26796e)
    .poly([1,7, 5,22, 9,17, 15,19, 11,3]).fill(0x195d54)
    .circle(0,0,14).fill(0xffda73).stroke({ width: 1.5, color: 0xb77b2d })
    .circle(0,0,10.5).stroke({ width: 1.2, color: 0xc89239 })
    .poly([0,-7, 2.4,-2, 7,0, 2.4,2, 0,7, -2.4,2, -7,0, -2.4,-2]).fill(0xb88123);
  art.position.set(x, y);
  art.scale.set(size);
  return art;
}

/** A sibling of the current route, so the board and any shop or Wardrobe preview remain mounted. */
export class BaubleAchievements {
  readonly root = new Container({ label: 'campaign-achievements' });

  constructor(view: CampaignAchievementView, private readonly resolution: () => number, menuActionY?: number) {
    if (view.kind === 'button') {
      if (menuActionY === undefined) {
        const button = this.button('Achievements', 53, 3, 140, 28, view.open, false, 17);
        button.hitArea = new Rectangle(0, -3, 140, 54);
      } else this.button('Achievements', 35, menuActionY, 320, 54, view.open);
    } else {
      this.root.eventMode = 'static';
      this.root.hitArea = new Rectangle(0, 0, LOGICAL_SCREEN.width, LOGICAL_SCREEN.height);
      if (view.kind === 'book') this.catalog(view);
      else this.reward(view);
    }
  }

  private text(value: string, x: number, y: number, size: number, color = BANDIT_INK,
    width = 324, centered = false, bold = false): Text {
    const text = new Text({ text: value, resolution: this.resolution(), eventMode: 'none',
      style: { fontFamily: BANDIT_FONT, fontSize: size, lineHeight: size * 1.13, fill: color,
        fontWeight: bold ? '700' : '500', wordWrap: true, wordWrapWidth: width, align: centered ? 'center' : 'left' } });
    text.anchor.set(centered ? .5 : 0, 0);
    text.position.set(x, y);
    return this.root.addChild(text);
  }

  private button(title: string, x: number, y: number, width: number, height: number, act?: () => void,
    primary = false, size = 18): Container {
    const button = this.root.addChild(new Container({ label: 'control:' + title, eventMode: act ? 'static' : 'none' }));
    button.position.set(x, y);
    button.hitArea = new Rectangle(0, 0, width, height);
    button.addChild(new Graphics().roundRect(0, 2, width, height, 14).fill({ color: 0x614936, alpha: .15 })
      .roundRect(0, 0, width, height, 14).fill(primary ? BANDIT_TEAL : PAPER)
      .stroke({ color: primary ? BANDIT_TEAL : EDGE, width: 1.3 }));
    const label = new Text({ text: title, resolution: this.resolution(), eventMode: 'none',
      style: { fontFamily: BANDIT_FONT, fontSize: size, fontWeight: '600', fill: primary ? 0xfff9ec : BANDIT_INK } });
    label.anchor.set(.5);
    label.position.set(width / 2, height / 2);
    button.addChild(label);
    if (act) {
      button.accessible = true;
      button.accessibleTitle = title;
      button.cursor = 'pointer';
      button.on('pointertap', act);
    } else button.alpha = .55;
    return button;
  }

  private panel(y: number, height: number): void {
    this.root.addChild(new Graphics().rect(0, 0, 390, 680).fill({ color: 0x113c36, alpha: .78 })
      .roundRect(10, y + 4, 370, height, 24).fill({ color: 0x133c33, alpha: .32 })
      .roundRect(10, y, 370, height, 24).fill(0xffefd7).stroke({ color: EDGE, width: 1.5 })
      .roundRect(14, y + 4, 362, height - 8, 21).stroke({ color: 0xfffaeb, width: 2 }));
  }

  private catalog(view: Extract<CampaignAchievementView, { kind: 'book' }>): void {
    const groups = new Map<string, CampaignAchievementEntry[]>();
    for (const entry of view.entries) {
      const group = groups.get(entry.category);
      if (group) group.push(entry);
      else groups.set(entry.category, [entry]);
    }
    const categories = [...groups.keys()];
    const earned = view.entries.filter(entry => entry.earned).length;
    let category: string | undefined, indexPage = 0, entryPage = 0;
    const draw = () => {
      for (const child of this.root.removeChildren()) child.destroy({ children: true });
      this.panel(10, 660);
      this.text('Achievements', 28, 29, 29, BANDIT_INK, 225, false, true);
      this.text(`${earned} of ${view.entries.length} earned`, 30, 66, 18);
      this.button('Close', 281, 28, 80, 54, view.close);
      const entries = category === undefined ? undefined : groups.get(category);
      const page = entries ? entryPage : indexPage;
      const perPage = entries ? 3 : 6;
      const pages = Math.ceil((entries?.length ?? categories.length) / perPage);
      if (entries) {
        this.button('Categories', 28, 99, 122, 54, () => { category = undefined; draw(); });
        this.text(category!, 162, 108, 18, BANDIT_INK, 202, false, true);
        entries.slice(page * perPage, (page + 1) * perPage).forEach((entry, i) => this.card(entry, 165 + i * 143));
      } else {
        this.text('Categories', 30, 112, 22, BANDIT_INK, 210, false, true);
        categories.slice(page * perPage, (page + 1) * perPage).forEach((name, i) => {
          const members = groups.get(name)!;
          const count = members.filter(item => item.earned).length;
          const y = 157 + i * 72;
          const row = this.button(name, 26, y, 338, 61, () => { category = name; entryPage = 0; draw(); });
          const label = row.children[1] as Text;
          label.anchor.x = 0;
          label.x = 14;
          label.style.wordWrap = true;
          label.style.wordWrapWidth = 224;
          row.accessibleTitle = `${name}, ${count} of ${members.length} earned`;
          this.text(`${count} / ${members.length}  ›`, 313, y + 20, 17, GOLD, 85, true, true);
        });
      }
      if (pages <= 1) return;
      const turn = (step: number) => { if (entries) entryPage += step; else indexPage += step; draw(); };
      this.button('Previous', 26, 601, 110, 54, page > 0 ? () => turn(-1) : undefined);
      this.text(`${page + 1} / ${pages}`, 195, 617, 18, BANDIT_INK, 95, true, true);
      this.button('Next', 254, 601, 110, 54, page + 1 < pages ? () => turn(1) : undefined);
    };
    draw();
  }

  private card(entry: CampaignAchievementEntry, y: number): void {
    this.root.addChild(new Graphics().roundRect(26, y, 338, 135, 14)
      .fill(PAPER).stroke({ color: EDGE, width: 1 }));
    const title = this.text(entry.title, 38, y + 8, 19, BANDIT_INK, 314, false, true);
    const description = this.text(entry.description, 38, title.y + title.height + 2, 16, BANDIT_INK, 314);
    // Reserve the bottom line for status and coins when translated numbers or goals wrap.
    while (description.y + description.height > y + 83 && description.style.fontSize > 14) description.style.fontSize--;
    const progress = Math.min(entry.progress, entry.target);
    const ratio = entry.target ? progress / entry.target : 0;
    const meter = new Graphics().roundRect(38, y + 91, 314, 5, 2.5).fill(0xe4d8c6);
    if (ratio > 0) meter.roundRect(38, y + 91, Math.max(5, 314 * ratio), 5, 2.5).fill(BANDIT_TEAL);
    this.root.addChild(meter);
    const state = entry.earned ? 'Earned' : progress ? 'In progress' : 'Locked';
    this.text(`${state} · ${number.format(progress)}/${number.format(entry.target)}`, 38, y + 104, 15, BANDIT_INK, 224);
    const coins = this.text(`${number.format(entry.coins)} coins`, 351, y + 103, 16, GOLD, 108, false, true);
    coins.anchor.x = 1;
  }

  private reward(view: Extract<CampaignAchievementView, { kind: 'reward' }>): void {
    this.panel(106, 468);
    this.text('Achievement earned', 195, 132, 25, BANDIT_INK, 320, true, true);
    this.root.addChild(medal(195, 208, 2.05));
    const title = this.text(view.entry.title, 195, 265, 26, BANDIT_INK, 322, true, true);
    this.text(view.entry.description, 195, title.y + title.height + 10, 18, BANDIT_INK, 316, true);
    this.text(`+${number.format(view.entry.coins)} coins added`, 195, 378, 23, GOLD, 325, true, true);
    this.text(`${view.remaining} ${view.remaining === 1 ? 'notice' : 'notices'} remaining`, 195, 416, 16, BANDIT_INK, 325, true);
    if (view.error) this.text('Dismissal could not be saved. Try again.', 195, 461, 16, GOLD, 320, true);
    this.button(view.saving ? 'Saving…' : view.error ? 'Retry save' : 'OK', 45, 500, 300, 54,
      view.saving ? undefined : view.ok, true);
  }
}
