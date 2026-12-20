import { Assets, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { BAUBLE_ASSETS } from './BaubleBanditArt';
import { BOUGH_MOTION_ART } from './underBoughMotionArt';

type View = keyof typeof BOUGH_MOTION_ART;
type Take = keyof typeof BOUGH_MOTION_ART.portrait;
type Face = 'watch' | 'proud' | 'sorry' | 'blink' | 'innocent';
type Frames = Record<Take, Texture[]>;
const expressions = ['watch','proud','sorry','blink','innocent'] as const;
const takes = Object.keys(BOUGH_MOTION_ART.portrait) as Take[];
const cache: Partial<Record<View, Promise<Frames | undefined>>> = {};

function framesFor(view: View) {
  return cache[view] ??= Assets.load<Texture>(BAUBLE_ASSETS + 'under-bough/' + view + '-motion.webp').then(sheet => {
    const frames = {} as Frames;
    for (const take of takes) {
      const tile = BOUGH_MOTION_ART[view][take];
      frames[take] = tile.tiles.map(([x,y]) => new Texture({ source: sheet.source,
        frame: new Rectangle(x,y,tile.w,tile.h) }));
    }
    return frames;
  }).catch(() => undefined);
}

export class BoughPaint extends Container {
  private sprites = {} as Record<Take, Sprite>;
  private frames?: Frames;
  private started = false;

  constructor(private view: View) {
    super({eventMode: 'none'});
    for (const take of takes) {
      const tile = BOUGH_MOTION_ART[view][take];
      const sprite = this.sprites[take] = this.addChild(new Sprite({ label: 'bough-'+take, visible: false }));
      sprite.position.set(tile.x,tile.y);
    }
  }

  prepare() {
    if (this.started) return;
    this.started = true;
    void framesFor(this.view).then(frames => { if (!this.destroyed) this.frames = frames; });
  }

  draw(take: Take, fraction: number) {
    if (!this.frames) return;
    const sprite = this.sprites[take], frames = this.frames[take];
    const index = Math.round(Math.max(0, Math.min(1,fraction))*frames.length)-1;
    sprite.visible = index >= 0;
    if (index >= 0 && sprite.texture !== frames[index]) sprite.texture=frames[index];
  }
}

const ease = (t: number) => { const p=Math.max(0, Math.min(1,t)); return p*p*(3-2*p); };
const pulse = (age: number, attack: number, hold: number, release: number) =>
  ease(age/attack)*(1-ease((age-attack-hold)/release));

/** One clock for both crops. A reaction releases through its own painted keys
 * before the next expression enters, including when a clear triggers a win. */
export class BoughPerformance {
  private time = 0;
  private impactAge = Infinity;
  private force = 0;
  private face: Face = 'watch';
  private amount = 0;
  private outcomeAge = 0;
  private lastOutcome = 'playing';

  impact(strong: boolean) {
    this.impactAge = 0;
    this.force = strong ? 1 : .65;
  }

  update(paint: Pick<BoughPaint,'draw'>, dt: number, reduced: boolean, busy: boolean,
    outcome: 'playing'|'won'|'retry') {
    dt=Math.max(0,Math.min(64,dt));
    if (this.lastOutcome !== outcome) { this.outcomeAge=0; this.lastOutcome=outcome; }
    this.outcomeAge+=dt;
    this.time+=dt;
    this.impactAge+=dt;
    const reaction=this.force*pulse(this.impactAge,150,230,470);
    const cycle=this.time%6700;
    let face: Face='watch', target=0;
    if (outcome==='won') {
      // A pleased squint gives way to a quiet, innocent look into the board.
      face=this.outcomeAge<1040?'proud':'innocent';
      target=face==='proud'?1:.90;
    } else if (outcome==='retry') { face='sorry';target=.94; }
    else if (!reduced) {
      if (reaction>.005 || busy) target=Math.max(reaction,busy ? .35 : 0);
      else if (cycle>=2050 && cycle<2450) { face='blink';target=pulse(cycle-2050,116,54,220); }
      else target=.55*pulse(cycle-3650,350,380,550);
    }
    if (reduced) {
      this.face=outcome==='won'?'proud':face;
      this.amount=outcome==='playing'?0:.94;
    } else if (this.face!==face && this.amount>0) this.amount=Math.max(0,this.amount-dt/120);
    else {
      this.face=face;
      this.amount+=Math.sign(target-this.amount)*Math.min(Math.abs(target-this.amount),dt/100);
    }
    for (const expression of expressions)
      paint.draw(expression,expression===this.face?this.amount:0);
    const motion = reduced ? 0 : outcome === 'playing' ? 1 : 1 - ease(this.outcomeAge / 300);
    const breath = (1 - Math.cos(this.time * Math.PI * 2 / 2950)) * .5;
    const breeze = pulse(this.time % 5600 - 880, 980, 60, 1200);
    const light = outcome === 'won' ? pulse(this.outcomeAge, 380, 480, 1000) : motion * .45 * breeze;
    paint.draw('breath', motion * breath);
    paint.draw('ear', motion * Math.max(reaction, pulse(cycle - 4800, 120, 25, 240)));
    paint.draw('tail', motion * Math.max(reaction * .85, pulse(cycle - 3000, 480, 100, 620)));
    paint.draw('light', reduced ? 0 : light);
    paint.draw('pine', motion * .8 * breeze);
    paint.draw('bauble', motion * Math.max(reaction, .70 * pulse(this.time % 4400 - 460, 740, 45, 850)));
  }
}
