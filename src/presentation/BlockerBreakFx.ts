import { Container, Graphics, GraphicsContext, Sprite, Texture } from 'pixi.js';
import { BLOCKER_BREAK_POOL, BLOCKER_STRESS_MS, type BlockerBreakPlayback } from '../application/BlockerBreakPlayback';
import type { BoardProjection } from './BaubleBoardPerspective';

// These six fitted partitions cover the original shell exactly, without gaps/overlap.
// The same internal cut topology drives the escalating cracks before release.
export const SHELL_PARTITIONS = [
  [-32,-32, 0,-32, -4,-10, -32,-7],
  [0,-32, 32,-32, 32,-10, -4,-10],
  [-32,-7, -4,-10, 5,10, -32,12],
  [-4,-10, 32,-10, 32,7, 5,10],
  [-32,12, 5,10, 0,32, -32,32],
  [5,10, 32,7, 32,32, 0,32],
] as const;
// The projected ice is a transparent cube. Its edge chips leave the ornament
// face exposed, unlike the complete flat ice/padlock texture used by classic.
const ICE_EDGES = [
  [-31,-29, -7,-31, -15,-23, -25,-21, -28,-12, -32,-8],
  [5,-31, 31,-30, 32,-10, 25,-15, 23,-24, 12,-26],
  [-32,-8, -25,-5, -25,5, -20,11, -23,14, -32,15],
  [32,-10, 25,-5, 25,6, 21,10, 24,13, 32,9],
  [-32,15, -24,14, -22,23, -7,26, -4,31, -31,30],
  [32,9, 24,13, 23,23, 8,25, 4,31, 30,30],
] as const;
interface BurstView { back: Container; front: Container; glow: Graphics; plates: Container[]; slivers: Graphics[]; frost: Graphics[]; shock: Graphics; echo: Graphics; flare: Graphics; cloud: Graphics; streaks: Graphics[]; edgeCracks: Graphics }
/** Original shell texture, partitioned with shared cached masks; no tick-time construction. */
export class BlockerBreakFx {
  readonly back = new Container();
  readonly front = new Container();
  readonly crackStages: GraphicsContext[] = [];
  readonly cracks: GraphicsContext;
  private readonly contexts: GraphicsContext[] = [];
  private readonly pool: BurstView[] = [];
  private readonly flash: Graphics;
  private readonly edgeStages: GraphicsContext[];
  constructor(private readonly model: BlockerBreakPlayback | undefined, bubbles = false,
    private readonly reduced = false, texture: Texture = Texture.EMPTY) {
    this.back.label = 'blocker-break-back'; this.back.zIndex = -.5; this.back.eventMode = 'none';
    this.front.label = 'blocker-break-front'; this.front.zIndex = 2.5; this.front.eventMode = 'none';
    const own = (context: GraphicsContext) => { this.contexts.push(context); return context; };
    const seams = [[0,-32,-4,-10,5,10,0,32],[-32,-7,-4,-10,32,-10],[-32,12,5,10,32,7]];
    const forks = [[-4,-10,-13,-18,-11,-26],[5,10,14,17,11,25],[-18,-9,-21,-17,-27,-20],[19,-10,16,-18,23,-24],[-18,12,-23,20,-20,27],[21,8,25,16,21,23]];
    for (let stage = 0; stage < 3; stage++) {
      const context = own(new GraphicsContext());
      for (const path of [...seams.slice(0,stage+1),...forks.slice(0,(stage+1)*2)]) {
        context.moveTo(path[0],path[1]);
        for (let i=2;i<path.length;i+=2) context.lineTo(path[i],path[i+1]);
      }
      context.stroke({color: bubbles ? 0x397c70 : 0x2a789e,width:3})
        .stroke({color:0xf6fdff,width:1.1});
      this.crackStages.push(context);
    }
    this.cracks = this.crackStages[2];
    this.edgeStages = [1, 2, 3].map(stage => {
      const context = own(new GraphicsContext());
      const paths = [
        [-30,-25,-23,-22,-26,-13,-18,-9], [28,-25,19,-22,22,-16,16,-11],
        [-31,8,-24,11,-27,20,-21,26], [31,6,24,10,27,17,21,24],
        [-12,-30,-8,-24,-1,-26,5,-21], [11,30,7,23,0,26,-4,20],
      ];
      for (const path of paths.slice(0, stage * 2)) {
        context.moveTo(path[0], path[1]);
        for (let i=2;i<path.length;i+=2) context.lineTo(path[i], path[i+1]);
      }
      return context.stroke({ color: 0x27758a, width: 1.65, alpha: .8 })
        .stroke({ color: 0xf2fcff, width: .85 });
    });
    const masks = SHELL_PARTITIONS.map(points => own(new GraphicsContext().poly([...points]).fill(0xffffff)));
    const cuts = SHELL_PARTITIONS.map(points => own(new GraphicsContext().poly([...points])
      .fill(bubbles ? 0x98bfb3 : 0x69cde9).stroke({color:bubbles ? 0x477e73 : 0x2a789e,width:1.7})
      .moveTo(points[0],points[1]).lineTo(points[2],points[3]).lineTo(points[4],points[5])
      .stroke({color:0xf6fdff,width:1.5})
      .poly([points[0],points[1],points[2],points[3],(points[2]+points[4])/2,(points[3]+points[5])/2])
      .fill({color:bubbles ? 0x5e9684 : 0x42accf,alpha:.85})));
    const projectedChips = ICE_EDGES.map(points => own(new GraphicsContext().poly([...points])
      .fill({ color: 0xb7def7, alpha: .78 }).stroke({ color: 0x6399b9, width: 1.3, alpha: .59, join: 'round' })
      .moveTo(points[0], points[1]).lineTo(points[2], points[3]).lineTo(points[4], points[5])
      .stroke({ color: 0xfffaf0, width: 1.7, alpha: .8, join: 'round', cap: 'round' })));
    const glow = own(new GraphicsContext().roundRect(-33,-33,66,66,9).stroke({color:0xf6fdff,width:3,alpha:.8}));
    const shard = own(new GraphicsContext().poly([-3,-8,4,-4,2,8,-3,3])
      .fill(bubbles ? 0xb5dad0 : 0x69cde9).stroke({color:bubbles ? 0x477e73 : 0x2a789e,width:1.3})
      .moveTo(-2,-6).lineTo(2,-3).stroke({color:0xf6fdff,width:1}));
    const grain = own(new GraphicsContext().poly([0,-3, .8,-.8,3,0, .8,.8,0,3, -.8,.8,-3,0, -.8,-.8]).fill(0xf6fdff));
    const shock = own(new GraphicsContext().circle(0,0,28).stroke({color:bubbles?0x70ffd6:0x2edcff,width:3.5}));
    const echo = own(new GraphicsContext().circle(0,0,28).stroke({color:0xf0fdff,width:1.8}));
    const flare = own(new GraphicsContext().star(0,0,8,36,10).fill({color:0xb6f4ff,alpha:.5})
      .star(0,0,4,27,5).fill(0xffffff));
    const cloud = own(new GraphicsContext().circle(0,0,34).fill({color:0x79e7ff,alpha:.08})
      .circle(0,0,25).fill({color:0xb7f7ff,alpha:.14}).circle(0,0,15).fill({color:0xf1fdff,alpha:.25}));
    const streak = own(new GraphicsContext().poly([0,-2,25,-.7,34,0,25,.7,0,2]).fill(0x5bdcff)
      .moveTo(2,0).lineTo(28,0).stroke({color:0xf6feff,width:1.1}));
    // One shared board-local flash regardless of simultaneous lock count.
    this.flash = new Graphics().rect(-15,-24,390,438).fill({color:0xf4fdff,alpha:.28});
    this.flash.label = 'blocker-rupture-flash'; this.front.addChild(this.flash);
    for (let i=0;i<BLOCKER_BREAK_POOL;i++) {
      const back = new Container(), front = new Container(), glowView = new Graphics(glow);
      back.label = 'blocker-break-glow'; front.label = bubbles ? 'padlock-break-burst' : 'ice-break-burst';
      const cloudView=new Graphics(cloud);cloudView.label='ice-frost-bloom';cloudView.visible=false;back.addChild(cloudView,glowView);
      const plates = masks.map((context,index) => {
        const plate = new Container(), image = new Sprite(texture), mask = new Graphics(context);
        image.anchor.set(.5); image.width = image.height = 64;
        image.label = 'source-shell-fragment';
        const cut=new Graphics(cuts[index]);cut.label='shell-cut-face';cut.alpha=0;
        plate.addChild(cut,image,mask); image.mask = mask;
        plate.addChild(new Graphics({ context: projectedChips[index], label: 'projected-ice-chip', visible: false }));
        plate.label = bubbles ? index<2 ? 'padlock-shackle' : 'padlock-fragment' : 'ice-hero';
        front.addChild(plate); return plate;
      });
      const slivers = Array.from({length:10},()=>{const view=new Graphics(shard);view.label=bubbles?'metal-chip':'ice-sliver';front.addChild(view);return view;});
      const frost = Array.from({length:12},()=>{const view=new Graphics(grain);view.label=bubbles?'metal-glint':'ice-frost';front.addChild(view);return view;});
      const shockView=new Graphics(shock),echoView=new Graphics(echo),flareView=new Graphics(flare);
      shockView.label='ice-impact-ring';echoView.label='ice-impact-echo';flareView.label='ice-impact-flare';
      front.addChild(shockView,echoView,flareView);
      const streaks=Array.from({length:8},()=>{const ray=new Graphics(streak);ray.label='ice-break-streak';ray.visible=false;front.addChild(ray);return ray;});
      const edgeCracks = new Graphics({ context: this.edgeStages[0], label: 'projected-ice-edge-cracks', visible: false });
      front.addChild(edgeCracks);
      this.back.addChild(back);this.front.addChild(front);
      this.pool.push({back,front,glow:glowView,plates,slivers,frost,shock:shockView,echo:echoView,flare:flareView,cloud:cloudView,streaks,edgeCracks});
    }
    this.update();
  }
  update(projection?: BoardProjection): void {
    let any=false, anyFront=false, flash=0;
    for(let i=0;i<this.pool.length;i++) {
      const view=this.pool[i], burst=this.model?.bursts[i];
      const active=!!burst?.active && burst.age>=BLOCKER_STRESS_MS;
      const stressing=!!projection && !this.reduced && !!burst?.active && burst.age<BLOCKER_STRESS_MS;
      view.back.visible=active; view.front.visible=active||stressing;
      any ||= active; anyFront ||= active||stressing;
      if((!active && !stressing) || !burst) continue;
      const anchor=projection?.project(burst.x,burst.y);
      view.back.position.set(anchor?.x??burst.x,anchor?.y??burst.y); view.front.position.copyFrom(view.back.position);
      view.back.scale.set(anchor?.scale??1); view.front.scale.copyFrom(view.back.scale);
      view.edgeCracks.visible=stressing;
      if(stressing) {
        const progress = burst.age/BLOCKER_STRESS_MS;
        view.edgeCracks.context=this.edgeStages[Math.min(2,Math.floor(progress*3))];
        view.edgeCracks.alpha=.38+.62*progress;
        for(const child of view.front.children) if(child!==view.edgeCracks) child.visible=false;
        continue;
      }
      const age=burst.age-BLOCKER_STRESS_MS, t=Math.min(1,age/900);
      flash=Math.max(flash,Math.max(0,1-age/60));
      view.glow.alpha=Math.max(0,1-age/160)*(this.reduced?.35:projection?.45:.75);
      const density=1/Math.sqrt(burst.count);
      view.cloud.visible=!this.reduced&&age<320;
      view.cloud.scale.set(.6+Math.min(1,age/320)*2.9);
      view.cloud.alpha=Math.max(0,1-age/320)**2*density*(projection?.45:1);
      for(let j=0;j<view.streaks.length;j++){
        const ray=view.streaks[j],u=Math.max(0,Math.min(1,(age-25)/285));
        ray.visible=!this.reduced&&age>25&&age<310;
        const angle=j*Math.PI/4+(burst.seed%17)/17*.3,radius=24+65*(1-(1-u)**3);
        ray.position.set(Math.cos(angle)*radius,Math.sin(angle)*radius);
        ray.rotation=angle;ray.scale.set(.4+1.1*(1-u),1-u*.6);
        ray.alpha=Math.sin(u*Math.PI)*(1-u)*.95*density;
      }
      // Two local shockwaves and a single opening flare, rather than repeated flashes.
      const wave=Math.min(1,age/420),echoAge=Math.max(0,age-65),echoT=Math.min(1,echoAge/420);
      view.shock.visible=!this.reduced&&age<420;
      view.shock.scale.set(.6+3.5*(1-(1-wave)**3));view.shock.alpha=(1-wave)**2*.9*density;
      view.echo.visible=!this.reduced&&age>=65&&echoAge<420;
      view.echo.scale.set(.65+2.8*(1-(1-echoT)**3));view.echo.alpha=(1-echoT)**2*.75*density;
      view.flare.visible=!projection&&!this.reduced&&age<150;
      view.flare.scale.set(.45+1.1*Math.sin(Math.min(1,age/150)*Math.PI/2));
      view.flare.rotation=age/450;view.flare.alpha=Math.max(0,1-age/150)*.9*density;
      // A fast outward kick makes the rupture readable before the falling tail.
      const travel=this.reduced?2:age<35?age/35*2:2+(projection?82:118)*(1-Math.exp(-(age-35)/155))+Math.max(0,age-220)*(projection?.105:.15);
      for(let j=0;j<view.plates.length;j++) {
        const plate=view.plates[j], points=SHELL_PARTITIONS[j];
        plate.visible=true;
        let cx=0,cy=0;
        for(let k=0;k<points.length;k+=2){cx+=points[k];cy+=points[k+1];}
        cx/=points.length/2;cy/=points.length/2;
        const length=Math.hypot(cx,cy);
        let dx=cx/length,dy=cy/length;
        // Edge plates peel into the playfield rather than disappearing beyond the phone.
        if(burst.x>300)dx=-Math.abs(dx);else if(burst.x<60)dx=Math.abs(dx);
        if(burst.y<60)dy=Math.abs(dy);else if(burst.y>300)dy=-Math.abs(dy);
        plate.pivot.set(cx,cy);
        let x=cx+dx*travel,y=cy+dy*travel+(this.reduced?0:(projection?90:150)*t*t);
        // Preserve a readable hero phase for edge/corner locks before the falling tail exits.
        if(age>35 && age<=250 && !this.reduced){x=Math.max(14,Math.min(346,burst.x+x))-burst.x;y=Math.max(10,Math.min(385,burst.y+y))-burst.y;}
        plate.position.set(x,y);
        // The 3D cube has its own padlock badge. Its ice plates retain the cut-face
        // tint without carrying a second copy of the old flat padlock texture.
        plate.children[0].alpha=projection ? .58 : Math.min(1,Math.max(0,(age-20)/30))*.9;
        plate.children[0].visible=!projection;
        plate.children[1].visible=!projection;
        plate.children[3].visible=!!projection;
        plate.rotation=this.reduced?0:Math.min(1,Math.max(0,age-35)/140)*(j%2?1:-1)*(.45+j*.1)+Math.max(0,age-175)/725*(j%2?1:-1)*1.7;
        plate.scale.set(this.reduced?1:1+.2*Math.sin(Math.min(1,age/300)*Math.PI));
        plate.alpha=age<=250?1:Math.max(0,1-(age-250)/(this.reduced?200:650));
      }
      const count=Math.max(2,Math.floor(10/Math.sqrt(burst.count)));
      for(let j=0;j<view.slivers.length;j++) {
        const part=view.slivers[j]; part.visible=!this.reduced && j<count && age<700;
        if(!part.visible)continue;
        const angle=j/count*Math.PI*2+.2, radius=28+travel*(1.1+j%3*.2);
        part.position.set(Math.cos(angle)*radius,Math.sin(angle)*radius+65*t*t);
        part.rotation=angle+t*(j%2?2:-2);part.alpha=age<250?.9:Math.max(0,1-(age-250)/450)*.9;
        part.scale.set(1.1+.5*Math.sin(Math.min(1,age/400)*Math.PI));
      }
      const grains=Math.max(2,Math.floor(12/Math.sqrt(burst.count)));
      for(let j=0;j<view.frost.length;j++) {
        const part=view.frost[j];part.visible=!this.reduced && j<grains && age<600;
        if(!part.visible)continue;
        const angle=j/grains*Math.PI*2,radius=24+travel*.8;
        part.position.set(Math.cos(angle)*radius,Math.sin(angle)*radius+40*t*t);
        part.alpha=Math.max(0,1-age/600)*.7;
        part.scale.set(.8+.65*Math.sin(Math.min(1,age/500)*Math.PI));
      }
    }
    this.flash.alpha=flash*(projection?.38:1);this.flash.visible=flash>0;
    this.back.visible=any;this.front.visible=anyFront;
  }
  destroy(): void {
    this.back.mask=null;this.front.mask=null;
    for(const view of this.pool) for(const plate of view.plates) (plate.children[1] as Sprite).mask=null;
    this.back.destroy({children:true});this.front.destroy({children:true});
    for(const context of this.contexts)context.destroy();
  }
}
