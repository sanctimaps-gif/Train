// Génération de la géométrie de voie le long des segments du réseau :
// ballast (profil trapézoïdal), plate-forme/talus, rails à profil Vignole
// extrudés, traverses instanciées (emplacement d'asset remplaçable) avec
// traverses longues dans les zones d'aiguillage, caténaire.
// Les maillages sont continus : chaque segment partage exactement les
// échantillons d'extrémité de ses voisins.

import * as THREE from 'three';
import { RAIL_CENTER_OFFSET } from './TrackAlignment.js';
import { InstancedSlotLayer } from '../assets/InstancedSlotLayer.js';

const RAIL_PROFILE = [
  // demi-profil simplifié UIC60 : [x latéral, y] (y = 0 au sommet du champignon)
  [-0.075, -0.172], [0.075, -0.172], [0.075, -0.160], [0.012, -0.145], [0.008, -0.050], [0.036, -0.038],
  [0.036, -0.008], [0.030, 0.0], [-0.030, 0.0], [-0.036, -0.008], [-0.036, -0.038], [-0.008, -0.050], [-0.012, -0.145], [-0.075, -0.160],
];
const HEAD_EDGE = 7; // l'arête 7->8 est la table de roulement (polie)

function sampleStations(seg, maxStep = 2) {
  const out = [];
  const L = seg.length;
  let s = 0;
  while (s < L) {
    out.push(s);
    const k = Math.abs(seg.curvatureAt(s));
    s += k > 1 / 1500 ? Math.min(maxStep, 1.0) : maxStep;
  }
  out.push(L);
  return out;
}

/** Extrusion d'un profil 2D (x latéral, y vertical) le long d'un segment. */
export function extrudeProfile(seg, stations, profile, { lateral = 0, yOffset = 0, closed = false, uScale = 1, groups = null } = {}) {
  const n = profile.length;
  const pos = [], uv = [], idx = [];
  const frames = stations.map((s) => seg.frameAt(s));
  let dist = 0;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (i > 0) { const p = frames[i - 1].position; dist += Math.hypot(f.position[0] - p[0], f.position[2] - p[2]); }
    for (let j = 0; j < n; j++) {
      const [x, y] = profile[j];
      const lx = x + lateral, ly = y + yOffset;
      pos.push(f.position[0] + f.right[0] * lx + f.up[0] * ly, f.position[1] + f.right[1] * lx + f.up[1] * ly, f.position[2] + f.right[2] * lx + f.up[2] * ly);
      uv.push(j / (n - 1) * uScale, dist / 4);
    }
  }
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < frames.length - 1; i++) for (let j = 0; j < segCount; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + j, d = (i + 1) * n + (j + 1) % n;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (groups) {
    // groupes par arête du profil (ex. table de roulement)
    g.clearGroups();
    const perRing = segCount * 6;
    const byMat = new Map();
    for (let i = 0; i < frames.length - 1; i++) for (let j = 0; j < segCount; j++) {
      const m = groups(j);
      if (!byMat.has(m)) byMat.set(m, []);
      const base = i * perRing + j * 6;
      byMat.get(m).push(...idx.slice(base, base + 6));
    }
    const newIdx = []; let start = 0;
    for (const [m, list] of [...byMat.entries()].sort((a, b) => a[0] - b[0])) { newIdx.push(...list); g.addGroup(start, list.length, m); start += list.length; }
    g.setIndex(newIdx);
  }
  return g;
}

export class TrackMeshBuilder {
  constructor({ registry, materials, quality }) {
    this.registry = registry;
    this.materials = materials;
    this.quality = quality;
  }

  /**
   * @param {object} line résultat de buildLine
   * @returns {{group: THREE.Group, layers: InstancedSlotLayer[]}}
   */
  build(line) {
    const group = new THREE.Group();
    group.name = 'track';
    const sleeperPlacements = [];
    const ballastMat = this.materials.get('ballast');
    const formationMat = this.materials.get('formation');
    const railMats = [this.materials.get('rail'), this.materials.get('railHead')];
    const switchZones = this._switchZones(line);

    for (const seg of line.network.segments.values()) {
      const stations = sampleStations(seg, this.quality === 'low' ? 3 : 2);
      const isBranch = seg.alignment !== line.main;
      const yLift = isBranch ? -0.025 : 0; // évite le z-fighting avec la voie principale à l'aiguille
      // ballast
      // profils ouverts décrits de droite à gauche : normales vers le haut
      const ballastProfile = [[2.45, -0.62], [1.55, -0.2], [-1.55, -0.2], [-2.45, -0.62]];
      const bal = new THREE.Mesh(extrudeProfile(seg, stations, ballastProfile, { yOffset: yLift }), ballastMat);
      bal.receiveShadow = true; bal.name = `ballast:${seg.id}`;
      group.add(bal);
      // plate-forme et talus (masque la jonction avec le terrain) hors ouvrages
      const zones = seg.zones ?? [];
      const formationRuns = this._runsOutside(stations, zones);
      for (const run of formationRuns) {
        if (run.length < 2) continue;
        const fm = new THREE.Mesh(extrudeProfile(seg, run, [[6.2, -3.2], [2.45, -0.63], [-2.45, -0.63], [-6.2, -3.2]], { yOffset: yLift - 0.005 }), formationMat);
        fm.receiveShadow = true; fm.name = `formation:${seg.id}`;
        group.add(fm);
      }
      // rails
      for (const side of [-1, 1]) {
        const g = extrudeProfile(seg, stations, RAIL_PROFILE, { lateral: side * RAIL_CENTER_OFFSET, closed: true, groups: (j) => (j === HEAD_EDGE ? 1 : 0) });
        const rail = new THREE.Mesh(g, railMats);
        rail.castShadow = true; rail.receiveShadow = true; rail.name = `rail:${seg.id}:${side}`;
        group.add(rail);
      }
      // traverses : 0,6 m d'entraxe
      for (let s = 0.3; s < seg.length; s += 0.6) {
        const f = seg.frameAt(s);
        const sw = switchZones.get(seg)?.(s);
        if (sw === 'skip') continue;
        const m = this._frameMatrix(f, sw ? sw.shift : 0, -0.172 + yLift, sw ? sw.length / 2.4 : 1);
        sleeperPlacements.push({ matrix: m });
      }
    }
    const sleepers = new InstancedSlotLayer(this.registry, 'rails/sleeper', sleeperPlacements, { cellSize: 200, castShadow: this.quality !== 'low', maxDistance: this.quality === 'low' ? 600 : 1400 });
    group.add(sleepers.group);
    return { group, layers: [sleepers] };
  }

  _frameMatrix(f, lateral, yOff, scaleZ = 1) {
    const T = new THREE.Vector3(...f.tangent), U = new THREE.Vector3(...f.up), R = new THREE.Vector3(...f.right);
    const m = new THREE.Matrix4().makeBasis(T, U, R.clone().multiplyScalar(scaleZ));
    m.setPosition(f.position[0] + R.x * lateral + U.x * yOff, f.position[1] + R.y * lateral + U.y * yOff, f.position[2] + R.z * lateral + U.z * yOff);
    return m;
  }

  _runsOutside(stations, zones) {
    const runs = []; let cur = [];
    const inside = (s) => zones.some((z) => (z.type === 'viaduct' || z.type === 'tunnel' || z.type === 'truss') && s > z.from && s < z.to);
    for (const s of stations) {
      if (inside(s)) { if (cur.length) runs.push(cur); cur = []; } else cur.push(s);
    }
    if (cur.length) runs.push(cur);
    return runs;
  }

  /**
   * Zones d'aiguillage : traverses longues communes aux deux voies tant que
   * l'entraxe est faible ; suppression des traverses de la branche déviée.
   */
  _switchZones(line) {
    const zones = new Map();
    const main = line.main;
    for (const lp of line.loops ?? []) {
      const branchSegs = [...line.network.segments.values()].filter((s) => s.alignment !== main && s.id.startsWith(`loop-${lp.st.id}`));
      const offsetOf = (seg, s) => {
        const p = seg.planAt(s);
        // distance latérale à la voie principale (projection sur la normale)
        const sm = this._nearestMainS(main, p.x, p.z, lp.a, lp.b);
        const q = main.planAt(sm);
        const n = [-Math.sin(q.heading), Math.cos(q.heading)];
        return { off: (p.x - q.x) * n[0] + (p.z - q.z) * n[1], sm };
      };
      for (const bs of branchSegs) zones.set(bs, (s) => (Math.abs(offsetOf(bs, s).off) < 3.1 ? 'skip' : null));
      // traverses longues sur la voie principale près des aiguilles
      const mainSegs = line.mainSegments.filter((ms) => ms.s1 > lp.a && ms.s0 < lp.b);
      const bIn = branchSegs.find((s) => s.id.endsWith('-in')), bOut = branchSegs.find((s) => s.id.endsWith('-out'));
      const lut = [];
      for (const bs of [bIn, bOut]) for (let s = 0; s <= bs.length; s += 1) { const o = offsetOf(bs, s); if (Math.abs(o.off) < 3.1) lut.push([o.sm, o.off]); }
      lut.sort((a, b) => a[0] - b[0]);
      for (const ms of mainSegs) {
        zones.set(ms, (s) => {
          const g = ms.s0 + s;
          let best = null;
          for (const [sm, off] of lut) if (Math.abs(sm - g) < 0.8) best = off;
          if (best === null) return null;
          return { shift: best / 2, length: 2.4 + Math.abs(best) };
        });
      }
    }
    return zones;
  }

  _nearestMainS(main, x, z, a, b) {
    let lo = a, hi = b;
    for (let it = 0; it < 40; it++) {
      const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
      const p1 = main.planAt(m1), p2 = main.planAt(m2);
      if (Math.hypot(p1.x - x, p1.z - z) < Math.hypot(p2.x - x, p2.z - z)) hi = m2; else lo = m1;
    }
    return (lo + hi) / 2;
  }
}
