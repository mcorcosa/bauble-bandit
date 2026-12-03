import type { Graphics } from 'pixi.js';

export function shade(color:number,amount:number):number {
  const channel=(shift:number)=>Math.round(amount>=0?((color>>shift)&255)+(255-((color>>shift)&255))*amount:((color>>shift)&255)*(1+amount));
  return (channel(16)<<16)|(channel(8)<<8)|channel(0);
}

/** Small static vector bands: smooth UI shading without downloaded art or texture repainting. */
export function gradientBands(g:Graphics,x:number,y:number,width:number,height:number,colors:readonly number[],rounded=false):void {
  for(let row=0;row<height;row++) {
    const p=row/(height-1)*(colors.length-1),i=Math.min(colors.length-2,Math.floor(p)),t=p-i;
    const blend=(shift:number)=>Math.round(((colors[i]>>shift)&255)*(1-t)+((colors[i+1]>>shift)&255)*t);
    const color=(blend(16)<<16)|(blend(8)<<8)|blend(0),radius=height/2;
    const inset=rounded?radius-Math.sqrt(Math.max(0,radius*radius-(row+.5-radius)**2)):0;
    g.rect(x+inset,y+row,width-inset*2,1.05).fill(color);
  }
}
