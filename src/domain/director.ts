import { nextRandom } from './random';
export type StartingColorCount = 4 | 5 | 6;
export type MaximumColorCount = 6 | 8 | 9;
export type ActiveColorCount = 4 | 5 | 6 | 7 | 8 | 9;
export const DEFAULT_STARTING_COLORS: StartingColorCount = 6;
/** Manager-selected v1 tuning; pressure values are integer hundredths. */
export const STAR_LEVEL_TUNING = Object.freeze({
  gameplayPlateauLevel: 10, starsRequired: Object.freeze([3,4,5,6,6,6,6,6,6]),
  multiplierHundredths: Object.freeze([100,115,130,150,170,190,210,235,265,300]),
  activeColors: Object.freeze([6,6,7,8,9,9,9,9,9,9] as const),
  lockCaps: Object.freeze([0,2,3,4,5,6,7,8,8,8]),
  targetBands: Object.freeze([Object.freeze([5,8]),Object.freeze([4,7]),Object.freeze([3,6])]),
  spawnEveryMovesByLevel: Object.freeze([3,3,4,4,5,5,6,6,6,6]), starCap: 2, graceMoves: 2,
  pressureBase: 35, pressurePerLevel: 15, weakBonus: 100,
  tileRelief: 20, groupRelief: 75, cascadeRelief: 60, lockRelief: 150,
});
/** Numeric attained level continues forever; gameplay/table indices plateau at L10. */
export const effectiveGameplayLevel = (level: number): number => Math.min(level, STAR_LEVEL_TUNING.gameplayPlateauLevel);
export const starSpawnCadence = (level: number): number => STAR_LEVEL_TUNING.spawnEveryMovesByLevel[effectiveGameplayLevel(level)-1];
/** Cost from CURRENT level to next attained level, not the cost to enter current level. */
export function starsRequired(level: number): number {
  if (!Number.isSafeInteger(level) || level < 1) throw new Error('Invalid level');
  if (level < 10) return STAR_LEVEL_TUNING.starsRequired[level-1];
  if (level < 15) return level-3;
  let start=15n, interval=2n, base=11n;
  const current=BigInt(level);
  while (current >= start+5n*interval) { start+=5n*interval; interval*=2n; base+=5n; }
  return Number(base+(current-start+1n)/interval);
}
/** Total stars to ATTAIN level; logarithmic bands and exact integers avoid large-level rounding. */
function starsToAttain(level: number): bigint {
  let total=0n;
  const early=[...STAR_LEVEL_TUNING.starsRequired,7,8,9,10,11];
  for(let i=0;i<Math.min(level-1,early.length);i++) total+=BigInt(early[i]);
  let remaining=BigInt(level)-15n, interval=2n, base=11n;
  while(remaining>0n) {
    const n=remaining<5n*interval?remaining:5n*interval,q=n/interval,r=n%interval;
    total+=n*base+interval*q*(q-1n)/2n+q*(r+1n);
    remaining-=n;interval*=2n;base+=5n;
  }
  return total;
}
export const levelMultiplier = (level: number): number => STAR_LEVEL_TUNING.multiplierHundredths[effectiveGameplayLevel(level)-1]/100;
export const colorsForLevel = (level: number): ActiveColorCount => STAR_LEVEL_TUNING.activeColors[effectiveGameplayLevel(level)-1];
export const lockCapForLevel = (level: number): number => STAR_LEVEL_TUNING.lockCaps[effectiveGameplayLevel(level)-1];
export interface DirectorState {
  readonly level: number;
  readonly stars: number;
  readonly starCharge: number;
  readonly startingColors: StartingColorCount;
  readonly maxColors: MaximumColorCount;
  readonly rng: number;
  readonly acceptedMoves: number;
  readonly activeColors: ActiveColorCount;
  readonly difficultyStage: number;
  readonly movesUntilStage: number | null;
  readonly graceMovesRemaining: number;
  readonly lockCooldownMovesRemaining: number;
  /** Normal units, calculated in integer hundredths. */
  readonly pressure: number;
  readonly lockTarget: number | null;
  readonly lockCap: number;
}
export interface MovePerformance { readonly totalCleared: number; readonly cascadeCount: number; readonly locksCleared: number; readonly groupCount?: number }
function sample(seed: number,min: number,max: number) {
  const random=nextRandom(seed); return {rng:random.seed,value:min+Math.floor(random.value*(max-min+1))};
}
function target(seed: number,cap: number) {
  const [min,max]=STAR_LEVEL_TUNING.targetBands[cap===2?0:cap<5?1:2];
  return sample(seed,min,max);
}
export function createDirector(seed: number,startingColors: StartingColorCount=DEFAULT_STARTING_COLORS,maxColors: MaximumColorCount=9): DirectorState {
  if (![4,5,6].includes(startingColors) || ![6,8,9].includes(maxColors)) throw new Error('Invalid color policy');
  nextRandom(seed);
  if (maxColors===9 && startingColors!==6) throw new Error('Star Classic requires six starting colors');
  if (maxColors===9) return {level:1,stars:0,starCharge:0,startingColors:6,maxColors,rng:seed,acceptedMoves:0,activeColors:6,difficultyStage:0,movesUntilStage:null,graceMovesRemaining:0,lockCooldownMovesRemaining:0,pressure:0,lockTarget:null,lockCap:0};
  const window=startingColors<maxColors?sample(seed,10,14):sample(seed,12,18);
  return {level:1,stars:0,starCharge:0,startingColors,maxColors,rng:window.rng,acceptedMoves:0,activeColors:startingColors,difficultyStage:0,movesUntilStage:window.value,graceMovesRemaining:0,lockCooldownMovesRemaining:0,pressure:0,lockTarget:null,lockCap:0};
}
/** Explicit 6/8-color profiles retain historical balance controls. Classic uses nine. */
export function advanceDirector(before: DirectorState): {director: DirectorState;placementAllowed:boolean;stageChanged:boolean} {
  if (!Number.isSafeInteger(before.acceptedMoves+1) || !Number.isSafeInteger(before.starCharge+1)) throw new Error('Move counter overflow');
  if (before.maxColors===9) return {director:{...before,acceptedMoves:before.acceptedMoves+1,starCharge:before.starCharge+1,lockCooldownMovesRemaining:Math.max(0,before.lockCooldownMovesRemaining-1),graceMovesRemaining:Math.max(0,before.graceMovesRemaining-1)},placementAllowed:before.lockCap>0&&before.graceMovesRemaining===0&&before.lockCooldownMovesRemaining===0,stageChanged:false};
  const changed=before.movesUntilStage===1;
  if (!changed) return {director:{...before,acceptedMoves:before.acceptedMoves+1,movesUntilStage:before.movesUntilStage===null?null:before.movesUntilStage-1,graceMovesRemaining:Math.max(0,before.graceMovesRemaining-1)},placementAllowed:before.lockCap>0&&before.graceMovesRemaining===0&&before.lockCooldownMovesRemaining===0,stageChanged:false};
  const difficultyStage=before.difficultyStage+1,colorStages=before.maxColors-before.startingColors;
  const activeColors=Math.min(before.maxColors,before.startingColors+difficultyStage) as ActiveColorCount;
  const lockCap=difficultyStage<=colorStages?0:Math.min(8,difficultyStage-colorStages+1);
  const window=lockCap===8?null:sample(before.rng,lockCap===0?12:18,lockCap===0?18:26);
  let rng=window?.rng??before.rng;
  const nextTarget=lockCap>0?target(rng,lockCap):null;
  if(nextTarget) rng=nextTarget.rng;
  return {director:{...before,rng,acceptedMoves:before.acceptedMoves+1,difficultyStage,activeColors,lockCap,movesUntilStage:window?.value??null,graceMovesRemaining:2,lockTarget:nextTarget?.value??null},placementAllowed:false,stageChanged:true};
}
export function applyPressure(director: DirectorState,performance:MovePerformance): DirectorState {
  const {totalCleared,cascadeCount,locksCleared}=performance,groups=performance.groupCount??cascadeCount;
  if (![totalCleared,cascadeCount,locksCleared,groups].every(Number.isSafeInteger)||totalCleared<3||cascadeCount<1||locksCleared<0||locksCleared>totalCleared||groups<cascadeCount) throw new Error('Invalid move performance');
  const t=STAR_LEVEL_TUNING;
  const gain=director.maxColors===9?t.pressureBase+t.pressurePerLevel*(effectiveGameplayLevel(director.level)-1)+(groups===1&&cascadeCount===1&&totalCleared<=4?t.weakBonus:0)-t.tileRelief*Math.max(0,totalCleared-4)-t.groupRelief*(groups-cascadeCount)-t.cascadeRelief*(cascadeCount-1)-t.lockRelief*locksCleared
    :100+15*director.difficultyStage-20*Math.max(0,totalCleared-3)-75*Math.max(0,cascadeCount-1)-150*locksCleared;
  const units=Math.max(0,Math.round(director.pressure*100)+gain);
  if(!Number.isSafeInteger(units)) throw new Error('Pressure overflow');
  return {...director,pressure:director.maxColors===9&&director.lockTarget!==null?Math.min(director.lockTarget,units/100):units/100};
}
export function recordLock(director:DirectorState):DirectorState {
  if(director.lockTarget===null) throw new Error('Locks not enabled');
  const next=target(director.rng,director.lockCap);
  return {...director,rng:next.rng,pressure:director.maxColors===9?0:Math.max(0,Math.round(director.pressure*100)-director.lockTarget*100)/100,lockCooldownMovesRemaining:director.maxColors===9?2:0,lockTarget:next.value};
}
/** After this move's score and lock decision; new colors enter future refills only. */
export function collectStars(before:DirectorState,count:number):DirectorState {
  if(!Number.isSafeInteger(count)||count<0) throw new Error('Invalid star collection');
  if(before.maxColors!==9) return before;
  let level=before.level,stars=before.stars+count;
  if(!Number.isSafeInteger(stars)) throw new Error('Star counter overflow');
  if(stars<starsRequired(level)) return {...before,stars};
  const origin=starsToAttain(level), budget=origin+BigInt(stars);
  let low=BigInt(level);
  const upper=low+BigInt(stars)/3n,limit=BigInt(Number.MAX_SAFE_INTEGER);
  let high=upper<limit?upper:limit;
  while(low<high) {
    const mid=(low+high+1n)/2n;
    if(starsToAttain(Number(mid))<=budget) low=mid; else high=mid-1n;
  }
  level=Number(low);stars=Number(budget-starsToAttain(level));
  if(level===Number.MAX_SAFE_INTEGER && stars>=starsRequired(level)) throw new Error('Level counter overflow');
  const lockCap=lockCapForLevel(level),next=target(before.rng,lockCap);
  return {...before,level,stars,activeColors:colorsForLevel(level),difficultyStage:effectiveGameplayLevel(level)-1,lockCap,lockTarget:next.value,pressure:Math.min(before.pressure,next.value),rng:next.rng,graceMovesRemaining:STAR_LEVEL_TUNING.graceMoves};
}
