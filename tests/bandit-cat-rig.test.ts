import { readFile } from 'node:fs/promises';
import { CanvasSource, CanvasTextMetrics, Text, Texture } from 'pixi.js';
import { Box3, NeutralToneMapping, Texture as ModelTexture, Vector3, type Mesh, type Scene, type SkinnedMesh, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, expect, test, vi } from 'vitest';
import { createCampaignAttempt } from '../src/domain';
import { BaubleCampaignHud } from '../src/presentation/BaubleCampaignHud';
import { BanditCatRig, CAT_CONTROLS } from '../src/presentation/BanditCatRig';
import { BanditCatAnimation, catIdleClip, CAT_IDLE_PERIOD_MS } from '../src/presentation/BanditCatAnimation';
import { BanditCatLayer, CAT_ATLAS_HEIGHT, CAT_ATLAS_WIDTH } from '../src/presentation/BanditCatLayer';
import { PolarArt, type AssetSpec } from '../src/presentation/PolarArt';

async function model() {
  const file = await readFile('public/assets/bauble-bandit/cat-rig.glb');
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  // Real geometry, skin and material parsing; browser evidence verifies PNG decode/rendering.
  const loader = new GLTFLoader().register(() => ({ name: 'cpu-test-atlas', loadTexture: async () => new ModelTexture() }));
  return { file, gltf: await loader.parseAsync(bytes, '') };
}
afterEach(() => vi.restoreAllMocks());

test('bundles a bounded volumetric skin with one opaque RGB atlas and no external assets or cutout opacity', async () => {
  const { file, gltf } = await model();
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  expect(file.length).toBeLessThan(4_000_000);
  expect(json.images).toHaveLength(1);
  expect(json.images[0].uri).toBeUndefined();
  expect(json.materials.every((material: { alphaMode?: string }) => !material.alphaMode || material.alphaMode === 'OPAQUE')).toBe(true);
  const imageView = json.bufferViews[json.images[0].bufferView];
  const binStart = 20 + file.readUInt32LE(12) + 8;
  expect(file[binStart + imageView.byteOffset + 25]).toBe(2); // PNG RGB, no alpha channel.
  expect(json.buffers.every((buffer: { uri?: string }) => !buffer.uri)).toBe(true);
  expect(json.materials).toHaveLength(12);
  expect(json.skins).toHaveLength(1);
  const rig = new BanditCatRig(gltf.scene);
  const meshes = rig.root.getObjectsByProperty('isSkinnedMesh', true) as SkinnedMesh[];
  expect(meshes).toHaveLength(12);
  let triangles = 0, blends = 0;
  for (const mesh of meshes) {
    triangles += mesh.geometry.index!.count / 3;
    const weights = mesh.geometry.getAttribute('skinWeight');
    for (let i = 0; i < weights.count; i++) {
      expect(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)).toBeCloseTo(1, 4);
      if (weights.getY(i) > 0) blends++;
    }
  }
  expect(blends).toBeGreaterThan(200);
  expect(triangles).toBeLessThan(80_000);
  const bounds = new Box3().setFromObject(rig.root);
  expect(bounds.getSize(new Vector3()).z).toBeGreaterThan(1.2);
  expect(bounds.min.y).toBeGreaterThan(-.06);
  expect(bounds.max.y).toBeLessThan(2.82);
  rig.dispose();
});

test('anatomical bones move their descendants and all authored transforms reset exactly', async () => {
  const rig = new BanditCatRig((await model()).gltf.scene);
  for (const name of CAT_CONTROLS) expect('isBone' in rig.controls[name]).toBe(true);
  expect(rig.controls['paw.R'].parent).toBe(rig.controls['forearm.R']);
  expect(rig.controls['tail.06'].parent).toBe(rig.controls['tail.05']);
  expect(rig.controls['blink.L'].parent).toBe(rig.controls['eye.L']);
  rig.root.updateMatrixWorld(true);
  const paw = rig.controls['paw.R'].getWorldPosition(new Vector3());
  const tail = rig.controls['tail.06'].getWorldPosition(new Vector3());
  rig.pose({ 'arm.R': { rotation: [.1, 0, -.2] }, 'tail.02': { rotation: [0, 0, .2] }, head: { rotation: [0, .2, 0] } });
  expect(rig.controls['paw.R'].getWorldPosition(new Vector3()).distanceTo(paw)).toBeGreaterThan(.1);
  expect(rig.controls['tail.06'].getWorldPosition(new Vector3()).distanceTo(tail)).toBeGreaterThan(.1);
  rig.reset(); rig.root.updateMatrixWorld(true);
  expect(rig.controls['paw.R'].getWorldPosition(new Vector3()).distanceTo(paw)).toBeLessThan(1e-8);
  expect(rig.controls['tail.06'].getWorldPosition(new Vector3()).distanceTo(tail)).toBeLessThan(1e-8);
  for (const [name, rest] of rig.rest) {
    expect(rig.controls[name].position.equals(rest.position)).toBe(true);
    expect(rig.controls[name].quaternion.equals(rest.quaternion)).toBe(true);
    expect(rig.controls[name].scale.equals(rest.scale)).toBe(true);
  }
  rig.dispose();
});

test('the proof clip is periodic and stops at rest or when reduced motion changes', async () => {
  expect(catIdleClip(100)).toEqual({});
  expect(catIdleClip(2320)['blink.L']?.scale?.[1]).toBeCloseTo(.04);
  expect(catIdleClip(2320 + CAT_IDLE_PERIOD_MS)).toEqual(catIdleClip(2320));
  const rig = new BanditCatRig((await model()).gltf.scene);
  const animation = new BanditCatAnimation(rig);
  for (let i = 0; i < 145; i++) animation.update(16, false);
  expect(rig.controls['blink.R'].scale.y).toBeLessThan(.2);
  const unchanged = rig.controls['tail.04'].quaternion.clone();
  expect(animation.update(0, false)).toBe(false);
  expect(rig.controls['tail.04'].quaternion.equals(unchanged)).toBe(true);
  expect(animation.update(16, true)).toBe(true);
  expect(rig.controls['blink.R'].scale.y).toBe(1);
  expect(animation.update(100, true)).toBe(false);
  animation.reset();
  for (let i = 0; i < 100; i++) expect(animation.update(16, false)).toBe(i === 0);
  rig.dispose();
});

test('the atlas shares one source, sleeps at rest, bounds uploads and disposes resources once', async () => {
  const source = new CanvasSource({ resource: { width: 360, height: 360 + CAT_ATLAS_HEIGHT } as HTMLCanvasElement });
  const upload = vi.spyOn(source, 'update');
  const render = vi.fn();
  const renderer = { toneMapping: NeutralToneMapping, toneMappingExposure: 1.12,
    setScissorTest: vi.fn(), setViewport: vi.fn(), setScissor: vi.fn(), render };
  let healthy = true;
  const rig = new BanditCatRig((await model()).gltf.scene);
  const layer = new BanditCatLayer(renderer as unknown as WebGLRenderer, source, rig, () => healthy);
  expect(layer.texture.source).toBe(source);
  layer.update(0, false);
  expect(renderer.toneMapping).toBe(NeutralToneMapping);
  expect(renderer.toneMappingExposure).toBe(1.12);
  expect(renderer.setViewport).toHaveBeenLastCalledWith(0, 0, CAT_ATLAS_WIDTH, CAT_ATLAS_HEIGHT);
  const scene = render.mock.calls[0][0] as Scene;
  const geometries = new Set<Mesh['geometry']>();
  scene.traverse(node => { if ('isMesh' in node) geometries.add((node as Mesh).geometry); });
  const disposed = [...geometries].map(geometry => vi.spyOn(geometry, 'dispose'));
  const skeletons = new Set((rig.root.getObjectsByProperty('isSkinnedMesh', true) as SkinnedMesh[]).map(mesh => mesh.skeleton));
  const boneTextures = [...skeletons].map(skeleton => {
    skeleton.computeBoneTexture();
    return vi.spyOn(skeleton.boneTexture!, 'dispose');
  });
  const maps = new Set<ModelTexture>();
  for (const mesh of rig.root.getObjectsByProperty('isSkinnedMesh', true) as SkinnedMesh[]) {
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if ('map' in material && material.map instanceof ModelTexture) maps.add(material.map);
    }
  }
  const atlasDisposals = [...maps].map(texture => vi.spyOn(texture, 'dispose'));
  const total = render.mock.calls.length;
  for (let i = 0; i < 100; i++) layer.update(16, false);
  expect(render).toHaveBeenCalledTimes(total);
  for (let i = 0; i < 420; i++) layer.update(16, false);
  expect(render.mock.calls.length).toBeLessThan(36);
  expect(upload).toHaveBeenCalledTimes(render.mock.calls.length);
  const reducedStart = render.mock.calls.length;
  for (let i = 0; i < 600; i++) layer.update(16, true);
  expect(render.mock.calls.length - reducedStart).toBe(1);
  healthy = false;
  expect(layer.update(16, false)).toBe(false);
  healthy = true;
  layer.detach(); layer.invalidate(); layer.update(16, true);
  expect(layer.texture.source).toBe(source);
  layer.destroy(); rig.dispose();
  for (const dispose of disposed) expect(dispose).toHaveBeenCalledTimes(1);
  for (const dispose of boneTextures) expect(dispose).toHaveBeenCalledTimes(1);
  for (const dispose of atlasDisposals) expect(dispose).toHaveBeenCalledTimes(1);
  source.destroy();
});

test('cat render failure latches fallback and the HUD retains its tree, logo, goals and footprint', async () => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text, style) => ({
    width: text.length * Number(style.fontSize) * .55, height: Number(style.fontSize),
  } as ReturnType<typeof CanvasTextMetrics.measureText>));
  const source = new CanvasSource({ resource: { width: 360, height: 654 } as HTMLCanvasElement });
  const render = vi.fn(() => { throw new Error('test renderer failure'); });
  const renderer = { setScissorTest() {}, setViewport() {}, setScissor() {}, render };
  const layer = new BanditCatLayer(renderer as unknown as WebGLRenderer, source, new BanditCatRig((await model()).gltf.scene), () => true);
  expect(layer.update(16, false)).toBe(false);
  expect(layer.update(100, false)).toBe(false);
  expect(render).toHaveBeenCalledTimes(1);
  const assets = ['bandit_tree', 'tile_shadow_soft', 'companion_bandit', 'piece_red'].map(id =>
    ({ id, file: '', width: 1, height: 1, anchor: [.5, .5] }) satisfies AssetSpec);
  const art = new PolarArt({ version: 1, nominalDensity: 1, assets }, Object.fromEntries(assets.map(({ id }) => [id, Texture.WHITE])));
  const update = vi.fn(() => true);
  const hud = new BaubleCampaignHud(createCampaignAttempt(1), art, undefined, { texture: Texture.WHITE, update });
  const cat = hud.root.getChildByLabel('campaign-cat-3d', true)!;
  const fallback = hud.root.getChildByLabel('campaign-cat-fallback', true)!;
  expect(cat.width).toBe(203); expect(cat.height).toBeCloseTo(165.4);
  expect(cat.parent).toBe(fallback.parent);
  expect(cat.parent!.getChildIndex(cat)).toBeGreaterThan(cat.parent!.getChildIndex(fallback));
  hud.updateMascot(16, true, true);
  expect(cat.visible).toBe(true); expect(fallback.visible).toBe(false);
  hud.updateMascot(16, true, false);
  expect(cat.visible).toBe(false); expect(fallback.visible).toBe(true);
  expect(hud.root.getChildByLabel('campaign-level') as Text).toHaveProperty('text', 'Level 1');
  hud.root.destroy({ children: true }); layer.destroy(); source.destroy();
});
