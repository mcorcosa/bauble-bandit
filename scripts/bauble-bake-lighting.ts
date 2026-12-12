import { DirectionalLight, HemisphereLight, MeshPhongMaterial, ShaderChunk, Vector3,
  type MeshPhysicalMaterial, type PerspectiveCamera, type Scene } from 'three';

export function placeBaubleStudioLights(scene: Scene, camera: PerspectiveCamera): Vector3 {
  for (const light of scene.children.filter(child => child instanceof HemisphereLight || child instanceof DirectionalLight)) {
    scene.remove(light);
  }
  const key = new DirectionalLight(0xfff7eb, 2.70);
  key.position.set(-115, 98, 147);
  scene.add(key, new HemisphereLight(0xfff9f2, 0xeed7bf, .76));
  return key.position.clone().transformDirection(camera.matrixWorldInverse);
}

/** Shade both ceramic materials with a broad key and diffuse bounce from the cream board. */
export function addSoftboxReflection(material: MeshPhongMaterial | MeshPhysicalMaterial, keyDirection: Vector3): void {
  const lightingChunk = material instanceof MeshPhongMaterial ? 'lights_phong_pars_fragment' : 'lights_physical_pars_fragment';
  const lightingCode = ShaderChunk[lightingChunk].replace(
    'reflectedLight.directDiffuse += irradiance *',
    'reflectedLight.directDiffuse += baubleSoftCosine(dot(geometryNormal, directLight.direction)) * directLight.color *',
  );
  if (lightingCode === ShaderChunk[lightingChunk]) throw new Error('Ceramic bake could not replace the diffuse key.');
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + '-softbox';
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.baubleKeyDirection = { value: keyDirection };
    shader.fragmentShader = `
      uniform vec3 baubleKeyDirection;
      float baubleSoftCosine(float cosine) {
        return .455 * (cosine + sqrt(cosine * cosine + .44));
      }
    ` + shader.fragmentShader
      .replace(`#include <${lightingChunk}>`, lightingCode)
      .replace('#include <opaque_fragment>', `
        vec3 viewDirection = normalize(vViewPosition);
        vec3 reflection = reflect(-viewDirection, normal);
        vec3 across = vec3(.87, .49, 0.0);
        across = normalize(across - baubleKeyDirection * dot(across, baubleKeyDirection));
        vec3 down = cross(baubleKeyDirection, across);
        vec3 fromKey = reflection - baubleKeyDirection;
        vec2 plane = vec2(dot(fromKey, across) / .83, dot(fromKey, down) / .57);
        float reflectionFacing = smoothstep(.36, .86, dot(reflection, baubleKeyDirection));
        float softbox = exp(-2.0 * dot(plane, plane)) * reflectionFacing;
        vec2 corePlane = (plane - vec2(-.07, .05)) / vec2(.52, .48);
        float reflectedCore = exp(-2.7 * dot(corePlane, corePlane)) * reflectionFacing;
        float facing = max(dot(normal, viewDirection), 0.0);
        float edgeFalloff = mix(.56, 1.0, pow(facing, .76));
        float lowerHemisphere = mix(.70, 1.0, smoothstep(-.86, .51, normal.y));
        float shoulder = .25 * pow(max(dot(normal, baubleKeyDirection), 0.0), 2.0);
        vec3 paperDirection = normalize(vec3(.57, -.78, .23));
        float bounce = .12 * pow(max(dot(normal, paperDirection), 0.0), 2.0) * (1.0 - .65 * facing);
        outgoingLight = (outgoingLight + diffuseColor.rgb * vec3(1.0, .93, .85) * shoulder)
          * edgeFalloff * lowerHemisphere + diffuseColor.rgb * vec3(1.0, .87, .73) * bounce
          + vec3(.43, .40, .37) * softbox + vec3(.46, .449, .43) * reflectedCore;
        #include <opaque_fragment>
      `);
  };
}
