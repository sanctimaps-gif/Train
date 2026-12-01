// Construction des infrastructures le long d'une ligne : quais, gares,
// viaducs en maçonnerie (courbes), ponts métalliques, tunnels (têtes +
// tube intérieur), caténaire, signaux, heurtoirs, passages à niveau.

import * as THREE from 'three';
import { extrudeProfile } from '../rail/TrackMeshBuilder.js';
import { InstancedSlotLayer } from '../assets/InstancedSlotLayer.js';
import { CONTACT_WIRE_HEIGHT } from '../trains/ProceduralRollingStock.js';
import { mesh, merge, box } from '../core/geometry.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/** Matrice d'un objet posé sur la voie : X = tangente, Y = vertical (ou up de voie), Z = droite. */
export function trackMatrix(f, lateral = 0, y = 0, { vertical = true, flip = false, scale = [1, 1, 1] } = {}) {
  const T = V(f.tangent), R = V(f.right);
  let U = vertical ? new THREE.Vector3(0, 1, 0) : V(f.up);
  if (vertical) { T.y = 0; T.normalize(); R.crossVectors(T, U).normalize(); }
  const t = flip ? T.clone().negate() : T, r = flip ? R.clone().negate() : R;
  const m = new THREE.Matrix4().makeBasis(t.clone().multiplyScalar(scale[0]), U.clone().multiplyScalar(scale[1]), r.clone().multiplyScalar(scale[2]));
  const p = V(f.position).addScaledVector(V(f.right), lateral).addScaledVector(V(f.up), y);
  m.setPosition(p);
  return m;
}

function placeSlot(registry, id, matrix, params) {
  const inst = registry.place(id, params);
  inst.container.matrixAutoUpdate = false;
  inst.container.matrix.copy(matrix);
  return inst;
}

export class InfrastructureBuilder {
  constructor({ registry, materials, terrain, quality }) {
    this.registry = registry;
    this.materials = materials;
    this.terrain = terrain; // TerrainMesh (heightAt) + model
    this.quality = quality;
    this.group = new THREE.Group();
    this.group.name = 'infrastructure';
    this.layers = [];
    this.signals = [];
    this.crossings = [];
    this.lamps = [];
    this.colliders = [];
    this.stationLights = [];
  }

  build(line, cfg) {
    this.line = line;
    for (const st of line.stations) this.buildStation(st, cfg.stations?.find((s) => s.id === st.id) ?? {});
    for (const z of line.structures) {
      if (z.type === 'viaduct') this.buildViaduct(z);
      else if (z.type === 'truss') this.buildTruss(z);
      else if (z.type === 'tunnel') this.buildTunnel(z);
    }
    this.buildBufferStops();
    if (cfg.electrified !== false) this.buildCatenary();
    this.buildSignals();
    for (const lc of cfg.levelCrossings ?? []) this.buildLevelCrossing(lc);
    return this.group;
  }

  // ------------------------------------------------------------ quais et gares
  buildStation(st, cfg) {
    const line = this.line;
    const pm = this.materials.get('platform'), edgeMat = this.materials.get('white'), safety = this.materials.get('yellowLine'), kerb = this.materials.get('concrete');
    for (const pid of st.platforms) {
      const p = line.platforms.find((x) => x.id === pid);
      const seg = p.segment;
      const W = p.track === 'main' && st.loop ? 5.5 : 4.5;
      const s = p.side;
      const stations = [];
      for (let x = 2; x <= seg.length - 2; x += 2) stations.push(x);
      const prof = s > 0 ? [[1.65 + W, -0.7], [1.65 + W, 0.55], [1.65, 0.55], [1.65, -0.7]] : [[-1.65, -0.7], [-1.65, 0.55], [-1.65 - W, 0.55], [-1.65 - W, -0.7]];
      const plat = mesh(extrudeProfile(seg, stations, prof, { uScale: W / 4 }), pm, `platform:${pid}`);
      this.group.add(plat);
      const edge = s > 0 ? [[1.95, 0.555], [1.65, 0.555]] : [[-1.65, 0.555], [-1.95, 0.555]];
      this.group.add(mesh(extrudeProfile(seg, stations, edge), kerb));
      const yl = s > 0 ? [[2.25, 0.558], [2.17, 0.558]] : [[-2.17, 0.558], [-2.25, 0.558]];
      this.group.add(mesh(extrudeProfile(seg, stations, yl), safety));
      void edgeMat;
      // équipements de quai
      const f0 = seg.frameAt(seg.length / 2);
      const lampPlacements = [], benchPlacements = [];
      for (let x = 12; x < seg.length - 8; x += 18) {
        const f = seg.frameAt(x);
        lampPlacements.push({ matrix: trackMatrix(f, s * (1.65 + W - 0.8), 0.55, { flip: s > 0 }) });
        if ((x / 18) % 2 < 1) benchPlacements.push({ matrix: trackMatrix(f, s * (1.65 + W - 1.6), 0.55, { flip: s < 0 }) });
        this.lamps.push({ position: V(f.position).addScaledVector(V(f.right), s * (1.65 + W - 0.8)).add(new THREE.Vector3(0, 4.6, 0)) });
      }
      const lampLayer = new InstancedSlotLayer(this.registry, 'stations/lamp', lampPlacements, { cellSize: 400 });
      const benchLayer = new InstancedSlotLayer(this.registry, 'stations/bench', benchPlacements, { cellSize: 400 });
      this.layers.push(lampLayer, benchLayer);
      this.group.add(lampLayer.group, benchLayer.group);
      // abri au milieu du quai
      const shelter = placeSlot(this.registry, 'stations/shelter', trackMatrix(f0, s * (1.65 + W * 0.55), 0.55, { flip: s < 0 }));
      this.group.add(shelter.container);
      // panneaux de nom de gare (deux par quai)
      for (const x of [seg.length * 0.25, seg.length * 0.75]) this.group.add(this._nameBoard(seg.frameAt(x), s * (1.65 + W - 0.5), st.name, s));
      // une lumière ponctuelle par quai pour la nuit
      const light = new THREE.PointLight(0xffd9a0, 0, 60, 1.6);
      light.position.copy(V(f0.position)).addScaledVector(V(f0.right), s * (1.65 + W / 2)).add(new THREE.Vector3(0, 5, 0));
      this.group.add(light);
      this.stationLights.push(light);
      this.colliders.push({ type: 'platform', seg, side: s, width: W });
    }
    // bâtiment voyageurs, derrière le quai principal
    const main = line.platforms.find((x) => x.id === st.platforms[0]);
    const seg = main.segment;
    const f = seg.frameAt(seg.length * (cfg.buildingAt ?? 0.5));
    const W = st.loop ? 5.5 : 4.5;
    const off = main.side * (1.65 + W + 4.6);
    const m = trackMatrix(f, off, 0, { flip: main.side < 0 });
    const ground = this.terrain.heightAt(m.elements[12], m.elements[14]);
    m.elements[13] = Math.max(ground, f.position[1] - 0.2);
    const building = placeSlot(this.registry, 'stations/station-building', m, { name: st.name.toUpperCase() });
    this.group.add(building.container);
    this.colliders.push({ type: 'box', matrix: m, size: [26, 12, 10] });
    // traversée de voie en planches (passage planchéié) au milieu de la gare
    if (st.loop) {
      const fm = seg.frameAt(seg.length * 0.15);
      const planks = mesh(box(2.4, 0.06, 14, 0, -0.02, 0), this.materials.get('woodDark'));
      planks.matrixAutoUpdate = false;
      planks.matrix.copy(trackMatrix(fm, main.side * -2.2, 0, {}));
      this.group.add(planks);
    }
  }

  _nameBoard(f, lateral, name, side) {
    const g = new THREE.Group();
    const posts = mesh(merge([box(0.08, 2.6, 0.08, -1.4, 1.3 + 0.55, 0), box(0.08, 2.6, 0.08, 1.4, 1.3 + 0.55, 0)]), this.materials.get('metalPaint'));
    g.add(posts);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = 512; c.height = 96;
      const x = c.getContext('2d');
      x.fillStyle = '#1d3c78'; x.fillRect(0, 0, 512, 96); x.fillStyle = '#fff'; x.font = 'bold 54px "Segoe UI", Arial, sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, 256, 50);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.56, 0.06), [null, null, null, null, null, null].map((_, i) => (i === 4 || i === 5 ? new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }) : this.materials.get('metalPaint'))));
      board.position.y = 2.75 + 0.55;
      g.add(board);
    }
    g.matrixAutoUpdate = false;
    g.matrix.copy(trackMatrix(f, lateral, 0, { flip: side < 0 }));
    // le panneau est parallèle à la voie (lisible depuis le train)
    return g;
  }

  // ------------------------------------------------------------ ouvrages
  _zoneSegments(z) {
    const out = [];
    for (const seg of this.line.mainSegments) {
      const a = Math.max(z.from, seg.s0), b = Math.min(z.to, seg.s1);
      if (b - a > 0.1) out.push({ seg, a: a - seg.s0, b: b - seg.s0 });
    }
    return out;
  }

  _frameAtChainage(s) {
    const seg = this.line.mainSegments.find((g) => s >= g.s0 && s <= g.s1) ?? this.line.mainSegments.at(-1);
    return seg.frameAt(s - seg.s0);
  }

  buildViaduct(z) {
    const deckMat = this.materials.get('stone'), dark = this.materials.get('stoneDark');
    const len = z.to - z.from;
    const nSpans = Math.max(1, Math.round(len / (z.span ?? 22)));
    const span = len / nSpans;
    const rise = span / 2;
    const crown = 1.4;
    const halfW = 3.4;
    // tablier + parapets (extrusion le long de la voie)
    for (const { seg, a, b } of this._zoneSegments(z)) {
      const st = []; for (let x = a; x <= b + 1e-6; x += 1) st.push(Math.min(x, b));
      this.group.add(mesh(extrudeProfile(seg, st, [[halfW, -0.62], [halfW, -1.5], [-halfW, -1.5], [-halfW, -0.62]].reverse(), {}), dark));
      for (const s of [1, -1]) {
        const par = s > 0 ? [[halfW + 0.15, -1.5], [halfW + 0.15, 0.6], [halfW - 0.35, 0.6], [halfW - 0.35, -0.6]] : [[-halfW + 0.35, -0.6], [-halfW + 0.35, 0.6], [-halfW - 0.15, 0.6], [-halfW - 0.15, -1.5]];
        this.group.add(mesh(extrudeProfile(seg, st, par, {}), deckMat));
      }
    }
    // tympans et intrados des arches, piles
    const sideWalls = [[], []], soffit = [];
    const piers = [];
    for (let i = 0; i < nSpans; i++) {
      const c0 = z.from + i * span;
      const n = 24;
      for (let k = 0; k < n; k++) {
        const s0 = c0 + (k / n) * span, s1 = c0 + ((k + 1) / n) * span;
        const f0 = this._frameAtChainage(s0), f1 = this._frameAtChainage(s1);
        const top0 = f0.position[1] - 1.5, top1 = f1.position[1] - 1.5;
        const arch = (s) => { const u = (s - c0 - span / 2) / (span / 2); return Math.sqrt(Math.max(0, 1 - u * u)) * rise; };
        const spring0 = top0 - crown - rise, spring1 = top1 - crown - rise;
        const P = (f, lat, y) => { const p = V(f.position).addScaledVector(V(f.right), lat); p.y = y; return p; };
        const g0 = (lat) => this.terrain.heightAt(...[P(f0, lat, 0).x, P(f0, lat, 0).z]) - 1.5;
        const g1 = (lat) => this.terrain.heightAt(...[P(f1, lat, 0).x, P(f1, lat, 0).z]) - 1.5;
        const b0 = Math.min(top0 - 0.1, Math.max(spring0 + arch(s0), Math.min(g0(0), top0 - 0.1)));
        const b1 = Math.min(top1 - 0.1, Math.max(spring1 + arch(s1), Math.min(g1(0), top1 - 0.1)));
        for (const [si, lat] of [[0, halfW], [1, -halfW]]) {
          const a0 = P(f0, lat, top0), a1 = P(f1, lat, top1), c0p = P(f0, lat, b0), c1p = P(f1, lat, b1);
          const tri = lat > 0 ? [a0, c0p, a1, a1, c0p, c1p] : [a0, a1, c0p, a1, c1p, c0p];
          sideWalls[si].push(...tri);
        }
        const l0 = P(f0, halfW, b0), r0 = P(f0, -halfW, b0), l1 = P(f1, halfW, b1), r1 = P(f1, -halfW, b1);
        soffit.push(l0, r0, l1, l1, r0, r1);
      }
      // pile entre deux arches
      if (i > 0) {
        const f = this._frameAtChainage(c0);
        const top = f.position[1] - 1.5 - crown - rise;
        const ground = this.terrain.heightAt(f.position[0], f.position[2]) - 2;
        const h = top - ground;
        if (h > 1) {
          const m = trackMatrix(f, 0, 0, { scale: [1, h / 20, 1] });
          m.elements[13] = ground;
          piers.push({ matrix: m });
        }
      }
    }
    const geo = (pts) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3));
      g.computeVertexNormals();
      // UV métriques
      const uv = []; for (const p of pts) uv.push((p.x + p.z) * 1, p.y);
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return g;
    };
    const wallMat = this.materials.variant('stone', { side: THREE.DoubleSide });
    const soffitMat = this.materials.variant('stoneDark', { side: THREE.DoubleSide });
    this.group.add(mesh(geo(sideWalls[0]), wallMat, 'viaduct-wall'), mesh(geo(sideWalls[1]), wallMat, 'viaduct-wall'), mesh(geo(soffit), soffitMat, 'viaduct-soffit'));
    const pierLayer = new InstancedSlotLayer(this.registry, 'bridges/stone-pier', piers, { cellSize: 1000 });
    this.layers.push(pierLayer);
    this.group.add(pierLayer.group);
  }

  buildTruss(z) {
    const mid = (z.from + z.to) / 2;
    const f = this._frameAtChainage(mid);
    const len = z.to - z.from;
    const m = trackMatrix(f, 0, -0.85, { scale: [len / 40, 1, 1] });
    const inst = placeSlot(this.registry, 'bridges/steel-truss', m);
    this.group.add(inst.container);
    // culées en maçonnerie
    for (const s of [z.from, z.to]) {
      const fa = this._frameAtChainage(s);
      const ground = this.terrain.heightAt(fa.position[0], fa.position[2]);
      const h = fa.position[1] - ground + 4;
      const ab = mesh(box(4, h, 9, 0, -h / 2 - 0.9, 0), this.materials.get('stone'));
      ab.matrixAutoUpdate = false; ab.matrix.copy(trackMatrix(fa, 0, 0));
      this.group.add(ab);
    }
  }

  buildTunnel(z) {
    const r = 4.6, spring = 4.0;
    const prof = [];
    prof.push([r, -0.7]);
    for (let i = 0; i <= 20; i++) { const a = Math.PI * i / 20; prof.push([Math.cos(a) * r, spring + Math.sin(a) * r]); }
    prof.push([-r, -0.7]);
    const inward = prof.slice().reverse();
    for (const { seg, a, b } of this._zoneSegments(z)) {
      const st = []; for (let x = a; x <= b + 1e-6; x += 2) st.push(Math.min(x, b));
      if (st[st.length - 1] < b) st.push(b);
      const tube = mesh(extrudeProfile(seg, st, inward, { uScale: 8 }), this.materials.variant('stoneDark', { side: THREE.DoubleSide }), 'tunnel-tube');
      this.group.add(tube);
      // éclairage de secours
      const lamps = [];
      for (let x = a + 10; x < b; x += 25) {
        const f = seg.frameAt(x);
        const p = V(f.position).addScaledVector(V(f.right), -r + 0.2).add(new THREE.Vector3(0, 2.5, 0));
        lamps.push(box(0.1, 0.15, 0.3, p.x, p.y, p.z));
      }
      if (lamps.length) this.group.add(mesh(merge(lamps), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe0a0, emissiveIntensity: 2 })));
    }
    for (const [s, flip] of [[z.from, true], [z.to, false]]) {
      const f = this._frameAtChainage(s);
      const m = trackMatrix(f, 0, -0.7, { flip });
      this.group.add(placeSlot(this.registry, 'bridges/tunnel-portal', m).container);
    }
  }

  buildBufferStops() {
    const segs = this.line.mainSegments;
    const first = segs[0], last = segs[segs.length - 1];
    const a = first.frameAt(6), b = last.frameAt(last.length - 6);
    this.group.add(placeSlot(this.registry, 'rails/buffer-stop', trackMatrix(a, 0, 0, { flip: true })).container);
    this.group.add(placeSlot(this.registry, 'rails/buffer-stop', trackMatrix(b, 0, 0)).container);
  }

  // ------------------------------------------------------------ caténaire
  buildCatenary() {
    const wires = [];
    const masts = [];
    const H = CONTACT_WIRE_HEIGHT;
    const tunnelOrStruct = (seg, s) => (seg.zones ?? []).some((z) => z.type === 'tunnel' && s >= z.from - 2 && s <= z.to + 2);
    const viaduct = (seg, s) => (seg.zones ?? []).some((z) => (z.type === 'viaduct' || z.type === 'truss') && s >= z.from && s <= z.to);
    const segs = [...this.line.network.segments.values()];
    for (const seg of segs) {
      if (!seg.electrified) continue;
      const isBranch = seg.alignment !== this.line.main;
      const loop = this.line.loops.find((l) => isBranch && seg.id.includes(l.st.id));
      const side = isBranch ? (loop?.side ?? 1) : -(this.line.loops[0]?.side ?? 1);
      const n = Math.max(1, Math.round(seg.length / 50));
      const step = seg.length / n;
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const s = i * step;
        const f = seg.frameAt(s);
        const stagger = (i % 2 ? 0.2 : -0.2);
        const p = V(f.position).addScaledVector(V(f.right), stagger).addScaledVector(V(f.up), H);
        const pm = V(f.position).addScaledVector(V(f.right), stagger * 0.3).addScaledVector(V(f.up), H + 1.1);
        if (prev) {
          wires.push(this._wire(prev.p, p, 0.012));
          // porteur avec flèche + pendules
          const mid = prev.pm.clone().lerp(pm, 0.5); mid.y -= 0.7;
          wires.push(this._wire(prev.pm, mid, 0.01), this._wire(mid, pm, 0.01));
          for (let k = 1; k < 5; k++) {
            const t = k / 5;
            const q = prev.p.clone().lerp(p, t);
            const sag = 1 - 4 * (t - 0.5) * (t - 0.5);
            const m2 = (t < 0.5 ? prev.pm.clone().lerp(mid, t * 2) : mid.clone().lerp(pm, (t - 0.5) * 2));
            void sag;
            wires.push(this._wire(q, m2, 0.006));
          }
        }
        prev = { p, pm };
        if (!tunnelOrStruct(seg, s) && !(isBranch && i === 0) && !(i === n && segs.some((o) => o !== seg && o.startNode === seg.endNode && o.alignment === seg.alignment))) {
          // pas de poteau en tunnel ; sur viaduc le poteau est fixé au parapet
          const lateral = side * (viaduct(seg, s) ? 3.3 : 3.2);
          const m = trackMatrix(f, lateral, -0.2, { flip: side > 0 });
          if (!viaduct(seg, s)) {
            const ground = this.terrain.heightAt(m.elements[12], m.elements[14]);
            m.elements[13] = Math.min(m.elements[13], ground + 0.1);
          }
          masts.push({ matrix: m });
        }
      }
    }
    const wireMesh = mesh(merge(wires), this.materials.get('copperWire'), 'catenary-wires');
    wireMesh.castShadow = this.quality === 'high';
    this.group.add(wireMesh);
    const layer = new InstancedSlotLayer(this.registry, 'rails/catenary-mast', masts, { cellSize: 300, maxDistance: 2500 });
    this.layers.push(layer);
    this.group.add(layer.group);
  }

  _wire(a, b, r) {
    const d = b.clone().sub(a);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, 4, 1, true);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(a.x, a.y, a.z);
    return g;
  }

  // ------------------------------------------------------------ signaux
  buildSignals() {
    const line = this.line;
    const add = (segment, local, dir) => {
      const f = segment.frameAt(local);
      // en France, circulation à gauche : signal à gauche du sens de marche
      const lateral = dir > 0 ? -2.6 : 2.6;
      const m = trackMatrix(f, lateral, -0.4, { flip: dir < 0 });
      const inst = placeSlot(this.registry, 'rails/signal', m);
      this.group.add(inst.container);
      const sig = { segment, local, dir, instance: inst, aspect: 'red' };
      this.signals.push(sig);
    };
    for (const p of line.platforms) {
      // signaux de sortie aux deux extrémités du quai
      add(p.segment, Math.min(p.segment.length - 3, p.to - 3), 1);
      add(p.segment, Math.max(3, p.from + 3), -1);
    }
  }

  /** Aspect des signaux d'après les itinéraires établis. */
  updateSignals(trains) {
    for (const sig of this.signals) {
      let aspect = 'red';
      for (const t of trains) {
        const sp = t.path.find(sig.segment, sig.local);
        if (sp === null || sp < t.s - 1) continue;
        const piece = t.path.locate(sp);
        if (piece.dir !== sig.dir) continue;
        // itinéraire tracé au-delà du signal ?
        if (t.path.length - sp > 30 && sig.segment.reservedBy === t) {
          aspect = (t.path.length - sp) < 900 ? 'yellow' : 'green';
        }
      }
      if (aspect !== sig.aspect || sig.dirty === undefined) {
        sig.aspect = aspect; sig.dirty = false;
        sig.instance.object.traverse((o) => {
          if (!o.isMesh) return;
          if (o.name === 'lamp_red') o.material.emissiveIntensity = aspect === 'red' ? 4 : 0;
          if (o.name === 'lamp_green') o.material.emissiveIntensity = aspect === 'green' ? 4 : 0;
          if (o.name === 'lamp_yellow') o.material.emissiveIntensity = aspect === 'yellow' ? 4 : 0;
        });
      }
    }
  }

  // ------------------------------------------------------------ passages à niveau
  buildLevelCrossing(lc) {
    const f = this._frameAtChainage(lc.at);
    const seg = this.line.mainSegments.find((g) => lc.at >= g.s0 && lc.at <= g.s1);
    // platelage
    const deck = mesh(box(7, 0.12, 9, 0, -0.06, 0), this.materials.get('asphalt'));
    deck.matrixAutoUpdate = false; deck.matrix.copy(trackMatrix(f, 0, 0, { vertical: false }));
    this.group.add(deck);
    const barriers = [];
    for (const s of [1, -1]) {
      const m = trackMatrix(f, s * 5.5, 0, { flip: s < 0 });
      // décalage le long de la voie : chaque barrière ferme une demi-chaussée
      const off = V(f.tangent).multiplyScalar(s * 4.2);
      m.elements[12] += off.x; m.elements[14] += off.z;
      const inst = placeSlot(this.registry, 'rails/level-crossing-barrier', m);
      this.group.add(inst.container);
      barriers.push(inst);
    }
    this.crossings.push({ ...lc, segment: seg, local: lc.at - seg.s0, barriers, closed: 0, position: V(f.position) });
  }

  updateCrossings(trains, dt) {
    for (const c of this.crossings) {
      let close = false;
      for (const t of trains) {
        const sp = t.path.find(c.segment, c.local);
        if (sp === null) continue;
        const ahead = sp - t.s, behind = t.tailS - sp;
        // fermeture 40 s avant le passage (selon vitesse), réouverture après dégagement
        const warn = Math.max(250, t.speed * 40);
        if ((ahead > -2 && ahead < warn) || (ahead <= 0 && behind < 3)) close = true;
      }
      c.wantClosed = close;
      c.closed = THREE.MathUtils.clamp(c.closed + (close ? dt / 6 : -dt / 6), 0, 1);
      for (const b of c.barriers) {
        const boom = b.object.getObjectByName('boom');
        if (boom) boom.rotation.x = -(1 - c.closed) * Math.PI * 0.47;
        b.object.traverse((o) => { if (o.isMesh && o.name === 'lamp_red') o.material.emissiveIntensity = close ? (Math.sin(performance.now() / 250) > 0 ? 5 : 0) : 0; });
      }
    }
  }

  update(camera) { for (const l of this.layers) l.update(camera); }
}
