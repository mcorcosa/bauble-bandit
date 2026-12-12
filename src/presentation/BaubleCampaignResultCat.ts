import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { createWardrobeAttachments, type WardrobeAttachments } from './BaubleWardrobeAccessories';

type ResultMood = 'win' | 'loss';
export const RESULT_CAT_DURATION = { win: 770, loss: 590 } as const;

export function loadCampaignResultPortraits(): Record<ResultMood, Promise<Texture | undefined>> {
  const load = (mood: ResultMood) => Assets.load<Texture>(BAUBLE_ASSETS + `caught-lights/results/${mood}.webp`)
    .catch(() => undefined);
  return { win: load('win'), loss: load('loss') };
}

/** A short, one-shot pose on the card. The portrait itself carries the expression. */
export class BaubleCampaignResultCat {
  readonly root = new Container({ label: 'campaign-result-cat', eventMode: 'none' });
  private readonly portrait = new Sprite({ anchor: .5, label: 'campaign-result-cat-portrait', eventMode: 'none', visible: false });
  private age = 0;
  private restingScale = 1;
  private entranceScale = 1;
  private readonly worn: WardrobeAttachments;

  constructor(private readonly mood: ResultMood, x: number, y: number, size: number, reduced: boolean,
    texture?: Promise<Texture | undefined>, equipped: WardrobeLoadout = {}) {
    this.root.position.set(x, y);
    this.worn = createWardrobeAttachments(mood, equipped);
    this.worn.root.visible = false;
    this.root.addChild(this.portrait, this.worn.root);
    const show = (art: Texture) => {
      this.portrait.texture = art;
      this.restingScale = size / Math.max(art.width, art.height);
      this.portrait.scale.set(this.restingScale * this.entranceScale);
      this.portrait.visible = true;
      this.worn.fitToSprite(this.portrait);
    };
    void texture?.then(art => { if (art && !this.root.destroyed) show(art); });
    this.update(0, reduced);
  }

  update(milliseconds: number, reduced: boolean): void {
    const duration = RESULT_CAT_DURATION[this.mood];
    if (this.age >= duration) return;
    this.age = reduced ? duration : Math.min(duration, this.age + milliseconds);
    if (this.age === duration) {
      this.portrait.x = 0;
      this.portrait.y = 0;
      this.portrait.rotation = 0;
      this.entranceScale = 1;
    } else {
      const t = this.age / duration;
      const lift = Math.sin(Math.PI * t);
      if (this.mood === 'win') {
        // Spring up into the ribbon, then land on the approved smiling portrait.
        const rise = Math.min(1, t/.34);
        const up = 1-(1-rise)**2;
        const fall = Math.max(0,(t-.34)/.66);
        const down = fall*fall*(3-2*fall);
        this.portrait.x = -9 + 12*up - 3*down;
        this.portrait.y = 14 - 20*up + 6*down;
        this.portrait.rotation = -.14 + .22*up - .08*down;
        this.entranceScale = .85 + .195*up - .045*down;
      } else {
        this.portrait.y = 5 * lift;
        this.portrait.rotation = .045 * lift;
      }
    }
    if (this.mood === 'win') this.portrait.scale.set(this.restingScale * this.entranceScale);
    this.worn.fitToSprite(this.portrait);
    this.worn.update(this.age, reduced, this.mood === 'win' ? 'win' : 'settle');
  }
}
