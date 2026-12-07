import { Container, Graphics, Text } from 'pixi.js';
import type { CampaignAttempt } from '../domain';
import { PUBLIC_TITLE } from '../branding';
import { BANDIT_FONT, banditVignette } from './BaubleBanditHud';
import { BANDIT_CREAM, BANDIT_INK, BANDIT_TEAL } from './BaubleBanditLayout';
import { CollectibleStarArt } from './CollectibleStarArt';
import type { BrandArt } from './BrandArt';
import { PENGUIN_TEXTURES, type PolarArt } from './PolarArt';

const pointsFormat = new Intl.NumberFormat('en');
const COMPLETE_GREEN = 0x286b38;
const CHECK_GAP = 5;

function caption(value: string, x: number, y: number, fontSize: number, fill = BANDIT_INK): Text {
  const text = new Text({ text: value, style: { fontFamily: BANDIT_FONT, fontWeight: '600', fontSize, fill } });
  text.anchor.set(.5);
  text.position.set(x, y);
  return text;
}

export class BaubleCampaignHud {
  readonly root = new Container();
  private readonly moves: Text;
  private readonly goalViews: { readonly count: Text; readonly check: Graphics; readonly countX: number }[];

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
    this.root.addChild(bar);
    if (!attempt.definitionRevision) this.root.addChild(caption('Collect', 52, 179, 15));
    const starArt = attempt.goals.some(goal => goal.kind === 'stars') ? new CollectibleStarArt() : undefined;
    if (starArt) this.root.once('destroyed', () => starArt.destroy());
    this.goalViews = attempt.goals.map(({ color, kind }, index) => {
      const center = 16 + (index + .5) * 358 / attempt.goals.length;
      const itemX = attempt.definitionRevision ? center - 33 : 100 + 95 * index;
      const count = kind === 'points' ? caption('', center, 185, 16) : caption('', itemX + 38, 179, 19);
      const key = color ?? kind;
      count.label = 'campaign-goal:' + key;
      const check = new Graphics().moveTo(0, 0).lineTo(3.2, 3.2).lineTo(9.6, -4)
        .stroke({ color: COMPLETE_GREEN, width: 2.2, cap: 'round', join: 'round' });
      check.label = 'campaign-complete:' + key;
      if (kind === 'points') {
        this.root.addChild(caption('Points', center, 169, 12));
      } else {
        const icon = color ? art.sprite(PENGUIN_TEXTURES[color], 33) : starArt!.create(13);
        icon.position.set(itemX, 178);
        this.root.addChild(icon);
      }
      this.root.addChild(count, check);
      return { count, check, countX: count.x };
    });
    this.update(attempt);
  }

  update(attempt: CampaignAttempt): void {
    this.moves.text = attempt.movesRemaining === 1 ? '1 move' : attempt.movesRemaining + ' moves';
    attempt.goals.forEach(({ collected, target, kind }, index) => {
      const { count, check, countX } = this.goalViews[index];
      const numerator = Math.min(collected, target);
      const complete = collected >= target;
      count.text = kind === 'points' ? pointsFormat.format(numerator) + '/' + pointsFormat.format(target) : numerator + '/' + target;
      count.style.fill = complete ? COMPLETE_GREEN : BANDIT_INK;
      check.visible = complete;
      count.x = complete && kind === 'points' ? countX - (CHECK_GAP + check.width) / 2 : countX;
      if (complete) check.position.set(count.x + count.width / 2 + CHECK_GAP, count.y);
    });
  }
}
