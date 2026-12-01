// Assemblage complet d'un niveau à partir de sa définition : ligne et
// réseau, terrain, eau, voies, ouvrages, villages, végétation, routes et
// trafic, trains, exploitation, ciel, lumière, météo, saisons.

import * as THREE from 'three';
import { buildLine } from '../rail/LineBuilder.js';
import { Interlocking } from '../rail/Interlocking.js';
import { RoutePath } from '../rail/RoutePath.js';
import { TrackMeshBuilder } from '../rail/TrackMeshBuilder.js';
import { TerrainModel, TerrainMesh, FieldParcels, createTerrainMaterial } from './Terrain.js';
import { buildBackdrop } from './Backdrop.js';
import { createWaterMaterial, buildRiverMesh } from './Water.js';
import { SkySystem } from './SkySystem.js';
import { LightingSystem } from './LightingSystem.js';
import { WeatherSystem } from './WeatherSystem.js';
import { SeasonSystem } from './SeasonSystem.js';
import { TimeOfDay } from './TimeOfDay.js';
import { SFX } from './SurfaceEffects.js';
import { InfrastructureBuilder } from '../infra/InfrastructureBuilder.js';
import { InstancedSlotLayer } from '../assets/InstancedSlotLayer.js';
import { Road } from '../env/Roads.js';
import { Traffic } from '../env/Traffic.js';
import { Train } from '../trains/Train.js';
import { TrainVisual } from '../trains/VehicleVisual.js';
import { Operations } from '../trains/Operations.js';
import { CONSISTS } from '../trains/RollingStockCatalog.js';
import { Noise2D, smoothstep } from '../core/math/noise.js';
import { RNG } from '../core/math/random.js';
import { Economy, PassengerDemand } from '../game/Economy.js';
import { MissionTracker } from '../game/Missions.js';

const VEG_DENSITY = { low: 0.35, medium: 0.8, high: 1.4 };

export class World {
  constructor(engine, def, opts) {
    this.engine = engine;
    this.def = def;
    this.opts = opts;           // {season, hour, weather, quality, mode, save}
    this.scene = engine.scene;
    this.root = new THREE.Group();
    this.root.name = `level:${def.id}`;
    this.scene.add(this.root);
    this.layers = [];
    this.trainVisuals = [];
    this.colliders = [];
    this.listeners = new Set();
    this.messages = [];
    this.simTime = 0;
  }

  emit(type, data) { this.listeners.forEach((fn) => fn(type, data)); }

  async build(progress = () => {}) {
    const def = this.def, q = this.opts.quality;
    const step = async (label, frac) => { progress(label, frac); await new Promise((r) => setTimeout(r, 0)); };
    const registry = this.engine.registry;
    const materials = this.engine.materials;

    await step('Tracé de la ligne et du réseau', 0.05);
    const lineSpec = { ...def.line, profile: def.line.profile };
    this.line = buildLine(lineSpec);
    const line = this.line;

    await step('Relief et terrassements', 0.12);
    const samples = this._trackSamples(line);
    const tcfg = def.terrain(line);
    this.terrainModel = new TerrainModel(tcfg, samples);
    const crossingPts = (def.levelCrossings ?? []).map((lc) => { const f = this._frameAt(lc.at); return { x: f.position[0], z: f.position[2], h: f.position[1] + 0.02, radius: 70 }; });
    this.roads = (def.roads?.(line) ?? []).map((r) => new Road(r.id, r.points, { width: r.width, fixed: r.crossing ? crossingPts : [] }));
    for (const r of this.roads) r.computeProfile((x, z) => this.terrainModel.natural(x, z));
    this.terrainModel.roads = this.roads;

    await step('Maillage du terrain', 0.2);
    this.noise = new Noise2D(def.seed + 5);
    this.parcels = new FieldParcels(def.seed + 9, 125);
    this.settlementCenters = (def.settlements ?? []).map((s) => ({ ...s, pos: this._at(s.s, s.lateral) }));
    this.terrainMaterial = createTerrainMaterial(this.engine.textures);
    const terrain = new TerrainMesh(this.terrainModel, { material: this.terrainMaterial, quality: q.terrain, biomeFn: (x, z, y, ny) => this._biome(x, z, y, ny) });
    this.root.add(terrain.build());
    this.terrain = terrain;
    this.root.add(buildBackdrop(this.terrainModel, this.terrainMaterial, { inner: tcfg.size / 2 - 200 }));

    await step('Rivières', 0.42);
    this.waterMaterial = createWaterMaterial(this.engine.textures);
    for (const r of this.terrainModel.rivers) this.root.add(buildRiverMesh(r, this.waterMaterial, r.width > 15 ? 4 : 1.5));

    await step('Voies, ballast et traverses', 0.48);
    const track = new TrackMeshBuilder({ registry, materials, quality: q.textures }).build(line);
    this.root.add(track.group);
    this.layers.push(...track.layers);

    await step('Gares, viaduc, pont, tunnel, caténaire', 0.56);
    this.infra = new InfrastructureBuilder({ registry, materials, terrain, quality: q.shadows });
    this.root.add(this.infra.build(line, { stations: [], electrified: def.line.electrified, levelCrossings: def.levelCrossings }));
    this.layers.push(...this.infra.layers);
    for (const c of this.infra.colliders) if (c.type === 'box') this.colliders.push({ box: new THREE.Box3(new THREE.Vector3(-c.size[0] / 2, 0, -c.size[2] / 2), new THREE.Vector3(c.size[0] / 2, c.size[1], c.size[2] / 2)).applyMatrix4(c.matrix) });

    await step('Routes et villages', 0.64);
    const roadGroup = new THREE.Group(); roadGroup.name = 'roads';
    for (const r of this.roads) roadGroup.add(r.buildMesh(materials.get('asphalt'), materials.get('white')));
    this.root.add(roadGroup);
    this._buildSettlements();

    await step('Végétation', 0.74);
    this._buildVegetation(VEG_DENSITY[q.vegetation] ?? 0.8);

    await step('Trains et exploitation', 0.86);
    this._buildOperations();

    await step('Ciel, lumière et météo', 0.94);
    this._buildAtmosphere();
    this.traffic = new Traffic({ registry, roads: this.roads, crossings: this.infra.crossings, count: q.vegetation === 'low' ? 5 : 10, seed: def.seed });
    this.root.add(this.traffic.group);
    await step('Prêt', 1);
    return this;
  }

  // ------------------------------------------------------------------ outils
  _frameAt(s) {
    const seg = this.line.mainSegments.find((g) => s >= g.s0 && s <= g.s1) ?? this.line.mainSegments.at(-1);
    return seg.frameAt(s - seg.s0);
  }
  _at(s, lateral) { const f = this._frameAt(s); return new THREE.Vector3(f.position[0] + f.right[0] * lateral, 0, f.position[2] + f.right[2] * lateral); }

  _trackSamples(line) {
    const out = [];
    const stationRanges = line.platforms.map((p) => p.segment);
    for (const seg of line.network.segments.values()) {
      const wide = stationRanges.includes(seg);
      for (let s = 0; s <= seg.length; s += 2) {
        const f = seg.frameAt(s);
        const z = (seg.zones ?? []).find((zz) => s >= zz.from && s <= zz.to);
        out.push({ position: f.position, elevation: f.position[1], zone: z?.type ?? null, wide });
      }
    }
    return out;
  }

  _forest(x, z, y) {
    const n = this.noise.fbm(x / 520, z / 520, 4) + (y > 128 ? 0.25 : 0) + (y > 160 ? 0.2 : 0);
    return n > 0.22;
  }

  _inSettlement(x, z, extra = 0) {
    for (const s of this.settlementCenters) if (Math.hypot(x - s.pos.x, z - s.pos.z) < s.radius + extra) return s;
    return null;
  }

  _biome(x, z, y, ny) {
    const m = this.terrainModel;
    let grass = 1, field = 0, rock = 0, dirt = 0;
    rock = smoothstep(0.86, 0.7, ny) + smoothstep(330, 560, y) * smoothstep(0.98, 0.85, ny + 0.1);
    const nt = m.nearestTrack(x, z, 10);
    if (nt && nt.d < 9) dirt += 0.9 * smoothstep(9, 4, nt.d);
    const ri = m.riverInfo(x, z);
    if (ri.d < 5 && y < ri.level + 1.5) dirt += 0.8;
    const forest = this._forest(x, z, y);
    const settle = this._inSettlement(x, z);
    let crop = 0, angle = 0;
    if (!forest && !settle && ny > 0.975 && y < 200 && (!nt || nt.d > 14) && ri.d > 25) {
      const p = this.parcels.at(x, z);
      const farmland = this.noise.fbm(x / 900 + 3, z / 900, 3) > -0.25;
      if (farmland && p.edge > 3.5) { field = 1; grass = 0; crop = p.crop; angle = p.angle; }
    }
    if (forest && !settle) { dirt += 0.45; grass = 0.6; }
    rock = Math.min(1, rock);
    return { weights: [grass * (1 - rock), field * (1 - rock), rock, Math.min(1, dirt)], field: [crop, angle, 0] };
  }

  _clearOf(x, z, { track = 14, road = 7, water = 4 } = {}) {
    const nt = this.terrainModel.nearestTrack(x, z, track);
    if (nt) return false;
    for (const r of this.roads) { const n = r.nearest(x, z, road); if (n && n.d < road) return false; }
    if (this.terrainModel.riverInfo(x, z).d < water) return false;
    return true;
  }

  // ------------------------------------------------------------------ villages
  _buildSettlements() {
    const rng = new RNG(this.def.seed + 33);
    const registry = this.engine.registry;
    const placements = new Map();
    const placed = [];
    const add = (slot, x, z, yaw, size, color) => {
      const hs = [[-size, -size], [size, -size], [size, size], [-size, size]].map(([dx, dz]) => this.terrain.heightAt(x + dx * Math.cos(yaw) - dz * Math.sin(yaw), z + dx * Math.sin(yaw) + dz * Math.cos(yaw)));
      const y = Math.min(...hs) - 0.15;
      if (Math.max(...hs) - y > 4.5) return false;
      const m = new THREE.Matrix4().makeRotationY(-yaw).setPosition(x, y, z);
      if (!placements.has(slot)) placements.set(slot, []);
      placements.get(slot).push({ matrix: m, color });
      placed.push({ x, z, r: size + 2.5 });
      this.colliders.push({ box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y + 6, z), new THREE.Vector3(size * 2.2, 12, size * 2.2)) });
      return true;
    };
    const free = (x, z, r) => placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r);
    const tints = [0xffffff, 0xfff4e0, 0xf6e6cf, 0xffe9d6, 0xf0efe8, 0xffe2c4, 0xf3ead8];
    for (const s of this.settlementCenters) {
      let count = 0;
      // église au cœur du village
      if (s.church) {
        for (let k = 0; k < 40; k++) {
          const a = rng.float(0, Math.PI * 2), d = rng.float(30, 80);
          const x = s.pos.x + Math.cos(a) * d, z = s.pos.z + Math.sin(a) * d;
          if (this._clearOf(x, z, { track: 30, road: 14 }) && free(x, z, 20)) { add('buildings/church', x, z, rng.float(0, Math.PI), 16, null); break; }
        }
      }
      // maisons le long des rues du village, façade vers la rue
      for (const road of this.roads) {
        for (let d = 8; d < road.length && count < s.houses; d += rng.float(15, 22)) {
          const c = road.sample(d);
          if (Math.hypot(c.x - s.pos.x, c.z - s.pos.z) > s.radius) continue;
          for (const side of [1, -1]) {
            if (count >= s.houses || rng.chance(0.18)) continue;
            const off = side * rng.float(11, 14);
            const p = road.sample(d, off);
            if (!this._clearOf(p.x, p.z, { track: 18, road: 8 }) || !free(p.x, p.z, 7)) continue;
            const variant = rng.int(1, 6);
            const yaw = c.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.PI;
            if (add(`buildings/house-village-${variant}`, p.x, p.z, yaw, 6, new THREE.Color(rng.pick(tints)))) count++;
          }
        }
      }
      // compléments hors rues (fermes, maisons isolées)
      for (let k = 0; k < 200 && count < s.houses; k++) {
        const a = rng.float(0, Math.PI * 2), d = rng.float(20, s.radius);
        const x = s.pos.x + Math.cos(a) * d, z = s.pos.z + Math.sin(a) * d;
        if (!this._clearOf(x, z, { track: 18, road: 9 }) || !free(x, z, 7)) continue;
        if (add(`buildings/house-village-${rng.int(1, 6)}`, x, z, rng.float(0, Math.PI * 2), 6, new THREE.Color(rng.pick(tints)))) count++;
      }
    }
    for (const lm of this.def.landmarks ?? []) {
      const p = this._at(lm.s, lm.lateral);
      add(lm.slot, p.x, p.z, lm.rotation ?? 0, lm.slot.includes('castle') ? 4 : 8, null);
    }
    this.housePlaced = placed;
    for (const [slot, list] of placements) {
      const layer = new InstancedSlotLayer(registry, slot, list, { cellSize: 300, maxDistance: 9000 });
      this.layers.push(layer);
      this.root.add(layer.group);
    }
  }

  // ------------------------------------------------------------------ végétation
  _buildVegetation(density) {
    const rng = new RNG(this.def.seed + 77);
    const half = this.terrainModel.cfg.size / 2 - 30;
    const lists = new Map();
    const push = (slot, x, z, scale, yawJitter = true) => {
      const y = this.terrain.heightAt(x, z);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawJitter ? rng.float(0, Math.PI * 2) : 0), new THREE.Vector3(scale, scale * rng.float(0.9, 1.12), scale));
      if (!lists.has(slot)) lists.set(slot, []);
      lists.get(slot).push({ matrix: m, color: new THREE.Color(1, 1, 1) });
    };
    const houses = this.housePlaced ?? [];
    const nearHouse = (x, z, r) => houses.some((h) => Math.hypot(h.x - x, h.z - z) < h.r + r);
    // forêts
    const cell = 12 / Math.sqrt(density);
    for (let x = -half; x < half; x += cell) for (let z = -half; z < half; z += cell) {
      const px = x + rng.float(-cell * 0.45, cell * 0.45), pz = z + rng.float(-cell * 0.45, cell * 0.45);
      const y = this.terrainModel.height(px, pz);
      if (!this._forest(px, pz, y) || this._inSettlement(px, pz, 20)) continue;
      if (y > 520 || this.terrainModel.slope(px, pz, y) > 0.9) continue;
      if (!this._clearOf(px, pz, { track: 13, road: 6, water: 6 })) continue;
      const conifer = y > 135 ? 0.75 : 0.3;
      const slot = rng.chance(conifer) ? `vegetation/conifer-${rng.int(1, 2)}` : `vegetation/deciduous-${rng.int(1, 3)}`;
      push(slot, px, pz, rng.float(0.8, 1.25));
    }
    // arbres isolés, haies de bocage et bosquets dans les prés
    for (let i = 0; i < 2600 * density; i++) {
      const px = rng.float(-half, half), pz = rng.float(-half, half);
      const y = this.terrainModel.height(px, pz);
      if (y > 400 || this._forest(px, pz, y)) continue;
      const p = this.parcels.at(px, pz);
      const onEdge = p.edge < 3;
      if (!onEdge && !rng.chance(0.12)) continue;
      if (!this._clearOf(px, pz, { track: 14, road: 6, water: 5 }) || nearHouse(px, pz, 4)) continue;
      if (onEdge && rng.chance(0.65)) push('vegetation/bush', px, pz, rng.float(0.8, 1.4));
      else push(`vegetation/deciduous-${rng.int(1, 3)}`, px, pz, rng.float(0.75, 1.2));
    }
    // peupliers le long des rivières
    for (const r of this.terrainModel.rivers.filter((rv) => rv.width > 12)) {
      for (let i = 0; i < r.path.length - 1; i++) {
        const [ax, az] = r.path[i], [bx, bz] = r.path[i + 1];
        const L = Math.hypot(bx - ax, bz - az);
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (let d = 0; d < L; d += 14 / density) {
          for (const side of [1, -1]) {
            if (rng.chance(0.35)) continue;
            const off = side * (r.width / 2 + r.bank + rng.float(4, 9));
            const px = ax + (bx - ax) * d / L + nx * off, pz = az + (bz - az) * d / L + nz * off;
            if (Math.abs(px) > half || Math.abs(pz) > half || !this._clearOf(px, pz, { track: 14, road: 6, water: 2 })) continue;
            push('vegetation/poplar', px, pz, rng.float(0.85, 1.15));
          }
        }
      }
    }
    // vergers et jardins près des villages
    for (const s of this.settlementCenters) {
      for (let i = 0; i < 70 * density; i++) {
        const a = rng.float(0, Math.PI * 2), d = rng.float(s.radius * 0.5, s.radius * 1.3);
        const px = s.pos.x + Math.cos(a) * d, pz = s.pos.z + Math.sin(a) * d;
        if (!this._clearOf(px, pz, { track: 15, road: 6 }) || nearHouse(px, pz, 3)) continue;
        push(rng.chance(0.6) ? 'vegetation/fruit-tree' : `vegetation/deciduous-${rng.int(1, 3)}`, px, pz, rng.float(0.85, 1.1));
      }
    }
    // rochers en montagne et sur les pentes fortes
    for (let i = 0; i < 500 * density; i++) {
      const px = rng.float(-half, half), pz = rng.float(-half, half);
      const y = this.terrainModel.height(px, pz);
      if (this.terrainModel.slope(px, pz, y) < 0.45 && y < 300) continue;
      if (!this._clearOf(px, pz, { track: 12, road: 5 })) continue;
      push('vegetation/rock', px, pz, rng.float(0.6, 2.4));
    }
    const lodDist = { low: 220, medium: 380, high: 600 }[this.opts.quality.vegetation] ?? 380;
    this.treeCount = 0;
    for (const [slot, list] of lists) {
      const isTree = slot.startsWith('vegetation/') && !slot.includes('rock');
      const layer = new InstancedSlotLayer(this.engine.registry, slot, list, {
        cellSize: 420, lodSlot: isTree ? slot : undefined, lodParams: { lod: 'low' }, lodDistance: lodDist, maxDistance: 5000,
      });
      this.layers.push(layer);
      this.root.add(layer.group);
      this.treeCount += list.length;
    }
  }

  // ------------------------------------------------------------------ trains
  _buildOperations() {
    const line = this.line;
    this.interlocking = new Interlocking(line.network);
    this.ops = new Operations({ network: line.network, interlocking: this.interlocking, platforms: line.platforms, stations: line.stations });
    this.economy = new Economy({ money: this.def.startMoney, trackKm: [...line.network.segments.values()].reduce((a, s) => a + s.length, 0) / 1000, stations: line.stations.length });
    this.demand = new PassengerDemand(line.stations, this.def.demand ?? {}, (() => { const r = new RNG(this.def.seed + 4); return () => r.next(); })());
    this.missions = new MissionTracker(this.def.missions ?? [], this.opts.save?.missions ?? {});
    for (const tdef of this.def.trains) this.addTrain(tdef);
  }

  addTrain(tdef) {
    const line = this.line;
    const plat = line.platforms.find((p) => p.id === tdef.startPlatform);
    const consist = CONSISTS[tdef.consist];
    const path = new RoutePath([{ segment: plat.segment, dir: tdef.dir ?? 1 }]);
    const train = new Train({ id: tdef.id, name: tdef.name, vehicles: consist.vehicles, path, headS: 0, service: consist.service, reversible: consist.reversible });
    train.s = Math.min(path.length - 10, (path.length + train.length) / 2);
    train.layout();
    const svc = this.ops.add(train, tdef.timetable, { initialDwell: tdef.initialDwell ?? 20 });
    const visual = new TrainVisual(this.engine.registry, train);
    this.root.add(visual.group);
    this.trainVisuals.push(visual);
    // projecteur avant (nuit, tunnels)
    const spot = new THREE.SpotLight(0xfff2d8, 0, 180, 0.3, 0.55, 2);
    spot.castShadow = false;
    this.root.add(spot, spot.target);
    visual.spot = spot;
    train.listeners.add((type, data) => this._onTrainEvent(svc, type, data));
    this.interlocking.update(this.ops.services.map((s) => s.train));
    return svc;
  }

  _onTrainEvent(svc, type, data) {
    const t = svc.train;
    const pos = new THREE.Vector3(...t.path.frameAt(t.s - t.length / 2).position);
    const audio = this.engine.audio;
    if (type === 'arrived') {
      const station = this.line.stations.find((s) => s.id === data.station);
      // descente des voyageurs à destination, revenus au voyageur-km
      if (t.service === 'passengers') {
        const onboard = t.onboard ?? (t.onboard = new Map());
        const alight = onboard.get(data.station) ?? 0;
        if (alight > 0) {
          const km = (t.legKm?.get(data.station) ?? 2);
          this.economy.passengerTrip(alight, km, this.simTime);
          onboard.delete(data.station);
        }
        audio.chime(pos);
        if (this.engine.cameraDistanceTo(pos) < 400) setTimeout(() => audio.announce(`${station.name}. ${station.name}.`, this.engine.cameraDistanceTo(pos)), 1200);
      } else {
        // fret : chargement/déchargement aux terminus
        const d = this.def.demand?.[data.station];
        if (d?.freight && t.cargo > 0 && t.cargoFrom && t.cargoFrom !== data.station) {
          this.economy.freightDelivery(t.cargo, t.cargoKm ?? 4, this.simTime);
          t.cargo = 0;
        }
        if (d?.freight) { t.cargo = Math.min(t.cargoCapacity * 2.2, d.tonsPerHour * 1.2); t.cargoFrom = data.station; t.cargoKm = 0; }
      }
      this.emit('message', `${t.name} : arrivée à ${station.name}${data.delay > 60 ? ` (retard ${Math.round(data.delay / 60)} min)` : ''}`);
      this._boardOnArrival(svc, data.station);
    } else if (type === 'departed') {
      if (t.service === 'passengers') audio.horn(pos);
      t._legStart = t.odometer;
    } else if (type === 'doorsClosed') {
      audio.doorBeep(pos);
    }
  }

  _boardOnArrival(svc, stationId) {
    const t = svc.train;
    if (t.service !== 'passengers') return;
    const onboard = t.onboard ?? (t.onboard = new Map());
    // gares desservies ensuite (jusqu'à la fin du cycle)
    const next = [];
    for (let k = 1; k < svc.timetable.length; k++) {
      const st = svc.timetable[(svc.index + k) % svc.timetable.length].station;
      if (st === stationId) break;
      if (!next.includes(st)) next.push(st);
    }
    let load = 0; for (const v of onboard.values()) load += v;
    const boarded = this.demand.board(stationId, next, t.capacity - load);
    t.legKm ??= new Map();
    // distance de trajet estimée par la distance le long de la ligne
    const posOf = (id) => this.line.stations.find((s) => s.id === id).at;
    for (const [dest, n] of boarded) {
      onboard.set(dest, (onboard.get(dest) ?? 0) + n);
      t.legKm.set(dest, Math.abs(posOf(dest) - posOf(stationId)) / 1000);
    }
    let total = 0; for (const v of onboard.values()) total += v;
    t.passengers = total;
  }

  // ------------------------------------------------------------------ atmosphère
  _buildAtmosphere() {
    const o = this.opts;
    this.time = new TimeOfDay({ latitude: this.def.latitude, hour: o.hour ?? this.def.defaultHour, timeScale: o.timeScale ?? 1 });
    this.sky = new SkySystem(this.engine.renderer, this.scene);
    this.lighting = new LightingSystem(this.scene, this.engine.renderer, o.quality.shadows);
    this.weather = new WeatherSystem(this.scene, { climate: this.def.climate, season: o.season, seed: this.def.seed, density: o.quality.weather === 'low' ? 0.4 : o.quality.weather === 'high' ? 1.4 : 1 });
    this.seasons = new SeasonSystem({ terrainMaterial: this.terrainMaterial, time: this.time, weather: this.weather });
    SFX.uSnowLine.value = this.def.snowLine ?? 1e5;
    this.seasons.apply(o.season ?? this.def.defaultSeason, { climate: this.def.climate });
    if (o.hour !== undefined) this.time.hour = o.hour;
    this.weather.set(o.weather ?? 'clear', 0);
    this.weather.auto = o.weatherAuto ?? true;
    // feuillages caducs (masqués en hiver, ombres comprises)
    this.root.traverse((obj) => { if (obj.isInstancedMesh && obj.name === 'leaves') this.seasons.registerLeafMesh(obj); });
    this.focus = new THREE.Vector3();
    this.nightTimer = 0;
    // ombres : couverture statique mise à jour en continu (soleil mobile)
  }

  setSeason(season) {
    this.seasons.apply(season, { climate: this.def.climate });
    this.root.traverse((obj) => { if (obj.isInstancedMesh && obj.name === 'leaves') this.seasons.registerLeafMesh(obj); });
    this.seasons.apply(season, { climate: this.def.climate, setDate: true });
    this.emit('season', season);
  }

  // ------------------------------------------------------------------ boucle
  /** Pas de simulation (temps de jeu). */
  simulate(dt) {
    this.simTime += dt;
    this.time.update(dt); // l'horloge suit exactement le temps simulé
    this.ops.weatherFactor = this.weather.adhesionFactor;
    this.ops.update(dt);
    const trains = this.ops.services.map((s) => s.train);
    this.infra.updateSignals(trains);
    this.infra.updateCrossings(trains, dt);
    // fret : distance parcourue en charge ; coûts d'exploitation au km
    for (const s of this.ops.services) {
      const t = s.train;
      const km = t.speed * dt / 1000;
      if (t.cargo > 0) t.cargoKm = (t.cargoKm ?? 0) + km;
      if (km > 0) for (const v of t.vehicles) this.economy.runningCost(v.stock.category, km, this.simTime);
    }
    const hours = dt / 3600;
    this.economy.operatingCosts(hours, this.simTime);
    const weatherDemand = 1 - this.weather.current.rain * 0.2 - this.weather.current.snow * 0.3;
    this.demand.update(dt, this.time.hour, weatherDemand);
  }

  /** Mise à jour visuelle (temps réel). */
  update(dt, simDt, camera) {
    SFX.uTime.value += dt;
    const sunDir = new THREE.Vector3(...this.time.sunDirection());
    const moonDir = new THREE.Vector3(...this.time.moonDirection());
    this.weather.update(dt, camera, this.engine.audio);
    const wc = this.weather.current;
    // point d'intérêt des ombres : devant la caméra, au sol
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const dist = THREE.MathUtils.clamp(camera.position.y - this.terrain.heightAt(camera.position.x, camera.position.z), 10, 220);
    this.focus.copy(camera.position).addScaledVector(dir.setY(0).normalize(), dist * 0.9);
    this.focus.y = this.terrain.heightAt(this.focus.x, this.focus.z);
    this.lighting.update(sunDir, moonDir, { overcast: wc.overcast, fog: Math.min(1, wc.fog * 300), lightning: this.weather.lightning }, this.focus);
    this.sky.update(dt, { sunDir, moonDir, cover: wc.cover, overcast: wc.overcast, fogDensity: wc.fog, camera, sunColor: this.lighting.sunColor, ambient: this.lighting.ambientColor, windDir: this.weather.windDir });
    const night = this.lighting.night;
    SFX.uNight.value = night;
    // exposition : nuit plus sombre mais lisible
    this.engine.renderer.toneMappingExposure = 0.5 + 0.32 * this.lighting.day + 0.3 * night;
    // éclairages artificiels
    this.nightTimer -= dt;
    if (this.nightTimer <= 0) {
      this.nightTimer = 1;
      for (const l of this.infra.stationLights) l.intensity = night * 60;
      this.root.traverse((o) => { if (o.name === 'lamp_bulb' && o.material) o.material.emissiveIntensity = night * 4; });
    }
    // trains
    for (const tv of this.trainVisuals) {
      tv.update({ night, lightIntensity: 1 });
      const t = tv.train;
      const lead = tv.leadVisual();
      const m = lead.bodyHolder.matrixWorld;
      const sgn = lead.vehicle.flipped ? -1 : 1;
      const L = lead.vehicle.stock.length;
      const front = new THREE.Vector3(sgn * L / 2, 1.2, 0).applyMatrix4(m);
      const ahead = new THREE.Vector3(sgn * (L / 2 + 40), -2, 0).applyMatrix4(m);
      const inTunnel = this._inTunnel(t);
      tv.spot.position.copy(front); tv.spot.target.position.copy(ahead); tv.spot.target.updateMatrixWorld();
      tv.spot.intensity = Math.max(night, inTunnel ? 1 : 0) * 2500; // décroissance physique (1/d²)
      const svc = this.ops.services.find((s) => s.train === t);
      const mid = new THREE.Vector3(...t.path.frameAt(t.s - t.length / 2).position);
      this.engine.audio.updateTrain(t.id, { position: mid, speed: t.speed, throttle: t.physics.throttle, brake: t.physics.brake, inTunnel, diesel: t.vehicles[0].stock.category === 'locomotive-diesel' });
      // avertisseur à l'approche du passage à niveau et des tunnels
      for (const c of this.infra.crossings) {
        const sp = t.path.find(c.segment, c.local);
        if (sp !== null && sp - t.s > 150 && sp - t.s < 170 && t.speed > 5 && !t._hornPN) { t._hornPN = true; this.engine.audio.horn(front, true); setTimeout(() => { t._hornPN = false; }, 15000); }
      }
      void svc;
    }
    this.traffic.update(Math.min(simDt, 1), night);
    for (const l of this.layers) l.update(camera);
    this.engine.audio.ambient(dt, { day: this.lighting.day, cameraHeight: camera.position.y - this.terrain.heightAt(camera.position.x, camera.position.z) });
  }

  _inTunnel(train) {
    const loc = train.path.locate(train.s - Math.min(train.length / 2, 10));
    return (loc.segment.zones ?? []).some((z) => z.type === 'tunnel' && loc.local >= z.from && loc.local <= z.to);
  }

  evaluateMissions() {
    const events = this.missions.evaluate({ economy: this.economy, services: this.ops.services });
    for (const e of events) {
      this.economy.record('reward', e.reward, `Mission « ${e.mission.title} » : ${['bronze', 'argent', 'or'][e.tier]}`, this.simTime);
      this.emit('mission', e);
    }
    return events;
  }

  serialize() {
    return {
      levelId: this.def.id,
      simTime: this.simTime,
      time: { hour: this.time.hour, dayOfYear: this.time.dayOfYear },
      season: this.seasons.season,
      weather: this.weather.state,
      economy: this.economy.serialize(),
      missions: this.missions.serialize(),
      extraTrains: (this.extraTrains ?? []).map((t) => t),
    };
  }

  dispose() {
    this.root.removeFromParent();
    for (const l of this.layers) l.dispose?.();
    for (const o of [this.sky?.sky, this.sky?.stars, this.sky?.moon, this.sky?.clouds, this.weather?.rain, this.weather?.snow, this.lighting?.sun, this.lighting?.sun?.target, this.lighting?.hemi]) o?.removeFromParent();
  }
}
