import { Euler, Quaternion, Texture, Vector3, type BufferGeometry, type Material, type Mesh, type Object3D, type Skeleton, type SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Stable authored channels. Local Y is up; origin is fixed at ground center.
 * Rest transforms come from the bundled GLB, built by cat-authoring/build_cat.py.
 */
export const CAT_CONTROLS = [
  'body', 'neck', 'head', 'ear.L', 'ear.R', 'eye.L', 'eye.R', 'blink.L', 'blink.R',
  'brow.L', 'brow.R', 'arm.L', 'arm.R', 'forearm.L', 'forearm.R', 'paw.L', 'paw.R',
  'tail.01', 'tail.02', 'tail.03', 'tail.04', 'tail.05', 'tail.06',
] as const;
export type CatControl = typeof CAT_CONTROLS[number];
export type CatPose = Partial<Record<CatControl, {
  rotation?: readonly [number, number, number];
  scale?: readonly [number, number, number];
}>>;
type Rest = { position: Vector3; quaternion: Quaternion; scale: Vector3 };

export async function loadBanditCatRig(): Promise<BanditCatRig> {
  const response = await fetch(`${import.meta.env.BASE_URL}assets/bauble-bandit/cat-rig.glb`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Cat model could not load');
  const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
  return new BanditCatRig(gltf.scene);
}

/** Model ownership and reset only. Clips and campaign lifecycle live elsewhere. */
export class BanditCatRig {
  readonly controls = {} as Record<CatControl, Object3D>;
  readonly rest = new Map<CatControl, Rest>();
  private readonly geometries = new Set<BufferGeometry>();
  private readonly materials = new Set<Material>();
  private readonly skeletons = new Set<Skeleton>();
  private readonly textures = new Set<Texture>();
  private readonly bitmaps = new Set<ImageBitmap>();
  private readonly offset = new Quaternion();
  private readonly euler = new Euler();
  private disposed = false;

  constructor(readonly root: Object3D) {
    root.traverse(node => {
      if (!('isMesh' in node)) return;
      const mesh = node as Mesh;
      if ('isSkinnedMesh' in mesh) this.skeletons.add((mesh as SkinnedMesh).skeleton);
      this.geometries.add(mesh.geometry);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        this.materials.add(material);
        if ('map' in material && material.map instanceof Texture) {
          this.textures.add(material.map);
          const image = material.map.source.data;
          if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) this.bitmaps.add(image);
        }
      }
    });
    for (const name of CAT_CONTROLS) {
      // GLTFLoader sanitizes dots. Restore the authored names for the channel map.
      const control = root.getObjectByName(name) ?? root.getObjectByName(name.replaceAll('.', ''));
      if (!control) { this.dispose(); throw new Error('Missing cat control: ' + name); }
      control.name = name;
      this.controls[name] = control;
      this.rest.set(name, { position: control.position.clone(), quaternion: control.quaternion.clone(), scale: control.scale.clone() });
    }
    root.name = 'bandit-cat';
  }

  /** Rotations and scales are offsets from the authored rest pose. */
  pose(pose: CatPose): void {
    this.reset();
    for (const name of CAT_CONTROLS) {
      const value = pose[name], control = this.controls[name];
      if (value?.rotation) {
        this.euler.set(...value.rotation);
        control.quaternion.multiply(this.offset.setFromEuler(this.euler));
      }
      if (value?.scale) control.scale.set(
        control.scale.x * value.scale[0], control.scale.y * value.scale[1], control.scale.z * value.scale[2],
      );
    }
  }

  reset(): void {
    for (const [name, rest] of this.rest) {
      const control = this.controls[name];
      control.position.copy(rest.position); control.quaternion.copy(rest.quaternion); control.scale.copy(rest.scale);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    for (const image of this.bitmaps) image.close();
    for (const skeleton of this.skeletons) skeleton.dispose();
    this.root.clear();
  }
}
