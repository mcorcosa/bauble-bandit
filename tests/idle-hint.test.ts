import { expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { FIRST_IDLE_HINT_WAIT_MS, IdleHintPlayback, idleHintCandidates } from '../src/application/IdleHintPlayback';
import { attemptShift, createGame, findMatches, legalMoves, shiftBoard } from '../src/domain';
import { projectTiles } from '../src/presentation/playProjection';
function onboardingSession(seed?: number | import('../src/domain').GameState) { return new PlaySession(seed, undefined, { onboardingHint: true }); }

it('campaign hints use an exact source ring and destination with a compact trail, then hide on takeover', async () => {
  const { Application, Container } = await import('pixi.js');
  await import('./pixi-filter-context');
  const { PixiBoard } = await import('../src/presentation/PixiBoard');
  const { CampaignPlayback } = await import('../src/application/CampaignPlayback');
  const { createCampaignAttempt, attemptCampaignShift } = await import('../src/domain');
  const opening = createCampaignAttempt(2);
  const attempt = attemptCampaignShift(opening, { axis: 'column', index: 2, offset: 1 }).state;
  const session = new CampaignPlayback(attempt, () => true, vi.fn());
  const parent = new Container(), ticker = { add: vi.fn(), remove: vi.fn() };
  const view = new PixiBoard({ ticker } as unknown as InstanceType<typeof Application>, parent, session);
  const root = parent.children[0], tick = ticker.add.mock.calls[0][0];
  tick({ deltaMS: 3000 });
  const arrow = root.getChildByLabel('idle-hint-arrow')!, source = root.getChildByLabel('campaign-hint-source')!;
  const destination = root.getChildByLabel('idle-hint-destination')!;
  expect(root.getChildByLabel('campaign-hint-lane')).toBeNull();
  expect([source.x, source.y]).toEqual([arrow.x, arrow.y]);
  expect(destination.x - source.x).toBe(120);
  expect(destination.y).toBe(source.y);
  expect(arrow.getChildByLabel('hint-shaft-color')?.visible).toBe(false);
  expect(arrow.getChildByLabel('campaign-hint-trail')?.visible).toBe(true);
  expect((arrow.getChildByLabel('hint-head-color') as import('pixi.js').Graphics).tint).toBe(0xfff3dc);
  expect((arrow.getChildByLabel('hint-head-halo') as import('pixi.js').Graphics).tint).toBe(0x104f49);
  expect(arrow.alpha).toBeGreaterThanOrEqual(.84);
  expect(destination.alpha).toBe(arrow.alpha);
  expect(session.begin(1, 3.5, 4.5)).toBe(true);
  tick({ deltaMS: 1 });
  expect(source.visible).toBe(false);
  expect(destination.visible).toBe(false);
  expect(session.state).toBe(attempt);
  view.destroy();
});

it('waits 750ms for the onboarding hint, wobbles only the indicated line and repeats the identical clue without authority changes', () => {
  const session = onboardingSession(), before = session.state;
  session.update(FIRST_IDLE_HINT_WAIT_MS - 1); expect(session.frame.hint).toBeUndefined();
  session.update(1); const hint = session.frame.hint!;
  expect(session.frame.preview).toBeUndefined();
  const shortest = Math.min(...legalMoves(before.board).map(move => Math.min(move.offset, 6 - move.offset)));
  expect(Math.abs(hint.shift.offset)).toBe(shortest);
  const baseline = projectTiles(session.frame);
  const indicated = new Set(before.board.cells.filter((_id,index) => (hint.shift.axis === 'row' ? Math.floor(index/6) : index%6) === hint.shift.index));
  let wobbled = false;
  for (const delta of [100, 600, 700, 300]) {
    session.update(delta);
    const tiles = projectTiles(session.frame);
    tiles.forEach((tile,index) => { if (!indicated.has(tile.id)) expect(tile).toEqual(baseline[index]); });
    wobbled ||= tiles.some(tile => tile.rotation !== 0);
    expect(session.frame.preview).toBeUndefined();
    expect(session.frame.potentialMatches).toBeUndefined();
  }
  expect(wobbled).toBe(true);
  session.update(300); expect(session.frame.hint).toBeUndefined();
  expect(projectTiles(session.frame)).toEqual(baseline);
  expect(session.state).toBe(before); expect(session.frame.board).toBe(before.board);
  session.update(5999); expect(session.frame.hint).toBeUndefined(); session.update(1);
  expect(session.frame.hint).toMatchObject({ shift: hint.shift, piece: hint.piece, source: hint.source, destination: hint.destination });
  const other = onboardingSession(); other.update(5000); expect(other.frame.hint!.shift).toEqual(hint.shift);
});

it('dismisses on input and waits afresh after held gesture, replay, pause or teardown', () => {
  const session = onboardingSession();
  session.update(5000); expect(session.frame.hint).toBeDefined();
  session.interact(); expect(session.frame.hint).toBeUndefined();
  session.update(749); expect(session.frame.hint).toBeUndefined(); session.update(1);
  session.begin(1, .5, .5); expect(session.frame.hint).toBeUndefined();
  session.update(10000); expect(session.frame.hint).toBeUndefined(); session.cancel();
  session.update(5000); session.pause(); session.update(20000); expect(session.frame.hint).toBeUndefined();
  session.resume(); session.update(749); expect(session.frame.hint).toBeUndefined(); session.update(1);
  const shift = session.frame.hint!.shift;
  const x = shift.axis === 'row' ? .5 : shift.index + .5, y = shift.axis === 'row' ? shift.index + .5 : .5;
  session.begin(1, x, y); session.move(1, x + (shift.axis === 'row' ? shift.offset : 0), y + (shift.axis === 'column' ? shift.offset : 0)); session.end(1);
  expect(session.frame.hint).toBeUndefined(); session.update(100000); expect(session.frame.hint).toBeUndefined();
  session.destroy(); session.update(100000); expect(session.frame.hint).toBeUndefined();
});

it('keeps reduced-motion board positions static throughout the hint', () => {
  const session = onboardingSession(), baseline = projectTiles(session.frame, true);
  session.update(5700); session.update(700);
  expect(session.frame.hint).toBeDefined();
  expect(projectTiles(session.frame, true)).toEqual(baseline);
});

it.each(['row','column'] as const)('bounds the %s hint wobble, emphasizes the key mover and resets immediately on interaction',axis=>{
  const board=createGame(72).board,hint=idleHintCandidates(board).find(candidate=>candidate.shift.axis===axis)!;
  expect(hint).toBeDefined();const initial=projectTiles({board}),before=JSON.stringify(board);
  let moving=false;
  for(const elapsed of [0,80,250,400,680,850,1080,1250,1450,1800,1999]) {
    const frame={board,hint:{...hint,elapsed}},tiles=projectTiles(frame);
    expect(projectTiles(frame,true)).toEqual(initial);
    tiles.forEach((tile,index)=>{
      const onLine=(axis==='row'?Math.floor(index/6):index%6)===hint.shift.index;
      if(!onLine)expect(tile).toEqual(initial[index]);
      expect(Math.abs(tile.x-initial[index].x)).toBeLessThanOrEqual(.041);
      expect(Math.abs(tile.y-initial[index].y)).toBeLessThanOrEqual(.041);
      expect(Math.abs(tile.rotation)).toBeLessThanOrEqual(.046);
      expect(tile.scale).toBeLessThanOrEqual(1.023);
      moving ||= tile.rotation!==0;
    });
  }
  expect(moving).toBe(true);expect(JSON.stringify(board)).toBe(before);
  const session=onboardingSession();session.update(750);session.update(250);expect(projectTiles(session.frame).some(tile=>tile.rotation!==0)).toBe(true);
  session.interact();expect(projectTiles(session.frame)).toEqual(projectTiles({board:session.state.board}));
});

it.each(['penguins', 'soft-penguins', 'bubbles'] as const)('%s pulses a bounded arrow with a line wobble and cancels from parent HUD interaction', async skin => {
  const { Application, Container, Sprite, Texture } = await import('pixi.js'); await import('./pixi-filter-context');
  const { PixiBoard, potentialWingColor } = await import('../src/presentation/PixiBoard');
  const parent = new Container(), session = onboardingSession(), ticker = { add:vi.fn(), remove:vi.fn() };
  const art = { skin, sprite: () => new Sprite(Texture.EMPTY), penguin: () => Texture.EMPTY, texture: () => Texture.EMPTY } as unknown as import('../src/presentation/PolarArt').PolarArt;
  const view = new PixiBoard({ ticker } as unknown as InstanceType<typeof Application>, parent, session, undefined, art);
  const root = parent.children[0], arrow = root.children.find(child => child.label === 'idle-hint-arrow')!;
  const count = root.children.length, tick = ticker.add.mock.calls[0][0];
  tick({ deltaMS:5000 }); expect(arrow.visible).toBe(true); const alpha = arrow.alpha; tick({ deltaMS:700 });
  expect(arrow.alpha).not.toBe(alpha);
  const shift = session.frame.hint!.shift;
  expect(arrow.rotation).toBe((shift.axis === 'row' ? 0 : Math.PI / 2) + (shift.offset < 0 ? Math.PI : 0));
  const hint = session.frame.hint!, destination = root.children.find(child => child.label === 'idle-hint-destination')!;
  expect([arrow.x, arrow.y]).toEqual([(hint.source % 6 + .5) * 60, (Math.floor(hint.source / 6) + .5) * 60]);
  expect([destination.x, destination.y]).toEqual([(hint.destination % 6 + .5) * 60, (Math.floor(hint.destination / 6) + .5) * 60]);
  const color = potentialWingColor(skin, session.state.board.pieces[hint.piece].color), halo = skin === 'soft-penguins' ? 0x25333f : 0xfff9e9;
  const passes = [...arrow.children, ...destination.children];
  expect(passes).toHaveLength(6);
  for (const pass of passes) {
    expect((pass as import('pixi.js').Graphics).tint).toBe(pass.label.endsWith('-halo') ? halo : color);
    expect(pass.filters?.length ?? 0).toBe(0);
  }
  const contexts = passes.map(pass => (pass as import('pixi.js').Graphics).context);
  tick({ deltaMS:575 }); expect(arrow.alpha).toBe(1); expect(destination.alpha).toBe(1);
  expect([...arrow.children, ...destination.children]).toEqual(passes);
  passes.forEach((pass, index) => expect((pass as import('pixi.js').Graphics).context).toBe(contexts[index]));
  const head = arrow.children[1];
  expect(head.x).toBe(Math.abs(shift.offset) * 60);
  expect(arrow.x + Math.round(Math.cos(arrow.rotation)) * head.x).toBe(destination.x);
  expect(arrow.y + Math.round(Math.sin(arrow.rotation)) * head.x).toBe(destination.y);
  const pool = root.children.find(child => child.label === 'tile-pool')!;
  expect(pool.children.filter(tile => tile.visible)).toHaveLength(36);
  expect(pool.children.filter(tile => tile.visible).every(tile => tile.children.filter(child => child.label.startsWith('potential-match-')).every(child => !child.visible))).toBe(true);
  expect(root.children.length).toBe(count);
  parent.emit('pointerdowncapture', {} as import('pixi.js').FederatedPointerEvent); expect(arrow.visible).toBe(false); expect(session.frame.hint).toBeUndefined();
  expect(destination.visible).toBe(false);
  view.destroy(); expect(parent.listenerCount('pointerdowncapture')).toBe(0); expect(parent.listenerCount('pointerupcapture')).toBe(0); expect(parent.listenerCount('globalpointermove')).toBe(0);
});


it('suppresses hints during blocked feedback and terminal state', () => {
  const initial = createGame(72), id = initial.board.cells[6]!;
  const session = onboardingSession({ ...initial, board: { ...initial.board, pieces: { ...initial.board.pieces, [id]: { ...initial.board.pieces[id], locked: true } } } });
  session.begin(1, .5, 1.5); session.move(1, .8, 1.5);
  session.update(899); expect(session.frame.hint).toBeUndefined(); session.update(1);
  session.update(749); expect(session.frame.hint).toBeUndefined(); session.update(1); expect(session.frame.hint).toBeDefined();
  const terminal = onboardingSession({ ...initial, gameOver: true }); terminal.update(50000); expect(terminal.frame.hint).toBeUndefined();
});

it('reduced motion keeps an immediately readable static arrow without wings, frames or sliding', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  try {
    const { Application, Container } = await import('pixi.js'); await import('./pixi-filter-context');
    const { PixiBoard } = await import('../src/presentation/PixiBoard');
    const parent = new Container(), session = onboardingSession(), ticker = { add:vi.fn(), remove:vi.fn() };
    const view = new PixiBoard({ ticker } as unknown as InstanceType<typeof Application>, parent, session);
    const root = parent.children[0], pool = root.children.find(child => child.label === 'tile-pool')!;
    const baseline = pool.children.slice(0, 36).map(tile => [tile.x, tile.y]);
    const tick = ticker.add.mock.calls[0][0]; tick({ deltaMS:5000 });
    const arrow = root.children.find(child => child.label === 'idle-hint-arrow')!, alpha = arrow.alpha;
    expect(alpha).toBe(1);
    expect(root.children.find(child => child.label === 'idle-hint-destination')!.alpha).toBe(1);
    tick({ deltaMS:800 }); expect(arrow.alpha).toBe(alpha);
    expect(pool.children.filter(tile => tile.visible).every(tile => tile.children.filter(child => child.label.startsWith('potential-match-')).every(child => !child.visible))).toBe(true);
    expect(pool.children.slice(0, 36).map(tile => [tile.x, tile.y])).toEqual(baseline);
    expect(root.children.find(child => child.label === 'idle-hint-arrow')!.visible).toBe(true);
    view.destroy();
  } finally { vi.unstubAllGlobals(); }
});


it('maps each key mover to an exact matched destination using a direct, legal nonwrapping path', () => {
  const board = createGame(72).board, candidates = idleHintCandidates(board);
  expect(candidates.length).toBe(legalMoves(board).length);
  for (const hint of candidates) {
    expect(board.cells[hint.source]).toBe(hint.piece);
    const shifted = shiftBoard(board, hint.shift);
    expect(shifted.cells[hint.destination]).toBe(hint.piece);
    expect(findMatches(shifted)).toContain(hint.piece);
    const row = hint.shift.axis === 'row';
    expect(row ? Math.floor(hint.source / 6) : hint.source % 6).toBe(hint.shift.index);
    expect(hint.shift.offset).toBe(row ? hint.destination % 6 - hint.source % 6 : Math.floor(hint.destination / 6) - Math.floor(hint.source / 6));
  }
  expect(candidates.some(hint => Math.abs(hint.shift.offset) > 3)).toBe(true);
});


it('keeps one selected source/destination through ignored cycles, input, pause and view rebuilding, replacing only on board change', async () => {
  const session = onboardingSession(); session.update(5000);
  const { shift, piece, source, destination } = session.frame.hint!, selected = { shift, piece, source, destination };
  for (let cycle = 0; cycle < 3; cycle++) {
    session.update(2000); session.update(6000); expect(session.frame.hint).toMatchObject(selected);
  }
  session.interact(); session.update(5000); expect(session.frame.hint).toMatchObject(selected);
  session.pause(); session.resume(); session.update(5000); expect(session.frame.hint).toMatchObject(selected);
  const { Application, Container } = await import('pixi.js'); await import('./pixi-filter-context');
  const { PixiBoard } = await import('../src/presentation/PixiBoard');
  const parent = new Container(), ticker = { add:vi.fn(), remove:vi.fn() };
  const first = new PixiBoard({ ticker } as unknown as InstanceType<typeof Application>, parent, session); first.destroy();
  const next = new PixiBoard({ ticker } as unknown as InstanceType<typeof Application>, parent, session);
  session.update(5000); expect(session.frame.hint).toMatchObject(selected); next.destroy();
  const initial = createGame(72), changed = attemptShift(initial, legalMoves(initial.board)[0]);
  expect(changed.accepted).toBe(true);
  const playback = new IdleHintPlayback(); playback.advance(5000, initial.board); playback.interact(); playback.advance(5000, changed.state.board);
  expect(playback.frame).toMatchObject(idleHintCandidates(changed.state.board)[0]);
});


it('preserves the 750ms onboarding wait through rejected moves, then uses 5s after acceptance and resets for a new app onboarding session', () => {
  const session = onboardingSession();
  session.begin(1, .5, .5); session.move(1, 6.5, .5); session.end(1); session.update(330);
  expect(session.state.director.acceptedMoves).toBe(0);
  session.update(749); expect(session.frame.hint).toBeUndefined(); session.update(1); expect(session.frame.hint).toBeDefined();
  session.pause(); session.resume(); session.update(749); expect(session.frame.hint).toBeUndefined(); session.update(1);
  const shift = session.frame.hint!.shift;
  const x = shift.axis === 'row' ? .5 : shift.index + .5, y = shift.axis === 'row' ? shift.index + .5 : .5;
  session.begin(1, x, y); session.move(1, x + (shift.axis === 'row' ? shift.offset : 0), y + (shift.axis === 'column' ? shift.offset : 0)); session.end(1); session.update(10000);
  expect(session.state.director.acceptedMoves).toBe(1);
  session.update(4999); expect(session.frame.hint).toBeUndefined(); session.update(1); expect(session.frame.hint).toBeDefined();
  session.interact(); session.update(4999); expect(session.frame.hint).toBeUndefined(); session.update(1); expect(session.frame.hint).toBeDefined();
  const restored = onboardingSession(session.state); restored.update(4999); expect(restored.frame.hint).toBeUndefined(); restored.update(1); expect(restored.frame.hint).toBeDefined();
  const fresh = onboardingSession(); fresh.update(749); expect(fresh.frame.hint).toBeUndefined(); fresh.update(1); expect(fresh.frame.hint).toBeDefined();
});
