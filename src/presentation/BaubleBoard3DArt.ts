import { DOMAdapter } from 'pixi.js';
import {
  BufferGeometry, CanvasTexture, Color, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, Path,
  Shape, SphereGeometry, SRGBColorSpace, Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEFAULT_COLORS } from '../domain';
import { BAUBLE_MATERIALS, BAKED_CAMPAIGN_MATERIALS, paintBaubleMarking, type BaublePalette } from './BaubleBanditArt';
import { COLLECTIBLE_STAR_POINTS } from './CollectibleStarArt';

const RADIUS = 23.8;
export const BAUBLE_BODY_Y = -1.4;
export const BAUBLE_TRAY_DEPTH = 8;
const PAINT_SCALE = 2.31;
const TAU = Math.PI * 2;

const CERAMIC_MATERIALS: BaublePalette = {
  red: { ...BAKED_CAMPAIGN_MATERIALS.red, body: 0xc7153b, paint: '#ff617d' },
  orange: { ...BAKED_CAMPAIGN_MATERIALS.orange, body: 0xeb6818, paint: '#ffb076' },
  yellow: { ...BAKED_CAMPAIGN_MATERIALS.yellow, body: 0xfab91d, paint: '#ffdf78' },
  green: { ...BAKED_CAMPAIGN_MATERIALS.green, body: 0x3e8034, paint: '#a1cd75' },
  blue: { ...BAKED_CAMPAIGN_MATERIALS.blue, body: 0x2d6daa, paint: '#78addb' },
  purple: { ...BAKED_CAMPAIGN_MATERIALS.purple, body: 0x994879, paint: '#ce91b7' },
  cyan: { ...BAKED_CAMPAIGN_MATERIALS.cyan, body: 0x22a29a, paint: '#8bddda' },
  pink: { ...BAKED_CAMPAIGN_MATERIALS.pink, body: 0xf49bc0, paint: '#ffd0e1' },
  gray: { ...BAKED_CAMPAIGN_MATERIALS.gray, body: 0x6c7277, paint: '#cbc7bd' },
};

function paintCanvas(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = DOMAdapter.get().createCanvas(width, height);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('Could not create bauble paint');
  paint(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function roundBaublePaintAtlas() {
  return baublePaintAtlas(CERAMIC_MATERIALS, true);
}

export function baublePaintAtlas(materials: BaublePalette = BAUBLE_MATERIALS, ceramic = false) {
  return paintCanvas(384, 384, ctx => {
    DEFAULT_COLORS.forEach((color, i) => {
      const material = materials[color];
      ctx.save();
      ctx.translate(i % 3 * 128, Math.floor(i / 3) * 128);
      ctx.beginPath();
      ctx.rect(0, 0, 128, 128);
      ctx.clip();
      const bodyColor = `#${material.body.toString(16).padStart(6, '0')}`;
      ctx.fillStyle = bodyColor;
      ctx.fillRect(0, 0, 128, 128);
      paintBaubleMarking(ctx, material, ceramic);
      // The cap and the inside of a broken shell sample an unprinted patch.
      ctx.fillStyle = ceramic ? bodyColor : material.lit;
      ctx.fillRect(4, 4, 16, 16);
      if (ceramic) {
        // The tiny cap catches the same softbox along its upper rolled edge.
        ctx.save();
        ctx.translate(10, 6);
        ctx.scale(1, .40);
        const capLight = ctx.createRadialGradient(0, 0, 0, 0, 0, 8);
        capLight.addColorStop(0, 'rgba(255,249,241,.74)');
        capLight.addColorStop(.52, 'rgba(255,249,241,.35)');
        capLight.addColorStop(1, 'rgba(255,249,241,0)');
        ctx.fillStyle = capLight;
        ctx.fillRect(-8, -8, 16, 16);
        ctx.restore();
      }
      ctx.restore();
    });
  });
}

export function baubleContactPaint() {
  return paintCanvas(64, 64, ctx => {
    const penumbra = ctx.createRadialGradient(35, 29, 0, 34, 32, 30);
    penumbra.addColorStop(0, 'rgba(85, 60, 43, .38)');
    penumbra.addColorStop(.48, 'rgba(104, 76, 57, .24)');
    penumbra.addColorStop(1, 'rgba(104, 76, 57, 0)');
    ctx.fillStyle = penumbra;
    ctx.fillRect(0, 0, 64, 64);
    const contact = ctx.createRadialGradient(26, 34, 0, 26, 34, 17);
    contact.addColorStop(0, 'rgba(82, 55, 37, .51)');
    contact.addColorStop(1, 'rgba(82, 55, 37, 0)');
    ctx.fillStyle = contact;
    ctx.fillRect(0, 0, 64, 64);
  });
}

/** A short contact core and one softer falloff away from the upper-left key. */
export function bakedBaubleContactPaint() {
  return paintCanvas(64, 64, ctx => {
    ctx.save();
    ctx.translate(37, 37);
    ctx.rotate(.3);
    ctx.scale(1, .76);
    const falloff = ctx.createRadialGradient(0, 0, 0, 0, 0, 23);
    falloff.addColorStop(0, 'rgba(77, 52, 33, .40)');
    falloff.addColorStop(.43, 'rgba(86, 62, 42, .25)');
    falloff.addColorStop(1, 'rgba(86, 62, 42, 0)');
    ctx.fillStyle = falloff;
    ctx.fillRect(-23, -23, 46, 46);
    ctx.restore();

    ctx.translate(29, 34);
    ctx.scale(1, .70);
    const contact = ctx.createRadialGradient(0, 0, 0, 0, 0, 16);
    contact.addColorStop(0, 'rgba(67, 45, 28, .75)');
    contact.addColorStop(.42, 'rgba(72, 49, 32, .50)');
    contact.addColorStop(1, 'rgba(72, 49, 32, 0)');
    ctx.fillStyle = contact;
    ctx.fillRect(-16, -16, 32, 32);
  });
}

export function baublePreviewLight() {
  return paintCanvas(64, 64, ctx => {
    const light = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
    light.addColorStop(0, 'rgba(255,255,255,.92)');
    light.addColorStop(.52, 'rgba(255,255,255,.68)');
    light.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 64, 64);
  });
}

function paintU(x: number): number { return (64 + x * PAINT_SCALE) / 128; }
function paintV(y: number): number { return 1 - (68 - y * PAINT_SCALE) / 128; }

export function baubleGeometry(): BufferGeometry {
  return withBaubleCap(new SphereGeometry(RADIUS, 24, 16));
}

/** Smooth ceramic authoring mesh at the original radius. */
export function roundBaubleGeometry(): BufferGeometry {
  return withBaubleCap(new SphereGeometry(RADIUS, 64, 40), true);
}

function withBaubleCap(body: BufferGeometry, ceramic = false): BufferGeometry {
  const { position, uv } = body.attributes;
  for (let i = 0; i < position.count; i++) uv.setXY(i, paintU(position.getX(i)), paintV(position.getY(i)));
  body.translate(0, BAUBLE_BODY_Y, 0);
  const capProfile = [[0, -3.2], [6.8, -3.2], [8, -2.35], [8.25, -1.2], [8.2, 1.4], [7.6, 2.55], [6.4, 3.15], [0, 3.15]];
  const cap = new LatheGeometry(capProfile.map(([x, y]) => new Vector2(x, y)), ceramic ? 40 : 16);
  for (let i = 0; i < cap.attributes.uv.count; i++) {
    const u = ceramic ? 12 + cap.attributes.position.getX(i) * .8 : 12;
    const v = ceramic ? 12 - cap.attributes.position.getY(i) * 1.7 : 12;
    cap.attributes.uv.setXY(i, u / 128, 1 - v / 128);
  }
  cap.rotateX(.31);
  cap.translate(0, 22.7, 5);
  const geometry = mergeGeometries([body, cap]);
  body.dispose();
  cap.dispose();
  geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
  return geometry;
}

function roundedTrayOutline(path: Path, edge: number, inset: number, radius: number): void {
  const far = edge - inset;
  path.moveTo(inset + radius, inset).lineTo(far - radius, inset).quadraticCurveTo(far, inset, far, inset + radius)
    .lineTo(far, far - radius).quadraticCurveTo(far, far, far - radius, far)
    .lineTo(inset + radius, far).quadraticCurveTo(inset, far, inset, far - radius)
    .lineTo(inset, inset + radius).quadraticCurveTo(inset, inset, inset + radius, inset);
}

export function trayGeometry(edge: number): ExtrudeGeometry {
  const shape = new Shape();
  roundedTrayOutline(shape, edge, 4, 16);
  return new ExtrudeGeometry(shape, { curveSegments: 6, depth: BAUBLE_TRAY_DEPTH, bevelEnabled: true, bevelSize: 1.8, bevelThickness: 1.1, bevelSegments: 2 });
}

export function trayLipGeometry(edge: number): BufferGeometry {
  const profile = [
    { inset: .9, rise: -1.2, color: 0xcbb093 },
    { inset: 1.5, rise: 5.2, color: 0xd8bc9e },
    { inset: 3.5, rise: 12.7, color: 0xe7cfaf },
    { inset: 6.4, rise: 17.4, color: 0xf0dcc0 },
    { inset: 10, rise: 18.4, color: 0xf2e2cc },
    { inset: 12.8, rise: 17.1, color: 0xead5b9 },
    { inset: 14.4, rise: 13.8, color: 0xd8bc9e },
    { inset: 15.6, rise: 8, color: 0xc1a080 },
    { inset: 16.8, rise: 3.8, color: 0xbaa084 },
    { inset: 18.6, rise: 1.4, color: 0xcdb298 },
    { inset: 21, rise: .45, color: 0xe0cbb3 },
    { inset: 23, rise: .12, color: 0xf2e4d3 },
  ];
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  let stride = 0;
  for (const { inset, rise, color } of profile) {
    const outline = new Path();
    roundedTrayOutline(outline, edge, inset, Math.max(5, 17 - inset * .55));
    const points = outline.getPoints(8).slice(0, -1);
    stride = points.length;
    const tone = new Color(color);
    // The shallow view compresses the far wall. Give its inner shoulder more
    // depth toward the deck so a returning bauble still rises against it.
    const farShoulder = Math.max(0, inset - 8) * .96;
    const halfSpan = edge / 2 - inset;
    for (const point of points) {
      const farSide = Math.max(0, (point.y - edge / 2) / halfSpan);
      positions.push(point.x, point.y - farShoulder * farSide, rise);
      colors.push(tone.r, tone.g, tone.b);
    }
  }
  for (let ring = 0; ring < profile.length - 1; ring++) for (let i = 0; i < stride; i++) {
    const a = ring * stride + i, b = ring * stride + (i + 1) % stride;
    indices.push(a, b, b + stride, a, b + stride, a + stride);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function starGeometry(radius: number, depth: number): ExtrudeGeometry {
  const points = COLLECTIBLE_STAR_POINTS.map(({ x, y }) => new Vector2(x * radius / 10, -y * radius / 10));
  const shape = new Shape();
  points.forEach((point, i) => {
    const enter = point.clone().lerp(points[(i + 9) % 10], .12);
    const exit = point.clone().lerp(points[(i + 1) % 10], .12);
    if (i === 0) shape.moveTo(enter.x, enter.y); else shape.lineTo(enter.x, enter.y);
    shape.quadraticCurveTo(point.x, point.y, exit.x, exit.y);
  });
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth, curveSegments: 3, bevelEnabled: true, bevelSegments: 1, bevelThickness: .55, bevelSize: .6 });
}

export function baubleFragments(count: 4 | 5) {
  const cuts = Array.from({ length: count }, (_, i) => TAU * i / count + .22 + (i % 3 - 1) * .17);
  return cuts.map((start, i) => {
    const end = cuts[i + 1] ?? cuts[0] + TAU;
    return shellFragment(start, end, i, (i + 1) % count, 5);
  });
}

function shellFragment(start: number, end: number, startCut: number, endCut: number, columns: number) {
  const angle = (start + end) / 2;
  const pivot = { x: 16 * Math.cos(angle), y: 16 * Math.sin(angle), z: 15 };
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
  const rows = 6;
  const step = columns + 1;
  const cut = (id: number, t: number) => t === 0 ? 0 : .10 * Math.sin(t * TAU + id * 1.9) + (id % 2 ? .11 : -.11) * t;

  function vertex(row: number, column: number, inner: boolean, wall = false): number {
    const t = row / rows, u = column / columns;
    const left = start + cut(startCut, t), right = end + cut(endCut, t);
    const theta = left + (right - left) * u;
    const phi = .035 + t * 1.74;
    const radius = RADIUS - (inner ? 1.7 : 0);
    const x = radius * Math.sin(phi) * Math.cos(theta), y = radius * Math.sin(phi) * Math.sin(theta);
    const z = radius * Math.cos(phi);
    const index = positions.length / 3;
    positions.push(x - pivot.x, y - pivot.y, z - pivot.z);
    if (inner || wall) uvs.push(12 / 128, 1 - 12 / 128); else uvs.push(paintU(x), paintV(y));
    const brightness = wall ? .87 : inner ? .48 : 1;
    colors.push(brightness, brightness, brightness);
    return index;
  }

  function quad(a: number, b: number, c: number, d: number, reverse: boolean): void {
    if (reverse) indices.push(a, c, b, a, d, c); else indices.push(a, b, c, a, c, d);
  }

  for (const inner of [false, true]) {
    const offset = positions.length / 3;
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) vertex(row, column, inner);
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const a = offset + row * step + column;
      quad(a, a + step, a + step + 1, a + 1, inner);
    }
  }

  const edges = [
    Array.from({ length: rows + 1 }, (_, row) => [row, 0]),
    Array.from({ length: columns + 1 }, (_, column) => [rows, column]),
    Array.from({ length: rows + 1 }, (_, row) => [rows - row, columns]),
    Array.from({ length: columns + 1 }, (_, column) => [0, columns - column]),
  ];
  for (const edge of edges) {
    const offset = positions.length / 3;
    for (const [row, column] of edge) {
      vertex(row, column, false, true);
      vertex(row, column, true, true);
    }
    for (let i = 0; i < edge.length - 1; i++) {
      const a = offset + i * 2;
      quad(a, a + 1, a + 3, a + 2, false);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, pivot, angle };
}
