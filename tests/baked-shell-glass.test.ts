import { Graphics, Mesh, MeshGeometry, Sprite, Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import { attemptCampaignShift, createCampaignAttempt, DEFAULT_COLORS, type ResolutionEvent } from '../src/domain';
import { applyEvent, eventDuration } from '../src/application/PlaySession';
import { BlockerBreakPlayback, BLOCKER_STRESS_MS } from '../src/application/BlockerBreakPlayback';
import { BakedShellBreak } from '../src/presentation/BakedShellBreak';
import { BlockerBreakFx } from '../src/presentation/BlockerBreakFx';
import { BAUBLE_PERSPECTIVE } from '../src/presentation/BaubleBoardPerspective';

const textures = () => new Map(DEFAULT_COLORS.map(color => [`body-${color}-2`, Texture.WHITE]));

test('curved cuts partition the original atlas stamp and retain individually drawn meshes and bounded cascade sparks', () => {
  const opening = createCampaignAttempt(1);
  const turn = attemptCampaignShift(opening, { axis: 'row', index: 2, offset: 1 });
  const clear = turn.events.find(event => event.type === 'clear')!;
  const board = applyEvent(opening.board, turn.events[0]);
  const dense = { ...clear, cascade: 6, removed: Object.values(board.pieces) };
  const fx = new BakedShellBreak(textures(), 2.5);
  fx.update({ board, transition: { event: dense, after: board, progress: 150 / eventDuration(dense) } }, false);
  expect(fx.root.visible).toBe(true);
  const tile = fx.root.children[0];
  const fragments = tile.children.filter((child): child is Mesh => child instanceof Mesh);
  expect(fragments).toHaveLength(4);
  let area = 0;
  for (const fragment of fragments) {
    const geometry = fragment.geometry as MeshGeometry;
    expect(geometry.batchMode).toBe('no-batch');
    expect(fragment.texture).toBe(Texture.WHITE);
    for (let i = 0; i < geometry.indices.length; i += 3) {
      const [a, b, c] = geometry.indices.slice(i, i + 3).map(index => index * 2);
      const { uvs } = geometry;
      const triangle = ((uvs[b] - uvs[a]) * (uvs[c+1] - uvs[a+1]) -
        (uvs[b+1] - uvs[a+1]) * (uvs[c] - uvs[a])) / 2;
      expect(triangle).toBeGreaterThanOrEqual(-1e-8);
      area += triangle;
    }
  }
  expect(area).toBeCloseTo(1);
  const sparks = fx.root.children.flatMap(node => node.children).filter(node => node.label === 'baked-shell-spark' && node.visible);
  expect(sparks.length).toBe(72);
  fx.destroy();
});

test('projected frost opens at the impact while retaining the actual colored center and hiding flat ice faces', () => {
  const opening = createCampaignAttempt(1);
  const piece = { ...Object.values(opening.board.pieces)[0], locked: true };
  const event = { type: 'clear', removed: [piece], added: [], cascade: 1 } as unknown as ResolutionEvent;
  const model = new BlockerBreakPlayback();
  const ice = new BlockerBreakFx(model);
  model.start(opening.board, event);
  model.advance(BLOCKER_STRESS_MS - 1);
  ice.update(BAUBLE_PERSPECTIVE);
  const burst = ice.front.children.find(child => child.label === 'ice-break-burst')!;
  expect(burst.children.filter(child => child.visible).map(child => child.label)).toEqual(['projected-ice-edge-cracks']);
  model.advance(1);
  ice.update(BAUBLE_PERSPECTIVE);
  const chips = burst.children.filter(child => child.label === 'ice-hero');
  expect(chips).toHaveLength(6);
  for (const chip of chips) {
    expect(chip.children[0].visible).toBe(false);
    expect(chip.children[1].visible).toBe(false);
    expect(chip.getChildByLabel('projected-ice-chip')).toBeInstanceOf(Graphics);
    expect(chip.getChildByLabel('projected-ice-chip')?.visible).toBe(true);
  }
  const shells = new BakedShellBreak(textures(), 2.5);
  shells.update({ board: opening.board, transition: { event, after: opening.board, progress: 0 } }, false);
  const center = shells.root.getChildByLabel('baked-thawed-center', true) as Sprite;
  expect(center.visible).toBe(true);
  expect(center.texture).toBe(Texture.WHITE);
  expect(shells.cracking).toBe(false);
  shells.update({ board: opening.board, transition: { event, after: opening.board, progress: 1 } }, false);
  expect(shells.root.visible).toBe(false);
  shells.destroy();
  ice.destroy();
});
