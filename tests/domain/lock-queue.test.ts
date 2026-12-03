import {expect,it} from 'vitest';
import {advanceDirector,applyPressure,collectStars,createGame,tryPlaceSafeLock,attemptShift,legalMoves,nextRandom} from '../../src/domain';
const weak={totalCleared:4,cascadeCount:1,groupCount:1,locksCleared:0};
function ready(): ReturnType<typeof collectStars>{return {...collectStars(createGame(1).director,3),graceMovesRemaining:0,pressure:5,lockTarget:5};}
it('banks one threshold, retains weak-four pending readiness and lets strong relief unarm it',()=>{
 let d=ready();for(let i=0;i<100;i++)d=applyPressure(d,weak);
 expect(d.pressure).toBe(5);expect(d.rng).toBe(ready().rng);
 expect(applyPressure(d,{totalCleared:12,cascadeCount:2,groupCount:3,locksCleared:1}).pressure).toBeLessThan(5);
});
it('resets on placement and blocks T+1/T+2, permits T+3; grace and transitions preserve cooldown',()=>{
 const board=createGame(1).board,placed=tryPlaceSafeLock(board,ready());expect(placed.placedId).toBeDefined();
 expect(placed.director.pressure).toBe(0);expect(placed.director.lockCooldownMovesRemaining).toBe(2);
 let d=placed.director;
 for(let i=1;i<=3;i++) {const a=advanceDirector({...d,pressure:d.lockTarget!});expect(a.placementAllowed).toBe(i===3);d=a.director;}
 const transition=collectStars({...placed.director,stars:3},1);
 expect(transition.lockCooldownMovesRemaining).toBe(2);expect(transition.graceMovesRemaining).toBe(2);
 d=transition;for(let i=0;i<2;i++){const a=advanceDirector(d);expect(a.placementAllowed).toBe(false);d=a.director;}
 expect(advanceDirector(d).placementAllowed).toBe(true);
});
it('serialized continuation and deterministic long play retain capped pressure and minimum gap three',()=>{
 let game=createGame(427),chooser=123,last=0;
 for(let move=1;move<=250&&!game.gameOver;move++) {
 const moves=legalMoves(game.board);chooser=nextRandom(chooser).seed;const command=moves[chooser%moves.length];
 const a=attemptShift(game,command),b=attemptShift(JSON.parse(JSON.stringify(game)),command);expect(a).toEqual(b);
 expect(a.accepted).toBe(true);if(!a.accepted)throw Error();
 if(a.events.some(e=>e.type==='lock')){if(last)expect(move-last).toBeGreaterThanOrEqual(3);last=move;}
 game=a.state;if(game.director.lockTarget!==null)expect(game.director.pressure).toBeLessThanOrEqual(game.director.lockTarget);
 }
 expect(last).toBeGreaterThan(0);
});


