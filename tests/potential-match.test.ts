import { expect, it } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { findMatches, legalMoves, shiftBoard } from '../src/domain';

it.each(['row', 'column'] as const)('reports only held aligned connected groups for %s and clears every input lifecycle', axis => {
  const session = new PlaySession(), before = session.state;
  const shift = legalMoves(before.board).find(move => move.axis === axis)!;
  const x = axis === 'row' ? .5 : shift.index + .5, y = axis === 'row' ? shift.index + .5 : .5;
  const move = (offset: number) => session.move(1, x + (axis === 'row' ? offset : 0), y + (axis === 'column' ? offset : 0));
  session.begin(1, x, y); move(shift.offset);
  expect(session.frame.potentialMatches).toEqual(findMatches(shiftBoard(before.board, shift)));
  const cached = session.frame.potentialMatches;
  move(shift.offset + .05); expect(session.frame.potentialMatches).toBe(cached);
  move(shift.offset + .3); expect(session.frame.potentialMatches).toBeUndefined();
  move(shift.offset); expect(session.state).toBe(before);
  session.pause(); expect(session.frame.potentialMatches).toBeUndefined(); session.resume();
  session.begin(1, x, y); move(shift.offset); session.cancel(); expect(session.frame.potentialMatches).toBeUndefined();
  session.begin(1, x, y); move(shift.offset); session.end(1); expect(session.frame.potentialMatches).toBeUndefined();
});

it('preallocates wings for exact matching identities and hides them throughout release playback', async () => {
  const { Application, Container } = await import('pixi.js');
  await import('./pixi-filter-context');
  const { vi } = await import('vitest');
  const { PixiBoard, potentialWingColor } = await import('../src/presentation/PixiBoard');
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const parent = new Container(), session = new PlaySession();
  const view = new PixiBoard({ ticker } as unknown as InstanceType<typeof Application>, parent, session);
  const pool = parent.children[0].children.find(child => child.label === 'tile-pool')!;
  const wings = pool.children.flatMap(tile => tile.children.filter(child => child.label === 'potential-match-wing'));
  expect(wings).toHaveLength(84);
  const frames = pool.children.flatMap(tile => tile.children.filter(child => child.label === 'potential-match-frame'));
  expect(frames).toHaveLength(42);
  const glowInstructions = frames.map(frame => (frame as import('pixi.js').Graphics).context.instructions.slice());
  expect(glowInstructions.every(instructions => instructions.length === 4)).toBe(true);
  expect(frames.every(frame => !frame.filters?.length)).toBe(true);
  expect(frames.every(frame => frame.alpha < .4 && !frame.visible)).toBe(true);
  const shift = legalMoves(session.state.board)[0];
  const x = shift.axis === 'row' ? .5 : shift.index + .5, y = shift.axis === 'row' ? shift.index + .5 : .5;
  session.begin(1, x, y); session.move(1, x + (shift.axis === 'row' ? shift.offset : 0), y + (shift.axis === 'column' ? shift.offset : 0));
  const ids = session.frame.potentialMatches!;
  const tick = ticker.add.mock.calls[0][0]; tick({ deltaMS: 16 });
  for (const tile of pool.children.filter(tile => tile.visible)) {
    expect(tile.children.filter(child => child.label === 'potential-match-wing').every(wing => wing.visible === ids.includes(tile.label))).toBe(true);
    const color = session.state.board.pieces[tile.label].color;
    const frame = tile.children.find(child => child.label === 'potential-match-frame')!;
    expect(frame.visible).toBe(ids.includes(tile.label));
    expect((frame as import('pixi.js').Graphics).tint).toBe(potentialWingColor('penguins', color));
    for (const wing of tile.children.filter(child => child.label === 'potential-match-wing')) expect((wing as import('pixi.js').Graphics).tint).toBe(potentialWingColor('penguins', color));
  }
  const wing = wings.find(wing => wing.visible)!, rotation = wing.rotation;
  tick({ deltaMS: 100 }); expect(wing.rotation).not.toBe(rotation);
  session.end(1); tick({ deltaMS: 16 }); expect(wings.every(wing => !wing.visible)).toBe(true);
  expect(frames.every(frame => !frame.visible)).toBe(true);
  frames.forEach((frame, index) => expect((frame as import('pixi.js').Graphics).context.instructions).toEqual(glowInstructions[index]));
  view.destroy(); expect(session.frame.potentialMatches).toBeUndefined();
});

it('clears the baked preview on native cancel and before a released wrap finishes catching up', async () => {
  const { Container, Texture } = await import('pixi.js');
  await import('./pixi-filter-context');
  const { vi } = await import('vitest');
  const { PixiBoard } = await import('../src/presentation/PixiBoard');
  const { BAUBLE_PERSPECTIVE } = await import('../src/presentation/BaubleBoardPerspective');
  const canvas = new EventTarget();
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const app = { canvas, ticker, renderer: { resolution: 1 } } as unknown as import('pixi.js').Application;
  const session = new PlaySession();
  const initial = session.state;
  const parent = new Container();
  const update = vi.fn((_frame: import('../src/application/PlaySession').PlayFrame,
    tiles: readonly import('../src/presentation/playProjection').TileProjection[]) => tiles.length > 0);
  const layer = {
    root: new Container(), projection: BAUBLE_PERSPECTIVE, update, detach: () => {},
    destroy: () => {}, hasReplacement: () => true,
    arrivalArt: () => ({ body: Texture.EMPTY, star: Texture.EMPTY, density: 1 }),
  };
  const view = new PixiBoard(app, parent, session, undefined, undefined, undefined, undefined, undefined, layer);
  const board = parent.children[0];
  const shift = legalMoves(initial.board).find(move => move.axis === 'row' && Math.abs(move.offset) === 1)!;
  const tick = ticker.add.mock.calls[0][0];
  const emit = (event: string, offset: number) => {
    const point = BAUBLE_PERSPECTIVE.project((2.5 + offset) * 60, (shift.index + .5) * 60);
    board.emit(event, { pointerId: 7, global: board.toGlobal(point) });
  };
  const lit = () => update.mock.lastCall?.[1].some(tile => (tile.matchGlow ?? 0) > 0);

  emit('pointerdown', 0);
  tick({ deltaMS: 16 });
  const glass = update.mock.lastCall?.at(6) as import('../src/presentation/CampaignBoardLayer').BoardGlassFrame | undefined;
  expect(glass?.touchedId).toBe(initial.board.cells[shift.index * 6 + 2]);
  expect(glass?.deltaMS).toBe(16);
  emit('globalpointermove', shift.offset);
  tick({ deltaMS: 160 });
  expect(lit()).toBe(true);
  canvas.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 7 }));
  tick({ deltaMS: 16 });
  expect(lit()).toBe(false);
  expect(glass?.touchedId).toBeUndefined();
  expect(session.state).toBe(initial);

  emit('pointerdown', 0);
  emit('globalpointermove', shift.offset);
  tick({ deltaMS: 160 });
  expect(lit()).toBe(true);
  emit('pointerup', shift.offset + .05);
  tick({ deltaMS: 1 });
  expect(session.frame.potentialMatches?.length).toBeGreaterThan(0);
  expect(lit()).toBe(false);
  tick({ deltaMS: 160 });
  expect(session.frame.potentialMatches).toBeUndefined();
  view.destroy();
});


it('uses each skin body palette for all nine wing colors', async () => {
  const { potentialWingColor } = await import('../src/presentation/PixiBoard');
  const palettes = {
    penguins: [0xf71828,0xff7808,0xffc808,0x58a808,0x08a8f8,0x0858e8,0x9808e8,0xff3888,0xa8b8d8],
    'soft-penguins': [0xf75348,0xfda64a,0xfdce11,0xa1d444,0x34cac6,0x4097fa,0xba77dd,0xfc96a1,0xa1a1a3],
    bubbles: [0xef3e48,0xff861b,0xf6d62b,0x32c96a,0x2ce2d5,0x3049c8,0x9c50ec,0xf454ae,0x84929d],
  };
  for (const [skin, expected] of Object.entries(palettes)) {
    expect(['red','orange','yellow','green','cyan','blue','purple','pink','gray'].map(color => potentialWingColor(skin as import('../src/presentation/skinPreference').SkinId, color))).toEqual(expected);
  }
});
