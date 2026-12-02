// Modèles provisoires (vraie géométrie 3D) des équipements ferroviaires,
// gares et ouvrages. Chaque générateur est enregistré sous la clé
// "placeholder" de l'emplacement correspondant (voir AssetSlots.js).

import * as THREE from 'three';
import { registerPlaceholder } from '../assets/AssetRegistry.js';
import { box, cyl, merge, mesh, hipRoof, gableRoof, metricUV } from '../core/geometry.js';

const M = (ctx, n) => ctx.materials.get(n);

// --------------------------------------------------------------- voie
registerPlaceholder('sleeper', (p, ctx) => {
  // traverse béton bi-bloc + attaches élastiques ; longueur selon Z
  const g = new THREE.Group();
  g.add(mesh(merge([box(0.29, 0.22, 0.84, 0, 0.11 - 0.22, 0.78), box(0.29, 0.22, 0.84, 0, 0.11 - 0.22, -0.78), box(0.06, 0.05, 0.9, 0, -0.16, 0)]), M(ctx, 'sleeper'), 'sleeper'));
  const clips = [];
  for (const z of [0.7535, -0.7535]) for (const s of [1, -1]) {
    clips.push(box(0.12, 0.04, 0.05, 0, 0.0 - 0.15, z + s * 0.1));
    clips.push(box(0.03, 0.05, 0.03, s * 0.04, -0.13, z + s * 0.09));
  }
  g.add(mesh(merge(clips), M(ctx, 'fastening'), 'fastening'));
  g.children.forEach((c) => { c.castShadow = false; });
  return g;
});

registerPlaceholder('trackModule', (p, ctx) => {
  // module de voie de 6 m (le long de X), rail à y = 0,4 comme le modèle de référence
  const g = new THREE.Group();
  const bal = new THREE.Shape([[-3, 0], [3, 0], [3, 0.2], [-3, 0.2]].map(([a, b]) => new THREE.Vector2(a, b)));
  void bal;
  g.add(mesh(box(6, 0.22, 4.2, 0, 0.11, 0), M(ctx, 'ballast')));
  const sl = []; for (let i = 0; i < 10; i++) sl.push(box(0.26, 0.2, 2.5, -2.7 + i * 0.6, 0.3, 0));
  g.add(mesh(merge(sl), M(ctx, 'sleeper')));
  g.add(mesh(merge([box(6, 0.17, 0.07, 0, 0.315, 0.7535), box(6, 0.17, 0.07, 0, 0.315, -0.7535)]), M(ctx, 'rail')));
  return g;
});

registerPlaceholder('bufferStop', (p, ctx) => {
  const g = new THREE.Group();
  const frame = [];
  for (const z of [0.7535, -0.7535]) {
    frame.push(box(2.0, 0.15, 0.12, -0.6, 0.6, z));
    const diag = box(1.9, 0.14, 0.12); diag.rotateZ(0.5); diag.translate(-0.7, 0.35, z); frame.push(diag);
  }
  frame.push(box(0.3, 0.35, 2.4, 0.3, 0.9, 0));
  g.add(mesh(merge(frame), M(ctx, 'steelDark')));
  g.add(mesh(merge([cyl(0.2, 0.2, 0.35, 0.55, 0.9, 0.875, 16), cyl(0.2, 0.2, 0.35, 0.55, 0.9, -0.875, 16)]).rotateZ(0), M(ctx, 'steelGrey')));
  const plate = mesh(box(0.05, 0.4, 1.4, 0.48, 1.2, 0), M(ctx, 'redWhite'));
  g.add(plate);
  const lamp = mesh(cyl(0.08, 0.08, 0.05, 0.5, 1.5, 0, 12), M(ctx, 'signalRed'), 'lamp_red');
  lamp.rotation.z = Math.PI / 2;
  g.add(lamp);
  return g;
});

registerPlaceholder('signal', (p, ctx) => {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.08, 0.1, 4.2, 0, 2.1, 0, 12), M(ctx, 'galvanized')));
  g.add(mesh(box(0.35, 1.2, 0.3, 0, 4.4, 0), M(ctx, 'black')));
  g.add(mesh(merge([box(0.5, 0.06, 0.8, 0, 0.03, 0), box(0.12, 0.04, 0.12, 0.2, 3.6, 0)]), M(ctx, 'concrete')));
  // pare-soleil + feux (la face éclairée regarde vers -X : vers les trains qui arrivent)
  const lamps = [['lamp_green', 4.75, 'signalGreen'], ['lamp_yellow', 4.4, 'signalYellow'], ['lamp_red', 4.05, 'signalRed']];
  for (const [name, y, mat] of lamps) {
    const l = mesh(cyl(0.085, 0.085, 0.05, -0.18, y, 0, 16), M(ctx, mat).clone(), name);
    l.rotation.z = Math.PI / 2;
    g.add(l);
    g.add(mesh(box(0.12, 0.03, 0.22, -0.24, y + 0.11, 0), M(ctx, 'black')));
  }
  // plaque d'identification
  g.add(mesh(box(0.02, 0.3, 0.25, -0.12, 3.5, 0), M(ctx, 'white')));
  return g;
});

registerPlaceholder('catenaryMast', (p, ctx) => {
  // poteau à treillis (H) + console tubulaire ; la voie est côté +Z, à 3,2 m
  const g = new THREE.Group();
  const h = 7.6;
  const lattice = [box(0.06, h, 0.24, -0.15, h / 2, 0), box(0.06, h, 0.24, 0.15, h / 2, 0)];
  for (let y = 0.4; y < h; y += 0.45) { const d = box(0.04, 0.42, 0.03, 0, y, 0); d.rotateZ(0.6); lattice.push(d); }
  g.add(mesh(merge(lattice), M(ctx, 'galvanized')));
  g.add(mesh(box(0.7, 0.4, 0.7, 0, 0.2, 0), M(ctx, 'concrete')));
  const cons = [];
  const arm = box(0.07, 0.07, 3.5, 0, 6.6, 1.75); cons.push(arm);
  const stay = box(0.05, 0.05, 3.3); stay.rotateX(-0.3); stay.translate(0, 6.15, 1.6); cons.push(stay);
  cons.push(box(0.05, 0.05, 1.5, 0, 5.75, 2.9));
  g.add(mesh(merge(cons), M(ctx, 'steelGrey')));
  // isolateurs
  g.add(mesh(merge([cyl(0.06, 0.06, 0.4, 0, 6.6, 0.3, 10), cyl(0.06, 0.06, 0.35, 0, 5.75, 2.2, 10)]), M(ctx, 'redWhite')));
  return g;
});

registerPlaceholder('switchMotor', (p, ctx) => {
  const g = new THREE.Group();
  g.add(mesh(box(1.1, 0.4, 0.5, 0, 0.0, 0), M(ctx, 'metalPaint')));
  g.add(mesh(box(0.05, 0.05, 1.8, 0.3, -0.05, -0.9), M(ctx, 'steelGrey')));
  return g;
});

registerPlaceholder('crossingBarrier', (p, ctx) => {
  const g = new THREE.Group();
  g.add(mesh(merge([box(0.5, 1.3, 0.5, 0, 0.65, 0), box(0.7, 0.1, 0.7, 0, 0.05, 0)]), M(ctx, 'white')));
  const boom = new THREE.Group(); boom.name = 'boom'; boom.position.set(0, 1.1, 0);
  const stripes = [];
  for (let i = 0; i < 7; i++) stripes.push(box(0.12, 0.12, 0.9, 0, 0, 0.3 + i * 1.0));
  const whites = []; for (let i = 0; i < 7; i++) whites.push(box(0.12, 0.12, 0.1, 0, 0, 0.8 + i * 1.0));
  boom.add(mesh(merge(stripes), M(ctx, 'redWhite')), mesh(merge(whites), M(ctx, 'white')));
  g.add(boom);
  const lamp = mesh(cyl(0.12, 0.12, 0.06, 0, 1.5, -0.2, 16), M(ctx, 'signalRed').clone(), 'lamp_red');
  lamp.rotation.x = Math.PI / 2;
  g.add(lamp);
  return g;
});

// --------------------------------------------------------------- gares
function nameSignTexture(text) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#1d3c78'; x.fillRect(0, 0, 1024, 128);
  x.strokeStyle = '#ffffff'; x.lineWidth = 6; x.strokeRect(8, 8, 1008, 112);
  x.fillStyle = '#ffffff'; x.font = 'bold 72px "Segoe UI", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 512, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function windowSet(ctx, w, h, x, y, z, facing, shutters, lit = false) {
  // ouverture : encadrement en pierre saillant, vitrage, appui, volets ouverts
  const parts = { frame: [], glass: [], shut: [] };
  const n = facing; // 'x+','x-','z+','z-'
  const place = (g) => {
    if (n === 'z+') g.translate(x, y, z);
    else if (n === 'z-') { g.rotateY(Math.PI); g.translate(x, y, z); }
    else if (n === 'x+') { g.rotateY(Math.PI / 2); g.translate(x, y, z); }
    else { g.rotateY(-Math.PI / 2); g.translate(x, y, z); }
    return g;
  };
  parts.frame.push(place(box(w + 0.24, 0.12, 0.08, 0, h / 2 + 0.06, 0.04)), place(box(w + 0.34, 0.1, 0.16, 0, -h / 2 - 0.05, 0.08)),
    place(box(0.12, h, 0.08, -w / 2 - 0.06, 0, 0.04)), place(box(0.12, h, 0.08, w / 2 + 0.06, 0, 0.04)));
  parts.glass.push(place(box(w, h, 0.03, 0, 0, 0.015)));
  parts.frame.push(place(box(0.05, h, 0.05, 0, 0, 0.04)), place(box(w, 0.05, 0.05, 0, h * 0.18, 0.04)));
  if (shutters) {
    parts.shut.push(place(box(w / 2, h, 0.04, -w * 0.75 - 0.12, 0, 0.06)), place(box(w / 2, h, 0.04, w * 0.75 + 0.12, 0, 0.06)));
  }
  return parts;
}

function facadeWindows(ctx, L, D, floors, floorH, opts = {}) {
  const acc = { frame: [], glass: [], shut: [] };
  const add = (p) => { acc.frame.push(...p.frame); acc.glass.push(...p.glass); acc.shut.push(...p.shut); };
  const ww = opts.windowW ?? 1.0, wh = opts.windowH ?? 1.4;
  for (let f = 0; f < floors; f++) {
    const y = f * floorH + floorH * 0.55;
    const nL = Math.max(1, Math.floor(L / 3.2));
    for (let i = 0; i < nL; i++) {
      const x = -L / 2 + (i + 0.5) * L / nL;
      if (f === 0 && opts.doorAt !== undefined && Math.abs(x - opts.doorAt) < 1.2) continue;
      add(windowSet(ctx, ww, wh, x, y, D / 2, 'z+', opts.shutters));
      if (!opts.blindBack) add(windowSet(ctx, ww, wh, x, y, -D / 2, 'z-', opts.shutters));
    }
    const nD = Math.max(0, Math.floor(D / 4));
    for (let i = 0; i < nD; i++) {
      const z = -D / 2 + (i + 0.5) * D / nD;
      add(windowSet(ctx, ww * 0.85, wh, L / 2, y, z, 'x+', opts.shutters));
    }
  }
  return acc;
}

registerPlaceholder('stationBuilding', (p, ctx) => {
  // gare de village : corps central à étage, toit en ardoise à croupes, ailes basses, marquise côté voies (+Z)
  const g = new THREE.Group();
  const L = 11, D = 8.5, floors = 2, fh = 3.4;
  const wallH = floors * fh;
  const walls = [box(L, wallH, D, 0, wallH / 2, 0), box(5, 4.2, 7, -L / 2 - 2.5, 2.1, 0), box(5, 4.2, 7, L / 2 + 2.5, 2.1, 0)];
  g.add(mesh(merge(walls), M(ctx, 'plaster'), 'walls'));
  // chaînages d'angle et soubassement en pierre
  const stones = [box(L + 0.1, 0.6, D + 0.1, 0, 0.3, 0), box(15 + L - 1, 0.6, 7.1, 0, 0.3, 0), box(L + 0.2, 0.25, D + 0.2, 0, wallH, 0)];
  for (const sx of [1, -1]) for (const sz of [1, -1]) stones.push(box(0.5, wallH, 0.5, sx * (L / 2 - 0.2), wallH / 2, sz * (D / 2 - 0.2)));
  g.add(mesh(merge(stones), M(ctx, 'stone'), 'stone'));
  const roof = hipRoof(L, D, 3.6, 0.5); roof.translate(0, wallH + 0.15, 0);
  const wingRoofs = [hipRoof(5, 7, 1.8, 0.4).translate(-L / 2 - 2.5, 4.3, 0), hipRoof(5, 7, 1.8, 0.4).translate(L / 2 + 2.5, 4.3, 0)];
  g.add(mesh(merge([roof, ...wingRoofs]), M(ctx, 'slate'), 'roof'));
  const win = facadeWindows(ctx, L, D, floors, fh, { windowW: 1.1, windowH: 1.9, doorAt: 0 });
  const wingWin = facadeWindows(ctx, 5, 7, 1, 4.2, { windowW: 1.0, windowH: 2.0 });
  const shift = (list, dx) => list.map((q) => q.clone().translate(dx, 0, 0));
  g.add(mesh(merge([...win.frame, ...shift(wingWin.frame, -L / 2 - 2.5), ...shift(wingWin.frame, L / 2 + 2.5)]), M(ctx, 'stone')));
  const glass = mesh(merge([...win.glass, ...shift(wingWin.glass, -L / 2 - 2.5), ...shift(wingWin.glass, L / 2 + 2.5)]), M(ctx, 'windowLit'), 'windows_lit');
  g.add(glass);
  // portes
  g.add(mesh(merge([box(1.6, 2.6, 0.1, 0, 1.3, D / 2 + 0.02), box(1.6, 2.6, 0.1, 0, 1.3, -D / 2 - 0.02)]), M(ctx, 'woodDark')));
  // horloge
  const clock = mesh(cyl(0.55, 0.55, 0.08, 0, wallH + 1.2, D / 2 + 0.3, 32), M(ctx, 'white'));
  clock.rotation.x = Math.PI / 2; clock.geometry.translate(0, 0, 0);
  g.add(clock);
  const hands = mesh(merge([box(0.05, 0.42, 0.02, 0, wallH + 1.36, D / 2 + 0.36), box(0.3, 0.05, 0.02, 0.12, wallH + 1.2, D / 2 + 0.36)]), M(ctx, 'black'));
  g.add(hands);
  g.add(mesh(box(2, 1.6, 0.6, 0, wallH + 1.0, D / 2 - 0.05), M(ctx, 'stone')));
  // marquise côté quai
  const canopy = [];
  for (let i = 0; i < 6; i++) canopy.push(cyl(0.09, 0.09, 3.6, -9 + i * 3.6, 1.8, D / 2 + 3.2, 12));
  canopy.push(box(20, 0.12, 0.2, 0, 3.6, D / 2 + 3.2));
  for (let i = 0; i < 12; i++) { const r = box(0.08, 0.1, 3.6); r.rotateX(-0.12); r.translate(-9.6 + i * 1.75, 3.85, D / 2 + 1.7); canopy.push(r); }
  g.add(mesh(merge(canopy), M(ctx, 'metalPaint')));
  const roofPanel = box(20.5, 0.06, 3.9); roofPanel.rotateX(-0.12); roofPanel.translate(0, 3.95, D / 2 + 1.75);
  g.add(mesh(roofPanel, M(ctx, 'corrugated')));
  // nom de la gare
  const tex = nameSignTexture(p.name ?? 'GARE');
  if (tex) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.875), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
    sign.position.set(0, wallH - 0.6, D / 2 + 0.06);
    g.add(sign);
  }
  // cheminées
  g.add(mesh(merge([box(0.6, 2.2, 0.6, -2.5, wallH + 2.6, 1), box(0.6, 2.2, 0.6, 2.5, wallH + 2.6, -1)]), M(ctx, 'brick')));
  return g;
});

registerPlaceholder('shelter', (p, ctx) => {
  const g = new THREE.Group();
  const frame = [];
  for (const x of [-3.8, 0, 3.8]) frame.push(box(0.12, 2.8, 0.12, x, 1.4, -1.2));
  frame.push(box(8, 0.15, 0.15, 0, 2.8, -1.2));
  for (let i = 0; i < 9; i++) { const r = box(0.08, 0.12, 3.0); r.rotateX(0.08); r.translate(-4 + i, 2.95, -0.1); frame.push(r); }
  g.add(mesh(merge(frame), M(ctx, 'metalPaint')));
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fb8c4, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 });
  const glass = mesh(merge([box(7.6, 2.2, 0.03, 0, 1.4, -1.25), box(0.03, 2.2, 2.0, -3.85, 1.4, -0.3), box(0.03, 2.2, 2.0, 3.85, 1.4, -0.3)]), glassMat);
  glass.castShadow = false;
  g.add(glass);
  const roof = box(8.4, 0.08, 3.3); roof.rotateX(0.08); roof.translate(0, 3.05, -0.1);
  g.add(mesh(roof, M(ctx, 'corrugated')));
  g.add(mesh(merge([box(3, 0.08, 0.45, -1.8, 0.48, -0.9), box(3, 0.5, 0.06, -1.8, 0.75, -1.12), box(0.08, 0.45, 0.4, -3.2, 0.22, -0.9), box(0.08, 0.45, 0.4, -0.4, 0.22, -0.9)]), M(ctx, 'wood')));
  return g;
});

registerPlaceholder('platformLamp', (p, ctx) => {
  const g = new THREE.Group();
  g.add(mesh(merge([cyl(0.06, 0.09, 4.2, 0, 2.1, 0, 12), box(0.06, 0.06, 0.9, 0, 4.2, 0.4)]), M(ctx, 'metalPaint')));
  g.add(mesh(box(0.35, 0.12, 0.5, 0, 4.12, 0.75), M(ctx, 'steelDark')));
  g.add(mesh(box(0.3, 0.04, 0.42, 0, 4.05, 0.75), M(ctx, 'lampOff').clone(), 'lamp_bulb'));
  return g;
});

registerPlaceholder('bench', (p, ctx) => {
  const g = new THREE.Group();
  g.add(mesh(merge([box(1.8, 0.05, 0.45, 0, 0.45, 0), box(1.8, 0.4, 0.04, 0, 0.75, -0.2)]), M(ctx, 'wood')));
  g.add(mesh(merge([box(0.06, 0.45, 0.4, -0.75, 0.22, 0), box(0.06, 0.45, 0.4, 0.75, 0.22, 0)]), M(ctx, 'steelDark')));
  return g;
});

// --------------------------------------------------------------- ouvrages
registerPlaceholder('stonePier', (p, ctx) => {
  // pile de viaduc fruitée, hauteur de référence 20 m (mise à l'échelle verticale à la pose)
  const g = new THREE.Group();
  const h = 20;
  const geo = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 1.18, h, 4, 6);
  geo.rotateY(Math.PI / 4);
  geo.scale(3.2, 1, 6.2);
  geo.translate(0, h / 2, 0);
  metricUV(geo);
  g.add(mesh(geo, M(ctx, 'stone')));
  g.add(mesh(box(4.4, 0.5, 7.6, 0, h - 0.25, 0), M(ctx, 'stoneDark')));
  return g;
});

registerPlaceholder('tunnelPortal', (p, ctx) => {
  // tête de tunnel en maçonnerie : mur de front avec ouverture en plein cintre, bandeau, murs en aile
  const g = new THREE.Group();
  const W = 22, H = 14, r = 4.6, spring = 4.0;
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, -2); shape.lineTo(W / 2, -2); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.lineTo(-W / 2, -2);
  const hole = new THREE.Path();
  hole.moveTo(-r, -2); hole.lineTo(-r, spring); hole.absarc(0, spring, r, Math.PI, 0, true); hole.lineTo(r, -2); hole.lineTo(-r, -2);
  shape.holes.push(hole);
  const face = new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false, curveSegments: 24 });
  face.translate(0, 0, -0.8); face.rotateY(Math.PI / 2);
  metricUV(face);
  g.add(mesh(face, M(ctx, 'stone')));
  // voussoirs en relief
  const vous = [];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI * i / 16;
    const b = box(0.5, 0.7, 0.55); b.rotateZ(a - Math.PI / 2); b.translate(Math.cos(a) * (r + 0.32), spring + Math.sin(a) * (r + 0.32), 0);
    b.rotateY(Math.PI / 2); b.translate(0.85, 0, 0);
    vous.push(b);
  }
  vous.push(box(1.0, 0.6, W + 0.6, 0.2, H + 0.3, 0)); // bandeau / couronnement
  g.add(mesh(merge(vous), M(ctx, 'stoneDark')));
  // murs en aile
  for (const s of [1, -1]) {
    const w = box(10, 7, 1.2); w.rotateY(s * 0.35); w.translate(5.0, 1.5, s * (W / 2 + 1.5));
    g.add(mesh(w, M(ctx, 'stone')));
  }
  return g;
});

registerPlaceholder('steelTruss', (p, ctx) => {
  // travée de pont métallique à treillis Warren (longueur de référence 40 m, le long de X)
  const g = new THREE.Group();
  const L = 40, H = 7, half = 3.25, n = 8;
  const parts = [];
  for (const z of [half, -half]) {
    parts.push(box(L, 0.5, 0.45, 0, 0.25, z), box(L - L / n, 0.45, 0.45, 0, H, z));
    for (let i = 0; i < n; i++) {
      const x0 = -L / 2 + i * L / n, x1 = x0 + L / n;
      const up = i % 2 === 0;
      const xa = up ? x0 : x0 + L / n / 2, xb = up ? x0 + L / n / 2 : x1;
      const dx = L / n / 2, len = Math.hypot(dx, H);
      for (const [xs, dir] of [[x0, 1], [x0 + L / n / 2, -1]]) {
        const d = box(len, 0.3, 0.3); d.rotateZ(dir * Math.atan2(H, dx)); d.translate(xs + dx / 2, H / 2 + 0.1, z); parts.push(d);
      }
      void xa; void xb;
      parts.push(box(0.25, H, 0.3, x0 + L / n / 2, H / 2, z));
    }
  }
  for (let i = 0; i <= n; i++) {
    const x = -L / 2 + i * L / n;
    parts.push(box(0.4, 0.5, 2 * half, x, 0.25, 0));
    if (i > 0 && i < n) parts.push(box(0.25, 0.25, 2 * half, x, H, 0));
  }
  // contreventement supérieur
  for (let i = 1; i < n - 1; i++) { const d = box(Math.hypot(L / n, 2 * half), 0.12, 0.12); d.rotateY(Math.atan2(2 * half, L / n) * (i % 2 ? 1 : -1)); d.translate(-L / 2 + (i + 0.5) * L / n, H, 0); parts.push(d); }
  g.add(mesh(merge(parts), M(ctx, 'metalPaint')));
  // tablier et longrines
  g.add(mesh(box(L, 0.35, 2 * half - 0.4, 0, -0.1, 0), M(ctx, 'steelDark')));
  return g;
});
