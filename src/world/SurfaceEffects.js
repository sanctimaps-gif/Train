// Effets de surface partagés, injectés dans les matériaux PBR standard :
//  - humidité (pluie) : surfaces assombries et plus brillantes ;
//  - neige : accumulation sur les faces orientées vers le haut ;
//  - vent : oscillation des feuillages et herbes (sommets hauts) ;
//  - feuillage saisonnier : couleur, variété par instance, densité.
// Les uniformes sont globaux : un seul changement met à jour toute la scène.

import * as THREE from 'three';

export const SFX = {
  uTime: { value: 0 },
  uWetness: { value: 0 },
  uSnow: { value: 0 },
  uSnowLine: { value: 1e5 },           // altitude au-dessus de laquelle la neige tient toujours (neiges éternelles)
  uWind: { value: new THREE.Vector3(1, 0, 0.3) }, // direction xz + force en z ? (x,z dir ; y = force)
  uWindStrength: { value: 0.3 },
  uLeafA: { value: new THREE.Color(0x4f7a2c) },
  uLeafB: { value: new THREE.Color(0x3d6624) },
  uLeafC: { value: new THREE.Color(0x6a8f34) },
  uLeafDensity: { value: 1 },
  uBlossom: { value: 0 },
  uNight: { value: 0 },
};

const HEADER = /* glsl */`
uniform float uTime; uniform float uWetness; uniform float uSnow; uniform float uSnowLine;
uniform vec3 uWind; uniform float uWindStrength;
uniform vec3 uLeafA; uniform vec3 uLeafB; uniform vec3 uLeafC; uniform float uLeafDensity; uniform float uBlossom;
uniform float uNight;
varying vec3 vSfxWorldPos; varying vec3 vSfxWorldNormal; varying float vSfxRand;
float sfxHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sfxNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sfxHash(i), sfxHash(i + vec3(1,0,0)), f.x), mix(sfxHash(i + vec3(0,1,0)), sfxHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(sfxHash(i + vec3(0,0,1)), sfxHash(i + vec3(1,0,1)), f.x), mix(sfxHash(i + vec3(0,1,1)), sfxHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

/**
 * @param {THREE.Material} material
 * @param {{snow?:boolean, wet?:boolean, wind?:number, leaves?:boolean, snowBias?:number}} opts
 */
export function patchMaterial(material, opts = {}) {
  if (!material || material.userData.sfx) return material;
  const o = { snow: true, wet: true, wind: 0, leaves: false, blossom: false, snowBias: 0, litWindows: false, wetGloss: 0.12, ...opts };
  material.userData.sfx = o;
  const key = `sfx:${+o.snow}${+o.wet}${o.wind}${+o.leaves}${+o.blossom}${o.snowBias}${+o.litWindows}${o.wetGloss}`;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    Object.assign(shader.uniforms, SFX);
    shader.vertexShader = HEADER + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 sfxOrigin = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          sfxOrigin = instanceMatrix * sfxOrigin;
        #endif
        sfxOrigin = modelMatrix * sfxOrigin;
        vSfxRand = sfxHash(floor(sfxOrigin.xyz * 0.37) + 0.5);
        ${o.wind ? `
        {
          float h = max(0.0, transformed.y);
          float sway = sin(uTime * 1.3 + sfxOrigin.x * 0.05 + sfxOrigin.z * 0.07) * 0.6 + sin(uTime * 2.9 + sfxOrigin.z * 0.11) * 0.4;
          float flutter = sin(uTime * 7.0 + transformed.x * 2.0 + transformed.z * 1.7) * 0.15;
          float amp = ${o.wind.toFixed(3)} * uWindStrength * h * h * 0.01;
          transformed.x += (sway + flutter) * amp * uWind.x;
          transformed.z += (sway + flutter) * amp * uWind.z;
        }` : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        {
          vec4 wp = vec4(transformed, 1.0);
          vec3 wn = objectNormal;
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
          #endif
          wp = modelMatrix * wp;
          vSfxWorldPos = wp.xyz;
          vSfxWorldNormal = normalize(mat3(modelMatrix) * wn);
        }`);
    shader.fragmentShader = HEADER + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.leaves ? `
        {
          float r = vSfxRand;
          vec3 leaf = r < 0.33 ? uLeafA : (r < 0.66 ? uLeafB : uLeafC);
          float n = sfxNoise(vSfxWorldPos * 1.7);
          leaf *= 0.8 + 0.4 * n;
          ${o.blossom ? 'leaf = mix(leaf, vec3(0.98, 0.84, 0.9), uBlossom * step(0.45, sfxNoise(vSfxWorldPos * 4.0 + 3.0)));' : ''}
          diffuseColor.rgb = leaf * diffuseColor.rgb;
          // densité du feuillage : chute progressive des feuilles en automne
          if (sfxNoise(vSfxWorldPos * 2.3) > uLeafDensity) discard;
        }` : ''}
        float sfxUp = clamp(vSfxWorldNormal.y, 0.0, 1.0);
        float sfxSnowAmt = clamp(uSnow + step(uSnowLine, vSfxWorldPos.y) * 0.9, 0.0, 1.0);
        float sfxSnow = ${o.snow ? `smoothstep(0.45 - ${o.snowBias.toFixed(2)}, 0.8, sfxUp + (sfxNoise(vSfxWorldPos * 0.9) - 0.5) * 0.35) * smoothstep(0.0, 0.6, sfxSnowAmt * (0.75 + 0.5 * sfxNoise(vSfxWorldPos * 0.21)))` : '0.0'};
        float sfxWet = ${o.wet ? 'uWetness * (0.6 + 0.4 * sfxUp)' : '0.0'} * (1.0 - sfxSnow);
        diffuseColor.rgb *= mix(1.0, 0.58, sfxWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.98), sfxSnow);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${o.litWindows ? 'totalEmissiveRadiance *= uNight * step(0.42, fract(vSfxRand * 7.13 + floor(vSfxWorldPos.y / 3.0) * 0.37));' : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${o.wetGloss.toFixed(2)}, sfxWet * 0.85);
        roughnessFactor = mix(roughnessFactor, 0.75, sfxSnow);`);
  };
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + key;
  material.needsUpdate = true;
  return material;
}
