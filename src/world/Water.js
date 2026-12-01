// Surfaces d'eau : rubans suivant les rivières, matériau physique avec
// normal map procédurale animée et reflets de l'environnement (ciel).

import * as THREE from 'three';
import { SFX } from './SurfaceEffects.js';

export function createWaterMaterial(textures) {
  const set = textures.get('water');
  const n1 = set.normalMap.clone(), n2 = set.normalMap.clone();
  for (const t of [n1, n2]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; }
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x3a5a5e, roughness: 0.06, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.08, transparent: true, opacity: 0.9, normalMap: n1, normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 1.2 });
  mat.name = 'water';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = SFX.uTime;
    shader.uniforms.tNormal2 = { value: n2 };
    shader.fragmentShader = 'uniform float uTime; uniform sampler2D tNormal2;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec2 wuv = vNormalMapUv;
      vec3 na = texture2D(normalMap, wuv * 1.0 + vec2(uTime * 0.012, uTime * 0.007)).xyz * 2.0 - 1.0;
      vec3 nb = texture2D(tNormal2, wuv * 1.7 - vec2(uTime * 0.009, -uTime * 0.013)).xyz * 2.0 - 1.0;
      vec3 mapN = normalize(vec3((na.xy + nb.xy) * normalScale, na.z * nb.z));
      normal = normalize(tbn * mapN);`);
  };
  return mat;
}

export function buildRiverMesh(river, material, extra = 5) {
  const pts = river.path;
  const w = river.width / 2 + extra;
  const pos = [], uv = [], idx = [];
  // ruban densifié
  const dense = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 15));
    for (let k = 0; k < n; k++) dense.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  dense.push(pts[pts.length - 1]);
  let dist = 0;
  for (let i = 0; i < dense.length; i++) {
    const [x, z] = dense[i];
    const j = Math.min(i, dense.length - 2);
    const dx = dense[j + 1][0] - dense[j][0], dz = dense[j + 1][1] - dense[j][1];
    const l = Math.hypot(dx, dz) || 1;
    if (i > 0) dist += Math.hypot(x - dense[i - 1][0], z - dense[i - 1][1]);
    const nx = -dz / l, nz = dx / l;
    pos.push(x + nx * w, river.level, z + nz * w, x - nx * w, river.level, z - nz * w);
    uv.push(0, dist / 20, (2 * w) / 20, dist / 20);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  m.name = 'river';
  m.renderOrder = 1;
  return m;
}
