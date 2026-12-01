// Construit une ligne complète à partir d'une description déclarative :
// tracé principal, gares (terminus ou avec voie d'évitement), zones de
// vitesse, ouvrages (viaducs, tunnels). Produit le graphe du réseau, les
// quais, les aiguillages et les zones d'ouvrages, prêts pour la simulation
// et pour la génération de géométrie.

import { TrackAlignment } from './TrackAlignment.js';
import { TrackNetwork, TrackSegment } from './TrackNetwork.js';

export const TRACK_SPACING = 4.5; // entraxe des voies (m)

/**
 * @param {object} spec
 * @param {{x,z,heading,elevation}} spec.start
 * @param {Array} spec.plan  commandes : ['straight', L] | ['curve', R, angle, spiral]
 * @param {Array} spec.stations {id, name, at, platformLength, loop?:'left'|'right', terminus?:'start'|'end', side?:1|-1}
 * @param {Array} [spec.speedZones] {from, to, limit (km/h)}
 * @param {Array} [spec.structures] {type:'viaduct'|'tunnel'|'truss', from, to, name}
 * @param {Function} [spec.profile] (alignment) => points du profil en long
 */
export function buildLine(spec) {
  const main = new TrackAlignment(spec.start, spec.alignmentOptions);
  for (const cmd of spec.plan) {
    const [op, ...args] = cmd;
    if (op === 'straight') main.straight(args[0]);
    else if (op === 'curve') main.curve(args[0], args[1], args[2]);
    else throw new Error(`Commande de tracé inconnue : ${op}`);
  }
  if (spec.profile) main.setProfile(spec.profile(main), spec.verticalCurveLength ?? 200);

  const L = main.length;
  const network = new TrackNetwork();
  const cuts = new Set([0, L]);
  const loops = [];
  const LOOP_R = 300;
  const loopAngle = Math.acos(1 - TRACK_SPACING / (2 * LOOP_R)); // rad
  const sLen = 2 * LOOP_R * Math.sin(loopAngle);                  // emprise longitudinale d'une S
  const arcLen = LOOP_R * loopAngle;

  for (const st of spec.stations) {
    const half = st.platformLength / 2;
    if (st.loop) {
      const mid = st.platformLength + 30;
      const a = st.at - mid / 2 - sLen, b = st.at + mid / 2 + sLen;
      // la zone d'évitement doit être en alignement droit
      for (let s = a; s <= b; s += 5) {
        if (Math.abs(main.planAt(s).curvature) > 1e-6) throw new Error(`Gare ${st.id} : la voie d'évitement doit être en alignement droit (s=${s.toFixed(0)})`);
      }
      loops.push({ st, a, b, mid, side: st.loop === 'left' ? -1 : 1 });
      cuts.add(a); cuts.add(a + sLen); cuts.add(b - sLen); cuts.add(b);
      cuts.add(st.at - half); cuts.add(st.at + half);
    } else {
      cuts.add(Math.max(0, st.at - half)); cuts.add(Math.min(L, st.at + half));
    }
  }
  for (const z of spec.speedZones ?? []) { cuts.add(z.from); cuts.add(z.to); }
  const sorted = [...cuts].filter((c) => c >= 0 && c <= L).sort((x, y) => x - y)
    .filter((c, i, arr) => i === 0 || c - arr[i - 1] > 0.5);

  const limitAt = (s) => {
    let lim = spec.lineSpeed ?? 140;
    for (const z of spec.speedZones ?? []) if (s >= z.from && s < z.to) lim = Math.min(lim, z.limit);
    return lim / 3.6;
  };
  const structuresIn = (a, b) => (spec.structures ?? []).filter((z) => z.to > a && z.from < b)
    .map((z) => ({ ...z, from: Math.max(0, z.from - a), to: Math.min(b - a, z.to - a) }));

  // segments de la voie principale
  const mainSegs = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const s0 = sorted[i], s1 = sorted[i + 1];
    const seg = new TrackSegment(`main-${i}`, main, s0, s1, { speedLimit: limitAt((s0 + s1) / 2), zones: structuresIn(s0, s1), electrified: spec.electrified ?? true });
    seg.chainage = s0;
    network.addSegment(seg);
    mainSegs.push(seg);
  }
  const segAt = (s) => mainSegs.find((sg) => s >= sg.s0 - 1e-6 && s < sg.s1 - 1e-6) ?? mainSegs[mainSegs.length - 1];

  // nœuds de la voie principale
  for (let i = 0; i < mainSegs.length; i++) {
    const seg = mainSegs[i];
    if (i === 0) network.attach('buffer-start', seg, 'start');
    if (i === mainSegs.length - 1) network.attach('buffer-end', seg, 'end');
    if (i < mainSegs.length - 1) {
      const sAt = seg.s1;
      const lp = loops.find((l) => Math.abs(l.a - sAt) < 0.5 || Math.abs(l.b - sAt) < 0.5);
      const id = `n-${i}`;
      if (lp) {
        const n = network.node(`sw-${lp.st.id}-${Math.abs(lp.a - sAt) < 0.5 ? 'a' : 'b'}`, 'switch');
        const isA = Math.abs(lp.a - sAt) < 0.5;
        network.attach(n.id, seg, 'end', isA ? 'trunk' : 'branch');
        network.attach(n.id, mainSegs[i + 1], 'start', isA ? 'branch' : 'trunk');
      } else {
        network.attach(id, seg, 'end');
        network.attach(id, mainSegs[i + 1], 'start');
      }
    }
  }
  // pour un aiguillage B (sortie), le tronc doit être le segment au-delà : corriger les rôles
  for (const n of network.nodes.values()) {
    if (!n.isSwitch) continue;
    if (!n.trunk) {
      // cas impossible : chaque nœud a été construit avec un tronc
      throw new Error(`Aiguillage ${n.id} sans tronc`);
    }
  }

  // voies d'évitement
  const switches = [];
  const platforms = [];
  const stations = [];
  for (const lp of loops) {
    const { st, a, b, mid, side } = lp;
    const p0 = main.planAt(a);
    const branch = new TrackAlignment({ x: p0.x, z: p0.z, heading: p0.heading, elevation: main.elevationAt(a) }, spec.alignmentOptions);
    const ang = side * loopAngle * 180 / Math.PI;
    branch.arc(LOOP_R, ang).arc(LOOP_R, -ang).straight(mid).arc(LOOP_R, -ang).arc(LOOP_R, ang);
    // profil : recopié de la voie principale (abscisses rapportées)
    const ratio = (b - a) / branch.length;
    const pts = [];
    for (let s = 0; s <= branch.length + 1e-6; s += 10) pts.push({ s, h: main.elevationAt(a + s * ratio) });
    pts.push({ s: branch.length, h: main.elevationAt(b) });
    branch.setProfile(pts.filter((p, i, arr) => i === 0 || p.s - arr[i - 1].s > 1), 5);
    branch.maxCant = 0; // pas de dévers dans les branches d'aiguillage
    const bl = branch.length;
    const half = st.platformLength / 2;
    const pa = 2 * arcLen + (mid - st.platformLength) / 2;
    const segIn = network.addSegment(new TrackSegment(`loop-${st.id}-in`, branch, 0, pa, { speedLimit: 40 / 3.6, electrified: spec.electrified ?? true }));
    const segPl = network.addSegment(new TrackSegment(`loop-${st.id}-platform`, branch, pa, pa + st.platformLength, { speedLimit: 40 / 3.6, electrified: spec.electrified ?? true }));
    const segOut = network.addSegment(new TrackSegment(`loop-${st.id}-out`, branch, pa + st.platformLength, bl, { speedLimit: 40 / 3.6, electrified: spec.electrified ?? true }));
    network.attach(`sw-${st.id}-a`, segIn, 'start', 'branch');
    network.attach(`loop-${st.id}-n1`, segIn, 'end'); network.attach(`loop-${st.id}-n1`, segPl, 'start');
    network.attach(`loop-${st.id}-n2`, segPl, 'end'); network.attach(`loop-${st.id}-n2`, segOut, 'start');
    network.attach(`sw-${st.id}-b`, segOut, 'end', 'branch');
    switches.push({ node: network.nodes.get(`sw-${st.id}-a`), s: a, alignment: main, divergeSide: side, facing: 1 });
    switches.push({ node: network.nodes.get(`sw-${st.id}-b`), s: b, alignment: main, divergeSide: side, facing: -1 });
    const mainPl = segAt(st.at - half + 0.1);
    platforms.push({ id: `${st.id}-1`, station: st.id, segment: mainPl, from: 0, to: mainPl.length, side: -side, track: 'main' });
    platforms.push({ id: `${st.id}-2`, station: st.id, segment: segPl, from: 0, to: segPl.length, side, track: 'loop' });
    stations.push({ ...st, platforms: [`${st.id}-1`, `${st.id}-2`], loopAlignment: branch, side: -side });
  }
  for (const st of spec.stations) {
    if (st.loop) continue;
    const seg = segAt(Math.max(0, st.at - st.platformLength / 2) + 0.1);
    const side = st.side ?? 1;
    platforms.push({ id: `${st.id}-1`, station: st.id, segment: seg, from: 0, to: seg.length, side, track: 'main' });
    stations.push({ ...st, platforms: [`${st.id}-1`], side });
  }
  // les aiguilles B ont été construites avec tronc = segment au-delà, branche = segment de voie principale
  // (rôle inversé ci-dessus selon isA) ; on ordonne les branches : [voie directe, voie déviée]
  for (const sw of switches) {
    const n = sw.node;
    const rank = (l) => (l.segment.alignment === main ? 0 : 1);
    n.branches.sort((x, y) => rank(x) - rank(y));
  }

  const errors = network.validate();
  if (errors.length) throw new Error('Réseau incohérent :\n' + errors.join('\n'));

  return { main, network, switches, platforms, stations, mainSegments: mainSegs, loops, length: L, structures: spec.structures ?? [] };
}
