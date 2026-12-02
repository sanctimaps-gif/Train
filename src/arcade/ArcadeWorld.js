// Mode « Aiguilleur » : plusieurs lignes se croisent à niveau ; le joueur
// arrête ou relance les trains d'une touche pour éviter les collisions,
// encaisse les recettes et améliore la gare, le trafic et la sécurité.
// Réutilise le moteur du simulateur (terrain, voie, matériel roulant réel,
// ciel, lumière) avec une circulation simplifiée et lisible.

import * as THREE from 'three';
import { TrackAlignment } from '../rail/TrackAlignment.js';
import { TrackNetwork, TrackSegment } from '../rail/TrackNetwork.js';
import { RoutePath } from '../rail/RoutePath.js';
import { TrackMeshBuilder, extrudeProfile } from '../rail/TrackMeshBuilder.js';
import { TerrainModel, TerrainMesh, FieldParcels, createTerrainMaterial } from '../world/Terrain.js';
import { SkySystem } from '../world/SkySystem.js';
import { LightingSystem } from '../world/LightingSystem.js';
import { WeatherSystem } from '../world/WeatherSystem.js';
import { SeasonSystem } from '../world/SeasonSystem.js';
import { TimeOfDay } from '../world/TimeOfDay.js';
import { SFX } from '../world/SurfaceEffects.js';
import { InstancedSlotLayer } from '../assets/InstancedSlotLayer.js';
import { AnimationRig } from '../assets/AnimationRig.js';
import { Road } from '../env/Roads.js';
import { Train } from '../trains/Train.js';
import { TrainVisual } from '../trains/VehicleVisual.js';
import { trackMatrix } from '../infra/InfrastructureBuilder.js';
import { RNG } from '../core/math/random.js';
import { Noise2D, smoothstep } from '../core/math/noise.js';
import { mesh, merge, box } from '../core/geometry.js';

const CROSS_MARGIN = 4.5;   // demi-emprise d'un train vu depuis l'autre voie (m)
const ROAD_MARGIN = 5;      // demi-largeur de chaussée + gabarit (m)
const FOLLOW_GAP = 18;      // espacement minimal entre deux trains d'une même ligne (m)
const HOLD_BEFORE = 9;      // arrêt à cette distance avant un point de conflit (m)
const ACCEL = 1.6, DECEL = 3.2;

function segIntersect(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u, angle: Math.abs(Math.asin(Math.max(-1, Math.min(1, den / (Math.hypot(...r) * Math.hypot(...s)))))) } : null;
}

export class ArcadeWorld {
  constructor(engine, def, save = {}) {
    this.isArcade = true;
    this.engine = engine;
    this.def = def;
    this.scene = engine.scene;
    this.root = new THREE.Group();
    this.root.name = 'arcade';
    this.scene.add(this.root);
    this.layers = [];
    this.trainVisuals = [];   // interface commune avec World (caméras)
    this.colliders = [];
    this.listeners = new Set();
    this.simTime = 0;
    this.trains = [];
    this.cars = [];
    this.effects = [];
    this.rng = new RNG(def.seed);
    this.state = {
      money: save.money ?? 150, earned: save.earned ?? 0, stationLevel: save.stationLevel ?? 1, trainsLevel: save.trainsLevel ?? 0,
      lights: !!save.lights, overpass: !!save.overpass, signals: !!save.signals, lineC: !!save.lineC,
      streak: 0, best: save.best ?? 0, passed: save.passed ?? 0, crashes: save.crashes ?? 0, goals: save.goals ?? {},
    };
    this.incomeLog = [];
  }

  emit(type, data) { this.listeners.forEach((fn) => fn(type, data)); }

  // ------------------------------------------------------------------ construction
  async build(progress = () => {}) {
    const step = async (l, f) => { progress(l, f); await new Promise((r) => setTimeout(r, 0)); };
    const def = this.def, registry = this.engine.registry, materials = this.engine.materials;
    await step('Tracé des lignes', 0.05);
    this.network = new TrackNetwork();
    this.lines = def.lines.map((ld) => {
      const al = new TrackAlignment({ ...ld.start, elevation: def.railHeight }, { maxCant: 0.06 });
      for (const [op, ...a] of ld.plan) op === 'straight' ? al.straight(a[0]) : al.curve(a[0], a[1], a[2]);
      const seg = this.network.addSegment(new TrackSegment(`line-${ld.id}`, al, 0, al.length, { speedLimit: ld.speed, electrified: false }));
      const pts = []; for (let s = 0; s <= al.length; s += 2) { const p = al.planAt(s); pts.push([p.x, p.z, s]); }
      return { ...ld, alignment: al, segment: seg, pts, crossings: [], unlocked: ld.id === 'C' ? this.state.lineC : ld.unlocked, spawnT: 3 + this.rng.float(0, 4), group: null };
    });
    // croisements à niveau entre lignes
    this.crossings = [];
    for (let i = 0; i < this.lines.length; i++) for (let j = i + 1; j < this.lines.length; j++) {
      const A = this.lines[i], B = this.lines[j];
      for (let a = 0; a < A.pts.length - 1; a++) for (let b = 0; b < B.pts.length - 1; b++) {
        const x = segIntersect(A.pts[a], A.pts[a + 1], B.pts[b], B.pts[b + 1]);
        if (!x) continue;
        const sA = A.pts[a][2] + 2 * x.t, sB = B.pts[b][2] + 2 * x.u;
        const p = A.alignment.planAt(sA);
        const c = { lines: [A, B], s: [sA, sB], pos: new THREE.Vector3(p.x, def.railHeight, p.z), margin: CROSS_MARGIN / Math.max(0.35, Math.sin(x.angle)), warn: 0 };
        this.crossings.push(c);
        A.crossings.push({ c, s: sA }); B.crossings.push({ c, s: sB });
      }
    }

    await step('Route et terrain', 0.15);
    const road = this.road = new Road(def.road.id, def.road.points, { width: def.road.width });
    this.roadCrossings = [];
    const rp = road.points;
    for (const L of this.lines) for (let a = 0; a < L.pts.length - 1; a++) for (let r = 0; r < rp.length - 1; r++) {
      const x = segIntersect(L.pts[a], L.pts[a + 1], rp[r], rp[r + 1]);
      if (!x) continue;
      const sL = L.pts[a][2] + 2 * x.t;
      const sR = road.cum[r] + x.u * (road.cum[r + 1] - road.cum[r]);
      const p = L.alignment.planAt(sL);
      const rc = { line: L, sL, sR, pos: new THREE.Vector3(p.x, def.railHeight, p.z), margin: ROAD_MARGIN / Math.max(0.35, Math.sin(x.angle)), barrierClosed: 0, barriers: [] };
      this.roadCrossings.push(rc);
      L.crossings.push({ rc, s: sL });
    }
    for (const L of this.lines) L.crossings.sort((p, q) => p.s - q.s);
    road.fixed = this.roadCrossings.map((rc) => ({ x: rc.pos.x, z: rc.pos.z, h: def.railHeight + 0.02, radius: 60 }));
    const samples = [];
    for (const L of this.lines) for (let s = 0; s <= L.alignment.length; s += 2) {
      const f = L.alignment.frameAt(s);
      const st = L.station && s > L.station.at - L.station.length / 2 - 10 && s < L.station.at + L.station.length / 2 + 10;
      samples.push({ position: f.position, elevation: f.position[1], zone: null, wide: !!st });
    }
    this.terrainModel = new TerrainModel(def.terrain, samples);
    road.computeProfile((x, z) => this.terrainModel.natural(x, z));
    this.baseRoadHeights = road.heights.slice();
    if (this.state.overpass) this._raiseRoad();
    this.terrainModel.roads = [road];
    this.parcels = new FieldParcels(def.seed + 3, 110);
    this.noise = new Noise2D(def.seed + 1);
    this.terrainMaterial = createTerrainMaterial(this.engine.textures);
    this.terrain = new TerrainMesh(this.terrainModel, { material: this.terrainMaterial, quality: this.engine.settings.graphics.terrain, biomeFn: (x, z, y, ny) => this._biome(x, z, y, ny) });
    this.root.add(this.terrain.build());

    await step('Voies', 0.45);
    const tmb = new TrackMeshBuilder({ registry, materials, quality: this.engine.settings.graphics.textures });
    for (const L of this.lines) {
      const fake = { network: { segments: new Map([[L.segment.id, L.segment]]) }, main: L.segment.alignment, loops: [], mainSegments: [L.segment] };
      const t = tmb.build(fake);
      L.group = t.group;
      t.group.visible = L.unlocked;
      this.root.add(t.group);
      this.layers.push(...t.layers);
    }
    this.roadGroup = road.buildMesh(materials.get('asphalt'), materials.get('white'));
    this.root.add(this.roadGroup);

    await step('Gare et équipements', 0.6);
    this._buildStation();
    this._buildCrossingEquipment();
    if (this.state.overpass) this._buildOverpass();
    if (this.state.signals) this._buildSignals();

    await step('Végétation et villages', 0.7);
    this._buildScenery();

    await step('Ciel et lumière', 0.9);
    this.time = new TimeOfDay({ latitude: def.latitude, dayOfYear: 175, hour: 15.5, timeScale: 0 });
    this.sky = new SkySystem(this.engine.renderer, this.scene);
    this.lighting = new LightingSystem(this.scene, this.engine.renderer, this.engine.settings.graphics.shadows);
    this.weather = new WeatherSystem(this.scene, { climate: 'temperate', season: 'été', seed: def.seed, density: 0.5 });
    this.weather.auto = false; this.weather.set('clear', 0);
    this.seasons = new SeasonSystem({ terrainMaterial: this.terrainMaterial, time: this.time, weather: this.weather });
    this.seasons.apply('été', { climate: 'temperate', setDate: false });
    SFX.uSnowLine.value = 1e5;
    this.focus = new THREE.Vector3();
    await step('Prêt', 1);
    return this;
  }

  _biome(x, z, y, ny) {
    const p = this.parcels.at(x, z);
    const nt = this.terrainModel.nearestTrack(x, z, 9);
    const rn = this.road.nearest(x, z, 10);
    let dirt = nt && nt.d < 8 ? 0.8 : 0;
    if (rn && rn.d < 6) dirt = Math.max(dirt, 0.3);
    const farm = !nt && (!rn || rn.d > 10) && p.edge > 3 && this.noise.fbm(x / 700, z / 700, 2) > -0.35;
    return { weights: [farm ? 0 : 1, farm ? 1 : 0, smoothstep(0.9, 0.75, ny), dirt], field: [farm ? p.crop : 0, p.angle, 0] };
  }

  // ------------------------------------------------------------------ gare
  _buildStation() {
    const L = this.lines.find((l) => l.station);
    if (!L) return;
    const st = L.station, seg = L.segment;
    this.stationLine = L;
    const W = 5;
    const stations = []; for (let x = st.at - st.length / 2; x <= st.at + st.length / 2; x += 2) stations.push(x);
    const prof = [[1.65 + W, -0.7], [1.65 + W, 0.55], [1.65, 0.55], [1.65, -0.7]];
    this.root.add(mesh(extrudeProfile(seg, stations, prof, { uScale: 1 }), this.engine.materials.get('platform'), 'quai'));
    this.root.add(mesh(extrudeProfile(seg, stations, [[2.25, 0.558], [2.17, 0.558]]), this.engine.materials.get('yellowLine')));
    const f = seg.frameAt(st.at);
    this.stationPos = new THREE.Vector3(...f.position).addScaledVector(new THREE.Vector3(...f.right), 12).add(new THREE.Vector3(0, 6, 0));
    this.stationFrame = f;
    this._placeStationBuilding();
    const lamps = [];
    for (let x = st.at - st.length / 2 + 8; x < st.at + st.length / 2; x += 18) lamps.push({ matrix: trackMatrix(seg.frameAt(x), 1.65 + W - 0.8, 0.55, { flip: true }) });
    const layer = new InstancedSlotLayer(this.engine.registry, 'stations/lamp', lamps, {});
    this.layers.push(layer); this.root.add(layer.group);
  }

  /** Bâtiment voyageurs selon le niveau : abri, maison de gare, grande gare. */
  _placeStationBuilding() {
    this.stationBuilding?.dispose();
    const lv = this.state.stationLevel;
    const slot = lv <= 1 ? 'stations/shelter' : lv === 2 ? 'buildings/house-village-5' : 'stations/station-building';
    const off = lv <= 1 ? 1.65 + 5 * 0.55 : 1.65 + 5 + (lv === 2 ? 5 : 4.6);
    const m = trackMatrix(this.stationFrame, off, lv <= 1 ? 0.55 : 0, { flip: true });
    if (lv >= 2) m.elements[13] = Math.max(this.terrain.heightAt(m.elements[12], m.elements[14]), this.def.railHeight - 0.3);
    if (lv >= 4) { const s = new THREE.Matrix4().makeScale(1.25, 1.25, 1.25); m.multiply(s); }
    const inst = this.engine.registry.place(slot, { name: this.stationLine.station.name.toUpperCase() });
    inst.container.matrixAutoUpdate = false;
    inst.container.matrix.copy(m);
    this.root.add(inst.container);
    this.stationBuilding = inst;
  }

  // ------------------------------------------------------------------ passage à niveau, pont, signaux
  _buildCrossingEquipment() {
    for (const rc of this.roadCrossings) {
      const f = rc.line.segment.frameAt(rc.sL);
      const deck = mesh(box(9, 0.12, 8, 0, -0.06, 0), this.engine.materials.get('woodDark'));
      deck.matrixAutoUpdate = false; deck.matrix.copy(trackMatrix(f, 0, 0, { vertical: false }));
      deck.visible = !this.state.overpass;
      rc.deck = deck;
      this.root.add(deck);
      // croix de Saint-André (passage non gardé)
      const cross = new THREE.Group();
      for (const s of [1, -1]) {
        const g = new THREE.Group();
        g.add(mesh(box(0.12, 2.6, 0.12, 0, 1.3, 0), this.engine.materials.get('white')));
        for (const a of [0.6, -0.6]) { const b = mesh(box(0.08, 1.3, 0.2, 0, 2.3, 0), this.engine.materials.get('redWhite')); b.rotation.x = a; g.add(b); }
        g.position.copy(rc.pos).add(new THREE.Vector3(...f.right).multiplyScalar(s * 6)).add(new THREE.Vector3(...f.tangent).multiplyScalar(s * 4.5));
        g.position.y = this.terrain.heightAt(g.position.x, g.position.z);
        cross.add(g);
      }
      rc.cross = cross;
      this.root.add(cross);
      if (this.state.lights) this._addBarriers(rc);
      cross.visible = !this.state.lights && !this.state.overpass;
    }
  }

  _addBarriers(rc) {
    const f = rc.line.segment.frameAt(rc.sL);
    for (const s of [1, -1]) {
      const m = trackMatrix(f, s * 5.5, 0, { flip: s < 0 });
      const off = new THREE.Vector3(...f.tangent).multiplyScalar(s * 4.2);
      m.elements[12] += off.x; m.elements[14] += off.z;
      const inst = this.engine.registry.place('rails/level-crossing-barrier');
      inst.container.matrixAutoUpdate = false; inst.container.matrix.copy(m);
      this.root.add(inst.container);
      rc.barriers.push(inst);
    }
  }

  /** Pont routier : la route franchit les voies à 7,5 m (rampes en remblai). */
  _raiseRoad() {
    const road = this.road;
    road.heights = this.baseRoadHeights.slice();
    for (const rc of this.roadCrossings) {
      for (let i = 0; i < road.points.length; i++) {
        const d = Math.abs(road.cum[i] - rc.sR);
        const k = smoothstep(95, 25, d);
        road.heights[i] = Math.max(road.heights[i], road.heights[i] * (1 - k) + (this.def.railHeight + 7.6) * k);
      }
    }
  }

  _buildOverpass() {
    this._raiseRoad();
    this.roadGroup.removeFromParent();
    this.roadGroup = this.road.buildMesh(this.engine.materials.get('asphalt'), this.engine.materials.get('white'));
    this.root.add(this.roadGroup);
    const g = new THREE.Group(); g.name = 'pont-routier';
    const road = this.road;
    // remblais (talus) sous les rampes, tablier métallique au-dessus des voies
    const bank = [], deck = [];
    for (let i = 0; i < road.points.length - 1; i++) {
      const sMid = (road.cum[i] + road.cum[i + 1]) / 2;
      const rc = this.roadCrossings.find((c) => Math.abs(sMid - c.sR) < 100);
      if (!rc) continue;
      const a = road.sample(road.cum[i]), b = road.sample(road.cum[i + 1]);
      const ground = this.terrain.heightAt(a.x, a.z);
      const top = (a.h + b.h) / 2 - 0.05;
      const len = road.cum[i + 1] - road.cum[i];
      const onDeck = Math.abs(sMid - rc.sR) < 16;
      const h = top - ground + 0.5;
      if (h < 0.3) continue;
      const geo = onDeck ? box(len + 0.6, 1.0, road.width + 1.2) : box(len + 1.2, h - 0.25, road.width + 1.5 + h * 1.4);
      geo.translate(0, onDeck ? -0.55 : -(h - 0.25) / 2 - 0.25, 0);
      const m = new THREE.Matrix4().makeRotationY(-a.heading).setPosition((a.x + b.x) / 2, top, (a.z + b.z) / 2);
      geo.applyMatrix4(m);
      (onDeck ? deck : bank).push(geo);
      if (onDeck) {
        for (const s of [1, -1]) { const p = box(len + 0.05, 1.1, 0.2, 0, 0.55, s * (road.width / 2 + 0.5)); p.applyMatrix4(m); deck.push(p); }
      }
    }
    if (bank.length) g.add(mesh(merge(bank), this.engine.materials.get('rock')));
    if (deck.length) g.add(mesh(merge(deck), this.engine.materials.get('metalPaint')));
    // piles de part et d'autre des voies
    for (const rc of this.roadCrossings) {
      const f = rc.line.segment.frameAt(rc.sL);
      for (const s of [1, -1]) {
        const p = rc.pos.clone().addScaledVector(new THREE.Vector3(...f.right), s * 6);
        const pier = mesh(box(1.2, 7, 7, 0, 3.5, 0), this.engine.materials.get('concrete'));
        pier.position.set(p.x, this.def.railHeight - 0.5, p.z); pier.rotation.y = -Math.atan2(f.tangent[2], f.tangent[0]);
        g.add(pier);
      }
      rc.deck.visible = false; rc.cross.visible = false;
      for (const b of rc.barriers) b.container.visible = false;
    }
    this.root.add(g);
    this.overpassGroup = g;
  }

  _buildSignals() {
    this.signalObjs = [];
    for (const c of this.crossings) for (let k = 0; k < 2; k++) {
      const L = c.lines[k];
      if (!L.unlocked && L.id === 'C') continue;
      const f = L.segment.frameAt(Math.max(0, c.s[k] - c.margin - HOLD_BEFORE));
      const inst = this.engine.registry.place('rails/signal');
      inst.container.matrixAutoUpdate = false;
      inst.container.matrix.copy(trackMatrix(f, -2.8, -0.4));
      this.root.add(inst.container);
      this.signalObjs.push({ inst, c, k });
    }
  }

  // ------------------------------------------------------------------ décor
  _buildScenery() {
    const rng = new RNG(this.def.seed + 9);
    const lists = new Map();
    const push = (slot, x, z, s, color) => {
      const y = this.terrain.heightAt(x, z);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.15, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.float(0, 6.28)), new THREE.Vector3(s, s, s));
      if (!lists.has(slot)) lists.set(slot, []);
      lists.get(slot).push({ matrix: m, color: color ?? new THREE.Color(1, 1, 1) });
    };
    const clear = (x, z, d = 14) => !this.terrainModel.nearestTrack(x, z, d) && !(this.road.nearest(x, z, 9)?.d < 9) && !(this.stationPos && Math.hypot(x - this.stationPos.x, z - this.stationPos.z) < 30);
    const half = this.def.terrain.size / 2 - 40;
    // bosquets et haies
    for (let i = 0; i < 2600; i++) {
      const x = rng.float(-half, half), z = rng.float(-half, half);
      const n = this.noise.fbm(x / 300, z / 300, 3);
      const edge = this.parcels.at(x, z).edge < 3;
      if (!(n > 0.25 || (edge && rng.chance(0.35)))) continue;
      if (!clear(x, z)) continue;
      const slot = rng.chance(0.3) ? 'vegetation/bush' : rng.chance(0.3) ? `vegetation/conifer-${rng.int(1, 2)}` : `vegetation/deciduous-${rng.int(1, 3)}`;
      push(slot, x, z, rng.float(0.8, 1.2));
    }
    // fermes et maisons isolées
    for (let i = 0; i < 60; i++) {
      const x = rng.float(-half * 0.8, half * 0.8), z = rng.float(-half * 0.8, half * 0.8);
      if (!clear(x, z, 30)) continue;
      push(rng.chance(0.25) ? 'buildings/farm-barn' : `buildings/house-village-${rng.int(1, 6)}`, x, z, 1, new THREE.Color(rng.pick([0xffffff, 0xfff0dc, 0xffe9d6])));
    }
    for (const [slot, list] of lists) {
      const layer = new InstancedSlotLayer(this.engine.registry, slot, list, { cellSize: 400, maxDistance: 4000, lodSlot: slot.startsWith('vegetation/') && !slot.includes('bush') ? slot : undefined, lodParams: { lod: 'low' }, lodDistance: 450 });
      this.layers.push(layer); this.root.add(layer.group);
    }
  }

  // ------------------------------------------------------------------ trains
  _spawn(L) {
    const live = this.trains.filter((t) => t.line === L && !t.crashed);
    if (live.length >= 4) return false;
    // pas de départ si l'entrée de ligne est encore occupée
    if (live.some((t) => t.train.tailS < 60)) return false;
    const path = new RoutePath([{ segment: L.segment, dir: 1 }]);
    const train = new Train({ id: `${L.id}-${Math.floor(this.simTime)}`, name: L.name, vehicles: L.consist, path, headS: 0, service: L.service, reversible: false });
    train.s = train.length + 1; train.layout();
    train.electricRunning = false;
    train.physics.v = L.speed;
    const visual = new TrainVisual(this.engine.registry, train);
    this.root.add(visual.group);
    this.trainVisuals.push(visual);
    const t = { train, visual, line: L, userStop: false, served: false, dwell: 0, crashed: false, fade: 0, waitedRoad: 0, id: train.id };
    this.trains.push(t);
    visual.update({});
    return true;
  }

  /** Point d'arrêt demandé : avant le prochain conflit (croisement, passage à niveau). */
  _holdPoint(t) {
    const s = t.train.s;
    for (const x of t.line.crossings) {
      const margin = x.c?.margin ?? x.rc.margin;
      const p = x.s - margin - HOLD_BEFORE;
      if (p > s - 0.5) return p;
    }
    return Infinity;
  }

  /** Vitesse autorisée en fonction de tous les points d'arrêt à venir. */
  _targetSpeed(t) {
    const L = t.line, tr = t.train, s = tr.s;
    let limit = L.speed;
    const brake = (d) => Math.sqrt(2 * DECEL * 0.8 * Math.max(0, d));
    // arrêt demandé par le joueur
    if (t.userStop) {
      const hp = this._holdPoint(t);
      limit = Math.min(limit, hp === Infinity ? 0 : brake(hp - s));
      if (hp - s < 2) limit = 0;
    }
    // arrêt en gare
    if (L.station && !t.served) {
      const stopS = L.station.at + L.station.length / 2 - 6;
      if (stopS > s - 1) limit = Math.min(limit, brake(stopS - s) + (stopS - s > 0.3 ? 0.4 : 0));
    }
    // train qui précède sur la même ligne
    for (const o of this.trains) {
      if (o === t || o.line !== L || o.crashed) continue;
      const gap = o.train.tailS - s;
      if (gap > 0 && gap < 400) limit = Math.min(limit, brake(gap - FOLLOW_GAP) + (o.train.speed * 0.9));
    }
    // signalisation automatique : arrêt avant tout croisement réservé par un autre train
    if (this.state.signals) {
      for (const x of L.crossings) {
        if (!x.c || !x.c.holder || x.c.holder === t) continue;
        const d = x.s - x.c.margin - HOLD_BEFORE - s;
        if (d > -1 && d < 400) limit = Math.min(limit, d < 1 ? 0 : brake(d));
      }
    }
    // passage à niveau sans pont : le train cède aux voitures engagées (sans feux)
    for (const x of L.crossings) {
      if (!x.rc || this.state.overpass || this.state.lights) continue;
      const d = x.s - x.rc.margin - HOLD_BEFORE - s;
      if (d < -1 || d > 200) continue;
      const carOn = this.cars.some((c) => Math.abs(c.s - x.rc.sR) < x.rc.margin + 2.5);
      if (carOn) limit = Math.min(limit, brake(d));
    }
    return Math.max(0, limit);
  }

  // ------------------------------------------------------------------ voitures
  _updateCars(dt) {
    const R = this.road, cfg = this.def.road;
    this.carTimer = (this.carTimer ?? 0) - dt;
    if (this.carTimer <= 0) {
      this.carTimer = this.rng.float(...[cfg.interval[1], cfg.interval[0]]);
      const dir = this.rng.chance(0.5) ? 1 : -1;
      const s0 = dir > 0 ? 4 : R.length - 4;
      if (!this.cars.some((c) => c.dir === dir && Math.abs(c.s - s0) < 14) && this.cars.length < 40) {
        const truck = this.rng.chance(0.15);
        const inst = this.engine.registry.place(truck ? 'vehicles/truck' : 'vehicles/car');
        const color = new THREE.Color(this.rng.pick([0xb8262b, 0x1f4f8f, 0xdedede, 0x2b2b2b, 0x2f6b3a, 0xd9a520, 0x7a8c94]));
        inst.object.traverse((o) => { if (o.isMesh && o.material?.name === 'paint') { o.material = o.material.clone(); o.material.color.copy(color); } });
        this.root.add(inst.container);
        this.cars.push({ s: s0, dir, v: cfg.speed, len: truck ? 9.5 : 4.4, inst, rig: new AnimationRig(inst.object), wheel: 0, wait: 0 });
      }
    }
    for (const car of this.cars) {
      let gap = Infinity;
      for (const o of this.cars) {
        if (o === car || o.dir !== car.dir) continue;
        const d = (o.s - car.s) * car.dir;
        if (d > 0 && d < gap) gap = d - o.len - 3;
      }
      if (!this.state.overpass) {
        for (const rc of this.roadCrossings) {
          const d = (rc.sR - car.s) * car.dir - rc.margin - 3;
          if (d < -0.5 || d > 60) continue;
          // feux : arrêt quand un train approche ; sans feux, la voiture ne cède qu'à un train déjà sur le passage
          const trainOn = this.trains.some((t) => t.line === rc.line && !t.crashed && t.train.tailS - rc.margin < rc.sL && t.train.s + rc.margin > rc.sL);
          const trainNear = this.state.lights && this.trains.some((t) => t.line === rc.line && !t.crashed && rc.sL - t.train.s > -2 && rc.sL - t.train.s < 160 && t.train.speed > 0.5);
          if (trainOn || trainNear) gap = Math.min(gap, d);
        }
      }
      const desired = gap === Infinity ? this.def.road.speed : Math.min(this.def.road.speed, Math.max(0, gap) * 0.8);
      car.v += Math.max(-6 * dt, Math.min(3 * dt, desired - car.v));
      if (gap < 0.3) car.v = 0;
      car.wait = car.v < 0.5 ? car.wait + dt : 0;
      car.s += car.v * car.dir * dt;
      car.wheel += car.v * dt / 0.32;
    }
    // sortie de carte
    for (const car of this.cars.filter((c) => c.s < 0 || c.s > R.length)) { car.inst.dispose(); }
    this.cars = this.cars.filter((c) => c.s >= 0 && c.s <= R.length);
  }

  // ------------------------------------------------------------------ simulation
  simulate(dt) {
    this.simTime += dt;
    for (const L of this.lines) {
      if (!L.unlocked) continue;
      L.spawnT -= dt;
      if (L.spawnT <= 0) {
        const interval = L.interval[Math.min(L.interval.length - 1, this.state.trainsLevel)];
        L.spawnT = this._spawn(L) ? interval * this.rng.float(0.85, 1.2) : 2;
      }
    }
    for (const t of this.trains) {
      const tr = t.train;
      if (t.crashed) { t.fade += dt; continue; }
      if (t.dwell > 0) {
        t.dwell -= dt;
        tr.openDoors(t.dwell > 1.5);
        if (t.dwell <= 0) { t.served = true; tr.openDoors(false); }
        tr.updateAnimations(dt);
        continue;
      }
      const target = this._targetSpeed(t);
      const v = tr.physics.v;
      const nv = target > v ? Math.min(target, v + ACCEL * dt) : Math.max(target, v - DECEL * dt);
      tr.physics.v = nv;
      tr.physics.throttle = nv > v ? 1 : 0; tr.physics.brake = nv < v ? 1 : 0;
      tr.advance((v + nv) / 2 * dt);
      tr.updateAnimations(dt);
      // arrivée en gare
      const L = t.line;
      if (L.station && !t.served && nv < 0.05 && Math.abs(tr.s - (L.station.at + L.station.length / 2 - 6)) < 1.5) {
        t.dwell = L.station.dwell;
        const inc = this.def.upgrades.station.incomes[Math.min(3, this.state.stationLevel - 1)];
        this.earn(inc, this.stationPos, 'gare');
      }
      // sortie de carte : recette de passage
      if (tr.tailS > L.alignment.length - 5) {
        t.done = true;
        this.state.passed++; this.state.streak++;
        this.state.best = Math.max(this.state.best, this.state.streak);
        this.earn(L.passIncome * (1 + this.state.trainsLevel * 0.15), null, 'passage');
      }
    }
    if (this.state.signals) this._updateReservations();
    this._checkCollisions();
    this._updateCars(dt);
    // nettoyage
    for (const t of this.trains.filter((x) => x.done || x.fade > 2.5)) this._removeTrain(t);
    this.trains = this.trains.filter((x) => !x.done && x.fade <= 2.5);
    this.incomeLog = this.incomeLog.filter((e) => e.t > this.simTime - 60);
  }

  /**
   * Signalisation automatique : chaque croisement est réservé par un seul
   * train à la fois (premier arrivé), libéré quand sa queue l'a dégagé.
   * Un train arrêté par le joueur ne réserve pas.
   */
  _updateReservations() {
    for (const c of this.crossings) {
      const h = c.holder;
      if (h) {
        const k = c.lines[0] === h.line ? 0 : 1;
        const cleared = h.crashed || h.done || !this.trains.includes(h) || h.train.tailS - c.margin > c.s[k];
        const gaveUp = h.userStop && h.train.s + c.margin < c.s[k];
        if (cleared || gaveUp) c.holder = null;
      }
      if (c.holder) continue;
      let best = null, bestT = Infinity;
      for (const t of this.trains) {
        if (t.crashed || t.userStop || !c.lines.includes(t.line)) continue;
        const k = c.lines[0] === t.line ? 0 : 1;
        const d = c.s[k] - c.margin - t.train.s;
        if (t.train.tailS - c.margin > c.s[k]) continue;        // déjà passé
        if (d > 160) continue;                                     // trop loin pour réserver
        // seulement le prochain croisement du train (aucune attente circulaire possible)
        const next = t.line.crossings.find((x) => x.c && x.s + x.c.margin > t.train.s);
        if (next?.c !== c) continue;
        // seul le premier train de la ligne avant ce croisement peut le réserver
        const ahead = this.trains.some((o) => o !== t && o.line === t.line && !o.crashed && o.train.s > t.train.s && o.train.tailS - c.margin <= c.s[k]);
        if (ahead) continue;
        const eta = Math.max(0, d) / Math.max(1, t.train.speed);
        if (eta < bestT) { bestT = eta; best = t; }
      }
      c.holder = best;
    }
  }

  _occupies(t, s, margin) { return !t.crashed && t.train.tailS - margin < s && t.train.s + margin > s; }

  _checkCollisions() {
    for (const c of this.crossings) {
      const [A, B] = c.lines;
      const a = this.trains.filter((t) => t.line === A && this._occupies(t, c.s[0], c.margin));
      const b = this.trains.filter((t) => t.line === B && this._occupies(t, c.s[1], c.margin));
      // alerte : deux trains approchent en même temps
      const near = (L, s) => this.trains.some((t) => t.line === L && !t.crashed && s - t.train.s > -t.train.length && s - t.train.s < 90);
      c.warn = near(A, c.s[0]) && near(B, c.s[1]) ? 1 : 0;
      if (a.length && b.length) this._crash([a[0], b[0]], c.pos);
    }
    if (this.state.overpass) return;
    for (const rc of this.roadCrossings) {
      const tr = this.trains.filter((t) => t.line === rc.line && this._occupies(t, rc.sL, rc.margin));
      if (!tr.length) continue;
      const car = this.cars.find((c) => Math.abs(c.s - rc.sR) < rc.margin + 1.5 && c.v > 0.1);
      if (car) { this._crash([tr[0]], rc.pos, car); }
    }
  }

  _crash(trains, pos, car = null) {
    for (const t of trains) { t.crashed = true; t.train.physics.v = 0; }
    if (car) { car.inst.dispose(); this.cars.splice(this.cars.indexOf(car), 1); }
    this.state.streak = 0;
    this.state.crashes++;
    const penalty = Math.min(this.state.money, 60 + 40 * trains.length);
    this.state.money -= penalty;
    this._explosion(pos);
    this.emit('crash', { pos, penalty });
    this.engine.audio.thunder(150);
  }

  _removeTrain(t) {
    for (const vv of t.visual.vehicles) vv.dispose();
    t.visual.group.removeFromParent();
    this.trainVisuals.splice(this.trainVisuals.indexOf(t.visual), 1);
  }

  earn(amount, pos, kind) {
    amount = Math.round(amount);
    this.state.money += amount;
    this.state.earned += amount;
    this.incomeLog.push({ t: this.simTime, a: amount });
    this.emit('earn', { amount, pos: pos ?? null, kind });
  }

  get incomePerMinute() {
    const span = Math.min(60, Math.max(10, this.simTime));
    return this.incomeLog.reduce((a, e) => a + e.a, 0) * 60 / span;
  }

  // ------------------------------------------------------------------ actions du joueur
  toggleTrain(id) {
    const t = this.trains.find((x) => x.id === id);
    if (!t || t.crashed) return;
    t.userStop = !t.userStop;
  }

  upgradeInfo() {
    const U = this.def.upgrades, s = this.state;
    return [
      { id: 'station', label: `${U.station.label} (niv. ${s.stationLevel} → ${s.stationLevel + 1})`, price: U.station.prices[s.stationLevel - 1], done: s.stationLevel > U.station.prices.length },
      { id: 'trains', label: `${U.trains.label} (niv. ${s.trainsLevel + 1})`, price: U.trains.prices[s.trainsLevel], done: s.trainsLevel >= U.trains.prices.length },
      { id: 'lights', label: U.lights.label, price: U.lights.price, done: s.lights || s.overpass },
      { id: 'overpass', label: U.overpass.label, price: U.overpass.price, done: s.overpass },
      { id: 'lineC', label: `Ouvrir la ${this.lines.find((l) => l.id === 'C')?.name.toLowerCase() ?? 'ligne C'}`, price: this.lines.find((l) => l.id === 'C')?.unlockPrice, done: s.lineC },
      { id: 'signals', label: U.signals.label, price: U.signals.price, done: s.signals },
    ];
  }

  buy(id) {
    const info = this.upgradeInfo().find((u) => u.id === id);
    if (!info || info.done || this.state.money < info.price) return false;
    this.state.money -= info.price;
    const s = this.state;
    if (id === 'station') { s.stationLevel++; this._placeStationBuilding(); this._explosion(this.stationPos.clone().add(new THREE.Vector3(0, -4, 0)), true); }
    if (id === 'trains') s.trainsLevel++;
    if (id === 'lights') { s.lights = true; for (const rc of this.roadCrossings) { this._addBarriers(rc); rc.cross.visible = false; } }
    if (id === 'overpass') { s.overpass = true; this._buildOverpass(); for (const rc of this.roadCrossings) this._explosion(rc.pos.clone().add(new THREE.Vector3(0, 4, 0)), true); }
    if (id === 'lineC') { s.lineC = true; const L = this.lines.find((l) => l.id === 'C'); L.unlocked = true; L.group.visible = true; L.spawnT = 2; if (s.signals) { this.signalObjs?.forEach((o) => o.inst.dispose()); this._buildSignals(); } }
    if (id === 'signals') { s.signals = true; this._buildSignals(); }
    this.emit('upgrade', { id });
    return true;
  }

  // ------------------------------------------------------------------ effets
  _explosion(pos, construction = false) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const parts = [];
    const n = construction ? 14 : 26;
    for (let i = 0; i < n; i++) {
      const smoke = construction || i % 3 === 0;
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: construction ? 0xf4e3b0 : (smoke ? 0x3a3532 : (i % 2 ? 0xffb020 : 0xff5a10)), transparent: true, opacity: 0.95, depthWrite: false }));
      const dir = new THREE.Vector3(this.rng.float(-1, 1), this.rng.float(0.2, 1.3), this.rng.float(-1, 1)).normalize();
      const base = this.rng.float(0.6, 1.4) * (construction ? 0.8 : 1);
      m.userData = { dir, speed: this.rng.float(4, 12) * (smoke ? 0.5 : 1), grow: this.rng.float(1.5, 3.5), smoke, base };
      m.scale.setScalar(base);
      g.add(m); parts.push(m);
    }
    const light = construction ? null : new THREE.PointLight(0xff8a30, 4000, 80, 2);
    if (light) g.add(light);
    this.root.add(g);
    this.effects.push({ g, parts, light, t: 0, life: construction ? 1.4 : 2.6 });
    if (!construction) this.shake = 0.6;
  }

  _updateEffects(dt) {
    for (const e of this.effects) {
      e.t += dt;
      const k = e.t / e.life;
      for (const m of e.parts) {
        const u = m.userData;
        m.position.addScaledVector(u.dir, u.speed * dt * (1 - k));
        if (u.smoke) m.position.y += dt * 2;
        m.scale.setScalar(u.base * (1 + u.grow * Math.sqrt(Math.min(1, k)))); // croissance bornée
        m.material.opacity = Math.max(0, 0.95 * (1 - k));
      }
      if (e.light) e.light.intensity = 4000 * Math.max(0, 1 - k * 4);
    }
    for (const e of this.effects.filter((x) => x.t >= x.life)) { e.g.removeFromParent(); e.parts.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); }
    this.effects = this.effects.filter((x) => x.t < x.life);
  }

  // ------------------------------------------------------------------ rendu
  update(dt, simDt, camera) {
    SFX.uTime.value += dt;
    const sunDir = new THREE.Vector3(...this.time.sunDirection());
    const moonDir = new THREE.Vector3(...this.time.moonDirection());
    this.weather.update(dt, camera, this.engine.audio);
    const tgt = this.engine.cameraSystem?.controls.target ?? new THREE.Vector3();
    this.focus.copy(tgt);
    this.lighting.update(sunDir, moonDir, { overcast: 0, fog: 0, lightning: 0 }, this.focus);
    this.sky.update(dt, { sunDir, moonDir, cover: 0.2, overcast: 0, fogDensity: 0.00035, camera, sunColor: this.lighting.sunColor, ambient: this.lighting.ambientColor, windDir: this.weather.windDir });
    this.engine.renderer.toneMappingExposure = 0.85;
    for (const t of this.trains) {
      t.visual.update({ night: 0, lightIntensity: 1 });
      // train accidenté : renversé puis s'efface
      if (t.crashed) {
        for (const vv of t.visual.vehicles) {
          vv.bodyHolder.rotateX(dt * 0.6 * (vv.vehicle.index % 2 ? 1 : -1));
          vv.root.position.y = -t.fade * 1.2;
        }
      }
    }
    for (const car of this.cars) {
      const p = this.road.sample(car.s, car.dir > 0 ? -1.6 : 1.6);
      const a = this.road.sample(car.s + car.dir * 2.5, car.dir > 0 ? -1.6 : 1.6);
      car.inst.container.position.set(p.x, p.h + 0.02, p.z);
      car.inst.container.rotation.set(0, -Math.atan2(a.z - p.z, a.x - p.x), Math.atan2(a.h - p.h, 2.5), 'YXZ');
      car.rig.setWheelAngle(car.wheel, 0.32);
    }
    // barrières
    for (const rc of this.roadCrossings) {
      const want = this.state.lights && !this.state.overpass && this.trains.some((t) => t.line === rc.line && !t.crashed && rc.sL - t.train.s > -t.train.length - 4 && rc.sL - t.train.s < 160);
      rc.barrierClosed = THREE.MathUtils.clamp(rc.barrierClosed + (want ? dt / 3 : -dt / 3), 0, 1);
      for (const b of rc.barriers) {
        const boom = b.object.getObjectByName('boom');
        if (boom) boom.rotation.x = -(1 - rc.barrierClosed) * Math.PI * 0.47;
      }
    }
    // signaux automatiques
    for (const o of this.signalObjs ?? []) {
      const L = o.c.lines[o.k];
      const other = o.c.lines[1 - o.k];
      const red = this.trains.some((t) => t.line === other && !t.crashed && o.c.s[1 - o.k] - t.train.s > -t.train.length - o.c.margin && o.c.s[1 - o.k] - t.train.s < 200);
      void L;
      o.inst.object.traverse((m) => {
        if (!m.isMesh) return;
        if (m.name === 'lamp_red') m.material.emissiveIntensity = red ? 4 : 0;
        if (m.name === 'lamp_green') m.material.emissiveIntensity = red ? 0 : 4;
      });
    }
    this._updateEffects(dt);
    // secousse de caméra après une collision
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      camera.position.x += (Math.random() - 0.5) * this.shake * 2;
      camera.position.y += (Math.random() - 0.5) * this.shake * 2;
    }
    for (const l of this.layers) l.update(camera);
  }

  _inTunnel() { return false; }

  serialize() {
    const s = this.state;
    return { money: s.money, earned: s.earned, stationLevel: s.stationLevel, trainsLevel: s.trainsLevel, lights: s.lights, overpass: s.overpass, signals: s.signals, lineC: s.lineC, best: s.best, passed: s.passed, crashes: s.crashes, goals: s.goals, incomePerMinute: this.incomePerMinute, savedAt: Date.now() };
  }

  dispose() {
    this.root.removeFromParent();
    for (const l of this.layers) l.dispose?.();
    for (const o of [this.sky?.sky, this.sky?.stars, this.sky?.moon, this.sky?.clouds, this.weather?.rain, this.weather?.snow, this.lighting?.sun, this.lighting?.sun?.target, this.lighting?.hemi]) o?.removeFromParent();
  }
}
