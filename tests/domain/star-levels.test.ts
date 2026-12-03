import { expect, it } from 'vitest';
import {
  advanceDirector, applyPressure, attemptShift, collectStars, colorsForLevel, createGame,
  DEFAULT_COLORS, findMatches, legalMoves, levelMultiplier, lockCapForLevel, nextRandom,
  refillBoard, shiftBoard, spawnRefillStar, starSpawnCadence, STAR_LEVEL_TUNING, starsRequired,
  type Board, type GameState, type ShiftResult,
} from '../../src/domain';
import { applyEvent } from '../../src/application/PlaySession';

function atLevel(game: GameState, level: number): GameState {
  return { ...game, director: { ...game.director, level, stars: 0, activeColors: colorsForLevel(level),
    difficultyStage: Math.min(10, level) - 1, lockCap: lockCapForLevel(level), lockTarget: level === 1 ? null : 5,
    graceMovesRemaining: 0, pressure: 100 } };
}
function clearMove(level = 1, eligible = true) {
  for (let seed = 1; seed < 80; seed++) {
    const game = atLevel(createGame(seed), level);
    for (const move of legalMoves(game.board)) {
      const result = attemptShift(game, move);
      if (result.accepted && result.lockEligible === eligible) return { game, move, result };
    }
  }
  throw new Error('Fixture unavailable');
}
const stars = (board: Board) => Object.values(board.pieces).filter(p => p.starred);
function totals(result: ShiftResult) { return result.events.filter(e => e.type === 'clear').reduce((n,e) => n + e.starsCollected!, 0); }

it('starts Classic at level one with nine palette colors, six active colors and no move timer', () => {
  const game = createGame(1);
  expect(DEFAULT_COLORS).toHaveLength(9); expect(DEFAULT_COLORS[8]).toBe('gray');
  expect(game.director).toMatchObject({ level: 1, stars: 0, starCharge: 0, activeColors: 6, maxColors: 9, lockCap: 0, movesUntilStage: null });
  let d = game.director;
  for (let move = 0; move < 200; move++) d = advanceDirector(d).director;
  expect(d.level).toBe(1); expect(d.activeColors).toBe(6);
});

it('centralizes exact level thresholds, multipliers, palette milestones, caps and star carry', () => {
  expect(STAR_LEVEL_TUNING.starsRequired).toEqual([3,4,5,6,6,6,6,6,6]);
  let d = createGame(7).director;
  for (let level = 1; level < 10; level++) {
    expect(d.level).toBe(level);
    const required = starsRequired(level)!;
    expect(collectStars(d, required - 1).level).toBe(level);
    d = collectStars(d, required);
    expect(d).toMatchObject({ level: level + 1, stars: 0, graceMovesRemaining: 2, activeColors: colorsForLevel(level+1), lockCap: lockCapForLevel(level+1) });
  }
  expect(Array.from({length:10},(_,i) => levelMultiplier(i+1))).toEqual([1,1.15,1.3,1.5,1.7,1.9,2.1,2.35,2.65,3]);
  expect(collectStars(createGame(1).director, 9)).toMatchObject({level:3,stars:2});
  expect(collectStars(d, 8)).toMatchObject({level:11,stars:1}); expect(starsRequired(10)).toBe(7);
  expect(Array.from({length:10},(_,i)=>colorsForLevel(i+1))).toEqual([6,6,7,8,9,9,9,9,9,9]);
  expect(Array.from({length:10},(_,i)=>lockCapForLevel(i+1))).toEqual([0,2,3,4,5,6,7,8,8,8]);
});

it('allocates the first star on move three only in a new refill record, rejects without charging', () => {
  let game = createGame(9);
  for (let move = 1; move <= 3; move++) {
    const result = attemptShift(game, legalMoves(game.board)[0]);
    expect(result.accepted).toBe(true);
    const addedStars = result.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred);
    expect(addedStars).toHaveLength(move === 3 ? 1 : 0);
    for (const p of addedStars) expect(game.board.pieces[p.id]).toBeUndefined();
    expect(result.events.some(e => (e.type as string) === 'star')).toBe(false);
    game = result.state;
  }
  for (const axis of ['row','column'] as const) for(let index=0;index<6;index++) {
    const result = attemptShift(game,{axis,index,offset:6});
    expect(result.accepted).toBe(false); expect(result.state).toBe(game);
  }
});

it('carries charge at cap/no new refill identities, excludes survivors and spends three per allocation', () => {
  const game=createGame(2), charged={...game.director,starCharge:10};
  const id=game.board.cells[0]!, newcomer={...game.board.pieces[id],id:'p36'};
  const before={...game.board,cells:game.board.cells.map(cell=>cell===id?null:cell),pieces:Object.fromEntries(Object.entries(game.board.pieces).filter(([key])=>key!==id))};
  const after: Board={...before,cells:before.cells.map((cell,i)=>i===0?'p36':cell),pieces:{...before.pieces,p36:newcomer}};
  const allocated=spawnRefillStar(before,after,charged);
  expect(stars(allocated.board).map(p=>p.id)).toEqual(['p36']); expect(allocated.director.starCharge).toBe(7);
  for(const [key,p] of Object.entries(before.pieces)) expect(allocated.board.pieces[key]).toBe(p);
  const unavailable=spawnRefillStar(game.board,game.board,charged);expect(unavailable).toEqual({board:game.board,director:charged});
  const survivors=Object.keys(before.pieces).slice(0,2), capped={...after,pieces:{...after.pieces,...Object.fromEntries(survivors.map(key=>[key,{...after.pieces[key],starred:true}]))}};
  const deferred=spawnRefillStar(before,capped,charged);expect(deferred.board).toBe(capped);expect(deferred.director).toBe(charged);
  const freed={...capped,pieces:{...capped.pieces,[survivors[0]]:{...capped.pieces[survivors[0]],starred:false}}};
  expect(spawnRefillStar(before,freed,charged).director.starCharge).toBe(7);
  expect(spawnRefillStar(before,after,{...charged,starCharge:2}).board).toBe(after);
});

it('collects stars attached to identities through shifts, gravity and cascade clears; levels never rescore the move', () => {
  for (const eligible of [true,false]) {
    const {game,move,result}=clearMove(2,eligible);
    // Mark original identities that are actually cleared, including later clear rounds.
    const ids=result.events.filter(e=>e.type==='clear').flatMap(e=>e.removed).filter(p=>game.board.pieces[p.id]).slice(0,2).map(p=>p.id);
    const marked={...game,board:{...game.board,pieces:{...game.board.pieces,...Object.fromEntries(ids.map(id=>[id,{...game.board.pieces[id],starred:true}]))}},director:{...game.director,stars:3}};
    const collected=attemptShift(marked,move); expect(collected.accepted).toBe(true);
    expect(totals(collected)).toBe(ids.length); expect(collected.state.director.level).toBe(3);
    for(const event of collected.events.filter(e=>e.type==='clear')) {
      expect(event.score!.levelMultiplier).toBe(1.15);
      const score=event.score!;
      expect(score.delta).toBe(Math.round((score.delta-score.levelBonus)*115/100));
    }
    expect(collected.events.some(e=>e.type==='lock')).toBe(false); // transition move grace
    for(const [id,p] of Object.entries(collected.state.board.pieces)) if(game.board.pieces[id]) expect(p.color).toBe(game.board.pieces[id].color);
    expect(collected.events.filter(e=>e.type==='refill').every(e=>e.added.every(p=>game.colors.slice(0,6).includes(p.color)))).toBe(true);
    expect(collected.state.director).toMatchObject({activeColors:7,graceMovesRemaining:2});
  }
});

it('level grace suppresses two following accepted moves, then permits one safe lock on a simple triple', () => {
  const {game,move}=clearMove(2), base=collectStars(game.director,4);
  const first=advanceDirector(base); expect(first.placementAllowed).toBe(false);
  const second=advanceDirector(first.director);expect(second.placementAllowed).toBe(false);
  expect(advanceDirector(second.director).placementAllowed).toBe(true);
  const result=attemptShift(game,move);expect(result.events.filter(e=>e.type==='lock')).toHaveLength(1);
  expect(result.state.gameOver).toBe(false);
  const skilled=clearMove(8,false);expect(skilled.result.events.some(e=>e.type==='lock')).toBe(false);
  expect(clearMove(1).result.events.some(e=>e.type==='lock')).toBe(false);
});

it('pressure rewards weak single 3–4 clears and relieves groups, simultaneous groups, cascades and locks exactly', () => {
  const d={...atLevel(createGame(1),5).director,pressure:0};
  const pressure=(totalCleared:number,cascadeCount=1,groupCount=1,locksCleared=0)=>applyPressure(d,{totalCleared,cascadeCount,groupCount,locksCleared}).pressure;
  expect(pressure(3)).toBe(1.95);expect(pressure(4)).toBe(1.95);expect(pressure(8)).toBe(0.15);
  expect(pressure(6,1,2)).toBe(0);expect(pressure(6,2,2)).toBe(0);expect(pressure(3,1,1,1)).toBe(0.45);
  expect(applyPressure({...d,pressure:0},{totalCleared:36,cascadeCount:3,groupCount:7,locksCleared:2}).pressure).toBe(0);
});

it('ninth color enters future refills, surviving pieces never recolor', () => {
  const game=atLevel(createGame(42),5), hole={...game.board,cells:game.board.cells.map(()=>null),pieces:{}};
  const refill=refillBoard(hole,DEFAULT_COLORS,9,1,36,1);
  expect(Object.values(refill.board.pieces).some(p=>p.color==='gray')).toBe(true);
  expect(findMatches(game.board)).toEqual([]);
  expect(Object.values(shiftBoard(game.board,legalMoves(game.board)[0]).pieces)).toEqual(Object.values(game.board.pieces));
});

it('replays explicit star metadata and serializes deterministic long Classic progression', () => {
  let game=createGame(0x7273),chooser=14,spawned=0,collected=0;
  for(let n=0;n<130&&!game.gameOver;n++) {
    chooser=nextRandom(chooser).seed;const moves=legalMoves(game.board),move=moves[chooser%moves.length];
    const result=attemptShift(game,move);expect(result.accepted).toBe(true);
    expect(attemptShift(JSON.parse(JSON.stringify(game)),move)).toEqual(result);
    expect(result.events.reduce(applyEvent,game.board)).toEqual(result.state.board);
    expect(stars(result.state.board).length).toBeLessThanOrEqual(2);
    for (const [id,piece] of Object.entries(game.board.pieces)) {
      const survivor=result.state.board.pieces[id];
      if (survivor) expect(survivor.starred).toBe(piece.starred);
    }
    for (const piece of result.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred)) expect(game.board.pieces[piece.id]).toBeUndefined();
    expect(result.events.filter(e=>e.type==='lock').length).toBeLessThanOrEqual(1);
    spawned+=result.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred).length;collected+=totals(result);game=result.state;
  }
  expect(spawned).toBeGreaterThan(3);expect(collected).toBeGreaterThan(3);expect(game.director.level).toBeGreaterThan(1);
});

it('collects a star on a later cascade round and keeps surviving star metadata through gravity',()=>{
  for(let seed=1;seed<=30;seed++) {
    const game=createGame(seed);
    for(const move of legalMoves(game.board)) {
      const baseline=attemptShift(game,move),clears=baseline.events.filter(e=>e.type==='clear');
      const target=clears.slice(1).flatMap(e=>e.removed).find(p=>game.board.pieces[p.id]);
      if(!target) continue;
      const marked={...game,board:{...game.board,pieces:{...game.board.pieces,[target.id]:{...target,starred:true}}}};
      const result=attemptShift(marked,move);
      expect(result.events.find(e=>e.type==='clear'&&e.removed.some(p=>p.id===target.id))!.cascade).toBeGreaterThan(1);
      expect(totals(result)).toBe(1);expect(result.state.director.stars).toBe(1);
      let board=marked.board;
      for(const event of result.events) {
        board=applyEvent(board,event);
        if(board.pieces[target.id]) expect(board.pieces[target.id].starred).toBe(true);
      }
      return;
    }
  }
  throw new Error('Missing later-cascade star fixture');
});

it('a newly starred refill can clear in a later cascade and be collected within the same move',()=>{
  for(let seed=1;seed<100;seed++) {
    const initial=createGame(seed), game={...initial,director:{...initial.director,starCharge:2}};
    for(const move of legalMoves(game.board)) {
      const result=attemptShift(game,move),refills=result.events.filter(e=>e.type==='refill');
      const spawned=refills.flatMap(e=>e.added).filter(p=>p.starred);
      expect(spawned.length).toBeLessThanOrEqual(1);
      if(!spawned.length) continue;
      const collected=result.events.find(e=>e.type==='clear'&&e.removed.some(p=>p.id===spawned[0].id));
      if(!collected) continue;
      expect(game.board.pieces[spawned[0].id]).toBeUndefined();expect(collected.cascade).toBeGreaterThan(1);
      expect(collected.starsCollected).toBe(1);expect(result.state.director.stars).toBe(1);
      expect(result.events.reduce(applyEvent,game.board)).toEqual(result.state.board);return;
    }
  }
  throw new Error('Missing deterministic starred-refill cascade fixture');
});

it('uses exact level-tier cadence boundaries and continues spawning after level ten',()=>{
  expect(Array.from({length:10},(_,i)=>starSpawnCadence(i+1))).toEqual([3,3,4,4,5,5,6,6,6,6]);
  const game=createGame(2),empty={cells:Array(36).fill(null),pieces:{}} as Board;
  for(let level=1;level<=12;level++) {
    const d={...atLevel(game,level).director,starCharge:100};
    const cadence=starSpawnCadence(level),created=spawnRefillStar(empty,game.board,d);
    expect(stars(created.board)).toHaveLength(1);expect(created.director.starCharge).toBe(100-cadence);
    const waiting={...d,starCharge:cadence-1};
    expect(spawnRefillStar(empty,game.board,waiting)).toEqual({board:game.board,director:waiting});
  }
});
it('carries earned charge across each longer tier, using the old level for the transition move',()=>{
  const game=createGame(2),empty={cells:Array(36).fill(null),pieces:{}} as Board;
  for(const level of [2,4,6,9]) {
    const old=atLevel(game,level).director,cadence=starSpawnCadence(level)!;
    const before={...old,starCharge:cadence,stars:starsRequired(level)!-1};
    // Normal orchestration allocates during refill, before post-move collection changes level.
    const allocated=spawnRefillStar(empty,game.board,before);
    expect(allocated.director.starCharge).toBe(0);
    const next=collectStars(before,1);expect(next.level).toBe(level+1);expect(next.starCharge).toBe(cadence);
    const deferred=spawnRefillStar(empty,game.board,next);
    if(level<9) {
      expect(deferred.director).toBe(next);expect(deferred.board).toBe(game.board);
      const charged=advanceDirector(next).director,created=spawnRefillStar(empty,game.board,charged);
      expect(stars(created.board)).toHaveLength(1);expect(created.director.starCharge).toBe(0);
    } else {expect(stars(deferred.board)).toHaveLength(1);expect(deferred.director.starCharge).toBe(0);}
  }
});
it('an accepted L2→L3 collection holds replacement allocation and carries all charge into cadence four',()=>{
  const {game,move,result}=clearMove(2),id=result.events.find(e=>e.type==='clear')!.removed[0].id;
  const prepared={...game,director:{...game.director,stars:3,starCharge:5},board:{...game.board,pieces:{...game.board.pieces,[id]:{...game.board.pieces[id],starred:true}}}};
  const resolved=attemptShift(prepared,move);
  expect(resolved.state.director.level).toBe(3);expect(resolved.state.director.starCharge).toBe(6);
  // Collection suppresses the replacement that previously spent the old-level cost of three.
  expect(resolved.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred)).toHaveLength(0);
  expect(resolved.state.director.rng).toBe(collectStars(prepared.director,1).rng);
});


it('uses attained-level tuning at all doubling boundaries without changing L1-9 costs',()=>{
  const entryCost=(attained:number)=>starsRequired(attained-1);
  expect(Array.from({length:9},(_,i)=>starsRequired(i+1))).toEqual([3,4,5,6,6,6,6,6,6]);
  expect(Array.from({length:15},(_,i)=>entryCost(i+11))).toEqual([7,8,9,10,11,11,12,12,13,13,14,14,15,15,16]);
  for(const [level,cost] of [[26,16],[28,16],[29,17],[33,18],[37,19],[41,20],[45,21],[52,21],[53,22],[61,23],[85,26],[100,26],[101,27]]) expect(entryCost(level)).toBe(cost);
  // An independent small sequential oracle checks exact carry across multiple bands.
  let d=createGame(1).director,total=0;
  for(let level=1;level<180;level++) {
    const cost=starsRequired(level);total+=cost;
    const direct=collectStars(createGame(1).director,total+2);
    expect(direct).toMatchObject({level:level+1,stars:2});
    d=collectStars(d,cost);expect(d).toMatchObject({level:level+1,stars:0});
  }
});
it('handles huge safe counts with exact carry and rejects numeric overflow deterministically',()=>{
  const initial=createGame(1).director,count=Number.MAX_SAFE_INTEGER;
  const huge=collectStars(initial,count);
  expect(Number.isSafeInteger(huge.level)).toBe(true);expect(huge.level).toBeGreaterThan(1e12);
  expect(huge.stars).toBeLessThan(starsRequired(huge.level));
  const first=collectStars(initial,Math.floor(count/2));
  expect(collectStars(first,count-Math.floor(count/2))).toMatchObject({level:huge.level,stars:huge.stars});
  const last={...huge,level:count,stars:0};
  expect(collectStars(last,starsRequired(count)-1)).toMatchObject({level:count,stars:starsRequired(count)-1});
  expect(()=>collectStars(last,starsRequired(count))).toThrow('Level counter overflow');
  expect(()=>collectStars({...initial,stars:1},count)).toThrow('Star counter overflow');
});
it('plateaus difficulty and score at L10 while keeping post10 refill/replay deterministic',()=>{
  const base=createGame(72),ten=atLevel(base,10),late=atLevel(base,1000);
  expect(late.director).toMatchObject({activeColors:9,lockCap:8,difficultyStage:9});
  expect(levelMultiplier(1000)).toBe(3);
  const performance={totalCleared:3,cascadeCount:1,groupCount:1,locksCleared:0};
  expect(applyPressure({...late.director,pressure:0},performance).pressure).toBe(applyPressure({...ten.director,pressure:0},performance).pressure);
  for(const move of legalMoves(ten.board).slice(0,4)) {
    const a=attemptShift({...ten,director:{...ten.director,starCharge:100}},move);
    const prepared={...late,director:{...late.director,starCharge:100}};
    const b=attemptShift(prepared,move);
    expect(b.accepted).toBe(true);expect(b.state.board).toEqual(a.state.board);expect(b.state.score).toBe(a.state.score);expect(b.state.rng).toBe(a.state.rng);
    expect(b.state.director.rng).toBe(a.state.director.rng);
    expect(b.events.reduce(applyEvent,prepared.board)).toEqual(b.state.board);
    expect(attemptShift(JSON.parse(JSON.stringify(prepared)),move)).toEqual(b);
    expect(b.events.filter(e=>e.type==='clear').every(e=>e.score!.levelMultiplier===3)).toBe(true);
    expect(b.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred)).toHaveLength(1);
    expect(b.state.director.starCharge).toBe(95);
    expect(b.state.gameOver).toBe(legalMoves(b.state.board).length===0);
  }
  const promoted=collectStars({...late.director,stars:starsRequired(1000)-1,lockCooldownMovesRemaining:2,starCharge:40},1);
  expect(promoted).toMatchObject({level:1001,difficultyStage:9,graceMovesRemaining:2,lockCooldownMovesRemaining:2,starCharge:40});
  const first=advanceDirector(promoted),second=advanceDirector(first.director);
  expect(first.placementAllowed).toBe(false);expect(second.placementAllowed).toBe(false);expect(advanceDirector(second.director).placementAllowed).toBe(true);
});

it('holds charged allocation after collection until the next move, preserving RNG and replay',()=>{
  const {game,move,result}=(()=>{
    for(let seed=1;seed<=30;seed++) {
      const game=createGame(seed);
      for(const move of legalMoves(game.board)) {
        const result=attemptShift(game,move);
        if(result.accepted&&result.cascades>=2&&!result.state.gameOver) return {game,move,result};
      }
    }
    throw new Error('Missing first-wave collection multi-clear fixture');
  })();
  const id=result.events.find(e=>e.type==='clear')!.removed[0].id;
  const marked={...game,board:{...game.board,pieces:{...game.board.pieces,[id]:{...game.board.pieces[id],starred:true}}}};
  const charged={...marked,director:{...marked.director,starCharge:8}};
  const held=attemptShift(charged,move),control=attemptShift(marked,move);
  const clears=held.events.filter(e=>e.type==='clear');
  expect(clears.length).toBeGreaterThanOrEqual(2);
  expect(clears[0].starsCollected).toBe(1);
  expect(clears.slice(1).every(e=>e.starsCollected===0)).toBe(true);
  expect(totals(held)).toBe(1);
  expect(held.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred)).toHaveLength(0);
  expect(held.state.director.starCharge).toBe(9);expect(held.state.director.rng).toBe(charged.director.rng);
  expect(held.state.board).toEqual(control.state.board);expect(held.state.rng).toBe(control.state.rng);
  expect(held.state.nextId).toBe(control.state.nextId);expect(held.scoreDelta).toBe(control.scoreDelta);
  expect(held.events.reduce(applyEvent,charged.board)).toEqual(held.state.board);
  expect(attemptShift(JSON.parse(JSON.stringify(charged)),move)).toEqual(held);
  const rejected=attemptShift(held.state,{axis:'row',index:0,offset:6});
  expect(rejected.accepted).toBe(false);expect(rejected.state).toBe(held.state);
  const next=attemptShift(rejected.state,legalMoves(rejected.state.board)[0]);
  expect(next.accepted).toBe(true);
  expect(next.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred)).toHaveLength(1);
  expect(next.state.director.starCharge).toBe(7);
  expect(next.state.director.rng).toBe(nextRandom(held.state.director.rng).seed);
});

it('holds later refills after a later-wave collection frees the two-star cap',()=>{
  for(let seed=1;seed<=30;seed++) {
    const game=createGame(seed);
    for(const move of legalMoves(game.board)) {
      const baseline=attemptShift(game,move),clears=baseline.events.filter(e=>e.type==='clear');
      const later=clears.slice(1).flatMap(e=>e.removed).find(p=>game.board.pieces[p.id]);
      const survivor=Object.values(game.board.pieces).find(p=>baseline.state.board.pieces[p.id]);
      if(!later||!survivor) continue;
      const marked={...game,board:{...game.board,pieces:{...game.board.pieces,
        [later.id]:{...later,starred:true},[survivor.id]:{...survivor,starred:true}}}};
      const charged={...marked,director:{...marked.director,starCharge:8}};
      const result=attemptShift(charged,move),control=attemptShift(marked,move);
      expect(result.events.find(e=>e.type==='clear')!.starsCollected).toBe(0);
      expect(result.events.find(e=>e.type==='clear'&&e.starsCollected===1)!.cascade).toBeGreaterThan(1);
      expect(result.events.filter(e=>e.type==='refill').flatMap(e=>e.added).filter(p=>p.starred)).toHaveLength(0);
      expect(result.state.director.starCharge).toBe(9);expect(result.state.director.rng).toBe(game.director.rng);
      expect(result.state.board).toEqual(control.state.board);expect(result.state.rng).toBe(control.state.rng);
      expect(result.state.nextId).toBe(control.state.nextId);expect(result.scoreDelta).toBe(control.scoreDelta);
      expect(result.state.board.pieces[survivor.id].starred).toBe(true);
      expect(result.events.reduce(applyEvent,charged.board)).toEqual(result.state.board);
      expect(attemptShift(JSON.parse(JSON.stringify(charged)),move)).toEqual(result);
      return;
    }
  }
  throw new Error('Missing cap-deferred later collection fixture');
});
