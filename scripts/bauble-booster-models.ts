import {
  BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Group, LatheGeometry, Mesh,
  MeshPhysicalMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import type { BoosterKind } from '../src/domain/boosters';

const TURN = Math.PI * 2;

/** +Y goes to the top of the stamp, +Z faces the production bake camera. */
export function sculptBooster(kind: BoosterKind) {
  const ceramic = new MeshPhysicalMaterial({ roughness: .31, clearcoat: .5, clearcoatRoughness: .25 });
  const gold = new MeshPhysicalMaterial({ color: 0xc98b35, roughness: .32, metalness: .16, clearcoat: .42 });
  const cream = new MeshPhysicalMaterial({ color: 0xe9ca9e, roughness: .32, clearcoat: .36 });
  const model = new Group();
  const add = (geometry: BufferGeometry, material: MeshPhysicalMaterial | MeshPhysicalMaterial[]) => {
    const mesh = new Mesh(geometry, material);
    model.add(mesh);
    return mesh;
  };
  const oval = (material: MeshPhysicalMaterial, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = add(new SphereGeometry(1, 28, 16), material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
  };

  if (kind === 'bomb') {
    // The lower roll is part of the continuous lathed profile, with a tucked foot under it.
    const profile = [
      [0, -24], [14, -24], [20, -23], [23.5, -20.5], [26.3, -17.5], [27, -13.2],
      [26.1, -9.5], [22.8, -6.9], [20.4, -4.4], [18.5, 1], [16.4, 8],
      [13, 14], [8, 18], [3, 19.2], [0, 19.2],
    ].map(([radius, y]) => new Vector3(radius, y, 0));
    const rounds = new CatmullRomCurve3(profile).getPoints(72);
    const bell = add(new LatheGeometry(rounds.map(({ x, y }) => new Vector2(Math.max(0, x), y)), 64), ceramic);
    bell.scale.z = .79;
    oval(gold, 0, 18.5, 2, 8.6, 3.7, 6.9);
    const wickEnd = new Vector3(6.7, 26.4, 5);
    const wick = new CatmullRomCurve3([new Vector3(-1, 19.8, 2), new Vector3(.3, 23.8, 3),
      new Vector3(3.2, 26.5, 4), wickEnd]);
    add(new TubeGeometry(wick, 24, 2.45, 12, false), gold);
    oval(gold, wickEnd.x, wickEnd.y, wickEnd.z, 3.5, 3.5, 3.5);
  } else if (kind === 'crossburst') {
    add(crossBody(), ceramic);
    oval(cream, 0, 23.7, 1.8, 8.3, 3.8, 6);
    const eye = add(new TorusGeometry(3.2, 1.55, 12, 24), cream);
    eye.position.set(0, 26.9, 2);
  } else {
    add(spiralBody(), [ceramic, cream]);
    oval(cream, 0, 21.1, 1.2, 9.4, 4.7, 8.8);
    oval(cream, 0, 25.3, 1.2, 5.4, 3.2, 5.2);
  }
  return { model, ceramic };
}

function crossBody(): BufferGeometry {
  const armRadius = 10.6;
  const armHalfLength = 16.4;
  const fillet = 8.8;
  const depthScale = .98;
  // Two perpendicular capsules with a smooth union form one continuous ceramic body.
  const surface = (x: number, y: number, z: number) => {
    const depth = z / depthScale;
    const horizontal = Math.hypot(Math.max(0, Math.abs(x) - armHalfLength), y, depth);
    const vertical = Math.hypot(x, Math.max(0, Math.abs(y) - armHalfLength), depth);
    const blend = Math.max(0, fillet - Math.abs(horizontal - vertical)) / fillet;
    return Math.min(horizontal, vertical) - armRadius - fillet * blend * blend / 4;
  };
  // Find the surface once along each ray from the sculpt's center. Field normals
  // keep the glazing smooth through the joins and across the sampling seam.
  const geometry = new SphereGeometry(1, 96, 64);
  const { position, normal } = geometry.attributes;
  const gradient = new Vector3();
  const step = .02;
  for (let i = 0; i < position.count; i++) {
    const dx = position.getX(i), dy = position.getY(i), dz = position.getZ(i);
    let inside = 0, outside = 32;
    for (let iteration = 0; iteration < 16; iteration++) {
      const radius = (inside + outside) / 2;
      if (surface(dx * radius, dy * radius, dz * radius) < 0) inside = radius;
      else outside = radius;
    }
    const x = dx * inside, y = dy * inside, z = dz * inside;
    gradient.set(
      surface(x + step, y, z) - surface(x - step, y, z),
      surface(x, y + step, z) - surface(x, y - step, z),
      surface(x, y, z + step) - surface(x, y, z - step),
    ).normalize();
    position.setXYZ(i, x, y - 2, z + 2.3);
    normal.setXYZ(i, gradient.x, gradient.y, gradient.z);
  }
  return geometry;
}

function spiralBody(): BufferGeometry {
  const lobes = 4;
  const sector = 28;
  const rows = 52;
  const columns = lobes * sector;
  const positions: number[] = [];
  const indices: [number[], number[]] = [[], []];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const body = Math.max(.002, Math.sin(Math.PI * t) ** .68);
    const twist = -.92 * Math.cos(Math.PI * t) + .11;
    for (let column = 0; column < columns; column++) {
      const seamDistance = Math.cos(TURN * column / sector);
      const groove = (.5 + .5 * seamDistance) ** 3;
      const radius = 26 * body * (1.035 - .14 * groove) * (1.08 - .20 * t);
      const theta = column / columns * TURN + twist;
      positions.push(radius * Math.sin(theta), -25 + 48 * t, radius * Math.cos(theta) * .85);
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const a = row * columns + column;
      const b = row * columns + (column + 1) % columns;
      const stripe = column % sector;
      // The cream material shares the trough's surface and normals with the ceramic lobes.
      const material = stripe < 2 || stripe >= sector - 2 ? 1 : 0;
      indices[material].push(a, b, b + columns, a, b + columns, a + columns);
    }
  }
  const geometry = smoothMesh(positions, indices.flat());
  geometry.addGroup(0, indices[0].length, 0);
  geometry.addGroup(indices[0].length, indices[1].length, 1);
  return geometry;
}

function smoothMesh(positions: number[], indices: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
