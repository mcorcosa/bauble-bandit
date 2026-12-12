import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import type { WardrobeLoadout } from '../application/CampaignWardrobeCatalog';
import { createWardrobeAttachments, type WardrobeAttachments } from './BaubleWardrobeAccessories';

type ResultMood = 'win' | 'loss';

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
  private readonly worn: WardrobeAttachments;

  constructor(private readonly mood: ResultMood, x: number, y: number, size: number, reduced: boolean,
    texture?: Promise<Texture | undefined>, equipped: WardrobeLoadout = {}) {
    this.root.position.set(x, y);
    this.worn = createWardrobeAttachments(mood, equipped);
    this.worn.root.visible = false;
    this.root.addChild(this.portrait, this.worn.root);
    const show = (art: Texture) => {
      this.portrait.texture = art;
      this.portrait.scale.set(size / Math.max(art.width, art.height));
      this.portrait.visible = true;
      this.worn.fitToSprite(this.portrait);
    };
    void texture?.then(art => { if (art && !this.root.destroyed) show(art); });
    this.update(0, reduced);
  }

  update(milliseconds: number, reduced: boolean): void {
    const duration = this.mood === 'win' ? 770 : 590;
    if (this.age >= duration) return;
    this.age = reduced ? duration : Math.min(duration, this.age + milliseconds);
    if (this.age === duration) {
      this.portrait.y = 0;
      this.portrait.rotation = 0;
    } else {
      const t = this.age / duration;
      const lift = Math.sin(Math.PI * t);
      if (this.mood === 'win') {
        this.portrait.y = -7 * lift * (1 - .5 * t);
        this.portrait.rotation = -.088 * lift * Math.cos(Math.PI * t);
      } else {
        this.portrait.y = 5 * lift;
        this.portrait.rotation = .045 * lift;
      }
    }
    this.worn.fitToSprite(this.portrait);
    this.worn.update(this.age, reduced, this.mood === 'win' ? 'win' : 'settle');
  }
}
