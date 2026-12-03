import { attemptShift, createGame, legalMoves, nextRandom } from '../../src/domain';
import { BALANCE_CHOOSER_SALT, BALANCE_SEED_SOURCE } from './balance-simulation';
/** Fixed uniformly sampled legal-move policy, natural termination, no rescue. */
export function simulateStarBalance(maxColors: 8 | 9, seedCount = 50, maxMoves = 100) {
  let source=BALANCE_SEED_SOURCE,acceptedMoves=0,locks=0,spawned=0,collected=0,levelUps=0,terminalGames=0,combos=0,minPlacementGap=Infinity,consecutivePlacements=0;
  const finalLevels:Record<number,number>={},firstLevelUpMoves:number[]=[];
  for(let sample=0;sample<seedCount;sample++) {
    source=nextRandom(source).seed;
    let game=createGame(source,undefined,{maxColors}),chooser=(source^BALANCE_CHOOSER_SALT)>>>0,first=false,lastLock=0;
    for(let move=0;move<maxMoves&&!game.gameOver;move++) {
      const moves=legalMoves(game.board),random=nextRandom(chooser);chooser=random.seed;
      const result=attemptShift(game,moves[Math.floor(random.value*moves.length)]);
      if(!result.accepted) throw new Error('Legal move rejected');
      if(result.events.some(e=>e.type==='lock')) {if(lastLock) {minPlacementGap=Math.min(minPlacementGap,move+1-lastLock);consecutivePlacements+=Number(move+1-lastLock===1);}lastLock=move+1;}
      acceptedMoves++;locks+=result.events.filter(e=>e.type==='lock').length;spawned+=result.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred).length;
      collected+=result.events.filter(e=>e.type==='clear').reduce((n,e)=>n+(e.starsCollected??0),0);combos+=Number(result.cascades>1);
      const gain=result.state.director.level-game.director.level;levelUps+=gain;
      if(gain&&!first) {firstLevelUpMoves.push(move+1);first=true;}
      game=result.state;
    }
    terminalGames+=Number(game.gameOver);finalLevels[game.director.level]=(finalLevels[game.director.level]??0)+1;
  }
  firstLevelUpMoves.sort((a,b)=>a-b);
  return {seedSource:BALANCE_SEED_SOURCE,chooserSalt:BALANCE_CHOOSER_SALT,maxColors,seedCount,maxMoves,acceptedMoves,locks,spawned,collected,levelUps,terminalGames,combos,
    minPlacementGap:Number.isFinite(minPlacementGap)?minPlacementGap:null,consecutivePlacements,terminalRate:terminalGames/seedCount,locksPer100Moves:100*locks/acceptedMoves,starsPer100Moves:100*spawned/acceptedMoves,comboRate:combos/acceptedMoves,finalLevels,
    firstLevelUp:firstLevelUpMoves.length?{min:firstLevelUpMoves[0],median:firstLevelUpMoves[Math.floor(firstLevelUpMoves.length/2)],max:firstLevelUpMoves.at(-1)}:null};
}
