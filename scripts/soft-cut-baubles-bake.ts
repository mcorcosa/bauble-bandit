import { Matrix4, Object3D, type InstancedMesh, type Mesh, type MeshPhongMaterial,
  type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { DEFAULT_COLORS } from '../src/domain';
import { BAUBLE_ASSETS } from '../src/presentation/BaubleBanditArt';
import { createBaubleBoard3D, placeBaubleBoardPoint } from '../src/presentation/BaubleBoard3D';
import { roundBaubleGeometry, roundBaublePaintAtlas } from '../src/presentation/BaubleBoard3DArt';
import { GAME_LAYOUT } from '../src/presentation/layout';

type Frame = { x: number; y: number; w: number; h: number };
type Manifest = {
  density: number;
  center: { x: number; y: number };
  tilt: number[];
  frames: Record<string, Frame>;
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
};

async function bakeBodyCells(): Promise<string> {
  const response = await fetch(new URL(BAUBLE_ASSETS + 'baked/manifest.json', window.location.origin));
  if (!response.ok) throw new Error('Baked campaign manifest could not load.');
  const { density, center, tilt, frames }: Manifest = await response.json();
  const bodyCells = DEFAULT_COLORS.flatMap((color, colorIndex) => tilt.map((angle, angleIndex) => ({
    angle, colorIndex, frame: frames[`body-${color}-${angleIndex}`],
  })));
  if (bodyCells.length !== 45 || bodyCells.some(({ frame }) => !frame)) throw new Error('Expected all 45 registered body cells.');

  const layer = createBaubleBoard3D();
  if (!layer) throw new Error('Offline bake requires WebGL 2.');
  const { renderer, canvas, scene, camera, tray, body } = layer as unknown as BakeRig;
  const originalGeometry = body.mesh.geometry;
  const originalPaint = body.mesh.material.map;
  const geometry = roundBaubleGeometry();
  const paint = roundBaublePaintAtlas();
  geometry.setAttribute('instancePaint', originalGeometry.getAttribute('instancePaint'));
  body.mesh.geometry = geometry;
  body.mesh.material.map = paint;
  body.mesh.material.specular.setHex(0x3c3938);
  body.mesh.material.shininess = 32;

  const edge = GAME_LAYOUT.board.width;
  const atlas = document.createElement('canvas');
  atlas.width = Math.max(...bodyCells.map(({ frame }) => frame.x + frame.w));
  atlas.height = Math.max(...bodyCells.map(({ frame }) => frame.y + frame.h));
  const output = atlas.getContext('2d')!;
  const pose = new Object3D();
  const facing = new Matrix4();
  placeBaubleBoardPoint(pose.position, edge / 2, edge / 2, 0);
  facing.lookAt(camera.position, pose.position, camera.up);

  try {
    tray.visible = false;
    renderer.setPixelRatio(density);
    renderer.setSize(edge, edge, false);
    renderer.setViewport(0, 0, edge, edge);
    renderer.setScissor(0, 0, edge, edge);
    for (const { angle, colorIndex, frame: { x, y, w, h } } of bodyCells) {
      pose.quaternion.setFromRotationMatrix(facing);
      pose.rotateX(angle);
      body.add(pose, 1, colorIndex);
      body.upload();
      renderer.render(scene, camera);
      body.mesh.count = 0;
      output.drawImage(canvas, center.x * density - w / 2, center.y * density - h / 2, w, h, x, y, w, h);
    }
    return atlas.toDataURL('image/png');
  } finally {
    body.mesh.geometry = originalGeometry;
    body.mesh.material.map = originalPaint;
    geometry.dispose();
    paint.dispose();
    layer.destroy();
  }
}

void bakeBodyCells().then(url => {
  const link = document.querySelector<HTMLAnchorElement>('#download')!;
  link.href = url;
  link.hidden = false;
  document.querySelector('#status')!.textContent = 'All 45 body cells rendered.';
  Object.assign(window, { softCutBodyPng: url });
}).catch(error => {
  document.querySelector('#status')!.textContent = String(error);
  console.error(error);
});
