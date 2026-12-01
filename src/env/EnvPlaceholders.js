// Modèles provisoires 3D : bâtiments de village, ferme, église, silo,
// château, végétation (feuillus, conifères, peupliers, fruitiers, buissons),
// rochers, véhicules routiers. Géométrie réelle, aucune image plaquée.

import * as THREE from 'three';
import { registerPlaceholder } from '../assets/AssetRegistry.js';
import { box, cyl, merge, mesh, gableRoof, hipRoof, metricUV } from '../core/geometry.js';
import { Noise2D } from '../core/math/noise.js';
import { RNG } from '../core/math/random.js';

const M = (ctx, n) => ctx.materials.get(n);
const noise = new Noise2D(4242);

function windowParts(w, h, x, y, z, rotY) {
  const frame = [], glass = [], shut = [];
  const T = (g) => { g.rotateY(rotY); g.translate(x, y, z); return g; };
  frame.push(T(box(w + 0.22, 0.1, 0.08, 0, h / 2 + 0.05, 0.04)), T(box(w + 0.3, 0.08, 0.16, 0, -h / 2 - 0.04, 0.08)),
    T(box(0.1, h, 0.07, -w / 2 - 0.05, 0, 0.035)), T(box(0.1, h, 0.07, w / 2 + 0.05, 0, 0.035)), T(box(0.04, h, 0.05, 0, 0, 0.03)));
  glass.push(T(box(w, h, 0.02, 0, 0, 0.01)));
  shut.push(T(box(w / 2, h, 0.035, -w * 0.75 - 0.1, 0, 0.05)), T(box(w / 2, h, 0.035, w * 0.75 + 0.1, 0, 0.05)));
  return { frame, glass, shut };
}

const HOUSES = {
  1: { L: 9, D: 7, floors: 2, roof: 'gable', roofMat: 'roofTiles', wall: 'plaster', shut: 'shutterBlue', pitch: 32 },
  2: { L: 8, D: 6.5, floors: 1, roof: 'gable', roofMat: 'roofTiles', wall: 'stone', shut: 'shutterGreen', pitch: 38, attic: true },
  3: { L: 7, D: 9, floors: 3, roof: 'hip', roofMat: 'slate', wall: 'plaster', shut: 'shutterGreen', pitch: 40 },
  4: { L: 13, D: 7.5, floors: 2, roof: 'gable', roofMat: 'roofTiles', wall: 'stone', shut: 'shutterBlue', pitch: 30 },
  5: { L: 6.5, D: 5.5, floors: 1, roof: 'gable', roofMat: 'roofTiles', wall: 'plaster', shut: 'shutterGreen', pitch: 35 },
  6: { L: 10, D: 9, floors: 2, roof: 'gable', roofMat: 'slate', wall: 'stone', shut: 'shutterBlue', pitch: 45, dormers: true },
};

registerPlaceholder('villageHouse', (p, ctx) => {
  const v = HOUSES[p.variant] ?? HOUSES[1];
  const g = new THREE.Group();
  const fh = 3.0, H = v.floors * fh + (v.attic ? 0.8 : 0);
  const walls = mesh(box(v.L, H, v.D, 0, H / 2, 0), M(ctx, v.wall), 'walls');
  walls.userData.tint = true;
  g.add(walls);
  g.add(mesh(merge([box(v.L + 0.08, 0.5, v.D + 0.08, 0, 0.25, 0), box(v.L + 0.12, 0.18, v.D + 0.12, 0, H - 0.09, 0)]), M(ctx, 'stoneDark')));
  const parts = { frame: [], glass: [], shut: [] };
  const push = (r) => { parts.frame.push(...r.frame); parts.glass.push(...r.glass); parts.shut.push(...r.shut); };
  for (let f = 0; f < v.floors; f++) {
    const y = f * fh + 1.65;
    const n = Math.max(1, Math.round(v.L / 3));
    for (let i = 0; i < n; i++) {
      const x = -v.L / 2 + (i + 0.5) * v.L / n;
      if (!(f === 0 && i === Math.floor(n / 2))) push(windowParts(0.95, 1.3, x, y, v.D / 2, 0));
      if ((i + f) % 2 === 0) push(windowParts(0.95, 1.3, x, y, -v.D / 2, Math.PI));
    }
    if (v.D > 6) push(windowParts(0.8, 1.2, v.L / 2, y, 0, Math.PI / 2));
  }
  // porte d'entrée
  const doorX = -v.L / 2 + (Math.floor(Math.max(1, Math.round(v.L / 3)) / 2) + 0.5) * v.L / Math.max(1, Math.round(v.L / 3));
  g.add(mesh(merge([box(1.1, 2.2, 0.08, doorX, 1.1 + 0.05, v.D / 2 + 0.03)]), M(ctx, 'woodDark')));
  g.add(mesh(merge([box(1.5, 0.15, 0.4, doorX, 0.08, v.D / 2 + 0.2)]), M(ctx, 'stoneDark')));
  g.add(mesh(merge(parts.frame), M(ctx, 'frame')));
  g.add(mesh(merge(parts.glass), M(ctx, 'windowLit'), 'windows_lit'));
  g.add(mesh(merge(parts.shut), M(ctx, v.shut)));
  // toiture
  if (v.roof === 'gable') {
    const { roof, gables, rise } = gableRoof(v.L, v.D, v.pitch, 0.45);
    roof.translate(0, H + rise, 0); gables.translate(0, H, 0);
    g.add(mesh(roof, M(ctx, v.roofMat), 'roof'));
    const gm = mesh(gables, M(ctx, v.wall)); gm.userData.tint = true; g.add(gm);
    // cheminée
    g.add(mesh(box(0.7, rise + 1.2, 0.7, v.L * 0.3, H + rise * 0.6 + 0.5, v.D * 0.12), M(ctx, 'brick')));
    if (v.dormers) {
      for (const x of [-v.L / 4, v.L / 4]) {
        const dm = box(1.4, 1.5, 1.6, x, H + rise * 0.35 + 0.6, v.D / 4);
        g.add(mesh(dm, M(ctx, v.wall)));
        const dr = gableRoof(1.6, 1.6, 40, 0.15); dr.roof.rotateY(Math.PI / 2); dr.roof.translate(x, H + rise * 0.35 + 1.35 + dr.rise, v.D / 4);
        g.add(mesh(dr.roof, M(ctx, v.roofMat)));
        const wp = windowParts(0.7, 0.9, x, H + rise * 0.35 + 0.55, v.D / 4 + 0.8, 0);
        g.add(mesh(merge(wp.glass), M(ctx, 'windowLit'), 'windows_lit'), mesh(merge(wp.frame), M(ctx, 'frame')));
      }
    }
  } else {
    const r = hipRoof(v.L, v.D, Math.tan(v.pitch * Math.PI / 180) * v.D / 2, 0.45);
    r.translate(0, H, 0);
    g.add(mesh(r, M(ctx, v.roofMat), 'roof'));
    g.add(mesh(box(0.7, 3, 0.7, -v.L * 0.2, H + 1.6, 0), M(ctx, 'brick')));
  }
  return g;
});

registerPlaceholder('barn', (p, ctx) => {
  const g = new THREE.Group();
  const L = 20, D = 11, H = 5.5;
  g.add(mesh(box(L, H, D, 0, H / 2, 0), M(ctx, 'woodDark'), 'walls'));
  g.add(mesh(box(L + 0.1, 0.8, D + 0.1, 0, 0.4, 0), M(ctx, 'stone')));
  const { roof, gables, rise } = gableRoof(L, D, 28, 0.6);
  roof.translate(0, H + rise, 0); gables.translate(0, H, 0);
  g.add(mesh(roof, M(ctx, 'roofTiles')), mesh(gables, M(ctx, 'woodDark')));
  g.add(mesh(merge([box(4, 4.2, 0.1, -3, 2.1, D / 2 + 0.05), box(4, 4.2, 0.1, 3.5, 2.1, D / 2 + 0.05)]), M(ctx, 'wood')));
  // bottes de foin
  const bales = [];
  for (let i = 0; i < 6; i++) bales.push(cyl(0.75, 0.75, 1.2, L / 2 + 2 + (i % 3) * 1.6, 0.75 + Math.floor(i / 3) * 1.45, -2, 18).rotateZ(0));
  const bm = mesh(merge(bales.map((b, i) => { const c = b.clone(); c.translate(-(L / 2 + 2 + (i % 3) * 1.6), -(0.75 + Math.floor(i / 3) * 1.45), 2); c.rotateX(Math.PI / 2); c.translate(L / 2 + 2 + (i % 3) * 1.6, 0.75 + Math.floor(i / 3) * 1.45, -2); return c; })), new THREE.MeshStandardMaterial({ color: 0xc9a65a, roughness: 1 }));
  g.add(bm);
  return g;
});

registerPlaceholder('church', (p, ctx) => {
  const g = new THREE.Group();
  const L = 22, D = 10, H = 10;
  g.add(mesh(box(L, H, D, 0, H / 2, 0), M(ctx, 'stone'), 'walls'));
  const { roof, gables, rise } = gableRoof(L, D, 45, 0.4);
  roof.translate(0, H + rise, 0); gables.translate(0, H, 0);
  g.add(mesh(roof, M(ctx, 'slate')), mesh(gables, M(ctx, 'stone')));
  // abside semi-circulaire
  const apse = new THREE.CylinderGeometry(D / 2 - 0.5, D / 2 - 0.5, H - 1.5, 20, 1, false, 0, Math.PI); apse.rotateY(-Math.PI / 2 + Math.PI); apse.translate(-L / 2, (H - 1.5) / 2, 0);
  g.add(mesh(metricUV(apse), M(ctx, 'stone')));
  const ar = new THREE.ConeGeometry(D / 2 - 0.3, 3.5, 20, 1, false, 0, Math.PI); ar.rotateY(Math.PI / 2); ar.translate(-L / 2, H - 1.5 + 1.75, 0);
  g.add(mesh(ar, M(ctx, 'slate')));
  // contreforts et baies en arc
  const bt = [];
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) { const b = box(0.8, H * 0.8, 1.0, -L / 2 + 2 + i * 4.5, H * 0.4, s * (D / 2 + 0.5)); bt.push(b); }
  g.add(mesh(merge(bt), M(ctx, 'stoneDark')));
  const glass = [];
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
    const w = box(1.2, 3.6, 0.1, -L / 2 + 4.2 + i * 4.5, 5.2, s * (D / 2 + 0.03)); glass.push(w);
    const top = cyl(0.6, 0.6, 0.1, -L / 2 + 4.2 + i * 4.5, 7.0, s * (D / 2 + 0.03), 12); top.rotateX(Math.PI / 2); top.translate(0, 0, 0); glass.push(top);
  }
  g.add(mesh(merge(glass), new THREE.MeshStandardMaterial({ color: 0x2b3a5a, roughness: 0.15, metalness: 0.3, emissive: 0x6a4a20, emissiveIntensity: 0.0 }), 'windows_lit'));
  // clocher + flèche
  const tw = 5.5, th = 20;
  g.add(mesh(box(tw, th, tw, L / 2 + tw / 2 - 0.5, th / 2, 0), M(ctx, 'stone')));
  const abat = [];
  for (const [dx, dz, r] of [[tw / 2, 0, 0], [-tw / 2, 0, 0], [0, tw / 2, 1], [0, -tw / 2, 1]]) abat.push(box(r ? 1.2 : 0.1, 2.4, r ? 0.1 : 1.2, L / 2 + tw / 2 - 0.5 + dx, th - 3, dz));
  g.add(mesh(merge(abat), M(ctx, 'black')));
  const spire = new THREE.ConeGeometry(tw * 0.72, 13, 8); spire.translate(L / 2 + tw / 2 - 0.5, th + 6.5, 0);
  g.add(mesh(spire, M(ctx, 'slate')));
  g.add(mesh(merge([box(0.12, 2.2, 0.12, L / 2 + tw / 2 - 0.5, th + 14, 0), box(0.12, 0.12, 1.0, L / 2 + tw / 2 - 0.5, th + 14.4, 0)]), M(ctx, 'steelDark')));
  const clock = cyl(1.0, 1.0, 0.1, L / 2 + tw - 0.45, th - 6.5, 0, 24); clock.rotateZ(Math.PI / 2); clock.translate(0, 0, 0);
  const cm = mesh(clock, M(ctx, 'white')); g.add(cm);
  g.add(mesh(box(1.6, 3, 0.15, L / 2 + tw - 0.45 + 0.05, 1.5, 0).rotateY(Math.PI / 2), M(ctx, 'woodDark')));
  return g;
});

registerPlaceholder('silo', (p, ctx) => {
  const g = new THREE.Group();
  const parts = [];
  for (const [x, z] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) { parts.push(cyl(2.1, 2.1, 20, x, 10, z, 24)); parts.push(new THREE.ConeGeometry(2.15, 1.6, 24).translate(x, 20.8, z)); }
  g.add(mesh(merge(parts), M(ctx, 'corrugated')));
  g.add(mesh(box(3, 26, 3, 0, 13, -5.2), M(ctx, 'concrete')));
  g.add(mesh(merge([box(0.3, 0.3, 6, 0, 24, -2), box(8, 0.2, 0.8, 0, 21.5, 0)]), M(ctx, 'steelGrey')));
  return g;
});

registerPlaceholder('castle', (p, ctx) => {
  const g = new THREE.Group();
  const walls = [];
  const W = 36, D = 24, H = 12;
  walls.push(box(W, H, 2, 0, H / 2, D / 2), box(W, H, 2, 0, H / 2, -D / 2), box(2, H, D, W / 2, H / 2, 0), box(2, H, D, -W / 2, H / 2, 0));
  for (let i = 0; i < 18; i++) { walls.push(box(1, 1, 2.2, -W / 2 + 1 + i * 2, H + 0.5, D / 2)); walls.push(box(1, 1, 2.2, -W / 2 + 1 + i * 2, H + 0.5, -D / 2)); }
  walls.push(box(16, 20, 12, -4, 10, 0));
  g.add(mesh(merge(walls), M(ctx, 'stone')));
  const towers = [], roofs = [];
  for (const [x, z] of [[W / 2, D / 2], [-W / 2, D / 2], [W / 2, -D / 2], [-W / 2, -D / 2]]) {
    towers.push(cyl(3, 3.3, 18, x, 9, z, 20));
    roofs.push(new THREE.ConeGeometry(3.6, 7, 20).translate(x, 21.5, z));
  }
  g.add(mesh(merge(towers), M(ctx, 'stone')));
  const r2 = hipRoof(16, 12, 6, 0.5); r2.translate(-4, 20, 0); roofs.push(r2);
  g.add(mesh(merge(roofs), M(ctx, 'slate')));
  const glass = [];
  for (let i = 0; i < 5; i++) for (let f = 0; f < 3; f++) glass.push(box(1, 1.6, 0.1, -10 + i * 3, 5 + f * 5, 6.05));
  g.add(mesh(merge(glass), M(ctx, 'windowLit'), 'windows_lit'));
  return g;
});

// --------------------------------------------------------------- végétation
function blob(radius, detail, seed, squash = 1) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = noise.fbm(x * 0.7 + seed, z * 0.7 + y * 0.5 + seed * 1.3, 3);
    const k = 1 + n * 0.28;
    pos.setXYZ(i, x * k, y * k * squash, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function branch(from, to, r0, r1) {
  const d = new THREE.Vector3().subVectors(to, from);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  g.applyQuaternion(q);
  g.translate(from.x, from.y, from.z);
  return g;
}

registerPlaceholder('tree', (p, ctx) => {
  const rng = new RNG(1000 + (p.variant ?? 1) * 97 + p.kind.length * 13);
  const low = p.lod === 'low';
  const g = new THREE.Group();
  const wood = [], crown = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  if (p.kind === 'conifer') {
    const H = 14 + rng.float(-2, 5);
    wood.push(branch(V(0, -0.3, 0), V(0, H * 0.95, 0), 0.32, 0.05));
    const tiers = low ? 4 : 8;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const r = (1 - t) * 3.4 + 0.5, h = H / tiers * 1.9;
      const c = new THREE.ConeGeometry(r, h, low ? 6 : 10, low ? 1 : 3, true);
      const pos = c.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k), z = pos.getZ(k), y = pos.getY(k);
        const a = Math.atan2(z, x);
        const jag = 1 + 0.18 * Math.sin(a * 7 + i * 2.1) + rng.float(-0.06, 0.06);
        const droop = y < -h * 0.3 ? -0.25 : 0;
        pos.setXYZ(k, x * jag, y + droop, z * jag);
      }
      c.computeVertexNormals();
      c.translate(0, H * 0.18 + t * H * 0.8, 0);
      crown.push(c);
    }
    g.add(mesh(merge(wood), M(ctx, 'bark'), 'trunk'));
    const cm = mesh(merge(crown), M(ctx, 'needles'), 'needles');
    g.add(cm);
    return g;
  }
  if (p.kind === 'poplar') {
    const H = 20 + rng.float(-2, 4);
    wood.push(branch(V(0, -0.3, 0), V(0, H * 0.85, 0), 0.35, 0.08));
    for (let i = 0; i < (low ? 3 : 7); i++) {
      const y = H * (0.25 + i * 0.1);
      const b = blob(1.9 - i * 0.12, low ? 0 : 1, i + 3, 2.2);
      b.translate(rng.float(-0.4, 0.4), y, rng.float(-0.4, 0.4));
      crown.push(b);
    }
    g.add(mesh(merge(wood), M(ctx, 'bark'), 'trunk'));
    g.add(mesh(merge(crown), M(ctx, 'leaves'), 'leaves'));
    return g;
  }
  // feuillus et fruitiers : tronc, charpentières, houppier en touffes
  const fruit = p.kind === 'fruit';
  const H = fruit ? 4.5 + rng.float(0, 1) : 10 + rng.float(-1, 4) + (p.variant ?? 1);
  const trunkTop = V(rng.float(-0.4, 0.4), H * 0.42, rng.float(-0.4, 0.4));
  wood.push(branch(V(0, -0.3, 0), trunkTop, fruit ? 0.18 : 0.42, fruit ? 0.12 : 0.28));
  const nb = low ? 3 : 5 + (p.variant ?? 1);
  const crownR = fruit ? 2.4 : H * 0.32;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rng.float(-0.3, 0.3);
    const out = crownR * rng.float(0.55, 0.9);
    const end = V(trunkTop.x + Math.cos(a) * out, trunkTop.y + rng.float(H * 0.18, H * 0.4), trunkTop.z + Math.sin(a) * out);
    wood.push(branch(trunkTop, end, fruit ? 0.1 : 0.2, 0.05));
    if (!low) {
      const mid = trunkTop.clone().lerp(end, 0.6);
      const tw = V(mid.x + Math.cos(a + 1) * crownR * 0.3, mid.y + 1.2, mid.z + Math.sin(a + 1) * crownR * 0.3);
      wood.push(branch(mid, tw, 0.07, 0.02));
    }
    const b = blob(crownR * rng.float(0.42, 0.6), low ? 0 : 1, i * 3.3 + (p.variant ?? 1), 0.8);
    b.translate(end.x, end.y + 0.3, end.z);
    crown.push(b);
  }
  const top = blob(crownR * 0.65, low ? 0 : 1, 9.1 + (p.variant ?? 1), 0.85);
  top.translate(trunkTop.x, trunkTop.y + H * 0.42, trunkTop.z);
  crown.push(top);
  g.add(mesh(merge(wood), M(ctx, 'bark'), 'trunk'));
  g.add(mesh(merge(crown), M(ctx, fruit ? 'blossomLeaves' : 'leaves'), 'leaves'));
  return g;
});

registerPlaceholder('bush', (p, ctx) => {
  const g = new THREE.Group();
  const parts = [];
  for (let i = 0; i < 4; i++) { const b = blob(0.9 + (i % 2) * 0.3, 1, i * 1.7, 0.75); b.translate((i - 1.5) * 0.9, 0.7, (i % 2) * 0.4); parts.push(b); }
  g.add(mesh(merge(parts), M(ctx, 'bushLeaves'), 'leaves'));
  return g;
});

registerPlaceholder('rock', (p, ctx) => {
  const g = new THREE.Group();
  const b = blob(1.6, 2, 5.5, 0.6);
  b.translate(0, 0.4, 0);
  metricUV(b);
  g.add(mesh(b, M(ctx, 'rock')));
  return g;
});

// --------------------------------------------------------------- véhicules routiers
function sideExtrude(points, width, bevel = 0.06) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return g;
}

registerPlaceholder('car', (p, ctx) => {
  const g = new THREE.Group();
  const body = sideExtrude([[-2.1, 0.32], [2.05, 0.32], [2.12, 0.55], [2.0, 0.82], [0.9, 0.92], [-1.9, 0.95], [-2.12, 0.75]], 1.78);
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.6, name: 'paint' });
  const bm = mesh(body, paintMat, 'body'); bm.userData.tint = true; g.add(bm);
  const cabin = sideExtrude([[-1.75, 0.9], [0.75, 0.9], [0.15, 1.42], [-1.35, 1.44], [-1.8, 1.0]], 1.58, 0.04);
  g.add(mesh(cabin, M(ctx, 'glass'), 'glass'));
  const roof = sideExtrude([[-1.3, 1.4], [0.1, 1.4], [0.05, 1.47], [-1.28, 1.48]], 1.5, 0.03);
  const rm = mesh(roof, paintMat); rm.userData.tint = true; g.add(rm);
  for (const [i, x, z] of [[0, 1.3, 0.78], [1, 1.3, -0.78], [2, -1.35, 0.78], [3, -1.35, -0.78]]) {
    const w = new THREE.Group(); w.name = `wheel_${i}`; w.userData.radius = 0.32;
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.09, 8, 18), M(ctx, 'rubber'));
    const rim = new THREE.Mesh(cyl(0.18, 0.18, 0.18, 0, 0, 0, 14).rotateX(Math.PI / 2), M(ctx, 'chrome'));
    w.add(tire, rim); w.position.set(x, 0.32, z);
    g.add(w);
  }
  const hl = mesh(merge([box(0.05, 0.12, 0.3, 2.1, 0.62, 0.55), box(0.05, 0.12, 0.3, 2.1, 0.62, -0.55)]), M(ctx, 'lampOff').clone(), 'light_head_F_0');
  const tl = mesh(merge([box(0.05, 0.12, 0.3, -2.13, 0.7, 0.6), box(0.05, 0.12, 0.3, -2.13, 0.7, -0.6)]), new THREE.MeshStandardMaterial({ color: 0x5a1010, emissive: 0x000000 }), 'light_tail_R_0');
  g.add(hl, tl);
  return g;
});

registerPlaceholder('truck', (p, ctx) => {
  const g = new THREE.Group();
  g.add(mesh(sideExtrude([[2.4, 0.6], [4.4, 0.6], [4.5, 2.2], [4.2, 3.0], [2.4, 3.0]], 2.4), new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.4, metalness: 0.5 })));
  g.add(mesh(box(0.05, 0.9, 2.1, 4.47, 2.4, 0), M(ctx, 'glass')));
  g.add(mesh(box(6.6, 3.0, 2.5, -1.1, 2.1, 0), M(ctx, 'corrugated')));
  g.add(mesh(box(8.8, 0.3, 1.2, 0, 0.6, 0), M(ctx, 'steelDark')));
  for (const [i, x] of [[0, 3.4], [1, -2.2], [2, -3.6]].map(([a, b]) => [a, b])) for (const s of [1, -1]) {
    const w = new THREE.Group(); w.name = `wheel_${i}_${s > 0 ? 'r' : 'l'}`; w.userData.radius = 0.5;
    w.add(new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.13, 8, 18), M(ctx, 'rubber')));
    w.position.set(x, 0.5, s * 1.05); g.add(w);
  }
  return g;
});
