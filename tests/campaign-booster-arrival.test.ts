import { Container, Graphics, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { applyEvent } from '../src/application/PlaySession';
import { attemptCampaignShift, createCampaignAttempt } from '../src/domain';
import { arrivalPose, BoosterArrivalFx, earnedArrivals } from '../src/presentation/BoosterArrivalFx';
import { BAUBLE_PERSPECTIVE } from '../src/presentation/BaubleBoardPerspective';
import { projectTiles } from '../src/presentation/playProjection';
import type { BoosterKind } from '../src/domain/boosters';
import { boosterTrayCenter } from '../src/presentation/BaubleBoosterTray';

test('earned glints come from the scoring group containing the actual reward cell', () => {
  const state = createCampaignAttempt(3);
  const result = attemptCampaignShift(state, { axis: 'row', index: 1, offset: -1 });
  let board = state.board;
  for (const event of result.events) {
    const after = applyEvent(board, event);
    if (event.added.some(p => p.booster)) {
      const [arrival] = earnedArrivals(board, event);
      const index = after.cells.indexOf(arrival.id);
      expect(after.pieces[arrival.id].booster).toBe('bomb');
      const group = event.score!.groups.find(g => g.ids.includes(board.cells[index]!))!;
      expect(arrival.sources).toHaveLength(3);
      for (const source of arrival.sources!) {
        expect(group.ids).toContain(board.cells[source]);
        expect(source).not.toBe(index);
      }
      return;
    }
    board = after;
  }
  throw new Error('Expected the authored Level 3 opening to earn a booster');
});

const art = { arrivalArt: () => ({ body: Texture.WHITE, star: Texture.WHITE, density: 2.5 }) };

function placementFixture(kind: BoosterKind = 'bomb', walletOrigin?: () => {x:number;y:number}) {
  const opening = createCampaignAttempt(8).board;
  const id = opening.cells[35]!;
  const board = { ...opening, pieces: { ...opening.pieces, [id]: { ...opening.pieces[id], booster: kind, starred: true } } };
  const tiles = projectTiles({ board });
  const onTrayFlight = vi.fn();
  const onLand = vi.fn();
  const fx = new BoosterArrivalFx(art, { id, kind }, undefined, onTrayFlight, onLand, undefined, walletOrigin);
  const parent = new Container();
  const draw = (age: number, reduced = false) => fx.update({ board },tiles,parent,BAUBLE_PERSPECTIVE,reduced,age);
  return { id, board, tiles, fx, parent, draw, onTrayFlight, onLand };
}

test.each(['bomb','crossburst','color-sweep'] as const)('paid %s sends staggered stamped coins from the live wallet to its moving hero', kind => {
  let origin = { x: 70, y: 680 };
  const { fx, draw } = placementFixture(kind, () => origin);
  const stream = fx.root.getChildByLabel('paid-coin-stream')!;
  const coin = (index: number) => stream.getChildByLabel('paid-flight-coin:' + index)!;
  const contacts = stream.getChildByLabel('paid-coin-contact') as Graphics;
  try {
    draw(30 * .85);
    expect(coin(0).visible).toBe(true);
    expect(Math.hypot(coin(0).x - origin.x, coin(0).y - origin.y)).toBeLessThan(5);
    expect(coin(1).visible).toBe(false);
    draw(120 * .85);
    expect(coin(1).visible).toBe(true);
    expect(coin(2).visible).toBe(false);
    const before = coin(1).position.clone();
    origin = { x: 10, y: 610 };
    draw(.1);
    expect(coin(1).x).toBeLessThan(before.x);
    const pulse = vi.spyOn(contacts, 'circle');
    draw(243 * .85);
    const hero = fx.root.getChildByLabel('arrival-hero')!;
    expect(coin(0).visible).toBe(false);
    expect(pulse).toHaveBeenCalled();
    expect(pulse.mock.calls.some(([x,y]) => x === hero.x && y === hero.y)).toBe(true);
    fx.cancel();
    expect(stream.visible).toBe(false);
    expect(fx.root.visible).toBe(false);
  } finally { fx.root.destroy({children:true}); }
});

test('owned placements have no coin stream and reduced motion keeps paid coins hidden', () => {
  const owned = placementFixture(), paid = placementFixture('bomb', () => ({x:50,y:610}));
  try {
    owned.draw(200);
    expect(owned.fx.root.getChildByLabel('paid-coin-stream')).toBeNull();
    paid.draw(200, true);
    expect(paid.fx.root.getChildByLabel('paid-coin-stream')!.visible).toBe(false);
  } finally { owned.fx.root.destroy({children:true}); paid.fx.root.destroy({children:true}); }
});

test.each(['bomb', 'crossburst', 'color-sweep'] as const)('a %s placement launches from its physical tray cell', kind => {
  const { fx, draw } = placementFixture(kind);
  const circle = vi.spyOn(fx.root.getChildByLabel('booster-arrival-glint') as Graphics, 'circle');
  draw(0);
  const origin = boosterTrayCenter(kind);
  expect(circle).toHaveBeenCalledWith(origin.x, origin.y, 31);
  fx.root.destroy({ children: true });
});

test('paid comet follows the original arc and emits its first contact sparks exactly at the board target', () => {
  const { fx, draw } = placementFixture();
  const ink = fx.root.getChildByLabel('booster-arrival-glint') as Graphics;
  const head = vi.spyOn(ink, 'circle');
  const dots = vi.spyOn(fx.root.getChildByLabel('booster-arrival-contact') as Graphics, 'circle');
  const pulse = vi.spyOn(fx.root.getChildByLabel('booster-arrival-contact') as Graphics, 'lineTo');
  const line = vi.spyOn(ink, 'lineTo');
  draw(125 * .85);
  expect(line).toHaveBeenCalledTimes(6);
  expect(head.mock.calls.some(([, , radius]) => radius === 4.9)).toBe(true);
  dots.mockClear();
  draw(99 * .85);
  expect(dots).not.toHaveBeenCalled();
  expect(pulse).not.toHaveBeenCalled();
  dots.mockClear();
  draw(1.01 * .85);
  const center = BAUBLE_PERSPECTIVE.project(330,330);
  expect(dots).toHaveBeenCalledTimes(7);
  expect(pulse).toHaveBeenCalledTimes(48);
  for (const [x, y] of dots.mock.calls) expect(Math.hypot(x - center.x, y - center.y)).toBeCloseTo(7.2, 1);
  fx.root.destroy({children:true});
});

test.each(['bomb', 'crossburst', 'color-sweep'] as const)('a successful %s placement sounds once when its hook arrives in either motion mode', kind => {
  for (const reduced of [false, true]) {
    const { id, fx, draw, onLand } = placementFixture(kind);
    draw(0, reduced);
    expect(onLand).toHaveBeenCalledTimes(reduced ? 1 : 0);
    // The light already arrived and the hero finished rising. The hook has yet to seat.
    draw(reduced ? 190 : 730, reduced);
    expect(onLand).toHaveBeenCalledTimes(reduced ? 1 : 0);
    draw(1, reduced);
    expect(onLand).toHaveBeenCalledOnce();
    expect(onLand.mock.calls[0].slice(0, 2)).toEqual([id, kind]);
    expect(onLand.mock.calls[0][2]()).toBe(true);
    draw(900, reduced);
    expect(onLand.mock.calls[0][2]()).toBe(false);
    expect(onLand).toHaveBeenCalledOnce();
    fx.root.destroy({children: true});
  }
});

test('one enlarged foreground stamp holds for 255ms, follows its identity and hands back the board at 850ms', () => {
  const { id, board, tiles, fx, parent, draw, onTrayFlight } = placementFixture();
  const opening = draw(0);
  expect(opening.find(t => t.id === id)?.booster).toBeUndefined();
  const peak = draw(310.25);
  expect(peak.find(t => t.id === id)?.alpha).toBe(0);
  const hero = fx.root.getChildByLabel('arrival-hero')!;
  expect(hero.visible).toBe(true);
  expect(fx.emphasis).toBe(1);
  expect(fx.root.getChildByLabel('arrival-gold-fan')?.visible).toBe(true);
  const before = hero.position.clone();
  const moved = tiles.map(t => t.id === id ? { ...t, x: 2, y: 1.5 } : t);
  fx.update({board},moved,parent,BAUBLE_PERSPECTIVE,false,255);
  expect(hero.position.x).toBeLessThan(before.x);
  expect(hero.position.y).toBeLessThan(before.y);
  fx.update({board},moved,parent,BAUBLE_PERSPECTIVE,false,283.75);
  expect(fx.root.visible).toBe(true);
  expect(fx.update({board},moved,parent,BAUBLE_PERSPECTIVE,false,1)).toBe(moved);
  expect(fx.root.visible).toBe(false);
  const ink = fx.root.getChildByLabel('booster-arrival-glint') as Graphics;
  expect(ink.context.batchMode).toBe('no-batch');
  const paint = vi.spyOn(ink,'clear');
  for (let i=0;i<60;i++) expect(draw(16)).toBe(tiles);
  expect(onTrayFlight).toHaveBeenCalledTimes(1);
  expect(onTrayFlight).toHaveBeenCalledWith(5);
  expect(paint).not.toHaveBeenCalled();
  fx.root.destroy({children:true});
  parent.destroy();
});

test('each kind has its own pose through a steady 1.82× peak and reduced motion holds the frame at native size', () => {
  const kinds = ['bomb','color-sweep','crossburst'] as const;
  expect(new Set(kinds.map(kind => arrivalPose(kind,500,false).rotation)).size).toBe(3);
  for (const kind of kinds) {
    for (const age of [365,500,665]) expect(arrivalPose(kind,age,false).scale).toBeCloseTo(1.82);
    for (const age of [0,150,500,720]) expect(arrivalPose(kind,age,true)).toMatchObject({ scale: 1, rotation: 0, lift: 0 });
    expect(arrivalPose(kind,500,true).light).toBe(1);
  }
  const { draw, fx, tiles } = placementFixture();
  draw(662,true);
  expect(fx.root.getChildByLabel('arrival-gold-fan')?.visible).toBe(true);
  expect(draw(1,true)).toBe(tiles);
  expect(fx.root.visible).toBe(false);
  fx.root.destroy({children:true});
});

test('arrival body, star and clamp follow an enlarged board through hero and seating', () => {
  for (const age of [400, 760]) {
    const plain = placementFixture(), fitted = placementFixture();
    const scale = 386 / 360;
    fitted.parent.scale.set(scale);
    plain.draw(age);
    fitted.draw(age);
    for (const label of ['arrival-hero', 'arrival-star']) {
      const before = plain.fx.root.getChildByLabel(label)!;
      const after = fitted.fx.root.getChildByLabel(label)!;
      expect(after.scale.x).toBeCloseTo(before.scale.x * scale);
      expect(after.x - fitted.parent.x).toBeCloseTo((before.x - plain.parent.x) * scale);
      expect(after.y - fitted.parent.y).toBeCloseTo((before.y - plain.parent.y) * scale);
    }
    for (const fixture of [plain, fitted]) {
      fixture.fx.root.destroy({ children: true });
      fixture.parent.destroy();
    }
  }
});

test('drag, removal, pause and disposal release a live spotlight without replaying it', () => {
  for (const reason of ['swipe','removed','pause']) {
    const { id, board, tiles, fx, parent, draw } = placementFixture();
    draw(430);
    if (reason === 'swipe') {
      fx.update({ board,preview:{shift:{axis:'row',index:5,offset:1},offset:.45} },tiles,parent,BAUBLE_PERSPECTIVE,false,16);
    } else if (reason === 'removed') {
      fx.update({ board },tiles.filter(t=>t.id!==id),parent,BAUBLE_PERSPECTIVE,false,16);
    } else fx.cancel();
    expect(draw(16)).toBe(tiles);
    expect(fx.root.visible).toBe(false);
    expect(fx.emphasis).toBe(0);
    fx.root.destroy({children:true});
    expect(Texture.WHITE.destroyed).toBe(false);
    parent.destroy();
  }
});

test('a later award waits for the active hero and only takes over if its piece still exists', () => {
  const state=createCampaignAttempt(3);
  const result=attemptCampaignShift(state,{axis:'row',index:1,offset:-1});
  let board=state.board;
  for (const event of result.events) {
    const after=applyEvent(board,event);
    const earned=event.added.find(p=>p.booster);
    if (earned) {
      const survivor=board.cells.find(id=>id && after.pieces[id])!;
      const unmarked=board.pieces[survivor];
      const marked={...unmarked,booster:'bomb' as const};
      const onTrayFlight = vi.fn();
      const onLand = vi.fn();
      const fx=new BoosterArrivalFx(art,{id:survivor,kind:'bomb'},undefined,onTrayFlight,onLand);
      const parent=new Container();
      const mixed={...board,pieces:{...board.pieces,[survivor]:marked}};
      const frame={board:mixed,transition:{event,after,progress:.25}};
      const first=fx.update(frame,projectTiles(frame),parent,BAUBLE_PERSPECTIVE,false,400);
      expect(first.find(t=>t.id===survivor)?.alpha).toBe(0);
      expect(first.find(t=>t.id===earned.id)?.alpha).toBe(1);
      expect(fx.presenting(survivor)).toBe(true);
      expect(fx.presenting(earned.id)).toBe(false);
      const settled={board:{...after,pieces:{...after.pieces,[survivor]:marked}}};
      const second=fx.update(settled,projectTiles(settled),parent,BAUBLE_PERSPECTIVE,false,600);
      expect(second.find(t=>t.id===survivor)?.alpha).toBe(1);
      expect(second.find(t=>t.id===earned.id)?.alpha).toBe(0);
      expect(onTrayFlight).toHaveBeenCalledTimes(1);
      expect(onLand).toHaveBeenCalledTimes(1);
      fx.update(settled,projectTiles(settled),parent,BAUBLE_PERSPECTIVE,false,525);
      expect(onLand).toHaveBeenCalledTimes(2);
      fx.root.destroy({children:true});
      parent.destroy();
      return;
    }
    board=after;
  }
  throw new Error('Expected an earned booster');
});
