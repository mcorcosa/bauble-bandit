import { Container, Graphics, Text } from 'pixi.js';
import { LEVEL_UP_MS, type LevelUpFrame } from '../application/ProgressionPlayback';
import { effectiveGameplayLevel, levelMultiplier } from '../domain';
import { LEVEL_COLORS } from './ProgressionHud';
import { shade } from './softShading';

/** Preserve the badge hue while giving emitted light full brightness and richer chroma. */
function vividRayColor(color: number): number {
  const channels = [color >> 16 & 255, color >> 8 & 255, color & 255];
  const low = Math.min(...channels), span = Math.max(...channels) - low || 1;
  const [r, g, b] = channels.map(channel => Math.round(24 + (channel - low) / span * 231));
  return r << 16 | g << 8 | b;
}

/** Board-local, constructor-pooled celebration. Every pose reconstructs from the session clock. */
export class LevelUpCelebration {
  readonly root = new Container();
  private readonly hero = new Container();
  private readonly title: Text;
  private readonly factor: Text;
  private readonly rays = new Container();
  private readonly pulses: Graphics[] = [];
  private readonly rims: Text[] = [];
  private readonly particles: Graphics[] = [];
  private painted = '';
  constructor(private readonly reduced = false) {
    this.root.label = 'level-up-celebration'; this.root.eventMode = 'none'; this.root.zIndex = 5; this.root.visible = false;
    this.rays.label = 'level-up-light-rays';this.rays.position.set(180,180);this.root.addChild(this.rays);
    for(let i=0;i<12;i++){
      const ray=new Graphics().poly([22,-2,172,-15,172,15,22,2]).fill(0xffffff);
      ray.label='level-up-ray';
      ray.rotation=i*Math.PI/6;this.rays.addChild(ray);
    }
    for(let i=0;i<3;i++){
      const pulse=new Graphics().circle(0,0,40).stroke({color:i%2?0xffcf36:0xffffff,width:3.2});
      pulse.position.set(180,180);pulse.label='level-up-light-pulse';this.pulses.push(pulse);this.root.addChild(pulse);
    }
    for (let i = 0; i < 64; i++) {
      const star = new Graphics().star(0, 0, i % 3 ? 5 : 4, i % 4 ? 7 : 11, i % 4 ? 3 : 3.5)
        .fill(i % 3 ? 0xffbd16 : 0xffffff).stroke({ color: 0xffe17b, width: .8 });
      star.label = 'level-up-star'; this.particles.push(star); this.root.addChild(star);
    }
    this.hero.label='level-up-floating-text';this.hero.position.set(180, 170); this.root.addChild(this.hero);
    this.title = this.text('', -37, 64, 0xffd15c, 'level-up-title');
    this.factor = this.text('', 34, 40, 0xffe36b, 'level-up-factor');
  }
  private text(value: string, y: number, size: number, fill: number, label: string): Text {
    const style={fontFamily:['Rowshift Fredoka','Arial','sans-serif'],fontWeight:'600' as const,fontSize:size,fill,align:'center' as const};
    const text = new Text({ text: value, style: {...style,stroke: { color: shade(fill,-.55), width: size > 40 ? 3 : 2 } } });
    const rim=new Text({text:value,style:{...style,stroke:{color:0xfff5d6,width:size>40?7:4.8}}});
    rim.anchor.set(.5);rim.y=y;rim.label=label+'-rim';this.rims.push(rim);
    text.anchor.set(.5); text.y = y; text.label = label; this.hero.addChild(rim,text); return text;
  }
  update(frame: Readonly<LevelUpFrame> | undefined): void {
    this.root.visible = !!frame;
    if (!frame) return;
    const key = `${frame.fromLevel}:${frame.level}`;
    if (key !== this.painted) {
      this.painted = key;
      this.title.text = `Level ${frame.level}`;
      this.title.style.fill=LEVEL_COLORS[effectiveGameplayLevel(frame.level)-1];
      this.title.style.stroke={color:shade(LEVEL_COLORS[effectiveGameplayLevel(frame.level)-1],-.55),width:3};
      this.factor.text = `×${levelMultiplier(frame.level)} Score`;
      const light = vividRayColor(LEVEL_COLORS[effectiveGameplayLevel(frame.level)-1]);
      for(let i=0;i<this.rays.children.length;i++) this.rays.children[i].tint=i%3===0?shade(light,.2):light;
      // Fit exact factor/number strings only when their event changes; never retouch text per tick.
      for(let i=0;i<this.rims.length;i++){
        const text=this.hero.children[i*2+1] as Text,rim=this.rims[i];
        rim.text=text.text;rim.style.fill=text.style.fill;
        text.scale.set(Math.min(1,304/Math.max(1,text.width/text.scale.x)));rim.scale.copyFrom(text.scale);
      }
    }
    // Stretch the complete original choreography with the reading gate.
    const age = frame.elapsed * 1400 / LEVEL_UP_MS, exit = Math.max(0, Math.min(1, (1400 - age) / 180));
    this.root.alpha = this.reduced ? 1 : Math.min(1, age / 45) * exit;
    const entry = Math.min(1, age / 260), back = entry - 1;
    const punch = 1 + 3.4 * back ** 3 + 2.4 * back ** 2;
    this.hero.scale.set(this.reduced ? 1 : entry < 1 ? .45 + .55 * punch : 1 + .018 * Math.sin((age - 260) / 650 * Math.PI * 2));
    this.hero.rotation = this.reduced ? 0 : Math.sin(entry * Math.PI * 2) * -.085 * (1-entry);
    this.hero.y=170+(this.reduced?0:-12*Math.sin(entry*Math.PI)+Math.sin(age/220)*2);
    const impact = Math.exp(-Math.max(0,age-110)/190);
    this.rays.rotation=this.reduced?0:age/2200;
    this.rays.alpha=this.reduced?.14:(.3+.28*impact+.06*Math.sin(age/220)**2)*exit;
    this.rays.scale.set(this.reduced?1:.65+.35*Math.min(1,age/180)+.08*impact);
    for(let i=0;i<this.pulses.length;i++){
      const pulse=this.pulses[i],phase=Math.max(0,Math.min(1,(age-i*110)/650));
      pulse.visible=!this.reduced&&age>=i*110&&phase<1;
      pulse.scale.set(.3+(1-(1-phase)**2)*3.9);pulse.alpha=(1-phase)**2*.65*exit;
    }
    for (let i = 0; i < this.particles.length; i++) {
      const star = this.particles[i];
      const delay = i<16?0:(i % 7) * 28, t = Math.max(0, Math.min(1, (age - delay) / 1050));
      const angle = i * 2.3999632297, radius = this.reduced ? 130 + i % 4 * 10 : 25 + (1 - (1 - t) ** 3) * (125 + i % 4 * 8);
      star.visible = this.reduced || age >= delay;
      star.position.set(Math.max(12, Math.min(348, 180 + Math.cos(angle) * radius)), Math.max(12, Math.min(348, 180 + Math.sin(angle) * radius)));
      star.scale.set(this.reduced ? .8 : (.8 + .75 * Math.sin(t * Math.PI)) * exit);
      star.alpha = this.reduced ? .85 : (1 - t * .5) * exit; star.rotation = this.reduced ? 0 : angle + t * (i % 2 ? 2 : -2);
    }
  }
}
