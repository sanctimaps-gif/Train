// Terrain en relief réel, découpé en tuiles (culling par tuile).
//  - Relief naturel : collines fBm, vallées, rivières, collines ciblées,
//    montagnes en crêtes au loin.
//  - Terrassements ferroviaires : plate-forme, déblais (1/1), remblais (2/3),
//    couverture des tunnels, dégagement sous les ponts.
//  - Résolution adaptative : 2 m près des voies, 4 à 8 m ailleurs ; jupes
//    verticales en bordure de tuile pour masquer les écarts de résolution.
//  - Attributs de biome (herbe, champ, roche, terre) et parcelles agricoles,
//    exploités par le matériau (saisons, neige, humidité).

import * as THREE from 'three';
import { Noise2D, smoothstep, clamp, lerp } from '../core/math/noise.js';
import { RNG } from '../core/math/random.js';
import { patchMaterial } from './SurfaceEffects.js';

export const CROPS = ['prairie', 'blé', 'colza', 'labour', 'tournesol', 'maïs', 'vigne'];

function distToSegment2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  const x = ax + t * dx - px, z = az + t * dz - pz;
  return { d2: x * x + z * z, t };
}

export class TerrainModel {
  /**
   * @param {object} cfg configuration du niveau (terrain)
   * @param {{position:number[], elevation:number, zone:string|null}[]} trackSamples échantillons des voies
   */
  constructor(cfg, trackSamples = []) {
    this.cfg = { size: 3200, baseHeight: 100, hillAmp: 22, hillScale: 1 / 900, detailAmp: 3, mountain: null, seed: 1, ...cfg };
    this.noise = new Noise2D(this.cfg.seed);
    this.noise2 = new Noise2D(this.cfg.seed + 17);
    this.features = cfg.features ?? [];
    this.rivers = (cfg.features ?? []).filter((f) => f.type === 'river');
    this.flats = (cfg.features ?? []).filter((f) => f.type === 'flat');
    this.track = trackSamples;
    this.cell = 24;
    this.hash = new Map();
    for (const s of trackSamples) {
      const k = this._key(s.position[0], s.position[2]);
      if (!this.hash.has(k)) this.hash.set(k, []);
      this.hash.get(k).push(s);
    }
    this.roads = [];
  }

  _key(x, z) { return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`; }

  /** Relief naturel avant terrassements. */
  natural(x, z) {
    const c = this.cfg, n = this.noise;
    let h = c.baseHeight;
    h += n.fbm(x * c.hillScale, z * c.hillScale, 5) * c.hillAmp;
    h += n.fbm(x / 160, z / 160, 3) * c.detailAmp;
    h += this.noise2.fbm(x / 35, z / 35, 2) * 0.35;
    for (const f of this.features) {
      if (f.type === 'hill') {
        const d = Math.hypot(x - f.x, z - f.z) / f.radius;
        if (d < 1.6) h += f.height * Math.exp(-d * d * 2.2) * (1 + 0.15 * n.fbm(x / 60, z / 60, 3));
      } else if (f.type === 'valley' || f.type === 'river') {
        let best = Infinity;
        for (let i = 0; i < f.path.length - 1; i++) {
          const r = distToSegment2(x, z, f.path[i][0], f.path[i][1], f.path[i + 1][0], f.path[i + 1][1]);
          best = Math.min(best, r.d2);
        }
        const d = Math.sqrt(best);
        const w = f.width / 2;
        if (f.type === 'valley') {
          const t = smoothstep(w * 2.6, 0, d);
          const floorH = f.floor ?? (c.baseHeight - f.depth);
          h = lerp(h, floorH + Math.pow(d / (w * 2.6), 1.6) * f.depth * 0.6, t);
        } else {
          // lit de rivière : berges douces puis fond plat sous l'eau
          const bank = smoothstep(w + f.bank, w * 0.6, d);
          h = lerp(h, Math.min(h, f.level - f.depth), bank);
          const plain = smoothstep(w + f.bank + f.plain, w + f.bank, d);
          h = lerp(h, Math.max(f.level + 0.8, Math.min(h, f.level + 2.5)), plain * (1 - bank));
        }
      } else if (f.type === 'plateau') {
        const d = Math.hypot(x - f.x, z - f.z);
        h = lerp(h, f.height, smoothstep(f.radius + f.blend, f.radius, d));
      }
    }
    // montagnes au loin (crêtes)
    if (c.mountain) {
      const m = c.mountain;
      const dir = (x * m.dir[0] + z * m.dir[1]);
      const t = smoothstep(m.start, m.start + m.ramp, dir);
      if (t > 0) {
        // massifs lisses à grande échelle + crêtes en détail : silhouettes alpines
        const wx = x + n.fbm(x / 3000, z / 3000, 2) * 700, wz = z + n.fbm(z / 3000 + 7, x / 3000, 2) * 700;
        const massif = Math.max(0, n.fbm(wx / (m.scale * 2.4), wz / (m.scale * 2.4), 3) * 0.7 + 0.5);
        const ridge = n.ridged(wx / m.scale, wz / m.scale, 4, 2.0, 0.45);
        h += t * m.height * (0.25 * t + 1.1 * Math.pow(massif, 1.5) * (0.55 + 0.6 * ridge));
      }
    }
    return h;
  }

  /** Échantillon de voie le plus proche (dans un rayon donné). */
  nearestTrack(x, z, radius = 60) {
    const r = Math.ceil(radius / this.cell);
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    let best = null, bd = radius * radius;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const list = this.hash.get(`${cx + i},${cz + j}`);
      if (!list) continue;
      for (const s of list) {
        const dx = s.position[0] - x, dz = s.position[2] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = s; }
      }
    }
    return best ? { sample: best, d: Math.sqrt(bd) } : null;
  }

  /** Hauteur finale (avec terrassements). */
  height(x, z) {
    let h = this.natural(x, z);
    for (const f of this.flats) {
      const d = Math.hypot(x - f.x, z - f.z);
      if (d < f.radius + f.blend) h = lerp(h, f.height ?? h, smoothstep(f.radius + f.blend, f.radius, d));
    }
    for (const rd of this.roads) h = rd.carve(x, z, h);
    const nt = this.nearestTrack(x, z, 70);
    if (!nt) return h;
    const { sample: s, d } = nt;
    const target = s.elevation - 0.75;
    const flat = s.wide ? 12 : 5.0;
    if (s.zone === 'tunnel') {
      if (d < 9) return Math.max(h, s.elevation + 9.5 - Math.max(0, d - 6) * 0.5);
      return h;
    }
    if (s.zone === 'portal') {
      // tranchée d'approche aux parois raides
      if (d < flat) return target;
      return Math.min(h, target + (d - flat) * 2.5);
    }
    if (s.zone === 'viaduct' || s.zone === 'truss') {
      if (d < 7) return Math.min(h, s.elevation - 3.5 - (7 - d) * 0.2);
      return h;
    }
    if (d < flat) return target;
    const up = target + (d - flat) * 1.0;      // déblai 1/1
    const down = target - (d - flat) / 1.5;    // remblai 2/3
    return clamp(h, down, up);
  }

  /** Pente locale (0 = plat, 1 = 45°). */
  slope(x, z, h0 = this.height(x, z)) {
    const e = 2;
    const hx = this.height(x + e, z) - h0, hz = this.height(x, z + e) - h0;
    return Math.hypot(hx, hz) / e;
  }

  /** Distance à la rivière la plus proche et niveau d'eau. */
  riverInfo(x, z) {
    let best = { d: Infinity, level: 0 };
    for (const f of this.rivers) {
      let bd = Infinity;
      for (let i = 0; i < f.path.length - 1; i++) bd = Math.min(bd, distToSegment2(x, z, f.path[i][0], f.path[i][1], f.path[i + 1][0], f.path[i + 1][1]).d2);
      const d = Math.sqrt(bd) - f.width / 2;
      if (d < best.d) best = { d, level: f.level, river: f };
    }
    return best;
  }
}

/** Parcelles agricoles (Voronoï) : culture et orientation des sillons. */
export class FieldParcels {
  constructor(seed, cellSize = 130) {
    this.rng = new RNG(seed);
    this.cell = cellSize;
    this.cache = new Map();
    this.seed = seed;
  }
  _site(i, j) {
    const k = `${i},${j}`;
    if (this.cache.has(k)) return this.cache.get(k);
    const r = new RNG((i * 73856093) ^ (j * 19349663) ^ this.seed);
    const site = { x: (i + r.float(0.15, 0.85)) * this.cell, z: (j + r.float(0.15, 0.85)) * this.cell, crop: r.weighted([[0, 3], [1, 3], [2, 2], [3, 1.5], [4, 1], [5, 1.5], [6, 0.5]]), angle: r.float(0, Math.PI), id: r.next() };
    this.cache.set(k, site);
    return site;
  }
  at(x, z) {
    const ci = Math.floor(x / this.cell), cj = Math.floor(z / this.cell);
    let b1 = null, d1 = Infinity, d2 = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const s = this._site(ci + i, cj + j);
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < d1) { d2 = d1; d1 = d; b1 = s; } else if (d < d2) d2 = d;
    }
    return { ...b1, edge: d2 - d1 };
  }
}

const TERRAIN_VERTEX_HEAD = /* glsl */`
attribute vec4 aBiome; attribute vec3 aField;
varying vec4 vBiome; varying vec3 vField; varying vec3 vTerrPos;
`;
const TERRAIN_FRAG_HEAD = /* glsl */`
varying vec4 vBiome; varying vec3 vField; varying vec3 vTerrPos;
uniform sampler2D tGrass; uniform sampler2D tRock; uniform sampler2D tDirt;
uniform vec3 uGrassTint; uniform vec3 uDryTint; uniform float uDryness; uniform vec3 uCrop[7]; uniform float uFlowers;
`;

export function createTerrainMaterial(textures) {
  const grass = textures.get('grass'), rock = textures.get('rock'), dirt = textures.get('dirt');
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, map: grass.map, normalMap: grass.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), side: THREE.DoubleSide });
  mat.name = 'terrain';
  const uniforms = {
    tGrass: { value: grass.map }, tRock: { value: rock.map }, tDirt: { value: dirt.map },
    uGrassTint: { value: new THREE.Color(0x8fb35a) }, uDryTint: { value: new THREE.Color(0xb7a46a) }, uDryness: { value: 0.1 },
    uCrop: { value: Array.from({ length: 7 }, () => new THREE.Color(0x88aa44)) }, uFlowers: { value: 0 },
  };
  mat.userData.terrainUniforms = uniforms;
  const prev = () => {};
  mat.onBeforeCompile = (shader) => {
    prev(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = TERRAIN_VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBiome = aBiome; vField = aField; vTerrPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = TERRAIN_FRAG_HEAD + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 tuv = vTerrPos.xz;
      // anti-répétition : deux échelles mélangées
      vec3 g1 = texture2D(tGrass, tuv / 6.0).rgb, g2 = texture2D(tGrass, tuv / 23.0 + 0.37).rgb;
      // la teinte saisonnière pilote la couleur ; la texture apporte le détail
      float gl = dot(mix(g1, g2, 0.45), vec3(0.3, 0.59, 0.11));
      vec3 grassC = gl * 2.3 * mix(uGrassTint, uDryTint, uDryness * (0.5 + 0.5 * smoothstep(0.3, 0.7, g2.g)));
      vec3 rockC = texture2D(tRock, tuv / 9.0).rgb * 1.1;
      vec3 dirtC = texture2D(tDirt, tuv / 7.0).rgb * 1.1;
      // parcelles : couleur de culture + sillons orientés
      int ci = int(vField.x + 0.5);
      vec3 crop = uCrop[0];
      for (int k = 0; k < 7; k++) { if (k == ci) crop = uCrop[k]; }
      vec2 dir = vec2(cos(vField.y), sin(vField.y));
      float rows = 0.5 + 0.5 * sin(dot(vTerrPos.xz, dir) * 2.4);
      float rowAmt = (ci == 3 || ci == 5 || ci == 6) ? 0.35 : 0.12;
      vec3 fieldC = crop * (1.0 - rowAmt + rowAmt * rows) * (0.85 + 0.3 * g2.r) * mix(vec3(1.0), dirtC * 1.4, ci == 3 ? 0.6 : 0.0);
      // fleurs des prés (jaune, blanc) au printemps
      // petites fleurs rondes et clairsemées (pissenlits, pâquerettes), uniquement de près
      vec2 fc = vTerrPos.xz * 6.0;
      float fr = fract(sin(dot(floor(fc), vec2(12.9898, 78.233))) * 43758.5453);
      float patchN = texture2D(tGrass, tuv / 60.0).g;
      float fl = step(0.985 - patchN * 0.04, fr) * smoothstep(0.42, 0.2, length(fract(fc) - 0.5)) * uFlowers * vBiome.x;
      fl *= 1.0 - smoothstep(25.0, 60.0, length(vTerrPos - cameraPosition));
      vec3 flowerC = fract(fr * 13.7) > 0.5 ? vec3(0.95, 0.82, 0.15) : vec3(0.95, 0.95, 0.9);
      grassC = mix(grassC, flowerC, fl);
      vec4 w = vBiome / max(0.001, vBiome.x + vBiome.y + vBiome.z + vBiome.w);
      vec3 col = grassC * w.x + fieldC * w.y + rockC * w.z + dirtC * w.w;
      vec4 sampledDiffuseColor = vec4(col, 1.0);
      diffuseColor *= sampledDiffuseColor;
    `);
  };
  mat.customProgramCacheKey = () => 'terrain-v1';
  return patchMaterial(mat, { snowBias: 0.05, wetGloss: 0.55 });
}

/**
 * Construction des maillages de terrain par tuiles.
 */
export class TerrainMesh {
  constructor(model, { tile = 128, resNear = 2, resFar = 8, resMid = 4, material, quality = 'medium', parcels, biomeFn }) {
    this.model = model;
    this.tile = tile;
    this.group = new THREE.Group();
    this.group.name = 'terrain';
    this.tiles = [];
    this.material = material;
    const q = { low: [4, 8, 16], medium: [2, 4, 8], high: [2, 4, 8] }[quality] ?? [resNear, resMid, resFar];
    this.res = { near: q[0], mid: q[1], far: q[2] };
    this.parcels = parcels;
    this.biomeFn = biomeFn;
  }

  build() {
    const size = this.model.cfg.size;
    const n = Math.ceil(size / this.tile);
    const half = n * this.tile / 2;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x0 = -half + i * this.tile, z0 = -half + j * this.tile;
      const near = this._hasTrack(x0, z0);
      const centerD = Math.hypot(x0 + this.tile / 2, z0 + this.tile / 2);
      const res = near ? this.res.near : (centerD < size * 0.32 ? this.res.mid : this.res.far);
      const mesh = this._tileMesh(x0, z0, res);
      this.group.add(mesh);
      this.tiles.push({ x0, z0, res, mesh });
    }
    this.half = half;
    return this.group;
  }

  _hasTrack(x0, z0) {
    const m = 40;
    for (const s of this.model.track) {
      const [x, , z] = s.position;
      if (x > x0 - m && x < x0 + this.tile + m && z > z0 - m && z < z0 + this.tile + m) return true;
    }
    for (const rd of this.model.roads) if (rd.intersects?.(x0 - 20, z0 - 20, x0 + this.tile + 20, z0 + this.tile + 20)) return true;
    return false;
  }

  _tileMesh(x0, z0, res) {
    const n = Math.round(this.tile / res) + 1;
    const model = this.model;
    const count = n * n + 4 * n; // + jupes
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const biome = new Float32Array(count * 4), field = new Float32Array(count * 3);
    const H = new Float32Array((n + 2) * (n + 2));
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) H[(j + 1) * (n + 2) + (i + 1)] = model.height(x0 + i * res, z0 + j * res);
    const h = (i, j) => H[(j + 1) * (n + 2) + (i + 1)];
    let v = 0;
    const write = (x, y, z, nx, ny, nz, i, j) => {
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
      nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
      uv[v * 2] = x / 8; uv[v * 2 + 1] = z / 8;
      const b = this.biomeFn(x, z, y, ny);
      biome.set(b.weights, v * 4);
      field.set(b.field, v * 3);
      v++;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * res, z = z0 + j * res;
      const nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j - 1) - h(i, j + 1), ny = 2 * res;
      const l = Math.hypot(nx, ny, nz);
      write(x, h(i, j), z, nx / l, ny / l, nz / l, i, j);
    }
    const idx = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    // jupes : bord dupliqué abaissé de 3 m
    const edges = [
      Array.from({ length: n }, (_, i) => i),
      Array.from({ length: n }, (_, i) => (n - 1) * n + i),
      Array.from({ length: n }, (_, j) => j * n),
      Array.from({ length: n }, (_, j) => j * n + n - 1),
    ];
    for (const [e, list] of edges.entries()) {
      const start = v;
      for (const k of list) {
        write(pos[k * 3], pos[k * 3 + 1] - 3, pos[k * 3 + 2], nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]);
      }
      for (let k = 0; k < list.length - 1; k++) {
        const a = list[k], b = list[k + 1], c = start + k, d = start + k + 1;
        if (e === 0 || e === 3) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, v * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv.subarray(0, v * 2), 2));
    g.setAttribute('aBiome', new THREE.BufferAttribute(biome.subarray(0, v * 4), 4));
    g.setAttribute('aField', new THREE.BufferAttribute(field.subarray(0, v * 3), 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.name = `terrain:${x0},${z0}`;
    return mesh;
  }

  /** Hauteur exactement interpolée sur le maillage affiché (pose des objets). */
  heightAt(x, z) {
    const t = this.tiles.find((tt) => x >= tt.x0 && x < tt.x0 + this.tile && z >= tt.z0 && z < tt.z0 + this.tile);
    if (!t) return this.model.height(x, z);
    const fx = (x - t.x0) / t.res, fz = (z - t.z0) / t.res;
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, w = fz - j;
    const H = (a, b) => this.model.height(t.x0 + a * t.res, t.z0 + b * t.res);
    // triangulation (a,c,b) / (b,c,d) : diagonale de b(i+1,j) à c(i,j+1)
    if (u + w <= 1) return H(i, j) + (H(i + 1, j) - H(i, j)) * u + (H(i, j + 1) - H(i, j)) * w;
    return H(i + 1, j + 1) + (H(i, j + 1) - H(i + 1, j + 1)) * (1 - u) + (H(i + 1, j) - H(i + 1, j + 1)) * (1 - w);
  }
}
