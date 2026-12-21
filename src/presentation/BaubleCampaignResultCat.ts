import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { CAT_WARDROBE_ENABLED } from '../application/campaignFeatures';
import { createWardrobeAttachments, type WardrobeAttachments } from './BaubleWardrobeAccessories';
import { expressionFrames } from './CatPortrait';
import type { CampaignAttempt } from '../domain';
import { gameLocale } from '../localization/GameLocale';

export const RESULT_CAT_DURATION = { win: 770, loss: 590, 'tee-hee-nod': 1050, 'tee-hee-tilt': 1180 } as const;
export type ResultCatTake = keyof typeof RESULT_CAT_DURATION;

export function resultCatTake({ level, outcome }: Pick<CampaignAttempt, 'level' | 'outcome'>): ResultCatTake {
  const wins = ['win', 'tee-hee-nod', 'tee-hee-tilt'] as const;
  return outcome.status === 'retry' ? 'loss' : wins[(level - 1) % wins.length];
}

export function loadCampaignResultPortraits(): Record<ResultCatTake, Promise<Texture | undefined>> {
  const load = (take: ResultCatTake) => Assets.load<Texture>(BAUBLE_ASSETS + `caught-lights/results/${take}.webp`)
    .catch(() => undefined);
  return { win: load('win'), loss: load('loss'), 'tee-hee-nod': load('tee-hee-nod'), 'tee-hee-tilt': load('tee-hee-tilt') };
}

// Each accent is timed to the cheek opening on the same exposure. Position is a
// fraction of portrait size, and rotation is about the base of the painted jaw.
type Beat = readonly [age: number, x: number, y: number, degrees: number, expression: number];
const CHUCKLES: Record<'tee-hee-nod' | 'tee-hee-tilt', readonly Beat[]> = {
  'tee-hee-nod': [
    [0,0,0,0,0], [125,0,-.021,-2,.28], [275,.007,.043,2.4,1], [423,0,-.012,-1.3,.44],
    [566,.004,.031,1.9,.94], [722,0,-.008,-.8,.57], [850,0,.010,.5,.80], [1050,0,0,0,.72],
  ],
  'tee-hee-tilt': [
    [0,0,0,0,0], [155,.008,-.010,1.8,.20], [355,-.031,-.018,-8.2,.96], [500,-.020,-.010,-5.3,.59],
    [655,-.033,.004,-7.3,1], [802,-.018,-.003,-4.2,.63], [963,-.021,.001,-5.7,.89], [1180,0,0,0,.80],
  ],
};

function chucklePose(beats: readonly Beat[], age: number) {
  const next = beats.findIndex(beat => beat[0] >= age);
  const end = beats[next < 0 ? beats.length - 1 : next];
  const start = beats[Math.max(0, next - 1)];
  const t = start === end ? 1 : Math.min(1, (age - start[0]) / (end[0] - start[0]));
  const eased = t*t*(3-2*t);
  const value = (channel: 1 | 2 | 3 | 4) => start[channel] + (end[channel]-start[channel])*eased;
  return { x: value(1), y: value(2), rotation: value(3)*Math.PI/180, amount: value(4) };
}

export class BaubleCampaignResultCat {
  readonly root = new Container({ label: 'campaign-result-cat', eventMode: 'none' });
  private readonly head = this.root.addChild(new Container({ label: 'campaign-result-cat-head' }));
  private readonly restingHead = new Sprite({ anchor: .5, visible: false, eventMode: 'none' });
  private readonly portrait = new Sprite({ anchor: .5, label: 'campaign-result-cat-portrait', eventMode: 'none', visible: false });
  private age = 0;
  private frames?: Texture[];
  private readonly worn?: WardrobeAttachments;

  constructor(private readonly take: ResultCatTake, x: number, y: number, private readonly size: number, reduced: boolean,
    texture?: Promise<Texture | undefined>, equipped: WardrobeLoadout = {}) {
    this.root.position.set(x, y);
    this.root.accessible = true;
    this.root.accessibleType = 'section';
    this.root.accessiblePointerEvents = 'none';
    this.root.accessibleHint = gameLocale.text(take === 'loss' ? 'Disappointed Bandit' : 'Victorious Bandit');
    this.head.pivot.y = size*.30;
    this.head.position.y = this.head.pivot.y;
    this.head.addChild(this.restingHead, this.portrait);
    if (CAT_WARDROBE_ENABLED) {
      this.worn = createWardrobeAttachments(take === 'loss' ? 'loss' : 'win', equipped);
      this.worn.root.visible = false;
      this.head.addChild(this.worn.root);
    }
    void texture?.then(sheet => {
      if (!sheet || this.root.destroyed) return;
      this.frames = expressionFrames(sheet);
      this.portrait.scale.set(size / this.frames[0].width);
      this.restingHead.texture = this.frames[0];
      this.restingHead.scale.copyFrom(this.portrait.scale);
      this.restingHead.visible = this.portrait.visible = true;
      this.present();
    });
    this.root.once('destroyed', () => this.frames?.forEach(frame => frame.destroy()));
    this.update(0, reduced);
  }

  update(milliseconds: number, reduced: boolean): void {
    const duration = RESULT_CAT_DURATION[this.take];
    this.age = reduced ? duration : Math.min(duration, this.age + milliseconds);
    this.present();
    this.worn?.update(this.age, reduced, this.take === 'loss' ? 'settle' : 'win');
  }

  private present() {
    if (!this.frames) return;
    const t = Math.min(1, this.age / (RESULT_CAT_DURATION[this.take] * .76));
    let amount = t*t*(3-2*t);
    if (this.take === 'win') {
      const beat = this.age / RESULT_CAT_DURATION.win;
      const motion = Math.sin(Math.PI * beat) * (1 - beat);
      this.head.position.y = this.head.pivot.y - this.size * .065 * motion;
      this.head.rotation = Math.sin(2 * Math.PI * beat) * (1 - beat) * .10;
    }
    if (this.take === 'tee-hee-nod' || this.take === 'tee-hee-tilt') {
      const pose = chucklePose(CHUCKLES[this.take], this.age);
      this.head.position.set(this.size*pose.x, this.head.pivot.y + this.size*pose.y);
      this.head.rotation = pose.rotation;
      amount = pose.amount;
    }
    const index = Math.round(amount*(this.frames.length-1));
    this.portrait.texture = this.frames[index];
    this.portrait.renderable = index > 0;
    this.worn?.fitToSprite(this.portrait);
  }
}
