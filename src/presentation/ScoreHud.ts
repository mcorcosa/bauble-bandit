import { CanvasTextMetrics, Container, DOMAdapter, Graphics, Text } from 'pixi.js';
import type { PlaybackObserver, PlaySession } from '../application/PlaySession';
import { SCORE_PUNCH_MS } from '../application/ScorePlayback';
import { WARM_LAYOUT } from './WarmLayout';
export const SCORE_TIERS = [0, 1000, 10000, 50000, 250000, 1000000] as const;
const COLORS = [0x685047, 0x258e98, 0xe36b52, 0x5577d1, 0x9455ba, 0xcf8b22] as const;
const FONT = ['Rowshift Fredoka', 'Arial', 'sans-serif'];
export function scoreTier(score: number): number {
  let tier = 0;
  while (tier < SCORE_TIERS.length - 1 && score >= SCORE_TIERS[tier + 1]) tier++;
  return tier;
}
const tone = (color: number) => ((Math.round((color >> 16 & 255) * .62) << 16)
  | (Math.round((color >> 8 & 255) * .62) << 8) | Math.round((color & 255) * .62));
/** Constant-size Pixi view; digits/style change on awards only, transforms animate between them. */
export class ScoreHud implements PlaybackObserver {
  readonly root = new Container();
  private readonly digits = new Container();
  private readonly number: Text;
  private readonly rim: Text;
  private readonly underline = new Graphics();
  private readonly ornaments: Graphics[] = [];
  private readonly unobserve: () => void;
  private readonly measure = !!DOMAdapter.get().createCanvas(1, 1).getContext('2d');
  private readonly reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private revision = -1;
  private tier = 0;
  private pulseLimit = 1.18;
  constructor(private readonly session: PlaySession, private readonly warm = false) {
    this.root.label = 'primary-score-hud'; this.root.eventMode = 'none';
    const x = warm ? WARM_LAYOUT.score.x : 195;
    const caption = new Text({text:'SCORE',style:{fontFamily:FONT,fontWeight:'500',fontSize:warm?12:10,fill:warm?0x685047:0xf3ebda,letterSpacing:1.5}});
    caption.anchor.set(.5,0);caption.position.set(x,warm?WARM_LAYOUT.score.captionY:51);this.root.addChild(caption);
    const style = {fontFamily:FONT,fontWeight:'600' as const,fontSize:44,fill:COLORS[0],align:'center' as const};
    this.rim = new Text({text:'',style:{...style,stroke:{color:tone(COLORS[0]),width:warm?2.8:2}}});
    this.number = new Text({text:'',style:{...style,stroke:{color:0xfff3d1,width:warm?.9:.7}}});
    this.number.label='primary-score';this.rim.label='primary-score-rim';
    this.rim.anchor.set(.5);this.number.anchor.set(.5);this.digits.label='primary-score-digits';
    this.digits.position.set(x,warm?WARM_LAYOUT.score.numberY+36:84);this.digits.addChild(this.rim,this.number);this.root.addChild(this.digits);
    this.underline.moveTo(-34,0).lineTo(34,0).stroke({color:0xffffff,width:1.2});
    this.underline.position.set(x,warm?198:109);this.root.addChild(this.underline);
    for(let i=0;i<6;i++) {
      const ornament=new Graphics().star(0,0,4,warm?3.5:2.5,warm?1.5:1.1).fill(0xffffff);
      ornament.label='score-milestone-ornament';this.ornaments.push(ornament);this.root.addChild(ornament);
    }
    this.unobserve=session.observePlayback(this);this.update();
  }
  clear():void {this.update();}
  advance():void {this.update();}
  update():void {
    const model=this.session.scoreDisplay;
    if(this.revision!==model.revision) {
      this.revision=model.revision;this.tier=scoreTier(model.displayed);
      const value=model.displayed.toLocaleString('en-US'),color=COLORS[this.tier];
      const nominal=(this.warm?[44,50,56,60,64,68]:[20,23,26,29,32,34])[this.tier];
      for(const text of [this.rim,this.number]) {text.text=value;text.style.fill=color;text.style.fontSize=nominal;}
      this.rim.style.stroke={color:tone(color),width:this.warm?2.8:2};
      const metrics=this.measure?CanvasTextMetrics.measureText(value,this.rim.style):{width:value.length*nominal*.63+4,height:nominal*1.25+4};
      const width=this.warm?WARM_LAYOUT.score.maxWidth:138,height=this.warm?70:34;
      const fit=Math.min(1,(width-4)/metrics.width,(height-4)/metrics.height);
      this.rim.style.fontSize=this.number.style.fontSize=nominal*fit;
      this.pulseLimit=Math.min(1.18,(this.warm?200:146)/(metrics.width*fit+4),(this.warm?74:38)/(metrics.height*fit+4));
      const count=this.tier===5?6:this.tier;
      this.ornaments.forEach((ornament,i)=>{ornament.visible=i<count;ornament.tint=color;ornament.position.set((this.warm?WARM_LAYOUT.score.x:195)+(i-(count-1)/2)*11,this.warm?198:109);});
      this.underline.visible=this.tier>=2;this.underline.tint=color;this.underline.alpha=.4;
    }
    const age=SCORE_PUNCH_MS-model.pulse;
    const wave=age<60?age/60:Math.max(0,1-(age-60)/160);
    const strength=.07+this.tier*.012+Math.min(.025,model.lastAward/3000*.025);
    this.digits.scale.set(this.reduced?1:Math.min(this.pulseLimit,1+strength*wave));
  }
  destroy():void {this.unobserve();this.root.destroy({children:true});}
}
