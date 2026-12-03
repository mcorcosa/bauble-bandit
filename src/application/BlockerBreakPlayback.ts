import type { Board, ResolutionEvent } from '../domain';
export const BLOCKER_STRESS_MS = 260;
export const BLOCKER_BREAK_MS = 1160;
export const BLOCKER_BREAK_POOL = 8; // Current Classic's maximum simultaneous locked pieces.
export interface BlockerBurst { active: boolean; id: string; x: number; y: number; age: number; count: number; seed: number }
export function eventAnticipationMs(event: ResolutionEvent): number {
  return event.type === 'clear' && event.removed.some(piece => piece.locked) ? BLOCKER_STRESS_MS : 0;
}
/** Session-owned burst descriptors outlive removed identities and survive renderer replacement. */
export class BlockerBreakPlayback {
  readonly bursts: BlockerBurst[] = Array.from({length:BLOCKER_BREAK_POOL},()=>({active:false,id:'',x:0,y:0,age:0,count:0,seed:0}));
  start(board: Board, event: ResolutionEvent): void {
    const count=event.removed.reduce((sum,piece)=>sum+Number(piece.locked===true),0);
    if(count>BLOCKER_BREAK_POOL)throw new Error('Blocker break exceeded current lock cap');
    for(const piece of event.removed) if(piece.locked) {
      const burst=this.bursts.find(item=>!item.active);
      if(!burst)throw new Error('Blocker break pool exhausted');
      const cell=board.cells.indexOf(piece.id);
      let seed=cell+1;for(let i=0;i<piece.id.length;i++)seed=(Math.imul(seed,31)+piece.id.charCodeAt(i))>>>0;
      burst.active=true;burst.id=piece.id;burst.x=(cell%6+.5)*60;burst.y=(Math.floor(cell/6)+.5)*60;
      burst.age=0;burst.count=count;burst.seed=seed;
    }
  }
  forId(id:string):BlockerBurst|undefined {for(const burst of this.bursts)if(burst.active&&burst.id===id)return burst;return undefined;}
  advance(milliseconds:number):void {for(const burst of this.bursts)if(burst.active){burst.age+=milliseconds;if(burst.age>=BLOCKER_BREAK_MS)burst.active=false;}}
  reset():void {for(const burst of this.bursts)burst.active=false;}
}
