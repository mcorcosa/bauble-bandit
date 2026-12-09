import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial, type Color, type Plane, type Scene, type Vector3 } from 'three';

const vertexShader = `
  attribute vec3 chipColor;
  attribute vec4 chipStyle;
  uniform float viewportHeight;
  varying vec3 vChipColor;
  varying vec2 vRotation;
  varying vec2 vFinish;
  #include <clipping_planes_pars_vertex>
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(chipStyle.x * viewportHeight * projectionMatrix[1][1] * .5 / -mvPosition.z, 1.0, 42.0);
    vChipColor = chipColor;
    vRotation = vec2(cos(chipStyle.y), sin(chipStyle.y));
    vFinish = chipStyle.zw;
    #include <clipping_planes_vertex>
  }
`;

const fragmentShader = `
  varying vec3 vChipColor;
  varying vec2 vRotation;
  varying vec2 vFinish;
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    vec2 p = (gl_PointCoord - .5) * 2.0;
    p = mat2(vRotation.x, vRotation.y, -vRotation.y, vRotation.x) * p;
    vec2 a = abs(p);
    float chip = a.x * .92 + a.y * mix(1.48, 2.6, vFinish.y) + .36 * p.x * p.y;
    float star = min(a.x * 4.2 + a.y * 1.2, a.x * 1.2 + a.y * 4.2);
    float shape = mix(chip, star, smoothstep(.44, .9, vFinish.x));
    float edge = max(.035, fwidth(shape) * .75);
    float coverage = 1.0 - smoothstep(.78 - edge, .78 + edge, shape);
    if (coverage <= .002) discard;
    vec3 ivory = vec3(1.0, .76, .47);
    vec3 color = mix(vChipColor * (.76 + .33 * smoothstep(.14, .29, p.y - p.x * .27)), ivory, .82 * vFinish.x);
    gl_FragColor = vec4(color, coverage);
    #include <colorspace_fragment>
  }
`;

/** Reuse one point cloud for all the small splinters and their last glints. */
export class BaubleShardParticles {
  private readonly positions: BufferAttribute;
  private readonly colors: BufferAttribute;
  private readonly styles: BufferAttribute;
  private readonly cloud: Points<BufferGeometry, ShaderMaterial>;
  private count = 0;

  constructor(scene: Scene, capacity: number, clipping: Plane[]) {
    this.positions = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.colors = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    this.styles = new BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('chipColor', this.colors);
    geometry.setAttribute('chipStyle', this.styles);
    const material = new ShaderMaterial({
      uniforms: { viewportHeight: { value: 360 } }, vertexShader, fragmentShader, clipping: true, clippingPlanes: clipping,
      transparent: true, depthWrite: false, toneMapped: false,
    });
    this.cloud = new Points(geometry, material);
    this.cloud.visible = false;
    this.cloud.frustumCulled = false;
    this.cloud.renderOrder = 2.5;
    scene.add(this.cloud);
  }

  reset(): void { this.count = 0; }

  add(position: Vector3, color: Color, size: number, angle: number, glint: number, slim: boolean): void {
    const index = this.count++;
    this.positions.setXYZ(index, position.x, position.y, position.z);
    this.colors.setXYZ(index, color.r, color.g, color.b);
    this.styles.setXYZW(index, size, angle, glint, slim ? 1 : 0);
  }

  upload(viewportHeight: number): void {
    this.cloud.visible = this.count > 0;
    this.cloud.geometry.setDrawRange(0, this.count);
    if (!this.count) return;
    this.cloud.material.uniforms.viewportHeight.value = viewportHeight;
    for (const attribute of [this.positions, this.colors, this.styles]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  destroy(): void {
    this.cloud.geometry.dispose();
    this.cloud.material.dispose();
  }
}
