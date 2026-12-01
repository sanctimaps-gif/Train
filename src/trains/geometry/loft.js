// Outils géométriques pour les carrosseries : loft (balayage de sections
// transversales le long de X) avec affectation de matériaux par facette,
// roues de profil ferroviaire (tour), utilitaires de fusion.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Profil transversal d'une caisse (demi-profil droit z >= 0, de bas en haut).
 * Renvoie des points [z, y, tag] ; tag identifie la bande (pour les matériaux).
 * @param {{w:number, yb:number, yt:number, rb?:number, rr?:number, bands:[number,string][]}} s
 */
export function bodyProfile(s) {
  const { w, yb, yt } = s;
  const h = yt - yb;
  const rb = Math.min(s.rb ?? 0.12, w * 0.3);
  const rr = Math.min(s.rr ?? 0.45, w * 0.6, h * 0.35);
  const sideTop = yt - rr * 1.0;
  const pts = [];
  pts.push([0, yb, 'under']);
  pts.push([w - rb, yb, 'under']);
  for (let i = 1; i <= 2; i++) { const a = -Math.PI / 2 + (i / 2) * Math.PI / 2; pts.push([w - rb + Math.cos(a) * rb, yb + rb + Math.sin(a) * rb, 'skirt']); }
  // flanc : niveaux fixes en fraction de hauteur -> lignes de découpe nettes
  // nombre de points constant pour toutes les sections (exigé par le loft) :
  // les niveaux hors du flanc sont ramenés dans l'intervalle, en ordre croissant
  const lo = yb + rb, hi = sideTop, nb = s.bands.length;
  s.bands.forEach(([f, tag], k) => {
    const eps = (hi - lo) * 0.002;
    const y = Math.min(hi - eps * (nb - k), Math.max(lo + eps * (k + 1), yb + f * h));
    pts.push([w * (1 - 0.015 * (1 - f)), y, tag]);
  });
  pts.push([w, sideTop, 'upper']);
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * Math.PI / 2;
    pts.push([w - rr + Math.cos(a) * rr, sideTop + Math.sin(a) * rr * 0.9, 'roof']);
  }
  pts.push([0, yt + 0.04, 'roof']);
  return pts;
}

/** Profil complet (droite puis gauche), sans doublons au centre. */
function fullRing(half) {
  const right = half;
  const left = half.slice(1, -1).reverse().map(([z, y, t]) => [-z, y, t]);
  return [...right, ...left];
}

/**
 * Loft le long de X.
 * @param {{x:number, profile:Array}[]} sections sections ordonnées par x croissant
 * @param {(ctx:{x:number, y:number, z:number, tag:string, row:number, section:number}) => number} matFn
 * @param {{capStart?:number, capEnd?:number}} caps index de matériau des faces d'extrémité (ou undefined)
 */
export function loft(sections, matFn, caps = {}) {
  const rings = sections.map((s) => fullRing(s.profile));
  const n = rings[0].length;
  for (const r of rings) if (r.length !== n) throw new Error('loft : sections incompatibles');
  const buckets = new Map();
  const push = (mi, ...verts) => { if (!buckets.has(mi)) buckets.set(mi, []); buckets.get(mi).push(...verts); };
  for (let i = 0; i < sections.length - 1; i++) {
    const x0 = sections[i].x, x1 = sections[i + 1].x;
    const A = rings[i], B = rings[i + 1];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      const a0 = [x0, A[j][1], A[j][0]], a1 = [x0, A[k][1], A[k][0]];
      const b0 = [x1, B[j][1], B[j][0]], b1 = [x1, B[k][1], B[k][0]];
      const mi = matFn({ x: (x0 + x1) / 2, y: (A[j][1] + A[k][1]) / 2, z: (A[j][0] + A[k][0]) / 2, tag: A[k][2], row: j, section: i });
      if (mi < 0) continue;
      // orientation : normales vers l'extérieur
      push(mi, a0, b0, a1, a1, b0, b1);
    }
  }
  const cap = (ring, x, mi, flip) => {
    if (mi === undefined) return;
    let cz = 0, cy = 0;
    for (const [z, y] of ring) { cz += z; cy += y; }
    cz /= ring.length; cy /= ring.length;
    for (let j = 0; j < ring.length; j++) {
      const k = (j + 1) % ring.length;
      const c = [x, cy, cz], p = [x, ring[j][1], ring[j][0]], q = [x, ring[k][1], ring[k][0]];
      if (flip) push(mi, c, q, p); else push(mi, c, p, q);
    }
  };
  cap(rings[0], sections[0].x, caps.capStart, false);
  cap(rings[rings.length - 1], sections[sections.length - 1].x, caps.capEnd, true);
  const geo = new THREE.BufferGeometry();
  const pos = [];
  let start = 0;
  const groups = [];
  for (const [mi, verts] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    for (const v of verts) pos.push(v[0], v[1], v[2]);
    groups.push([start, verts.length, mi]);
    start += verts.length;
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  for (const [s, c, m] of groups) geo.addGroup(s, c, m);
  // UV simples (x le long, y en hauteur) pour les textures de détail
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] * 0.5, pos[i + 1] * 0.5);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Roue ferroviaire : table de roulement conique, boudin, voile et moyeu.
 * Axe de révolution = Z ; face intérieure (boudin) côté -Z local.
 */
export function wheelGeometry(radius, segments = 28) {
  const r = radius, w = 0.135;
  // profil (rayon, position axiale) de l'extérieur vers l'intérieur
  const pts = [
    [0.08, w / 2], [r * 0.35, w / 2 - 0.01], [r * 0.82, w / 2 - 0.02], [r - 0.01, w / 2],
    [r, w / 2 - 0.01], [r + 0.003, 0], [r + 0.006, -w / 2 + 0.035], [r + 0.03, -w / 2 + 0.015], [r + 0.028, -w / 2],
    [r - 0.02, -w / 2 - 0.005], [r * 0.82, -w / 2 + 0.01], [r * 0.35, -w / 2 + 0.02], [0.08, -w / 2 - 0.02], [0.08, w / 2],
  ].map(([rad, ax]) => new THREE.Vector2(rad, ax));
  const g = new THREE.LatheGeometry(pts, segments);
  g.rotateX(Math.PI / 2); // axe Y -> Z
  return g;
}

/** Fusionne des géométries (en conservant uniquement position/normal/uv). */
export function merge(geos) {
  const clean = geos.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
    if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    ng.clearGroups();
    return ng;
  });
  return mergeGeometries(clean, false);
}

export function box(w, h, d, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g;
}
export function cyl(r, h, x = 0, y = 0, z = 0, axis = 'y', seg = 16, r2 = r) {
  const g = new THREE.CylinderGeometry(r2, r, h, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z); return g;
}
