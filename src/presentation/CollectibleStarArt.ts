import { Graphics, GraphicsContext } from 'pixi.js';

export const COLLECTIBLE_STAR_COLORS = { gold:0xffd34f, edge:0xa76c25, cream:0xfff7dc, highlight:0xfff1ad } as const;

export const COLLECTIBLE_STAR_POINTS = Array.from({ length: 10 }, (_, i) => {
  const angle = -Math.PI / 2 + i * Math.PI / 5, radius = i % 2 ? 5 : 10;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
});

/** One canonical silhouette/material, shared by a view's pooled markers. */
export class CollectibleStarArt {
  readonly context = new GraphicsContext();
  constructor() {
    const points = COLLECTIBLE_STAR_POINTS;
    const path=()=>{
      for(let i=0;i<points.length;i++){
        const p=points[i],prev=points[(i+9)%10],next=points[(i+1)%10];
        const enter={x:p.x+(prev.x-p.x)*.12,y:p.y+(prev.y-p.y)*.12};
        const exit={x:p.x+(next.x-p.x)*.12,y:p.y+(next.y-p.y)*.12};
        if(i===0)this.context.moveTo(enter.x,enter.y);else this.context.lineTo(enter.x,enter.y);
        this.context.quadraticCurveTo(p.x,p.y,exit.x,exit.y);
      }
      this.context.closePath();
    };
    path();this.context.stroke({color:COLLECTIBLE_STAR_COLORS.cream,width:3.4,join:'round'});
    path();this.context.fill(COLLECTIBLE_STAR_COLORS.gold).stroke({color:COLLECTIBLE_STAR_COLORS.edge,width:1.4,join:'round'});
    this.context.moveTo(-2.2,-5.1).quadraticCurveTo(-1.4,-6.6,-.4,-7.1)
      .stroke({color:COLLECTIBLE_STAR_COLORS.highlight,width:1.25,cap:'round'});
  }
  create(radius=10): Graphics {
    const star=new Graphics(this.context);star.scale.set(radius/10);star.eventMode='none';return star;
  }
  destroy():void { this.context.destroy(); }
}
