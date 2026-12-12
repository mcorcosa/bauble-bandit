import { Application, Container, type FederatedPointerEvent, type Ticker } from 'pixi.js';
import './pixi-filter-context';
import { expect, it, vi } from 'vitest';
import { PlaySession } from '../src/application/PlaySession';
import { PixiBoard } from '../src/presentation/PixiBoard';
import { PENGUIN_TEXTURES } from '../src/presentation/PolarArt';
import { DEFAULT_COLORS } from '../src/domain';
import { BANDIT_CAMPAIGN_LAYOUT } from '../src/presentation/BaubleBanditLayout';

it('maps all nine semantic IDs explicitly to distinct penguin textures without a color fallback', () => {
  expect(PENGUIN_TEXTURES).toEqual({
    red: 'piece_red', orange: 'piece_orange', yellow: 'piece_yellow', green: 'piece_green',
    cyan: 'piece_cyan', blue: 'piece_blue', purple: 'piece_purple', pink: 'piece_pink', gray: 'piece_grey',
  });
  expect(Object.isFrozen(PENGUIN_TEXTURES)).toBe(true);
  for (const id of DEFAULT_COLORS) {
    expect(Object.hasOwn(PENGUIN_TEXTURES, id), `${id} requires an explicit mapping`).toBe(true);
  }
  expect(new Set(DEFAULT_COLORS.map(id => PENGUIN_TEXTURES[id])).size).toBe(9);
});

it('maps scaled screen gestures to 60px cells and keeps circular copies exactly 360px apart', () => {
  const ticker={add:vi.fn(),remove:vi.fn()}, app={ticker} as unknown as Application;
  const parent=new Container(); parent.position.set(10,20); parent.scale.set(2);
  const session=new PlaySession(), board=new PixiBoard(app,parent,session), root=parent.children[0];
  const event=(x:number,y:number)=>({pointerId:7,global:{x:10+2*(15+x),y:20+2*(235+y)}} as FederatedPointerEvent);
  root.emit('pointerdown',event(30,90)); root.emit('globalpointermove',event(60,90));
  expect(session.frame.preview?.shift).toEqual({axis:'row',index:1,offset:1});
  expect(session.frame.preview?.offset).toBe(.5);
  const tick=ticker.add.mock.calls[0][0] as (t:Ticker)=>void; tick({deltaMS:16} as Ticker);
  const pool=root.children.find(c=>c.label==='tile-pool')!;
  expect(pool.children.filter(c=>c.visible)).toHaveLength(42);
  const id=session.state.board.cells[6], copies=pool.children.filter(c=>c.visible&&c.label===id);
  expect(copies).toHaveLength(2); expect(Math.abs(copies[0].x-copies[1].x)).toBe(360);
  expect(copies.every(c=>c.y===90)).toBe(true);
  expect(root.hitArea?.contains(359.99,359.99)).toBe(true);
  expect(root.hitArea?.contains(360,360)).toBe(false);
  root.emit('pointercancel',event(60,90));
  root.emit('pointerdown',event(330,330)); root.emit('globalpointermove',event(330,390));
  expect(session.frame.preview?.shift).toEqual({axis:'column',index:5,offset:1});
  expect(session.frame.preview?.offset).toBe(1);
  board.destroy();
});

it('removes the exact ticker callback and all pointer listeners when leaving a board', () => {
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const app = { ticker } as unknown as Application;
  const parent = new Container(), session = new PlaySession();
  const view = new PixiBoard(app, parent, session), root = parent.children[0];
  expect(root.listenerCount('pointerdown')).toBe(1);
  expect(root.listenerCount('globalpointermove')).toBe(1);
  session.begin(1, 1, 1); session.move(1, 2, 1);
  view.destroy();
  expect(session.frame.preview).toBeUndefined();
  expect(ticker.remove).toHaveBeenCalledWith(ticker.add.mock.calls[0][0]);
  expect(root.listenerCount('pointerdown')).toBe(0);
  expect(root.listenerCount('globalpointermove')).toBe(0);
  expect(parent.children).toHaveLength(0);
  const next = new PixiBoard(app, parent, session);
  expect(parent.children).toHaveLength(1);
  expect(parent.children[0].listenerCount('pointerdown')).toBe(1);
  next.destroy();
});

it('keeps enlarged campaign input and wrapped copies in the same board coordinates', () => {
  const ticker = { add: vi.fn(), remove: vi.fn() };
  const parent = new Container();
  parent.scale.set(320 / 390);
  const session = new PlaySession();
  const board = new PixiBoard({ ticker } as unknown as Application, parent, session,
    undefined, undefined, undefined, BANDIT_CAMPAIGN_LAYOUT.board);
  const root = parent.getChildByLabel('board-input')!;
  expect(root.scale.x).toBeCloseTo(386 / 360);
  const event = (x: number, y: number) => ({ pointerId: 7, global: root.toGlobal({ x, y }) } as FederatedPointerEvent);
  root.emit('pointerdown', event(330, 330));
  root.emit('globalpointermove', event(330, 390));
  expect(session.frame.preview?.shift).toEqual({ axis: 'column', index: 5, offset: 1 });
  expect(session.frame.preview?.offset).toBeCloseTo(1);
  const tick = ticker.add.mock.calls[0][0] as (t: Ticker) => void;
  tick({ deltaMS: 16 } as Ticker);
  const copies = root.getChildByLabel('tile-pool')!.children.filter(c => c.visible && c.label === session.state.board.cells[35]);
  expect(copies).toHaveLength(2);
  expect(Math.abs(copies[0].y - copies[1].y)).toBe(360);
  board.destroy();
});

it('assigns a distinct stencil graphic to every simultaneous board clipping pass', () => {
  const app = { ticker: { add: vi.fn(), remove: vi.fn() } } as unknown as Application;
  const parent = new Container();
  const view = new PixiBoard(app, parent, new PlaySession());
  const masks = parent.children[0].children.flatMap(child => child.mask ? [child.mask] : []);
  expect(masks).toHaveLength(4);
  expect(new Set(masks).size).toBe(masks.length);
  view.destroy();
});
