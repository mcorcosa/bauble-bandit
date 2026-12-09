import { BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Path, ShaderMaterial, Shape, type Plane } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOCKER_STRESS_MS } from '../application/BlockerBreakPlayback';
import { blockedLinePose } from '../application/BlockedLinePlayback';
import { lockPose } from './lockFeedback';

const HALF_WIDTH = 25.5, HALF_HEIGHT = 26.5, HALF_DEPTH = 24.5;

export function baubleIceGeometry(): BufferGeometry {
  return new RoundedBoxGeometry(2 * HALF_WIDTH, 2 * HALF_HEIGHT, 2 * HALF_DEPTH, 1, 4.6);
}

export function baubleIcePose(lockProgress: number, reduced: boolean, breakAge?: number, blockedAge?: number) {
  if (breakAge !== undefined && breakAge >= BLOCKER_STRESS_MS) return undefined;
  const pose = lockPose(lockProgress, reduced);
  const stress = breakAge === undefined ? 0 : breakAge / BLOCKER_STRESS_MS;
  const blockedFlash = blockedAge === undefined ? 0 : blockedLinePose(blockedAge, reduced).flash;
  // Keep the 2D lock's timings, with a tighter overshoot so the cube fits its cell.
  const tremor = reduced ? 0 : .022 * Math.sin(stress * Math.PI * 3);
  return { alpha: pose.alpha, scale: 1 + .38 * (pose.scale - 1) - tremor,
    stress, flash: Math.max(pose.flash, blockedFlash) };
}

/** Transparent single-pass ice. The side faces and bevels carry most of the tint. */
export function baubleIceMaterial(clippingPlanes: Plane[]): ShaderMaterial {
  return new ShaderMaterial({
    clipping: true, clippingPlanes, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      attribute vec4 instancePaint;
      varying vec3 iceLocal;
      varying vec3 iceNormal;
      varying vec3 iceEye;
      varying vec3 icePose;
      #include <clipping_planes_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        iceLocal = position / vec3(${HALF_WIDTH}, ${HALF_HEIGHT}, ${HALF_DEPTH});
        iceNormal = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
        iceEye = -mvPosition.xyz;
        icePose = instancePaint.xyz;
        #include <clipping_planes_vertex>
      }
    `,
    fragmentShader: `
      varying vec3 iceLocal;
      varying vec3 iceNormal;
      varying vec3 iceEye;
      varying vec3 icePose;
      #include <clipping_planes_pars_fragment>
      float vein(float distanceToLine) {
        return 1.0 - smoothstep(.016, .053, abs(distanceToLine));
      }
      void main() {
        #include <clipping_planes_fragment>
        vec3 p = iceLocal;
        vec3 a = abs(p);
        float second = max(min(a.x, a.y), max(min(a.x, a.z), min(a.y, a.z)));
        float bevel = smoothstep(.72, .96, second);
        float side = max(smoothstep(.83, .98, a.x), smoothstep(.83, .98, a.y));
        float rim = 1.0 - clamp(dot(normalize(iceNormal), normalize(iceEye)), 0.0, 1.0);
        float edgeLight = bevel * (.44 + .56 * smoothstep(-.68, .68, p.y - p.x * .48));
        float gleam = (1.0 - smoothstep(.03, .15, abs(p.y + p.x * .38 - .55)))
          * smoothstep(-.77, -.16, p.y + .22 - p.x) * (1.0 - bevel) * .68;
        float mainCrack = vein(p.x + .21 * p.y - .12 * abs(p.y + .12) + .13);
        float fork = vein(p.y - .46 - .55 * p.x) * smoothstep(-.04, .23, p.x);
        float crack = max(mainCrack * smoothstep(.05, .72, icePose.y),
          fork * smoothstep(.52, 1.0, icePose.y)) * smoothstep(.85, .99, p.z);
        float bright = clamp(edgeLight + gleam + .66 * crack + icePose.z * .52, 0.0, 1.0);
        vec3 deepIce = vec3(.17, .58, .77);
        vec3 paleIce = vec3(.80, .96, 1.0);
        float alpha = min(.81, .065 + .13 * side + .28 * bevel + .31 * rim * rim
          + .12 * gleam + .46 * crack + .14 * icePose.z);
        gl_FragColor = vec4(mix(deepIce, paleIce, bright), alpha * icePose.x);
        #include <colorspace_fragment>
      }
    `,
  });
}

function tint(geometry: BufferGeometry, hex: number, reverse?: number): BufferGeometry {
  const color = new Color(hex), edge = new Color(reverse ?? hex);
  const { position, normal } = geometry.attributes;
  const output = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    const surface = normal.getZ(i) > .5 ? color : edge;
    output.setXYZ(i, surface.r, surface.g, surface.b);
  }
  geometry.setAttribute('color', output);
  return geometry;
}

export function baubleIceLockGeometry(): BufferGeometry {
  const disk = new CylinderGeometry(6.7, 6.35, 1.7, 22);
  disk.rotateX(Math.PI / 2);
  const diskFaces = tint(disk.toNonIndexed(), 0x185465, 0x0d334b);
  disk.dispose();

  const body = new Shape().moveTo(-2.35, -3.2).lineTo(2.35, -3.2).quadraticCurveTo(3.2, -3.2, 3.2, -2.35)
    .lineTo(3.2, .05).quadraticCurveTo(3.2, .9, 2.35, .9).lineTo(-2.35, .9)
    .quadraticCurveTo(-3.2, .9, -3.2, .05).lineTo(-3.2, -2.35).quadraticCurveTo(-3.2, -3.2, -2.35, -3.2);
  const keyhole = new Path().absellipse(0, -1.08, .68, .83, 0, Math.PI * 2, true);
  body.holes.push(keyhole);
  const shackle = new Shape().moveTo(-2.45, .55).lineTo(-2.45, 1.65).quadraticCurveTo(-2.45, 4.25, 0, 4.25)
    .quadraticCurveTo(2.45, 4.25, 2.45, 1.65).lineTo(2.45, .55).lineTo(1.35, .55).lineTo(1.35, 1.65)
    .quadraticCurveTo(1.35, 3.14, 0, 3.14).quadraticCurveTo(-1.35, 3.14, -1.35, 1.65).lineTo(-1.35, .55);
  shackle.closePath();
  const glyph = new ExtrudeGeometry([body, shackle], { depth: .55, curveSegments: 3, bevelEnabled: false });
  glyph.translate(0, 0, .87);
  tint(glyph, 0xe9faff, 0x82bdcc);
  const combined = mergeGeometries([diskFaces, glyph]);
  diskFaces.dispose();
  glyph.dispose();
  return combined;
}
