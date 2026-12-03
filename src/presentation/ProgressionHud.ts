import { Container, Graphics, Text } from 'pixi.js';
import { CollectibleStarArt } from './CollectibleStarArt';
import { WARM_LAYOUT } from './WarmLayout';
import { GAME_LAYOUT } from './layout';
import { BANDIT_LAYOUT } from './BaubleBanditLayout';
import { gradientBands, shade } from './softShading';
import type { PlaybackObserver, PlaySession } from '../application/PlaySession';
import { effectiveGameplayLevel, levelMultiplier } from '../domain';
export const LEVEL_COLORS = [0x328f91,0x2d92eb,0x5f73cf,0x9865c9,0xf35349,0xd77d34,0xa77318,0x669d49,0x249e9a,0x7b45ba] as const;
const FONT=['Rowshift Fredoka','Arial','sans-serif'];
/** Shared badge/bar and unmasked star-flight overlay; session owns all clocks/progress. */
export class ProgressionHud implements PlaybackObserver {
  readonly root=new Container();
  readonly effects=new Container();
  private readonly starArt=new CollectibleStarArt();
  private readonly badge=new Container();
  private readonly face=new Graphics();
  private readonly medallion=new Graphics();
  private readonly bloom=new Graphics().circle(0,0,24).stroke({color:0xffd77b,width:3});
  private readonly number:Text;
  private readonly numberShade:Text;
  private readonly multiplier:Text;
  private readonly count:Text;
  private readonly track=new Graphics();
  private readonly countPlate=new Graphics();
  private readonly fill=new Graphics().roundRect(0,0,220,20,10).fill(0xffffff);
  private readonly fillMask=new Graphics();
  private readonly barEdge=new Graphics();
  private readonly countStar=this.starArt.create(9);
  private paintedFill=-1;
  private readonly sparkles:Graphics[]=[];
  private readonly stars:Graphics[]=[];
  private readonly trails:Graphics[][]=[];
  private readonly landingRing=new Graphics().circle(0,0,12).stroke({color:0xffe58a,width:3});
  private readonly barGlow=new Graphics();
  private readonly ambientGlow=new Graphics();
  private readonly sheen=new Graphics();
  private readonly ambientStars:Graphics[]=[];
  private readonly barPaint:Graphics[]=[];
  private readonly unobserve:()=>void;
  private revision=-1;
  private paintedLevel=0;
  private readonly reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  private readonly barX:number;
  private readonly barY:number;
  constructor(private readonly session:PlaySession,private readonly warm=false,private readonly bandit=false) {
    this.root.label='level-star-hud';this.root.eventMode='none';
    this.root.visible=!bandit; // The Bandit header supplies its own compact readout.
    this.effects.label='star-flight-overlay';this.effects.eventMode='none';
    this.barX=warm?WARM_LAYOUT.bar.x:135;this.barY=warm?WARM_LAYOUT.bar.y:130;
    this.badge.position.set(warm?WARM_LAYOUT.level.x:78,warm?WARM_LAYOUT.level.baseline:125);this.badge.label='level-badge';
    // Move the number, its ground/depth and factor together; leave LEVEL fixed.
    const contentOffset=warm?WARM_LAYOUT.level.contentOffsetY/WARM_LAYOUT.level.scale:0;
    if(warm){this.bloom.y=0;this.face.y=contentOffset;}
    this.face.label='level-number-ground';
    this.badge.addChild(this.bloom,this.face);this.root.addChild(this.badge);
    if(warm){
      this.medallion.label='level-medallion';this.medallion.eventMode='none';
      this.medallion.scale.set(WARM_LAYOUT.level.cubeSize/54);
      this.badge.addChild(this.medallion);
    }
    const caption=this.text('LEVEL',0,warm?WARM_LAYOUT.level.captionY-WARM_LAYOUT.level.baseline:-17,warm?13:10);caption.label='level-caption';caption.anchor.set(.5,1);caption.style.fill=warm?0x604e47:0xe2eef5;this.badge.addChild(caption);
    this.numberShade=this.text('',1.1,warm?-1.3:5.7,40);this.numberShade.anchor.set(.5);this.numberShade.alpha=.32;
    this.numberShade.label='level-number-depth';this.badge.addChild(this.numberShade);
    this.number=this.text('',0,warm?-3:4,40);this.number.anchor.set(.5);this.number.label='level-number';this.badge.addChild(this.number);
    if(warm)for(const text of [this.number,this.numberShade]){text.anchor.set(.5);text.style.trim=true;text.y=(text===this.number?-1:1)+contentOffset;}
    this.multiplier=this.text('',warm?WARM_LAYOUT.level.x:78,warm?WARM_LAYOUT.level.factorY+WARM_LAYOUT.level.contentOffsetY:151,warm?13:10);this.multiplier.label='level-score-multiplier';this.multiplier.style.fill=warm?0x604e47:0xe2eef5;this.root.addChild(this.multiplier);
    this.count=this.text('',245,this.barY+(warm?WARM_LAYOUT.bar.height/2:2),warm?26:14);this.count.label='star-progress-count';this.count.style.fill=0x604e47;
    this.countStar.label='star-progress-icon';
    if(warm){this.count.anchor.set(.5);this.count.style.trim=true;}
    this.track.label='star-progress';this.root.addChild(this.track);
    this.fill.position.set(this.barX,this.barY);this.fill.label='star-progress-fill';this.root.addChild(this.fill);
    this.countPlate.roundRect(198,this.barY+1,94,18,9).fill({color:0xfff3db,alpha:.95});this.root.addChild(this.countPlate,this.count);
    if(warm){
      this.root.addChild(this.fillMask,this.barEdge,this.countStar);this.fill.mask=this.fillMask;
    }else{
      const target=this.starArt.create(8);target.position.set(this.barX+208,this.barY+10);target.label='star-progress-target';
      this.count.x=237;this.countStar.position.set(264,this.barY+10);this.countStar.scale.set(.7);
      this.root.addChild(this.countStar,target);
    }
    const barWidth=warm?WARM_LAYOUT.bar.width:220,barHeight=warm?WARM_LAYOUT.bar.height:20;
    this.barGlow.roundRect(this.barX-3,this.barY-3,barWidth+6,barHeight+6,barHeight/2+3).stroke({color:0xffdb61,width:5,alpha:.65});
    this.barGlow.label='star-progress-glow';this.root.addChild(this.barGlow);
    this.ambientGlow.roundRect(this.barX-4,this.barY-4,barWidth+8,barHeight+8,barHeight/2+4)
      .stroke({color:0xffd257,width:13,alpha:.12}).stroke({color:0xffdb70,width:7,alpha:.25}).stroke({color:0xffe6a2,width:2.5,alpha:.65});
    this.ambientGlow.label='star-progress-ambient-glow';this.root.addChildAt(this.ambientGlow,this.root.children.indexOf(this.track));
    this.sheen.poly([-10,-barHeight/2,0,-barHeight/2,10,barHeight/2,0,barHeight/2]).fill({color:0xffffff,alpha:.48});
    this.sheen.label='star-progress-sheen';this.root.addChildAt(this.sheen,this.root.children.indexOf(this.countPlate));
    if(warm)this.sheen.mask=this.fillMask;
    for(let i=0;i<4;i++){
      const star=new Graphics().star(0,0,4,i%2?3:4.5,1.3).fill(i%2?0xfff4be:0xffce48);
      star.label='star-progress-ambient-star';this.ambientStars.push(star);this.root.addChild(star);
    }
    this.barPaint.push(this.track,this.fillMask,this.barEdge,this.barGlow,this.ambientGlow);
    this.fill.pivot.y=barHeight/2;this.fill.y=this.barY+barHeight/2;
    this.landingRing.label='star-landing-ring';this.effects.addChild(this.landingRing);
    for(let i=0;i<8;i++) {
      const sparkle=new Graphics().star(0,0,4,i%2?7:9,2.3).fill(i%2?0xfff6d3:0xffca35);sparkle.visible=false;this.sparkles.push(sparkle);this.effects.addChild(sparkle);
    }
    for(let i=0;i<session.progression.flights.length;i++) {
      const trail:Graphics[]=[];
      for(let j=0;j<4;j++){
        const mote=new Graphics().star(0,0,4,7-j,2).fill(j%2?0xfff4b2:0xffcd43);
        mote.label='collected-star-trail';mote.visible=false;trail.push(mote);this.effects.addChild(mote);
      }
      this.trails.push(trail);
      const star=this.starArt.create(15);
      star.label='collected-star-flight';star.visible=false;this.stars.push(star);this.effects.addChild(star);
    }
    this.unobserve=session.observePlayback(this);this.update();
  }
  private text(value:string,x:number,y:number,size:number):Text {
    const text=new Text({text:value,style:{fontFamily:FONT,fontWeight:'600',fontSize:size,fill:0xfff9e9,align:'center'}});
    text.anchor.set(.5,0);text.position.set(x,y);return text;
  }
  private paintNumber(numericLevel:number):void {
    const level=effectiveGameplayLevel(numericLevel);
    const color=LEVEL_COLORS[level-1];
    this.face.clear().ellipse(0,this.warm?30:16,this.warm?23:27+level*1.5,this.warm?3.5:6+level*.2).fill({color,alpha:.1});
    if(level===10&&!this.warm) this.face.moveTo(-42,38).lineTo(42,38).stroke({color:0xf1bf49,width:1});
    const size=this.warm?(level===10?34:42+(level-1)*.2):36+(level-1)*.65;
    for(const text of [this.number,this.numberShade]) {
      text.text=String(numericLevel);text.style.fontSize=size;text.scale.set(1);
      // One em per digit is a conservative bound for the bundled Fredoka numerals.
      text.scale.set(numericLevel<100?1:Math.min(1,48/(size*text.text.length+4)));
    }
    if(this.warm){
      // Paint only when the replayed level changes. The circle stays identical;
      // its soft color field rises by one tenth for each earned level.
      this.medallion.clear().circle(0,0,27).fill(0xfff6e7);
      const boundary=27-54*level/10,softEdge=4;
      for(let row=0;row<54;row++) {
        const y=row-27,halfWidth=Math.sqrt(Math.max(0,27*27-(y+.5)*(y+.5)));
        const strength=level===10?1:Math.max(0,Math.min(1,(y-boundary+softEdge/2)/softEdge));
        if(strength>0)this.medallion.rect(-halfWidth,y,halfWidth*2,1).fill({color:shade(color,.48),alpha:strength});
      }
      this.medallion.circle(0,0,27).stroke({color,width:1.4});
      this.number.style.fill=shade(color,-.18);this.numberShade.visible=false;
    }else this.number.style.fill=color;
    this.numberShade.style.fill=((Math.round((color>>16&255)*.65)<<16)|(Math.round((color>>8&255)*.65)<<8)|Math.round((color&255)*.65));
    if(this.warm){
      const {width,height}=WARM_LAYOUT.bar;
      this.track.clear().roundRect(this.barX,this.barY,width,height,height/2).fill(0xfff1d9).stroke({color:0xdcbf9d,width:1.1});
      this.fill.clear();gradientBands(this.fill,0,0,width,height,[shade(color,.12),shade(color,.06),color],true);
      this.fill.tint=0xffffff;this.countPlate.visible=false;this.paintedFill=-1;
      return;
    }
    this.track.clear().roundRect(this.barX,this.barY,220,20,10).fill(0x365164)
      .stroke({color:level===10?0xf0bc49:this.warm?0xc79f80:0x91aebb,width:level===10?1.5:1});
    this.fill.tint=this.warm?color:0xf3ba4f;
    this.countPlate.visible=!(this.warm&&level===10);this.count.style.fill=this.warm&&level===10?0xfffcf4:0x604e47;
  }
  clear():void {this.update();}
  advance():void {this.update();}
  update():void {
    const p=this.session.progression;
    const clock=this.session.activeMilliseconds;
    const barWidth=this.warm?WARM_LAYOUT.bar.width:220,barHeight=this.warm?WARM_LAYOUT.bar.height:20;
    const glowPhase=(1-Math.cos(clock/3100*Math.PI*2))/2;
    this.ambientGlow.alpha=this.reduced?.55:p.celebration>0?.95:.48+glowPhase*.3;
    const sweep=(clock%4300)/4300;
    this.sheen.visible=!this.reduced&&p.fill>.08&&sweep>.08&&sweep<.92;
    this.sheen.position.set(this.barX+p.fill*barWidth*sweep,this.barY+barHeight/2);
    this.sheen.alpha=Math.sin(sweep*Math.PI)*.5;
    for(let i=0;i<this.ambientStars.length;i++){
      const star=this.ambientStars[i],phase=(clock+i*750)%3900/3900;
      const sparkle=this.reduced?.35:phase<.48?Math.sin(phase/.48*Math.PI)**2:0;
      star.position.set(this.barX+barWidth*(.12+i*.25),this.barY+(i%2?barHeight+3:-3));
      star.visible=this.reduced?i%2===0:sparkle>.02;
      star.alpha=sparkle*.8;star.scale.set(this.reduced?.6:.4+sparkle*.65);star.rotation=this.reduced?0:Math.sin(clock/1200+i)*.18;
    }
    if(this.revision!==p.revision) {
      this.revision=p.revision;
      if(this.paintedLevel!==p.level) {
        this.paintedLevel=p.level;this.paintNumber(p.level);
      }
      this.multiplier.text='Score: '+Number(levelMultiplier(p.level))+'x';
      this.count.text=p.stars+'/'+p.required;
      if(!this.warm){this.count.x=237;this.countStar.x=264;}
    }
    this.fill.visible=p.fill>0;
    if(this.warm){
      if(this.paintedFill!==p.fill){
        const {height,width:barWidth}=WARM_LAYOUT.bar;
        this.paintedFill=p.fill;const width=Math.max(1,barWidth*p.fill),radius=Math.min(height/2,width/2);
        this.fillMask.clear().roundRect(this.barX,this.barY,width,height,radius).fill(0xffffff);
        this.barEdge.clear();if(width>20)this.barEdge.roundRect(this.barX+1,this.barY+1,width-2,height-2,Math.max(1,radius-1)).stroke({color:shade(LEVEL_COLORS[effectiveGameplayLevel(p.level)-1],.2),width:1});
        const center=this.barX+barWidth/2;
        this.count.style.fill=0x513a30;
        // Center count and shared icon together, including larger thresholds.
        const countWidth=this.count.text.length*14,gap=5,starWidth=18;
        this.count.x=center-(gap+starWidth)/2;
        const starX=center+countWidth/2+gap/2;
        this.countStar.position.set(starX,this.barY+height/2);
      }
    }else this.fill.scale.x=p.fill;
    const celebrationAge=2000-p.celebration;
    const bloom=p.celebration>0&&celebrationAge<450;
    this.bloom.visible=bloom;this.bloom.alpha=this.reduced?.55:Math.max(0,1-celebrationAge/450);
    this.bloom.scale.set(this.reduced?1:1+celebrationAge/450*.25);
    this.badge.scale.set((this.warm?WARM_LAYOUT.level.scale:1)*(!this.reduced&&bloom?1+.12*Math.sin(celebrationAge/450*Math.PI):1));
    for(let i=0;i<this.stars.length;i++) {
      const flight=p.flights[i],star=this.stars[i];star.visible=flight.active&&!this.reduced;
      for(const mote of this.trails[i])mote.visible=star.visible;
      if(!star.visible)continue;
      const t=Math.min(1,flight.age/flight.duration),ease=t*t*(3-2*t);
      const targetX=this.bandit?BANDIT_LAYOUT.progress.targetX:this.warm?WARM_LAYOUT.bar.targetX:this.barX+208;
      const targetY=this.bandit?BANDIT_LAYOUT.progress.targetY:this.warm?WARM_LAYOUT.bar.targetY:this.barY+10;
      const boardY=this.bandit?BANDIT_LAYOUT.board.y:this.warm?WARM_LAYOUT.board.y:GAME_LAYOUT.board.y;
      const originY=flight.y+boardY-GAME_LAYOUT.board.y;
      star.position.set(flight.x+(targetX-flight.x)*ease,originY+(targetY-originY)*ease-Math.sin(Math.PI*t)*55);
      star.scale.set(1.5*(1.12-.18*t+.15*Math.sin(Math.PI*t)));star.rotation=Math.sin(Math.PI*t)*.4;
      for(let j=0;j<this.trails[i].length;j++){
        const mote=this.trails[i][j],delay=(j+1)*.055,u=Math.max(0,t-delay),e=u*u*(3-2*u);
        mote.visible=t>delay;
        mote.position.set(flight.x+(targetX-flight.x)*e,originY+(targetY-originY)*e-Math.sin(Math.PI*u)*55);
        mote.alpha=(.65-j*.12)*Math.min(1,(1-t)*8);mote.scale.set(1-j*.12);mote.rotation=t*2+j;
      }
    }
    const landingAge=350-p.landing;
    const phase=Math.max(0,Math.min(1,landingAge/350)),landing=p.landing>0;
    const punch=!this.reduced&&landing?Math.sin(Math.PI*phase)*(1-phase):0;
    // Bounce the cached bar paint about its own center; count and arrival anchor stay readable.
    const centerX=this.barX+(this.warm?WARM_LAYOUT.bar.width:220)/2,centerY=this.barY+(this.warm?WARM_LAYOUT.bar.height:20)/2;
    for(const graphic of this.barPaint){
      graphic.pivot.set(centerX,centerY);graphic.position.set(centerX,centerY);graphic.scale.set(1+punch*.035,1+punch*.18);
    }
    this.fill.scale.y=1+punch*.18;
    this.barGlow.visible=landing;this.barGlow.alpha=this.reduced?.65:(1-phase)*.95;
    this.landingRing.visible=landing&&!this.reduced;
    this.landingRing.position.set(this.bandit?BANDIT_LAYOUT.progress.targetX:this.warm?WARM_LAYOUT.bar.targetX:this.barX+208,
      this.bandit?BANDIT_LAYOUT.progress.targetY:this.warm?WARM_LAYOUT.bar.targetY:this.barY+10);
    this.landingRing.scale.set(.65+phase*2.1);this.landingRing.alpha=(1-phase)*.85;
    for(let i=0;i<this.sparkles.length;i++) {
      const sparkle=this.sparkles[i];sparkle.visible=!this.reduced&&p.landing>0;
      if(!sparkle.visible)continue;
      const angle=i*Math.PI/4,radius=10+phase*29;
      sparkle.position.set((this.warm?WARM_LAYOUT.bar.targetX:this.barX+208)+Math.cos(angle)*radius,(this.warm?WARM_LAYOUT.bar.targetY:this.barY+10)+Math.sin(angle)*radius);
      sparkle.alpha=1-phase;sparkle.scale.set(1.25-phase*.7);sparkle.rotation=phase*.7*(i%2?1:-1);
    }
  }
  destroy():void {this.unobserve();this.sheen.mask=null;this.root.destroy({children:true});this.effects.destroy({children:true});this.starArt.destroy();}
}
