// Monde 3D du jeu principal : terrain de la région, faisceaux de voies (une
// voie par train), stations de chargement et de livraison dont le bâtiment
// grandit avec le niveau, portiques de chargement, trains qui suivent
// exactement le modèle IdleGame (chargement, aller, déchargement, retour).

import * as THREE from 'three';
import { TrackAlignment } from '../rail/TrackAlignment.js';
import { TrackSegment } from '../rail/TrackNetwork.js';
import { RoutePath } from '../rail/RoutePath.js';
import { TrackMeshBuilder } from '../rail/TrackMeshBuilder.js';
import { TerrainModel, TerrainMesh, FieldParcels, createTerrainMaterial } from '../world/Terrain.js';
import { SkySystem } from '../world/SkySystem.js';
import { LightingSystem } from '../world/LightingSystem.js';
import { WeatherSystem } from '../world/WeatherSystem.js';
import { SeasonSystem } from '../world/SeasonSystem.js';
import { TimeOfDay } from '../world/TimeOfDay.js';
import { SFX } from '../world/SurfaceEffects.js';
import { InstancedSlotLayer } from '../assets/InstancedSlotLayer.js';
import { Train } from '../trains/Train.js';
import { TrainVisual } from '../trains/VehicleVisual.js';
import { trackMatrix } from '../infra/InfrastructureBuilder.js';
import { RNG } from '../core/math/random.js';
import { Noise2D, smoothstep } from '../core/math/noise.js';
import { mesh, merge, box, cyl } from '../core/geometry.js';

const PILE_MAT = { charbon: 'steelDark', bois: 'woodDark', minerai: 'rust', 'pétrole': 'metalPaint', conteneurs: 'metalPaint' };

const SPACING = 4.6;     // entraxe des voies d'un faisceau
const MARGIN = 12;       // marge entre l'extrémité de voie et le train à quai

/** Bâtiment selon le type de station et le palier de niveau (1–9, 10–24, 25+). */
const BUILDINGS = {
  mine: ['buildings/farm-barn', 'buildings/silo', 'buildings/silo'],
  puits: ['buildings/silo', 'buildings/silo', 'buildings/silo'],
  usine: ['buildings/farm-barn', 'buildings/silo', 'buildings/silo'],
  gare: ['stations/shelter', 'buildings/house-village-3', 'stations/station-building'],
  scierie: ['buildings/farm-barn', 'buildings/farm-barn', 'buildings/silo'],
  entrepot: ['buildings/farm-barn', 'buildings/farm-barn', 'buildings/farm-barn'],
  port: ['buildings/farm-barn', 'buildings/silo', 'buildings/silo'],
};
export const tierOf = (level) => (level >= 25 ? 2 : level >= 10 ? 1 : 0);

export class IdleWorld {
  constructor(engine, region, game) {
    this.isArcade = true; // même intégration caméra que le mode défis
    this.engine = engine;
    this.region = region;
    this.game = game;
    this.def = { railHeight: 100.6, view: region.view };
    this.scene = engine.scene;
    this.root = new THREE.Group();
    this.root.name = `idle:${region.id}`;
    this.scene.add(this.root);
    this.layers = [];
    this.trainVisuals = [];
    this.colliders = [];
    this.effects = [];
    this.rng = new RNG(region.terrain.seed);
  }

  // ------------------------------------------------------------------ construction
  async build(progress = () => {}) {
    const step = async (l, f) => { progress(l, f); await new Promise((r) => setTimeout(r, 0)); };
    const R = this.region, rail = this.def.railHeight;
    await step('Tracé des lignes', 0.05);
    this.routes = R.routes.map((def) => {
      const trainLen = new Train({ vehicles: def.consist, path: null, headS: 0 }).length;
      const need = def.length + trainLen + 2 * MARGIN;
      const max = def.maxTrains ?? 4;
      const slots = [];
      for (let k = 0; k < max; k++) {
        const o = (k - (max - 1) / 2) * SPACING;
        const L = def.layout;
        const h = L.start.heading;
        const start = { x: L.start.x - Math.sin(h) * o, z: L.start.z + Math.cos(h) * o, heading: h, elevation: rail };
        const al = new TrackAlignment(start, { maxCant: 0 });
        for (const [op, ...a] of L.plan) {
          if (op === 'straight') al.straight(a[0]);
          else al.curve(Math.max(60, a[0] - o * Math.sign(a[1])), a[1], a[2] ?? 30);
        }
        if (al.length < need) al.straight(need - al.length);
        const seg = new TrackSegment(`${def.id}-${k}`, al, 0, al.length, { electrified: false });
        slots.push({ k, offset: o, al, seg, fwd: new RoutePath([{ segment: seg, dir: 1 }]), bwd: new RoutePath([{ segment: seg, dir: -1 }]) });
      }
      return { def, trainLen, slots, visuals: new Map(), building: { load: null, unload: null }, tiers: { load: -1, unload: -1 } };
    });

    this._frameView();

    await step('Relief', 0.15);
    const samples = [];
    for (const r of this.routes) for (const sl of r.slots) for (let s = 0; s <= sl.al.length; s += 2) {
      const f = sl.al.frameAt(s);
      samples.push({ position: f.position, elevation: f.position[1], zone: null, wide: s < 60 || s > sl.al.length - 60 });
    }
    this.terrainModel = new TerrainModel(R.terrain, samples);
    this.parcels = new FieldParcels(R.terrain.seed + 3, 110);
    this.noise = new Noise2D(R.terrain.seed + 1);
    this.terrainMaterial = createTerrainMaterial(this.engine.textures);
    this.terrain = new TerrainMesh(this.terrainModel, { material: this.terrainMaterial, quality: this.engine.settings.graphics.terrain, biomeFn: (x, z, y, ny) => this._biome(x, z, y, ny) });
    this.root.add(this.terrain.build());

    await step('Voies', 0.45);
    const tmb = new TrackMeshBuilder({ registry: this.engine.registry, materials: this.engine.materials, quality: this.engine.settings.graphics.textures });
    for (const r of this.routes) {
      r.trackGroups = [];
      for (const sl of r.slots) {
        const fake = { network: { segments: new Map([[sl.seg.id, sl.seg]]) }, main: sl.al, loops: [], mainSegments: [sl.seg] };
        const t = tmb.build(fake);
        this.root.add(t.group);
        this.layers.push(...t.layers);
        r.trackGroups.push(t.group);
      }
    }

    await step('Stations', 0.6);
    for (const r of this.routes) this._buildStations(r);

    await step('Décor', 0.7);
    this._buildScenery();

    await step('Ciel et lumière', 0.9);
    this.time = new TimeOfDay({ latitude: 46.5, dayOfYear: R.season === 'hiver' ? 20 : R.season === 'été' ? 190 : 120, hour: 15, timeScale: 0 });
    this.sky = new SkySystem(this.engine.renderer, this.scene);
    this.lighting = new LightingSystem(this.scene, this.engine.renderer, this.engine.settings.graphics.shadows);
    this.weather = new WeatherSystem(this.scene, { climate: R.climate, season: R.season, seed: 3, density: 0.5 });
    this.weather.auto = false; this.weather.set(R.season === 'hiver' ? 'snow' : 'clear', 0);
    this.seasons = new SeasonSystem({ terrainMaterial: this.terrainMaterial, time: this.time, weather: this.weather });
    this.seasons.apply(R.season, { climate: R.climate, setDate: false });
    if (R.season === 'hiver') this.weather.snowCover = 0.9;
    SFX.uSnowLine.value = R.snowLine ?? 1e5;
    this.root.traverse((o) => { if (o.isInstancedMesh && o.name === 'leaves') this.seasons.registerLeafMesh(o); });
    this.seasons.apply(R.season, { climate: R.climate, setDate: false });
    this.focus = new THREE.Vector3();
    this.syncAll();
    await step('Prêt', 1);
    return this;
  }

  /** Cadre toutes les lignes : vue de face (paysage) ou lignes verticales (téléphone en portrait). */
  _frameView() {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const r of this.routes) for (const sl of r.slots) for (let s = 0; s <= sl.al.length; s += 10) {
      const p = sl.al.frameAt(s).position;
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
    }
    z0 -= 30; z1 += 30; x0 -= 10; x1 += 10;
    const el = this.engine.container ?? this.engine.renderer.domElement;
    const aspect = Math.max(0.3, (el.clientWidth || 1280) / (el.clientHeight || 760));
    const t = Math.tan(THREE.MathUtils.degToRad(20)); // fov vertical 40°
    const aspect0 = aspect;
    if (aspect0 > 1.2) x0 -= (x1 - x0) * 0.22; // place pour le panneau des quêtes à gauche
    else z1 += 40; // place pour la barre du bas en portrait
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
    const tilt = 0.62; // angle depuis la verticale
    // paysage : lignes horizontales à l'écran
    const dL = Math.max(W / 2 / (t * aspect), D * Math.cos(tilt) / 2 / t) * 1.08;
    // portrait : lignes verticales (caméra placée dans l'axe des voies)
    const dP = Math.max(D / 2 / (t * aspect), W * Math.cos(tilt) / 2 / t) * 1.08;
    const off = (d, dir) => dir === 'z' ? [0, d * Math.cos(tilt), d * Math.sin(tilt)] : [-d * Math.sin(tilt), d * Math.cos(tilt), 0];
    this.def.view = { target: [cx, 0, cz], offset: off(dL, 'z'), portraitTarget: [cx, 0, cz], portraitOffset: off(dP, 'x'), maxDistance: Math.max(dL, dP) * 1.3 };
  }

  _biome(x, z, y, ny) {
    const p = this.parcels.at(x, z);
    const nt = this.terrainModel.nearestTrack(x, z, 12);
    const dirt = nt && nt.d < 11 ? 0.9 : 0;
    const farm = !nt && p.edge > 3 && this.noise.fbm(x / 600, z / 600, 2) > -0.3 && this.region.season !== 'hiver';
    return { weights: [farm ? 0 : 1, farm ? 1 : 0, smoothstep(0.88, 0.7, ny), dirt], field: [farm ? p.crop : 0, p.angle, 0] };
  }

  /** Point au bout d'un faisceau (début = chargement, fin = livraison), décalé sur le côté. */
  stationPoint(r, end, lateral = null) {
    const sl = r.slots[0], last = r.slots[r.slots.length - 1];
    const s = end === 'load' ? MARGIN + r.trainLen * 0.5 : sl.al.length - MARGIN - r.trainLen * 0.5;
    const f = sl.al.frameAt(s);
    const side = lateral ?? (r.slots.length * SPACING / 2 + 17);
    const center = new THREE.Vector3(...f.position).lerp(new THREE.Vector3(...last.al.frameAt(s).position), 0.5);
    return { pos: center.clone().addScaledVector(new THREE.Vector3(...f.right), -side), frame: f, center };
  }

  _paint(color) {
    this._paints = this._paints ?? new Map();
    if (!this._paints.has(color)) this._paints.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.3 }));
    return this._paints.get(color);
  }

  _buildStations(r) {
    const mats = this.engine.materials;
    for (const end of ['load', 'unload']) {
      const { center, frame } = this.stationPoint(r, end);
      const width = r.slots.length * SPACING + 4;
      const g = new THREE.Group();
      // quais entre et autour des voies
      const parts = [];
      for (let k = 0; k <= r.slots.length; k++) {
        const o = (k - r.slots.length / 2) * SPACING;
        parts.push(box(r.trainLen + 10, 0.5, 1.4, 0, 0.25, o));
      }
      g.add(mesh(merge(parts), mats.get('platform'), 'quais'));
      // portique de chargement / déchargement au-dessus des voies (couleur vive, lisible de loin)
      const beams = [], chutes = [];
      for (const x of [-r.trainLen * 0.3, r.trainLen * 0.3]) {
        for (const sd of [1, -1]) beams.push(box(0.9, 8, 0.9, x, 4, sd * width / 2));
        beams.push(box(1, 1, width + 1, x, 8, 0));
      }
      beams.push(box(r.trainLen * 0.6 + 1, 0.8, 0.8, 0, 7.8, width / 2), box(r.trainLen * 0.6 + 1, 0.8, 0.8, 0, 7.8, -width / 2));
      for (const sl of r.slots) chutes.push(cyl(0.6, 1, 2.2, 0, 5.6, sl.offset, 10), box(2.6, 2, 2.6, 0, 7.8, sl.offset));
      g.add(mesh(merge(beams), this._paint(end === 'load' ? 0xe0a81e : 0x2f74c0)), mesh(merge(chutes), mats.get('steelGrey')));
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      g.matrixAutoUpdate = false;
      const m = trackMatrix(frame, (r.slots[r.slots.length - 1].offset + r.slots[0].offset) / 2 * 0, -0.3);
      m.setPosition(center.x, this.def.railHeight - 0.3, center.z);
      g.matrix.copy(m);
      this.root.add(g);
      r[`${end}Gantry`] = g;
    }
  }

  /** Bâtiments des stations selon le niveau (remplacés au changement de palier). */
  _syncBuildings(r) {
    const gr = this.game.routes.find((x) => x.def.id === r.def.id);
    for (const end of ['load', 'unload']) {
      const level = end === 'load' ? gr.load.level : gr.unload.level;
      const tier = gr.unlocked ? tierOf(level) : 0;
      if (tier === r.tiers[end]) continue;
      r.tiers[end] = tier;
      r.building[end]?.dispose();
      const kind = (end === 'load' ? r.def.load : r.def.unload).kind;
      const slot = (BUILDINGS[kind] ?? BUILDINGS.gare)[tier];
      const { pos, frame } = this.stationPoint(r, end);
      const m = trackMatrix(frame, 0, 0, { flip: true });
      m.setPosition(pos.x, Math.min(this.terrain.heightAt(pos.x, pos.z), this.def.railHeight) - 0.2, pos.z);
      const sc = (slot === 'buildings/silo' ? 0.8 : 1.5) + tier * 0.25;
      m.multiply(new THREE.Matrix4().makeScale(sc, sc, sc));
      const inst = this.engine.registry.place(slot, { name: (end === 'load' ? r.def.load : r.def.unload).name.toUpperCase() });
      inst.container.matrixAutoUpdate = false;
      inst.container.matrix.copy(m);
      this.root.add(inst.container);
      r.building[end] = inst;
      if (end === 'load') this._pile(r, tier);
      if (r.tiers[end] > 0) this.puff(pos.clone().add(new THREE.Vector3(0, 3, 0)));
    }
    const n = Math.max(1, gr.trains.length);
    r.trackGroups.forEach((tg, k) => { tg.visible = k < n; });
  }

  /** Stock de marchandise devant la station de chargement : grossit avec le palier. */
  _pile(r, tier) {
    r.pile?.removeFromParent(); r.pile?.geometry?.dispose();
    const mat = PILE_MAT[r.def.cargo];
    if (!mat) return;
    const { pos } = this.stationPoint(r, 'load', r.slots.length * SPACING / 2 + 6);
    const n = 1 + tier;
    const parts = [];
    const c = r.def.cargo;
    for (let i = 0; i < n * 2; i++) {
      const x = (i - n + 0.5) * 4.4;
      if (c === 'bois') parts.push(box(3.8, 1.4 + tier * 0.5, 2.2, x, (1.4 + tier * 0.5) / 2, 0));
      else if (c === 'pétrole') parts.push(cyl(1.6, 1.6, 3.5 + tier, x, (3.5 + tier) / 2, 0, 14));
      else if (c === 'conteneurs') parts.push(box(3.8, 2.6, 2.4, x, 1.3, 0), ...(tier > 0 && i % 2 ? [box(3.8, 2.6, 2.4, x, 3.9, 0)] : []));
      else parts.push(cyl(0.3, 2.2 + tier * 0.4, 1.8 + tier * 0.6, x, (1.8 + tier * 0.6) / 2, 0, 10));
    }
    const geo = merge(parts);
    const m = mesh(geo, this.engine.materials.get(mat), 'stock');
    m.position.set(pos.x, Math.min(this.terrain.heightAt(pos.x, pos.z), this.def.railHeight) - 0.1, pos.z);
    m.rotation.y = -r.def.layout.start.heading;
    m.castShadow = true;
    this.root.add(m);
    r.pile = m;
  }

  _buildScenery() {
    const rng = new RNG(this.region.terrain.seed + 9);
    const lists = new Map();
    const push = (slot, x, z, s, color) => {
      const y = this.terrain.heightAt(x, z);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.15, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.float(0, 6.28)), new THREE.Vector3(s, s, s));
      if (!lists.has(slot)) lists.set(slot, []);
      lists.get(slot).push({ matrix: m, color: color ?? new THREE.Color(1, 1, 1) });
    };
    const stationPts = this.routes.flatMap((r) => ['load', 'unload'].map((e) => this.stationPoint(r, e).pos));
    const clear = (x, z, d = 14) => !this.terrainModel.nearestTrack(x, z, d) && stationPts.every((p) => Math.hypot(x - p.x, z - p.z) > 30);
    const half = this.region.terrain.size / 2 - 40;
    const winter = this.region.season === 'hiver';
    for (let i = 0; i < 3200; i++) {
      const x = rng.float(-half, half), z = rng.float(-half, half);
      const n = this.noise.fbm(x / 280, z / 280, 3);
      const edge = this.parcels.at(x, z).edge < 3;
      if (!(n > 0.2 || (edge && rng.chance(0.3)))) continue;
      if (!clear(x, z)) continue;
      const slot = winter ? `vegetation/conifer-${rng.int(1, 2)}` : rng.chance(0.25) ? 'vegetation/bush' : rng.chance(0.3) ? `vegetation/conifer-${rng.int(1, 2)}` : `vegetation/deciduous-${rng.int(1, 3)}`;
      push(slot, x, z, rng.float(0.8, 1.25));
    }
    for (let i = 0; i < 70; i++) {
      const x = rng.float(-half * 0.8, half * 0.8), z = rng.float(-half * 0.8, half * 0.8);
      if (!clear(x, z, 30)) continue;
      push(this.region.id === 'metropole' ? `buildings/house-village-${rng.pick([3, 6, 1])}` : `buildings/house-village-${rng.int(1, 6)}`, x, z, this.region.id === 'metropole' ? 1.6 : 1, new THREE.Color(rng.pick([0xffffff, 0xfff0dc, 0xffe9d6])));
    }
    for (const [slot, list] of lists) {
      const layer = new InstancedSlotLayer(this.engine.registry, slot, list, { cellSize: 400, maxDistance: 4000, lodSlot: slot.startsWith('vegetation/') && !slot.includes('bush') ? slot : undefined, lodParams: { lod: 'low' }, lodDistance: 450 });
      this.layers.push(layer); this.root.add(layer.group);
    }
  }

  // ------------------------------------------------------------------ trains
  _syncTrains(r) {
    const gr = this.game.routes.find((x) => x.def.id === r.def.id);
    if (!gr.unlocked) return;
    gr.trains.forEach((tr, i) => {
      let v = r.visuals.get(tr);
      if (!v) {
        const sl = r.slots[i];
        const train = new Train({ id: `${r.def.id}-${i}`, name: r.def.name, vehicles: r.def.consist, path: sl.fwd, headS: 0, service: r.def.cargo === 'voyageurs' || r.def.cargo === 'skieurs' ? 'passengers' : 'freight', reversible: true });
        train.electricRunning = false;
        train.s = r.trainLen + MARGIN; train.layout();
        const visual = new TrainVisual(this.engine.registry, train);
        this.root.add(visual.group);
        this.trainVisuals.push(visual);
        v = { train, visual, slot: sl, dir: 1 };
        r.visuals.set(tr, v);
      }
      this._placeTrain(r, tr, v);
    });
  }

  /** Oriente le train dans le sens du trajet et place sa tête selon le modèle. */
  _placeTrain(r, tr, v) {
    const dir = tr.phase === 'back' || tr.phase === 'wait' ? -1 : 1;
    const t = v.train, sl = v.slot, len = sl.al.length;
    if (dir !== v.dir) {
      t.path = dir > 0 ? sl.fwd : sl.bwd;
      t.vehicles.reverse();
      t.vehicles.forEach((veh, i) => { veh.index = i; veh.flipped = !veh.flipped; });
      v.dir = dir;
    }
    // abscisse de la tête dans le sens courant (s du modèle : distance parcourue depuis le quai de chargement)
    // la distance du modèle est ramenée à la longueur réellement tracée de cette voie
    const run = len - r.trainLen - 2 * MARGIN;
    const u = (tr.s / r.def.length) * run;
    const target = dir > 0 ? u + r.trainLen + MARGIN : len - (u + MARGIN); // au retour, la queue d'aller devient la tête
    const ds = target - t.s;
    if (ds > 0 && ds < 50) t.advance(ds);
    else { t.s = target; t.layout(); }
    t.physics.v = tr.phase === 'go' || tr.phase === 'back' ? Math.abs(ds) / 0.016 : 0;
    const passengers = t.service === 'passengers';
    t.openDoors(passengers && (tr.phase === 'load' || tr.phase === 'unload'));
  }

  syncAll() { for (const r of this.routes) { this._syncBuildings(r); this._syncTrains(r); } }

  // ------------------------------------------------------------------ effets
  puff(pos, color = 0xf4e3b0) {
    const g = new THREE.Group(); g.position.copy(pos);
    const parts = [];
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
      m.userData = { dir: new THREE.Vector3(this.rng.float(-1, 1), this.rng.float(0.3, 1.2), this.rng.float(-1, 1)).normalize(), speed: this.rng.float(3, 7), base: this.rng.float(0.8, 1.6) };
      g.add(m); parts.push(m);
    }
    this.root.add(g);
    this.effects.push({ g, parts, t: 0, life: 1.3 });
  }

  // ------------------------------------------------------------------ interface moteur
  simulate(dt) { this.game.update(dt); }

  update(dt, simDt, camera) {
    SFX.uTime.value += dt;
    const sunDir = new THREE.Vector3(...this.time.sunDirection()), moonDir = new THREE.Vector3(...this.time.moonDirection());
    this.weather.update(dt, camera, this.engine.audio);
    this.focus.copy(this.engine.cameraSystem?.controls.target ?? new THREE.Vector3());
    this.lighting.update(sunDir, moonDir, { overcast: this.weather.current.overcast, fog: 0, lightning: 0 }, this.focus);
    this.sky.update(dt, { sunDir, moonDir, cover: this.weather.current.cover, overcast: this.weather.current.overcast, fogDensity: 0.00035, camera, sunColor: this.lighting.sunColor, ambient: this.lighting.ambientColor, windDir: this.weather.windDir });
    this.engine.renderer.toneMappingExposure = 0.85;
    for (const r of this.routes) {
      this._syncTrains(r);
      for (const v of r.visuals.values()) { v.train.updateAnimations(dt); v.visual.update({ night: 0, lightIntensity: 1 }); }
    }
    for (const e of this.effects) {
      e.t += dt; const k = e.t / e.life;
      for (const m of e.parts) { const u = m.userData; m.position.addScaledVector(u.dir, u.speed * dt * (1 - k)); m.scale.setScalar(u.base * (1 + 2 * Math.sqrt(Math.min(1, k)))); m.material.opacity = Math.max(0, 0.9 * (1 - k)); }
    }
    for (const e of this.effects.filter((x) => x.t >= x.life)) { e.g.removeFromParent(); e.parts.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); }
    this.effects = this.effects.filter((x) => x.t < x.life);
    for (const l of this.layers) l.update(camera);
  }

  _inTunnel() { return false; }

  dispose() {
    this.root.removeFromParent();
    for (const l of this.layers) l.dispose?.();
    for (const o of [this.sky?.sky, this.sky?.stars, this.sky?.moon, this.sky?.clouds, this.weather?.rain, this.weather?.snow, this.lighting?.sun, this.lighting?.sun?.target, this.lighting?.hemi]) o?.removeFromParent();
  }
}
