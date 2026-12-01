// Modèles provisoires du matériel roulant, en vraie géométrie 3D, construits
// selon les conventions d'animation (voir AnimationRig) :
//   repère : avant du véhicule vers +X, haut +Y, droite +Z ; origine au
//   centre du véhicule, au niveau du plan de roulement (y = 0).
// Un modèle importé respectant les mêmes noms de nœuds s'anime à l'identique.

import * as THREE from 'three';
import { bodyProfile, loft, wheelGeometry, merge, box, cyl } from './geometry/loft.js';
import { patchMaterial } from '../world/SurfaceEffects.js';
import { getStock } from './RollingStockCatalog.js';
import { registerPlaceholder } from '../assets/AssetRegistry.js';
import { RAIL_CENTER_OFFSET } from '../rail/TrackAlignment.js';

export const CONTACT_WIRE_HEIGHT = 5.6;

const matCache = new Map();
function paint(hex, { rough = 0.38, metal = 0.35, name = 'paint' } = {}) {
  const key = `${name}:${hex}:${rough}:${metal}`;
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, name });
    matCache.set(key, patchMaterial(m, { snowBias: 0.25 }));
  }
  return matCache.get(key);
}
const STEEL = () => paint(0x2a2c2e, { rough: 0.6, metal: 0.7, name: 'steel' });
const WHEEL = () => paint(0x5e5a55, { rough: 0.45, metal: 0.9, name: 'wheel' });
const TREAD = () => paint(0xb5b2ad, { rough: 0.25, metal: 1, name: 'tread' });
const RUBBER = () => paint(0x1a1a1a, { rough: 0.9, metal: 0, name: 'rubber' });
const SPRING = () => paint(0x3b3f43, { rough: 0.5, metal: 0.8, name: 'spring' });
const lampMat = () => new THREE.MeshStandardMaterial({ color: 0xf0eee6, roughness: 0.2, emissive: 0x000000, emissiveIntensity: 0, name: 'lamp' });
const tailMat = () => new THREE.MeshStandardMaterial({ color: 0x5a1010, roughness: 0.3, emissive: 0x000000, emissiveIntensity: 0, name: 'tail' });

// ------------------------------------------------------------------ bogies
function buildWheelset(radius, withDiscs) {
  const g = new THREE.Group();
  const wg = wheelGeometry(radius);
  for (const side of [1, -1]) {
    const w = new THREE.Mesh(wg, WHEEL());
    // boudin côté intérieur : roue droite (z>0) boudin vers -Z (déjà), roue gauche retournée
    w.position.z = side * RAIL_CENTER_OFFSET;
    if (side < 0) w.rotation.y = Math.PI;
    w.castShadow = true;
    g.add(w);
    // bande de roulement brillante
    const tread = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.002, radius + 0.002, 0.07, 28, 1, true).rotateX(Math.PI / 2), TREAD());
    tread.position.z = side * (RAIL_CENTER_OFFSET + 0.02);
    g.add(tread);
    if (withDiscs) {
      const disc = new THREE.Mesh(cyl(radius * 0.72, 0.05, 0, 0, side * 0.35, 'z', 24), STEEL());
      g.add(disc);
    }
  }
  g.add(new THREE.Mesh(cyl(0.085, 2.1, 0, 0, 0, 'z', 12), WHEEL()));
  // boîtes d'essieu
  for (const side of [1, -1]) g.add(new THREE.Mesh(cyl(0.13, 0.22, 0, 0, side * 1.08, 'z', 12), STEEL()));
  return g;
}

export function buildBogie(stock, name) {
  const g = new THREE.Group();
  g.name = name;
  const r = stock.wheelRadius, n = stock.axlesPerBogie, sp = stock.axleSpacing;
  const span = sp * (n - 1);
  const frameY = r + 0.12;
  const parts = [];
  // longerons latéraux (profil abaissé au centre)
  for (const side of [1, -1]) {
    const z = side * 1.08;
    parts.push(box(span + 0.9, 0.22, 0.16, 0, frameY + 0.05, z));
    parts.push(box(span * 0.55, 0.2, 0.17, 0, frameY - 0.12, z));
    for (let i = 0; i < n; i++) {
      const x = -span / 2 + i * sp;
      parts.push(box(0.34, 0.3, 0.2, x, r + 0.05, z)); // support de boîte
    }
  }
  // traverses
  parts.push(box(0.36, 0.26, 2.2, 0, frameY, 0));
  if (n === 3) { parts.push(box(0.2, 0.2, 2.1, -sp / 2, frameY, 0)); parts.push(box(0.2, 0.2, 2.1, sp / 2, frameY, 0)); }
  else { parts.push(box(0.16, 0.16, 2.1, -span / 2 - 0.35, frameY, 0)); parts.push(box(0.16, 0.16, 2.1, span / 2 + 0.35, frameY, 0)); }
  const frame = new THREE.Mesh(merge(parts), STEEL());
  frame.castShadow = true;
  g.add(frame);
  // suspension primaire (ressorts hélicoïdaux) et secondaire (coussins d'air)
  const springs = [];
  for (const side of [1, -1]) for (let i = 0; i < n; i++) {
    const x = -span / 2 + i * sp;
    springs.push(cyl(0.09, 0.22, x + 0.25, r + 0.28, side * 1.08, 'y', 10));
    springs.push(cyl(0.09, 0.22, x - 0.25, r + 0.28, side * 1.08, 'y', 10));
  }
  g.add(new THREE.Mesh(merge(springs), SPRING()));
  const air = merge([cyl(0.28, 0.22, 0, frameY + 0.24, 1.0, 'y', 18), cyl(0.28, 0.22, 0, frameY + 0.24, -1.0, 'y', 18)]);
  g.add(new THREE.Mesh(air, RUBBER()));
  // amortisseurs anti-lacet + semelles de frein
  const misc = [];
  for (const side of [1, -1]) {
    misc.push(cyl(0.045, 1.0, span / 4, frameY + 0.2, side * 1.25, 'x', 8));
    for (let i = 0; i < n; i++) { const x = -span / 2 + i * sp; misc.push(box(0.12, 0.3, 0.1, x + side * (r + 0.07), r, side * 0.75)); }
  }
  g.add(new THREE.Mesh(merge(misc), paint(0x5b4c2a, { rough: 0.6, metal: 0.4, name: 'damper' })));
  for (let i = 0; i < n; i++) {
    const ws = buildWheelset(r, stock.category === 'emu' || stock.category === 'coach' || stock.category === 'hst');
    ws.name = `wheel_${name}_${i}`;
    ws.userData.radius = r;
    ws.position.set(-span / 2 + i * sp, r, 0);
    g.add(ws);
  }
  return g;
}

// ------------------------------------------------------------------ caisse
const BANDS = [[0.13, 'skirt'], [0.3, 'body'], [0.36, 'stripe'], [0.5, 'body'], [0.8, 'win']];
const M = { body: 0, glass: 1, stripe: 2, roof: 3, skirt: 4, doorway: 5, windscreen: 6, black: 7 };

function bodyMaterials(stock) {
  const lv = stock.livery;
  const interior = new THREE.MeshStandardMaterial({ color: lv.glass || 0x1b2a33, roughness: 0.06, metalness: 0.3, emissive: 0x000000, name: 'interior_glass' });
  return [
    paint(lv.body, { name: 'body' }), interior, paint(lv.stripe, { name: 'stripe' }), paint(lv.roof, { rough: 0.55, metal: 0.5, name: 'roof' }),
    paint(lv.skirt, { rough: 0.6, metal: 0.4, name: 'skirt' }), paint(0x14171a, { rough: 0.8, metal: 0.1, name: 'doorway' }),
    new THREE.MeshStandardMaterial({ color: 0x0e161c, roughness: 0.03, metalness: 0.5, name: 'windscreen' }), paint(0x1c1d1f, { rough: 0.8, metal: 0.2, name: 'black' }),
  ];
}

/** Intervalles de fenêtres latérales (évite portes et cabines). */
function windowRanges(stock, x0, x1) {
  const doors = (stock.doors ?? []).map((d) => [d.at - d.width / 2 - 0.45, d.at + d.width / 2 + 0.45]);
  const free = [];
  let cur = x0;
  for (const [a, b] of doors.sort((p, q) => p[0] - q[0])) { if (a > cur) free.push([cur, a]); cur = Math.max(cur, b); }
  if (cur < x1) free.push([cur, x1]);
  const out = [];
  for (const [a, b] of free) {
    const len = b - a;
    const n = Math.max(0, Math.floor((len + 0.35) / 1.85));
    if (n === 0) continue;
    const w = (len - (n + 1) * 0.35) / n;
    for (let i = 0; i < n; i++) { const s = a + 0.35 + i * (w + 0.35); out.push([s, s + w]); }
  }
  return out;
}

function buildPassengerBody(stock, opts) {
  const L = stock.length, W = stock.width / 2, H = stock.height;
  const yb = stock.floorHeight - 0.25, yt = H - 0.08;
  const cabFront = stock.cab === 'front' || stock.cab === 'both';
  const cabRear = stock.cab === 'both';
  const noseLen = opts.noseLen ?? 3.2;
  const xA = -L / 2 + 0.25, xB = L / 2 - 0.25;
  const winA = xA + (cabRear ? noseLen + 1.0 : 1.0), winB = xB - (cabFront ? noseLen + 1.1 : 1.0);
  const wins = windowRanges(stock, winA, winB);
  const doors = (stock.doors ?? []).map((d) => [d.at - d.width / 2, d.at + d.width / 2]);
  const xs = new Set();
  for (let x = xA; x <= xB; x += 1.0) xs.add(+x.toFixed(3));
  for (const [a, b] of [...wins, ...doors]) { xs.add(+a.toFixed(3)); xs.add(+b.toFixed(3)); }
  const noseT = (x, end) => end > 0 ? (x - (xB - noseLen)) / noseLen : ((xA + noseLen) - x) / noseLen;
  if (cabFront) for (let i = 0; i <= 12; i++) xs.add(+(xB - noseLen + (i / 12) * noseLen).toFixed(3));
  if (cabRear) for (let i = 0; i <= 12; i++) xs.add(+(xA + (i / 12) * noseLen).toFixed(3));
  const sorted = [...xs].filter((x) => x >= xA - 1e-6 && x <= xB + 1e-6).sort((a, b) => a - b);
  const style = opts.nose ?? 'modern';
  const sectionAt = (x) => {
    let t = 0;
    if (cabFront && x > xB - noseLen) t = Math.max(t, noseT(x, 1));
    if (cabRear && x < xA + noseLen) t = Math.max(t, noseT(x, -1));
    t = Math.min(1, Math.max(0, t));
    let w = W, top = yt, bot = yb, rr = opts.roofRadius ?? 0.5;
    if (style === 'modern') {
      w = W * (1 - 0.2 * t * t * t);
      top = yt - (yt - (yb + (yt - yb) * 0.58)) * Math.pow(t, 2.2);
      bot = yb + 0.12 * t * t;
      rr = rr + 0.25 * t;
    } else if (style === 'loco') {
      w = W * (1 - 0.06 * t * t);
      top = yt - (yt - (yb + (yt - yb) * 0.86)) * Math.pow(t, 3);
    } else if (style === 'hst') {
      w = W * (1 - 0.55 * Math.pow(t, 2.5));
      top = yt - (yt - (yb + 0.5)) * Math.pow(t, 1.6);
      bot = yb + 0.25 * t * t;
      rr = Math.min(0.5 + 0.8 * t, 1.2);
    }
    if (!cabFront && x > xB - 0.6) { w -= 0.04 * (x - (xB - 0.6)) / 0.6; }
    if (!cabRear && x < xA + 0.6) { w -= 0.04 * ((xA + 0.6) - x) / 0.6; }
    return { x, t, profile: bodyProfile({ w, yb: bot, yt: top, rb: 0.14, rr, bands: BANDS }) };
  };
  const sections = sorted.map(sectionAt);
  const inRange = (x, list) => list.some(([a, b]) => x > a && x < b);
  const doorTop = stock.floorHeight + 2.0;
  const matFn = ({ x, y, tag, section }) => {
    const t = sections[section].t;
    if (tag === 'under') return M.skirt;
    if (inRange(x, doors) && y > stock.floorHeight - 0.05 && y < doorTop) return M.doorway;
    if (t > 0.18 && (tag === 'win' || tag === 'upper' || (tag === 'roof' && t < 0.92 && style !== 'loco'))) return M.windscreen;
    if (style === 'loco' && t > 0.5 && tag === 'win') return M.windscreen;
    switch (tag) {
      case 'skirt': return M.skirt;
      case 'stripe': return M.stripe;
      case 'win': return inRange(x, wins) ? M.glass : (opts.winBandStripe ? M.stripe : M.body);
      case 'roof': return M.roof;
      default: return M.body;
    }
  };
  const geo = loft(sections, matFn, { capStart: cabRear ? M.body : M.black, capEnd: cabFront ? M.body : M.black });
  const mats = bodyMaterials(stock);
  const shell = new THREE.Mesh(geo, mats);
  shell.name = 'body_shell';
  shell.castShadow = true; shell.receiveShadow = true;
  const g = new THREE.Group();
  g.name = 'body';
  g.add(shell);
  g.userData.interiorMaterials = stock.seats > 0 ? [mats[1]] : [];
  return { group: g, sections, mats, yb, yt, W, noseLen, xA, xB, cabFront, cabRear };
}

function addDoors(group, stock, body) {
  const doorH = 2.0, W = body.W;
  for (const [i, d] of (stock.doors ?? []).entries()) {
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? -1 : 1;
      const door = new THREE.Group();
      door.name = `door_${side}_${i}`;
      const panel = new THREE.Mesh(box(d.width, doorH, 0.04), body.mats[0]);
      const glass = new THREE.Mesh(box(d.width * 0.62, 0.8, 0.05, 0, 0.42, 0), body.mats[6]);
      const stripe = new THREE.Mesh(box(d.width, 0.12, 0.045, 0, -0.62, 0), body.mats[2]);
      door.add(panel, glass, stripe);
      door.position.set(d.at, stock.floorHeight + doorH / 2, s * (W + 0.012));
      // coulissement vers l'extérieur de la caisse (vers l'extrémité la plus proche)
      door.userData.slide = (d.at >= 0 ? 1 : -1) * (d.width * 0.98);
      door.userData.plug = 0.06;
      door.traverse((o) => { o.castShadow = true; });
      group.add(door);
      // marchepied
      group.add(new THREE.Mesh(box(d.width + 0.1, 0.06, 0.25, d.at, stock.floorHeight - 0.32, s * (W - 0.05)), STEEL()));
    }
  }
}

function addLights(group, stock, body, ends) {
  const yb = body.yb;
  for (const end of ends) {
    const sx = end === 'F' ? 1 : -1;
    const sec = end === 'F' ? body.sections[body.sections.length - 1] : body.sections[0];
    const prof = sec.profile;
    const w = prof[1][0];
    const x = sec.x + sx * 0.03;
    const y = yb + 0.55;
    // optiques : disques à face unique tournés vers l'extérieur (invisibles depuis la cabine)
    const lens = (r, px, py, pz) => { const g2 = new THREE.CircleGeometry(r, 20); g2.rotateY(sx > 0 ? Math.PI / 2 : -Math.PI / 2); g2.translate(px, py, pz); return g2; };
    for (const z of [-w * 0.62, w * 0.62]) {
      const head = new THREE.Mesh(lens(0.11, x + sx * 0.005, y, z), lampMat());
      head.name = `light_head_${end}${z > 0 ? 'b' : 'a'}`;
      const tail = new THREE.Mesh(lens(0.06, x + sx * 0.005, y, z + (z > 0 ? -0.26 : 0.26)), tailMat());
      tail.name = `light_tail_${end}${z > 0 ? 'b' : 'a'}`;
      group.add(head, tail);
    }
    // feu de toiture (fanal), sur la face avant
    const topY = yb + (Math.max(...prof.map((p) => p[1])) - yb) * 0.92;
    const top = new THREE.Mesh(lens(0.08, x + sx * 0.005, Math.min(topY, yb + 2.2), 0), lampMat());
    top.name = `light_head_${end}c`;
    group.add(top);
    // attelage
    if (stock.category === 'emu' || stock.category === 'hst') {
      const coupler = merge([cyl(0.09, 0.9, x + sx * 0.35, yb + 0.12, 0, 'x', 12), box(0.3, 0.35, 0.35, x + sx * 0.82, yb + 0.12, 0)]);
      group.add(new THREE.Mesh(coupler, STEEL()));
    }
  }
}

/** Fixe le nom des feux selon la convention (_F / _R suivis d'un suffixe). */
function fixLightNames(group) {
  group.traverse((o) => {
    const m = /^light_(head|tail)_([FR])(.*)$/.exec(o.name);
    if (m) o.name = `light_${m[1]}_${m[2]}_${m[3] || '0'}`;
  });
}

/** Poste de conduite : pupitre, écrans, siège, cloison arrière de cabine. */
function addCabInterior(group, stock, body, ends) {
  const desk = paint(0x2b3036, { rough: 0.7, metal: 0.2, name: 'desk' });
  const screen = new THREE.MeshStandardMaterial({ color: 0x0a1a24, emissive: 0x3a8ac0, emissiveIntensity: 0.6, roughness: 0.2 });
  const seat = paint(0x30343a, { rough: 0.9, metal: 0, name: 'seat' });
  for (const end of ends) {
    const sx = end === 'F' ? 1 : -1;
    const xEnd = end === 'F' ? body.xB : body.xA;
    const floor = stock.floorHeight;
    const n = (body.noseLen ?? 3) ;
    const x0 = xEnd - sx * (n * 0.55);
    const g = new THREE.Group(); g.name = `cab_${end}`;
    const top = box(1.0, 0.12, 2.3); top.rotateZ(-sx * 0.35); top.translate(x0 + sx * 0.25, floor + 1.15, 0);
    g.add(new THREE.Mesh(merge([box(0.9, 1.05, 2.4, x0 + sx * 0.3, floor + 0.52, 0), top]), desk));
    const scr = []; for (const z of [-0.55, 0, 0.55]) { const s2 = box(0.04, 0.22, 0.34); s2.rotateZ(-sx * 0.35); s2.translate(x0 + sx * 0.2, floor + 1.25, z); scr.push(s2); }
    g.add(new THREE.Mesh(merge(scr), screen));
    g.add(new THREE.Mesh(merge([box(0.55, 0.1, 0.55, x0 - sx * 0.7, floor + 0.55, 0.45), box(0.1, 0.7, 0.55, x0 - sx * 1.0, floor + 0.9, 0.45), cyl(0.05, 0.5, x0 - sx * 0.7, floor + 0.28, 0.45)]), seat));
    g.add(new THREE.Mesh(box(0.06, body.yt - floor - 0.1, body.W * 2 - 0.1, x0 - sx * 1.5, (body.yt + floor) / 2, 0), desk));
    // tablier avant sous le pare-brise (masque l'arrière des projecteurs)
    g.add(new THREE.Mesh(box(1.3, 1.25, Math.min(2.3, body.W * 1.6), xEnd - sx * 0.95, floor + 0.62, 0), desk));
    group.add(g);
  }
}

function addBuffers(group, stock, yb, ends = ['F', 'R']) {
  const L = stock.length;
  for (const end of ends) {
    const sx = end === 'F' ? 1 : -1;
    const x = sx * (L / 2 - 0.3);
    const parts = [];
    for (const z of [-0.875, 0.875]) {
      parts.push(cyl(0.11, 0.45, x + sx * 0.12, yb + 0.06, z, 'x', 12));
      parts.push(cyl(0.2, 0.04, x + sx * 0.36, yb + 0.06, z, 'x', 16));
    }
    parts.push(box(0.25, 0.3, 2.6, x - sx * 0.05, yb + 0.06, 0)); // traverse de tamponnement
    parts.push(cyl(0.05, 0.4, x + sx * 0.2, yb + 0.06, 0, 'x', 8));  // crochet
    group.add(new THREE.Mesh(merge(parts), STEEL()));
    // traverse peinte en rouge sur les wagons
  }
}

function addUnderframe(group, stock, yb) {
  const half = stock.bogieCenters / 2 - 1.8;
  if (half < 1) return;
  const parts = [];
  const n = Math.max(1, Math.floor(half * 2 / 3.2));
  for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * (half * 2 / n);
    parts.push(box(2.4, 0.55 + (i % 2) * 0.15, 1.7 - (i % 3) * 0.2, x, yb - 0.32, 0));
  }
  group.add(new THREE.Mesh(merge(parts), STEEL()));
}

function addPantograph(group, stock, x, roofY) {
  const p = new THREE.Group();
  p.name = 'pantograph_0';
  p.position.set(x, roofY, 0);
  const base = merge([box(1.6, 0.08, 1.2, 0, 0.3, 0), cyl(0.07, 0.3, -0.6, 0.15, 0.5), cyl(0.07, 0.3, -0.6, 0.15, -0.5), cyl(0.07, 0.3, 0.6, 0.15, 0.5), cyl(0.07, 0.3, 0.6, 0.15, -0.5)]);
  p.add(new THREE.Mesh(base, paint(0x8a8f94, { rough: 0.4, metal: 0.7, name: 'insulator' })));
  const l1 = 1.45, l2 = 1.55;
  const lower = new THREE.Group(); lower.name = 'panto_lower'; lower.position.set(-0.6, 0.36, 0);
  lower.add(new THREE.Mesh(merge([box(l1, 0.06, 0.06, l1 / 2, 0, 0.35), box(l1, 0.06, 0.06, l1 / 2, 0, -0.35), box(0.06, 0.06, 0.76, 0.05, 0, 0)]), STEEL()));
  const upper = new THREE.Group(); upper.name = 'panto_upper'; upper.position.set(l1, 0, 0);
  upper.add(new THREE.Mesh(merge([box(l2, 0.04, 0.04, l2 / 2, 0, 0.05), box(l2, 0.04, 0.04, l2 / 2, 0, -0.05)]), STEEL()));
  const head = new THREE.Group(); head.name = 'panto_head'; head.position.set(l2, 0, 0);
  head.add(new THREE.Mesh(merge([box(0.08, 0.05, 1.55, 0, 0.12, 0), box(0.25, 0.05, 0.05, 0, 0.05, 0.6), box(0.25, 0.05, 0.05, 0, 0.05, -0.6), cyl(0.025, 0.3, 0, 0.1, 0.9, 'z', 6), cyl(0.025, 0.3, 0, 0.1, -0.9, 'z', 6)]), paint(0x9aa0a5, { metal: 0.8, rough: 0.35, name: 'pantohead' })));
  upper.add(head); lower.add(upper); p.add(lower);
  p.userData.l1 = l1; p.userData.l2 = l2;
  p.userData.reach = CONTACT_WIRE_HEIGHT - (roofY + 0.36) - 0.15;
  group.add(p);
  // équipements de toiture : disjoncteur, climatisation
  const eq = merge([box(2.2, 0.35, 1.5, x - 2.5, roofY + 0.17, 0), cyl(0.08, 0.5, x + 1.3, roofY + 0.25, 0.4), box(0.5, 0.2, 0.3, x + 1.3, roofY + 0.1, 0.4)]);
  group.add(new THREE.Mesh(eq, paint(0x6c7176, { rough: 0.5, metal: 0.6, name: 'roofeq' })));
}

// ------------------------------------------------------------------ styles
function buildModern(stock) {
  const root = new THREE.Group();
  const body = buildPassengerBody(stock, { nose: stock.style === 'hst' ? 'hst' : 'modern', noseLen: stock.style === 'hst' ? 7 : 3.4 });
  root.add(body.group);
  addDoors(body.group, stock, body);
  const ends = []; if (body.cabFront) ends.push('F'); if (body.cabRear) ends.push('R');
  addLights(body.group, stock, body, ends);
  addCabInterior(body.group, stock, body, ends);
  addUnderframe(body.group, stock, body.yb);
  if (!body.cabFront || !body.cabRear) {
    // soufflets d'intercirculation
    for (const end of ['F', 'R']) {
      if ((end === 'F' && body.cabFront) || (end === 'R' && body.cabRear)) continue;
      const sx = end === 'F' ? 1 : -1;
      const g = cyl(1.05, 0.5, sx * (stock.length / 2 - 0.05), body.yb + 1.45, 0, 'x', 20);
      g.scale(1, 1.25, 1);
      body.group.add(new THREE.Mesh(g, RUBBER()));
    }
  }
  if (stock.pantograph) addPantograph(body.group, stock, -stock.length / 2 + 6.5, body.yt);
  else {
    const ac = merge([box(3.2, 0.32, 1.6, stock.length / 4, body.yt + 0.12, 0), box(3.2, 0.32, 1.6, -stock.length / 4, body.yt + 0.12, 0)]);
    body.group.add(new THREE.Mesh(ac, paint(0x7d8388, { rough: 0.5, metal: 0.5, name: 'roofeq' })));
  }
  root.userData.interiorMaterials = body.group.userData.interiorMaterials;
  return root;
}

function buildLocomotive(stock) {
  const root = new THREE.Group();
  const body = buildPassengerBody(stock, { nose: 'loco', noseLen: 1.6, roofRadius: 0.32, winBandStripe: false });
  root.add(body.group);
  // grilles latérales
  const grilles = [];
  for (const side of [1, -1]) for (let i = 0; i < 4; i++) grilles.push(box(1.1, 0.7, 0.03, -3.6 + i * 2.4, body.yb + (body.yt - body.yb) * 0.62, side * (body.W + 0.005)));
  body.group.add(new THREE.Mesh(merge(grilles), paint(0x3a3f44, { rough: 0.7, metal: 0.5, name: 'grille' })));
  // portes de cabine (non animées en service)
  addLights(body.group, stock, body, ['F', 'R']);
  addCabInterior(body.group, stock, body, ['F', 'R']);
  addBuffers(body.group, stock, body.yb + 0.15);
  addUnderframe(body.group, stock, body.yb);
  if (stock.pantograph) {
    addPantograph(body.group, stock, -stock.length / 2 + 4.5, body.yt);
    const p2 = body.group.getObjectByName('pantograph_0').clone();
    p2.name = 'pantograph_1'; p2.position.x = stock.length / 2 - 4.5; p2.scale.x = -1;
    body.group.add(p2);
  } else {
    // capot moteur, échappement
    body.group.add(new THREE.Mesh(merge([box(6, 0.3, 1.8, 0, body.yt + 0.1, 0), cyl(0.18, 0.4, 1.2, body.yt + 0.35, 0)]), paint(0x2a2d30, { name: 'exhaust' })));
  }
  return root;
}

function buildFlatWagon(stock, params) {
  const root = new THREE.Group();
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  const L = stock.length, yb = stock.floorHeight;
  const frame = merge([box(L - 0.8, 0.45, 0.3, 0, yb - 0.15, 1.1), box(L - 0.8, 0.45, 0.3, 0, yb - 0.15, -1.1), box(L - 1.5, 0.6, 0.4, 0, yb - 0.25, 0),
    ...Array.from({ length: 7 }, (_, i) => box(0.2, 0.25, 2.4, -L / 2 + 1 + i * (L - 2) / 6, yb - 0.05, 0))]);
  body.add(new THREE.Mesh(frame, paint(stock.livery.body, { rough: 0.7, metal: 0.4, name: 'frame' })));
  addBuffers(body, stock, yb - 0.1);
  // conteneurs (20' et 40') — ondulations via texture procédurale + nervures géométriques
  const colors = [0x1e5aa8, 0xb23a2a, 0x2d7a4a, 0xd8a12a, 0x8a8f94, 0x6b3b7a, 0xe36b1f];
  const rnd = mulberryLite(params.seed ?? 1);
  let x = -L / 2 + 0.6;
  const usable = L - 1.2;
  const pattern = usable > 18 ? (rnd() > 0.5 ? [12.19, 6.06] : [6.06, 6.06, 6.06]) : [12.19];
  for (const len of pattern) {
    if (rnd() < 0.12) { x += len + 0.1; continue; }
    const h = 2.59, w = 2.44;
    const c = new THREE.Group();
    const mat = paint(colors[Math.floor(rnd() * colors.length)], { rough: 0.55, metal: 0.45, name: 'container' });
    const ribs = [];
    const n = Math.floor(len / 0.3);
    for (let i = 0; i < n; i++) for (const s of [1, -1]) ribs.push(box(0.08, h - 0.2, 0.03, -len / 2 + 0.15 + i * 0.3, 0, s * (w / 2 + 0.01)));
    c.add(new THREE.Mesh(box(len, h, w), mat));
    c.add(new THREE.Mesh(merge(ribs), mat));
    c.add(new THREE.Mesh(merge([box(0.15, h, w + 0.04, len / 2 - 0.075, 0, 0), box(0.15, h, w + 0.04, -len / 2 + 0.075, 0, 0), box(len, 0.15, w + 0.04, 0, h / 2 - 0.07, 0), box(len, 0.15, w + 0.04, 0, -h / 2 + 0.07, 0)]), paint(0x3b3e41, { rough: 0.6, metal: 0.6, name: 'cframe' })));
    c.position.set(x + len / 2, yb + 0.15 + h / 2, 0);
    body.add(c);
    x += len + 0.1;
  }
  return root;
}

function buildHopper(stock) {
  const root = new THREE.Group();
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  const L = stock.length, yb = stock.floorHeight;
  // trémie : section trapézoïdale extrudée le long de X
  const shape = new THREE.Shape();
  const w = stock.width / 2;
  shape.moveTo(-0.5, yb - 0.3); shape.lineTo(0.5, yb - 0.3); shape.lineTo(w, yb + 0.9); shape.lineTo(w, stock.height - 0.1);
  shape.lineTo(-w, stock.height - 0.1); shape.lineTo(-w, yb + 0.9); shape.lineTo(-0.5, yb - 0.3);
  const ext = new THREE.ExtrudeGeometry(shape, { depth: L - 2.6, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  ext.translate(0, 0, -(L - 2.6) / 2); ext.rotateY(Math.PI / 2);
  const m = paint(stock.livery.body, { rough: 0.6, metal: 0.5, name: 'hopper' });
  body.add(new THREE.Mesh(ext, m));
  // raidisseurs verticaux, passerelles, trappes
  const ribs = [];
  for (let i = 0; i <= 8; i++) for (const s of [1, -1]) ribs.push(box(0.1, stock.height - yb - 1.0, 0.08, -(L - 2.6) / 2 + i * (L - 2.6) / 8, (stock.height + yb + 0.8) / 2, s * (w + 0.05)));
  ribs.push(box(L - 0.6, 0.3, 2.6, 0, yb - 0.1, 0));
  for (const s of [1, -1]) ribs.push(box(1.0, 0.6, 0.5, s * (L / 2 - 0.9), yb + 0.3, 1.1), box(1.0, 0.6, 0.5, s * (L / 2 - 0.9), yb + 0.3, -1.1));
  body.add(new THREE.Mesh(merge(ribs), paint(stock.livery.stripe, { rough: 0.6, metal: 0.5, name: 'ribs' })));
  const hatches = []; for (let i = 0; i < 4; i++) hatches.push(cyl(0.35, 0.1, -L / 3 + i * L / 4.5, stock.height - 0.05, 0, 'y', 16));
  body.add(new THREE.Mesh(merge(hatches), STEEL()));
  addBuffers(body, stock, yb - 0.05);
  return root;
}

function buildSteam(stock) {
  const root = new THREE.Group();
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  const L = stock.length, r = 0.85, by = 2.55;
  const black = paint(stock.livery.body, { rough: 0.45, metal: 0.5, name: 'steamblack' });
  const red = paint(stock.livery.stripe, { rough: 0.5, metal: 0.4, name: 'steamred' });
  const brass = paint(0xb08a3c, { rough: 0.3, metal: 1, name: 'brass' });
  body.add(new THREE.Mesh(cyl(r, L * 0.55, L * 0.08, by, 0, 'x', 32), black)); // chaudière
  body.add(new THREE.Mesh(cyl(r + 0.05, 1.4, L / 2 - 1.3, by, 0, 'x', 32), black)); // boîte à fumée
  body.add(new THREE.Mesh(cyl(0.32, 0.9, L / 2 - 1.3, by + r + 0.35, 0, 'y', 20, 0.38), black)); // cheminée
  body.add(new THREE.Mesh(cyl(0.35, 0.5, 0.6, by + r + 0.15, 0, 'y', 20), brass)); // dôme
  body.add(new THREE.Mesh(merge([box(3.0, 2.2, 2.9, -L / 2 + 1.7, 2.75, 0), box(3.3, 0.12, 3.1, -L / 2 + 1.7, 3.9, 0)]), black)); // cabine
  body.add(new THREE.Mesh(merge([box(L - 0.4, 0.3, 2.9, 0, 1.25, 0), box(L * 0.6, 0.06, 0.3, 0.3, 1.95, 1.4), box(L * 0.6, 0.06, 0.3, 0.3, 1.95, -1.4)]), red)); // tablier, longerons
  const head = new THREE.Mesh(cyl(0.16, 0.1, L / 2 - 0.55, by + 0.6, 0, 'x', 16), lampMat()); head.name = 'light_head_F_0'; body.add(head);
  addBuffers(body, stock, 1.1);
  // roues motrices (3 essieux) liées au châssis + bielles d'accouplement
  const wr = stock.wheelRadius;
  for (let i = 0; i < 3; i++) {
    const ws = new THREE.Group(); ws.name = `wheel_drive_${i}`; ws.userData.radius = wr;
    const disc = wheelGeometry(wr, 36);
    for (const s of [1, -1]) {
      const w = new THREE.Mesh(disc, black); w.position.z = s * RAIL_CENTER_OFFSET; if (s < 0) w.rotation.y = Math.PI; ws.add(w);
      const spokes = []; for (let k = 0; k < 14; k++) { const g = box(0.06, wr * 0.85, 0.05); g.translate(0, wr * 0.45, 0); g.rotateZ(k * Math.PI * 2 / 14); spokes.push(g); }
      const sp = merge(spokes); sp.translate(0, 0, s * (RAIL_CENTER_OFFSET + 0.08)); ws.add(new THREE.Mesh(sp, red));
      ws.add(new THREE.Mesh(cyl(0.12, 0.12, 0, -0.32, s * (RAIL_CENTER_OFFSET + 0.15), 'z', 12), STEEL())); // maneton
    }
    ws.add(new THREE.Mesh(cyl(0.1, 1.9, 0, 0, 0, 'z', 12), STEEL()));
    ws.position.set(-2.5 + i * 2.05, wr, 0);
    body.add(ws);
  }
  for (const s of [1, -1]) {
    const rod = new THREE.Mesh(box(4.3, 0.12, 0.06), paint(0x9aa0a6, { rough: 0.3, metal: 1, name: 'rod' }));
    rod.name = `rod_${s > 0 ? 'R' : 'L'}`;
    rod.position.set(-0.45, wr, s * (RAIL_CENTER_OFFSET + 0.24));
    rod.userData.crank = 0.32; rod.userData.phase = s > 0 ? Math.PI / 2 : 0;
    body.add(rod);
    body.add(new THREE.Mesh(cyl(0.32, 1.3, L / 2 - 1.6, 1.25, s * 1.15, 'x', 18), black)); // cylindres
  }
  return root;
}

function mulberryLite(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * Construit le modèle provisoire complet d'un véhicule.
 * @returns {THREE.Group} racine avec 'body', 'bogie_front', 'bogie_rear'
 */
export function buildRollingStock(stockId, params = {}) {
  const stock = getStock(stockId);
  let root;
  switch (stock.style) {
    case 'modern': case 'hst': root = buildModern(stock); break;
    case 'classic': root = buildModern({ ...stock }); break;
    case 'locomotive': root = buildLocomotive(stock); break;
    case 'flat': root = buildFlatWagon(stock, params); break;
    case 'hopper': root = buildHopper(stock); break;
    case 'steam': root = buildSteam(stock); break;
    default: root = buildLocomotive(stock);
  }
  root.name = stockId;
  let bf, br;
  if (stock.style === 'steam') {
    // bissel avant à petites roues ; pivot arrière sous la cabine (roues motrices dans le châssis)
    bf = buildBogie({ ...stock, wheelRadius: 0.45, axleSpacing: 1.9 }, 'bogie_front');
    br = new THREE.Group(); br.name = 'bogie_rear';
  } else {
    bf = buildBogie(stock, 'bogie_front');
    br = buildBogie(stock, 'bogie_rear');
  }
  bf.position.x = stock.bogieCenters / 2; br.position.x = -stock.bogieCenters / 2;
  root.add(bf, br);
  fixLightNames(root);
  if (!root.userData.interiorMaterials) root.userData.interiorMaterials = root.getObjectByName('body')?.userData.interiorMaterials ?? [];
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}

registerPlaceholder('rollingStock', (params) => buildRollingStock(params.stockId, params));
