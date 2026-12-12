import { Matrix4, Object3D, type InstancedMesh, type Material, type Mesh, type MeshBasicMaterial, type MeshPhongMaterial,
  type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { DEFAULT_COLORS } from '../src/domain';
import { BOOSTER_KINDS } from '../src/domain/boosters';
import { BAUBLE_ASSETS, BAKED_CAMPAIGN_MATERIALS } from '../src/presentation/BaubleBanditArt';
import { createBaubleBoard3D, placeBaubleBoardPoint } from '../src/presentation/BaubleBoard3D';
import { bakedBaubleContactPaint, roundBaubleGeometry, roundBaublePaintAtlas } from '../src/presentation/BaubleBoard3DArt';
import { GAME_LAYOUT } from '../src/presentation/layout';
import { addSoftboxReflection, placeBaubleStudioLights } from './bauble-bake-lighting';
import { sculptBooster } from './bauble-booster-models';

type Frame = { x: number; y: number; w: number; h: number };
type Manifest = {
  density: number;
  center: { x: number; y: number };
  tilt: number[];
  frames: Record<string, Frame>;
  boosterFrames: Record<string, Frame>;
};

// The offline compositor uses the original body batch, render rig, and camera.
type BakeRig = {
  renderer: WebGLRenderer;
  canvas: HTMLCanvasElement;
  scene: Scene;
  camera: PerspectiveCamera;
  tray: Mesh;
  body: {
    mesh: InstancedMesh<ReturnType<typeof roundBaubleGeometry>, MeshPhongMaterial>;
    add(pose: Object3D, alpha: number, colorIndex: number): void;
    upload(): void;
  };
  shadow: {
    mesh: InstancedMesh<ReturnType<typeof roundBaubleGeometry>, MeshBasicMaterial>;
    add(pose: Object3D, alpha: number): void;
    upload(): void;
  };
};

function sheetFor(frames: Frame[]): HTMLCanvasElement {
  const atlas = document.createElement('canvas');
  atlas.width = Math.max(...frames.map(frame => frame.x + frame.w));
  atlas.height = Math.max(...frames.map(frame => frame.y + frame.h));
  return atlas;
}

async function bakeOrnaments(): Promise<{ board: string; boosters: string }> {
  const response = await fetch(new URL(BAUBLE_ASSETS + 'baked/manifest.json', window.location.origin));
  if (!response.ok) throw new Error('Baked campaign manifest could not load.');
  const { density, center, tilt, frames, boosterFrames }: Manifest = await response.json();
  const bodyCells = DEFAULT_COLORS.flatMap((color, colorIndex) => tilt.map((angle, angleIndex) => ({
    angle, colorIndex, frame: frames[`body-${color}-${angleIndex}`],
  })));
  if (bodyCells.length !== 45 || bodyCells.some(({ frame }) => !frame)) throw new Error('Expected all 45 registered body cells.');

  const layer = createBaubleBoard3D();
  if (!layer) throw new Error('Offline bake requires WebGL 2.');
  const { renderer, canvas, scene, camera, tray, body, shadow } = layer as unknown as BakeRig;
  const keyDirection = placeBaubleStudioLights(scene, camera);
  const originalGeometry = body.mesh.geometry;
  const originalPaint = body.mesh.material.map;
  const geometry = roundBaubleGeometry();
  const paint = roundBaublePaintAtlas();
  const contactPaint = bakedBaubleContactPaint();
  const originalContactPaint = shadow.mesh.material.map;
  geometry.setAttribute('instancePaint', originalGeometry.getAttribute('instancePaint'));
  body.mesh.geometry = geometry;
  body.mesh.material.map = paint;
  shadow.mesh.material.map = contactPaint;
  body.mesh.material.specular.setHex(0x2a2520);
  body.mesh.material.shininess = 38;
  addSoftboxReflection(body.mesh.material, keyDirection);

  const edge = GAME_LAYOUT.board.width;
  const atlas = sheetFor([...bodyCells.map(({ frame }) => frame), frames.shadow]);
  const boosters = sheetFor(Object.values(boosterFrames));
  const boardOutput = atlas.getContext('2d')!;
  const boosterOutput = boosters.getContext('2d')!;
  const pose = new Object3D();
  const facing = new Matrix4();
  placeBaubleBoardPoint(pose.position, edge / 2, edge / 2, 0);
  facing.lookAt(camera.position, pose.position, camera.up);
  const capture = (output: CanvasRenderingContext2D, { x, y, w, h }: Frame) =>
    output.drawImage(canvas, center.x * density - w / 2, center.y * density - h / 2, w, h, x, y, w, h);

  try {
    tray.visible = false;
    renderer.setPixelRatio(density);
    renderer.setSize(edge, edge, false);
    renderer.setViewport(0, 0, edge, edge);
    renderer.setScissor(0, 0, edge, edge);
    for (const { angle, colorIndex, frame } of bodyCells) {
      pose.quaternion.setFromRotationMatrix(facing);
      pose.rotateX(angle);
      body.add(pose, 1, colorIndex);
      body.upload();
      renderer.render(scene, camera);
      body.mesh.count = 0;
      capture(boardOutput, frame);
    }
    pose.rotation.set(0, 0, 0);
    shadow.add(pose, 1);
    shadow.upload();
    renderer.render(scene, camera);
    shadow.mesh.count = 0;
    capture(boardOutput, frames.shadow);

    pose.quaternion.setFromRotationMatrix(facing);
    for (const kind of BOOSTER_KINDS) {
      const { model, ceramic } = sculptBooster(kind);
      ceramic.roughness = .38;
      ceramic.clearcoatRoughness = .37;
      addSoftboxReflection(ceramic, keyDirection);
      model.position.copy(pose.position);
      model.quaternion.copy(pose.quaternion);
      scene.add(model);
      try {
        for (const color of DEFAULT_COLORS) {
          ceramic.color.setHex(BAKED_CAMPAIGN_MATERIALS[color].body);
          renderer.render(scene, camera);
          capture(boosterOutput, boosterFrames[`booster-${kind}-${color}-2`]);
        }
      } finally {
        scene.remove(model);
        const materials = new Set<Material>();
        model.traverse(object => {
          if (!('geometry' in object) || !('material' in object)) return;
          const mesh = object as Mesh;
          mesh.geometry.dispose();
          for (const material of [mesh.material].flat()) materials.add(material);
        });
        for (const material of materials) material.dispose();
      }
    }
    return { board: atlas.toDataURL('image/png'), boosters: boosters.toDataURL('image/png') };
  } finally {
    body.mesh.geometry = originalGeometry;
    body.mesh.material.map = originalPaint;
    shadow.mesh.material.map = originalContactPaint;
    geometry.dispose();
    paint.dispose();
    contactPaint.dispose();
    layer.destroy();
  }
}

void bakeOrnaments().then(({ board, boosters }) => {
  const link = document.querySelector<HTMLAnchorElement>('#download')!;
  link.href = board;
  link.hidden = false;
  const boosterLink = document.querySelector<HTMLAnchorElement>('#download-boosters')!;
  boosterLink.href = boosters;
  boosterLink.hidden = false;
  document.querySelector('#status')!.textContent = '45 bauble bodies, 27 booster bodies and the contact shadow rendered.';
  Object.assign(window, { softCutBodyPng: board, boosterPng: boosters });
}).catch(error => {
  document.querySelector('#status')!.textContent = String(error);
  console.error(error);
});
