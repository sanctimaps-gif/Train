// Utilitaires de géométrie procédurale partagés.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** UV métriques (1 unité = 1 m) selon l'axe dominant de chaque face. */
export function metricUV(g, scale = 1) {
  const pos = g.attributes.position, nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function box(w, h, d, x = 0, y = 0, z = 0, uv = true) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return uv ? metricUV(g) : g;
}
export function cyl(rTop, rBot, h, x = 0, y = 0, z = 0, seg = 16, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open);
  g.translate(x, y, z);
  return g;
}

/** Fusion robuste (attributs position/normal/uv uniquement). */
export function merge(geos) {
  const clean = geos.filter(Boolean).map((g) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.uv) metricUV(ng);
    ng.clearGroups();
    return ng;
  });
  if (!clean.length) return new THREE.BufferGeometry();
  return mergeGeometries(clean, false);
}

/** Toit à deux pans (pignons inclus) : renvoie {roof, gables}. */
export function gableRoof(length, width, pitchDeg, overhang = 0.4, thickness = 0.14) {
  const half = width / 2 + overhang;
  const rise = Math.tan(pitchDeg * Math.PI / 180) * (width / 2);
  const slope = Math.hypot(half, rise * half / (width / 2));
  const ang = Math.atan2(rise, width / 2);
  const parts = [];
  for (const s of [1, -1]) {
    const g = new THREE.BoxGeometry(length + overhang * 2, thickness, slope);
    metricUV(g);
    g.translate(0, 0, s * slope / 2);
    g.rotateX(s * ang);
    g.translate(0, 0, 0);
    parts.push(g);
  }
  const roof = merge(parts);
  roof.translate(0, thickness / 2, 0);
  // pignons triangulaires
  const tri = new THREE.Shape();
  tri.moveTo(-width / 2, 0); tri.lineTo(width / 2, 0); tri.lineTo(0, rise); tri.lineTo(-width / 2, 0);
  const gables = [];
  for (const s of [1, -1]) {
    const g = new THREE.ShapeGeometry(tri);
    g.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
    g.translate(s * length / 2, 0, 0);
    gables.push(metricUV(g));
  }
  return { roof, gables: merge(gables), rise };
}

/** Toit à quatre pans (croupes). */
export function hipRoof(length, width, height, overhang = 0.4) {
  const L = length / 2 + overhang, W = width / 2 + overhang;
  const ridge = Math.max(0, L - W);
  const v = [
    [-L, 0, -W], [L, 0, -W], [L, 0, W], [-L, 0, W], [-ridge, height, 0], [ridge, height, 0],
  ];
  const f = [[0, 4, 5, 1], [2, 5, 4, 3], [1, 5, 2], [3, 4, 0]];
  const pos = [];
  for (const face of f) {
    const tri = face.length === 4 ? [[face[0], face[1], face[2]], [face[0], face[2], face[3]]] : [face];
    for (const t of tri) for (const i of t) pos.push(...v[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // UV dans le plan de chaque pan
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] + pos[i + 2], pos[i + 1] * 1.4 + Math.abs(pos[i + 2]) * 0.0);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export function mesh(geo, mat, name) {
  const m = new THREE.Mesh(geo, mat);
  if (name) m.name = name;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
