// Arrière-plan lointain : anneau de relief (montagnes, collines) prolongeant
// le terrain jusqu'à l'horizon, avec la même fonction de relief naturel.

import * as THREE from 'three';

export function buildBackdrop(model, material, { inner, outer = 22000, rings = 46, segments = 256 } = {}) {
  const pos = [], nor = [], biome = [], field = [], idx = [];
  const radii = [];
  for (let i = 0; i < rings; i++) radii.push(inner * Math.pow(outer / inner, i / (rings - 1)));
  const H = (x, z) => {
    let h = model.natural(x, z);
    // au-delà du terrain : relief élargi (vallée qui se referme sur les montagnes)
    const r = Math.hypot(x, z);
    const far = THREE.MathUtils.smoothstep(r, inner, inner * 2.5);
    h += far * (0.5 + 0.5 * model.noise.fbm(x / 5200, z / 5200, 3)) * 240; // collines lointaines arrondies
    return h;
  };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segments; j++) {
    const a = (j / segments) * Math.PI * 2;
    const r = radii[i];
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    // sous le terrain principal (recouvrement) pour éviter les jours
    const inside = Math.abs(x) < model.cfg.size / 2 && Math.abs(z) < model.cfg.size / 2;
    const h = H(x, z) - (inside ? 6 : 0);
    const e = Math.max(8, r * 0.01);
    const hx = H(x + e, z) - H(x - e, z), hz = H(x, z + e) - H(x, z - e);
    const n = new THREE.Vector3(-hx, 2 * e, -hz).normalize();
    pos.push(x, h, z); nor.push(n.x, n.y, n.z);
    const rock = THREE.MathUtils.smoothstep(n.y, 0.86, 0.7) + THREE.MathUtils.smoothstep(h, 350, 600);
    biome.push(1 - Math.min(1, rock), 0, Math.min(1, rock), 0.1);
    field.push(0, 0, 0);
  }
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segments; j++) {
    const a = i * segments + j, b = i * segments + (j + 1) % segments, c = (i + 1) * segments + j, d = (i + 1) * segments + (j + 1) % segments;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setAttribute('aBiome', new THREE.Float32BufferAttribute(biome, 4));
  g.setAttribute('aField', new THREE.Float32BufferAttribute(field, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'backdrop';
  mesh.receiveShadow = false;
  return mesh;
}
