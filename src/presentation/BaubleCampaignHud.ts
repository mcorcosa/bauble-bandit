import { Container, Graphics, Text } from 'pixi.js';
import type { CampaignAttempt } from '../domain';
import { PUBLIC_TITLE } from '../branding';
import { BANDIT_FONT, banditVignette } from './BaubleBanditHud';
import { BANDIT_CREAM, BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import type { BrandArt } from './BrandArt';
import type { PolarArt } from './PolarArt';

function caption(value: string, x: number, y: number, fontSize: number, fill = BANDIT_INK): Text {
  const text = new Text({ text: value, style: { fontFamily: BANDIT_FONT, fontWeight: '600', fontSize, fill } });
  text.anchor.set(.5);
  text.position.set(x, y);
  return text;
}

export class BaubleCampaignHud {
  readonly root = new Container();
  private readonly moves: Text;
  private readonly counts: Text[];

  constructor(attempt: CampaignAttempt, art: PolarArt, brand?: BrandArt) {
    this.root.label = 'campaign-hud';
    this.root.eventMode = 'none';
    const cat = banditVignette(art).root;
    cat.scale.set(.74);
    cat.position.set(79, 3);
    const title = brand?.logo('stacked', 101, 57, 159, 78) ?? caption(PUBLIC_TITLE.replace(' ', '\n'), 101, 57, 28);
    this.root.addChild(cat, title);

    const meters = new Graphics()
      .roundRect(16, 110, 82, 35, 17.5).fill(BANDIT_TEAL)
      .roundRect(106, 110, 87, 35, 17.5).fill(0xfff9ef).stroke({ color: 0xe2d1bd, width: 1.2 });
    const level = caption('Level ' + attempt.level, 57, 127.5, 17, BANDIT_CREAM);
    level.label = 'campaign-level';
    this.moves = caption('', 149.5, 127.5, 16);
    this.moves.label = 'campaign-moves';
    this.root.addChild(meters, level, this.moves);

    const bar = new Graphics().roundRect(16, 157, 358, 43, 16).fill(0xfff9ef)
      .stroke({ color: 0xe2d1bd, width: 1.2 });
    this.root.addChild(bar, caption('Collect', 52, 179, 15));
    this.counts = attempt.goals.map(({ color, target }, index) => {
      const itemX = 84 + 95 * index;
      const icon = art.sprite('piece_' + color, 33);
      icon.position.set(itemX + 16, 178);
      const count = caption('0/' + target, itemX + 54, 179, 19);
      count.label = 'campaign-goal:' + color;
      this.root.addChild(icon, count);
      return count;
    });
    this.update(attempt);
  }

  update(attempt: CampaignAttempt): void {
    this.moves.text = attempt.movesRemaining === 1 ? '1 move' : attempt.movesRemaining + ' moves';
    attempt.goals.forEach(({ collected, target }, index) => {
      this.counts[index].text = collected + '/' + target;
    });
  }
}
