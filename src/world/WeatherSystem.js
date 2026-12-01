// Météo dynamique : états (soleil, nuageux, pluie, orage, brouillard, neige,
// blizzard, vent, éclaircies) choisis selon le climat de la région et la
// saison, transitions progressives, précipitations en particules 3D autour
// de la caméra, éclairs avec tonnerre retardé (vitesse du son), humidité et
// neige accumulées sur les surfaces, conséquences sur l'adhérence.

import * as THREE from 'three';
import { SFX } from './SurfaceEffects.js';

export const WEATHER_TYPES = {
  clear:     { label: 'Soleil',        cover: 0.12, overcast: 0.0, fog: 0.00008, rain: 0, snow: 0, wind: 0.2, storm: 0 },
  cloudy:    { label: 'Nuageux',       cover: 0.55, overcast: 0.35, fog: 0.00012, rain: 0, snow: 0, wind: 0.35, storm: 0 },
  overcast:  { label: 'Ciel couvert',  cover: 0.92, overcast: 0.8, fog: 0.00022, rain: 0, snow: 0, wind: 0.4, storm: 0 },
  lightRain: { label: 'Pluie légère',  cover: 0.9, overcast: 0.75, fog: 0.00035, rain: 0.35, snow: 0, wind: 0.4, storm: 0 },
  heavyRain: { label: 'Pluie forte',   cover: 1.0, overcast: 0.92, fog: 0.0006, rain: 1.0, snow: 0, wind: 0.65, storm: 0 },
  storm:     { label: 'Orage',         cover: 1.0, overcast: 1.0, fog: 0.0005, rain: 0.9, snow: 0, wind: 0.9, storm: 1 },
  fog:       { label: 'Brouillard',    cover: 0.7, overcast: 0.6, fog: 0.004, rain: 0, snow: 0, wind: 0.05, storm: 0 },
  mist:      { label: 'Brume matinale', cover: 0.3, overcast: 0.2, fog: 0.0016, rain: 0, snow: 0, wind: 0.05, storm: 0 },
  snow:      { label: 'Neige',         cover: 0.95, overcast: 0.8, fog: 0.0009, rain: 0, snow: 0.6, wind: 0.3, storm: 0 },
  blizzard:  { label: 'Blizzard',      cover: 1.0, overcast: 1.0, fog: 0.0035, rain: 0, snow: 1.0, wind: 1.0, storm: 0 },
  windy:     { label: 'Vent fort',     cover: 0.45, overcast: 0.25, fog: 0.0001, rain: 0, snow: 0, wind: 1.0, storm: 0 },
  sunnySpells: { label: 'Éclaircies',  cover: 0.45, overcast: 0.2, fog: 0.0001, rain: 0, snow: 0, wind: 0.3, storm: 0 },
};

/** Climats : probabilités des états selon la saison. */
export const CLIMATES = {
  temperate: {
    printemps: { clear: 3, sunnySpells: 3, cloudy: 2, lightRain: 2, heavyRain: 0.5, storm: 0.3, mist: 1, windy: 0.5 },
    'été': { clear: 6, sunnySpells: 2, cloudy: 1, storm: 1, lightRain: 0.5, mist: 0.3 },
    automne: { cloudy: 3, overcast: 2, lightRain: 3, heavyRain: 1, fog: 1.5, mist: 1.5, windy: 1, sunnySpells: 1.5 },
    hiver: { overcast: 3, cloudy: 2, fog: 2, snow: 1.5, lightRain: 1, clear: 1.5, blizzard: 0.2 },
  },
  alpine: {
    printemps: { clear: 3, cloudy: 2, snow: 1, lightRain: 1.5, sunnySpells: 2, fog: 1 },
    'été': { clear: 5, cloudy: 2, storm: 1.5, sunnySpells: 2 },
    automne: { clear: 2, cloudy: 2, fog: 2, snow: 1, lightRain: 1.5 },
    hiver: { snow: 4, blizzard: 1.5, clear: 2.5, overcast: 2, fog: 1 },
  },
  arid: {
    printemps: { clear: 8, windy: 2, cloudy: 0.5 }, 'été': { clear: 9, windy: 2, storm: 0.3 },
    automne: { clear: 7, windy: 2, cloudy: 1 }, hiver: { clear: 6, cloudy: 2, lightRain: 0.5 },
  },
  arctic: {
    printemps: { snow: 3, clear: 2, overcast: 2, blizzard: 1 }, 'été': { cloudy: 3, clear: 3, lightRain: 1, fog: 1 },
    automne: { snow: 2, overcast: 3, fog: 1, blizzard: 1 }, hiver: { snow: 4, blizzard: 3, clear: 1.5, overcast: 2 },
  },
  tropical: {
    printemps: { sunnySpells: 3, heavyRain: 2, storm: 1.5, clear: 2 }, 'été': { heavyRain: 3, storm: 2, sunnySpells: 2 },
    automne: { sunnySpells: 3, lightRain: 2, storm: 1 }, hiver: { clear: 4, sunnySpells: 3, lightRain: 1 },
  },
};

const PRECIP_VS = /* glsl */`
uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; uniform float uSpeed; uniform vec2 uWind; uniform float uSnow; uniform float uSize;
attribute float aSeed; attribute float aEnd;
varying float vA;
void main() {
  vec3 p = position;
  float fall = uTime * uSpeed * (0.8 + 0.4 * aSeed);
  p.y = mod(p.y - fall, uBox.y);
  // flocons : légère oscillation
  p.x += uSnow * sin(uTime * 1.3 + aSeed * 40.0) * 0.6 + uWind.x * (uBox.y - p.y) * 0.25;
  p.z += uSnow * cos(uTime * 1.1 + aSeed * 30.0) * 0.6 + uWind.y * (uBox.y - p.y) * 0.25;
  // boîte centrée sur la caméra (enroulement)
  vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec3 w = uCam + rel;
  // traînée de pluie : second sommet décalé selon la vitesse apparente
  w += aEnd * vec3(uWind.x * 0.06, 0.55 + uSpeed * 0.012, uWind.y * 0.06) * (1.0 - uSnow);
  vA = 1.0 - smoothstep(uBox.x * 0.3, uBox.x * 0.5, length(rel.xz));
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (1.0 + aSeed) * 30.0 / max(1.0, -mv.z);
}`;
const RAIN_FS = 'uniform float uOpacity; uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, uOpacity * vA); }';
const SNOW_FS = 'uniform float uOpacity; uniform vec3 uColor; varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.15, length(c)); gl_FragColor = vec4(uColor, a * uOpacity * vA); }';

export class WeatherSystem {
  constructor(scene, { climate = 'temperate', season = 'printemps', seed = 1, density = 1 } = {}) {
    this.scene = scene;
    this.climate = climate;
    this.season = season;
    this.current = { ...WEATHER_TYPES.clear };
    this.from = { ...WEATHER_TYPES.clear };
    this.target = { ...WEATHER_TYPES.clear };
    this.state = 'clear';
    this.blend = 1;
    this.timer = 600;
    this.auto = true;
    this.wetness = 0;
    this.snowCover = 0;
    this.lightning = 0;
    this.lightningTimer = 8;
    this.pendingThunder = [];
    this.windDir = new THREE.Vector2(1, 0.3).normalize();
    this.listeners = new Set();
    this.rand = (() => { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
    this.density = density;
    this._buildParticles();
  }

  _buildParticles() {
    const box = new THREE.Vector3(70, 40, 70);
    const mk = (count, lines) => {
      const n = lines ? count * 2 : count;
      const pos = new Float32Array(n * 3), seed = new Float32Array(n), end = new Float32Array(n);
      for (let i = 0; i < count; i++) {
        const x = (this.rand() - 0.5) * box.x, y = this.rand() * box.y, z = (this.rand() - 0.5) * box.z, s = this.rand();
        const k = lines ? 2 : 1;
        for (let j = 0; j < k; j++) { const v = i * k + j; pos.set([x, y, z], v * 3); seed[v] = s; end[v] = j; }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
      return g;
    };
    const uniforms = () => ({ uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uSpeed: { value: 9 }, uWind: { value: new THREE.Vector2() }, uSnow: { value: 0 }, uSize: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0.7, 0.75, 0.82) } });
    const nRain = Math.round(9000 * this.density), nSnow = Math.round(7000 * this.density);
    this.rainMat = new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: PRECIP_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false });
    this.rain = new THREE.LineSegments(mk(nRain, true), this.rainMat);
    this.snowMat = new THREE.ShaderMaterial({ uniforms: { ...uniforms(), uSnow: { value: 1 }, uSpeed: { value: 1.2 }, uSize: { value: 1.6 } }, vertexShader: PRECIP_VS, fragmentShader: SNOW_FS, transparent: true, depthWrite: false });
    this.snowMat.uniforms.uColor.value.setRGB(1, 1, 1);
    this.snow = new THREE.Points(mk(nSnow, false), this.snowMat);
    for (const o of [this.rain, this.snow]) { o.frustumCulled = false; o.visible = false; this.scene.add(o); }
    this.rain.name = 'rain'; this.snow.name = 'snow';
  }

  setClimate(climate, season) { this.climate = climate; this.season = season; }

  /** Force un état (interface) ou laisse le système choisir. */
  set(state, transitionSeconds = 20) {
    if (!WEATHER_TYPES[state]) return;
    this.state = state;
    this.from = { ...this.current };
    this.target = { ...WEATHER_TYPES[state] };
    this.blend = transitionSeconds <= 0 ? 1 : 0;
    this.transition = Math.max(0.01, transitionSeconds);
    if (transitionSeconds <= 0) this.current = { ...this.target };
    this.timer = 300 + this.rand() * 900;
    this.listeners.forEach((fn) => fn(state));
  }

  pickNext() {
    const table = CLIMATES[this.climate]?.[this.season] ?? CLIMATES.temperate.printemps;
    const entries = Object.entries(table);
    const total = entries.reduce((s, e) => s + e[1], 0);
    let r = this.rand() * total;
    for (const [k, w] of entries) if ((r -= w) <= 0) return k;
    return entries[0][0];
  }

  /** Froid suffisant pour la neige ? (la pluie devient neige en hiver alpin/arctique) */
  get temperature() {
    const base = { 'été': 24, printemps: 14, automne: 11, hiver: 1 }[this.season] ?? 12;
    const mod = { alpine: -7, arctic: -15, arid: 10, tropical: 9, temperate: 0 }[this.climate] ?? 0;
    return base + mod;
  }

  update(dt, camera, audio) {
    if (this.auto) { this.timer -= dt; if (this.timer <= 0) this.set(this.pickNext(), 60); }
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.transition);
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      for (const k of Object.keys(this.target)) if (typeof this.target[k] === 'number') this.current[k] = this.from[k] + (this.target[k] - this.from[k]) * t;
      this.current.label = this.target.label;
    }
    const c = this.current;
    // humidité et neige accumulées progressivement
    const wetRate = c.rain > 0.05 ? c.rain * 0.02 : -0.004 * (this.temperature > 15 ? 2 : 1);
    this.wetness = THREE.MathUtils.clamp(this.wetness + wetRate * dt, 0, 1);
    const snowRate = c.snow > 0.05 && this.temperature < 3 ? c.snow * 0.008 : (this.temperature > 3 ? -0.003 : 0);
    this.snowCover = THREE.MathUtils.clamp(this.snowCover + snowRate * dt, 0, 1);
    SFX.uWetness.value = this.wetness;
    SFX.uSnow.value = Math.max(this.snowCover, this.seasonSnow ?? 0);
    SFX.uWindStrength.value = 0.15 + c.wind * 1.6;
    SFX.uWind.value.set(this.windDir.x, 0, this.windDir.y);
    // particules
    const cam = camera.position;
    for (const [mesh, amount, mat] of [[this.rain, c.rain, this.rainMat], [this.snow, c.snow, this.snowMat]]) {
      mesh.visible = amount > 0.02;
      if (!mesh.visible) continue;
      const u = mat.uniforms;
      u.uTime.value += dt; u.uCam.value.copy(cam);
      u.uWind.value.set(this.windDir.x * c.wind * 8, this.windDir.y * c.wind * 8);
      u.uOpacity.value = Math.min(0.75, amount * 0.8) * (mesh === this.snow ? 1 : 0.55);
      mesh.geometry.setDrawRange(0, Math.floor(mesh.geometry.attributes.position.count * Math.min(1, 0.15 + amount)));
    }
    if (this.rain.visible) this.rainMat.uniforms.uSpeed.value = 11 + c.rain * 6;
    // éclairs et tonnerre (délai = distance / 343 m/s)
    this.lightning = Math.max(0, this.lightning - dt * 6);
    if (c.storm > 0.5) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 4 + this.rand() * 14;
        this.lightning = 1;
        const dist = 400 + this.rand() * 4000;
        this.pendingThunder.push({ t: dist / 343, dist });
        this.listeners.forEach((fn) => fn('lightning', dist));
      }
    }
    for (const th of this.pendingThunder) th.t -= dt;
    for (const th of this.pendingThunder.filter((x) => x.t <= 0)) audio?.thunder(th.dist);
    this.pendingThunder = this.pendingThunder.filter((x) => x.t > 0);
    audio?.setWeather({ rain: c.rain, wind: c.wind, snow: c.snow });
  }

  /** Facteur d'adhérence roue/rail (1 = rail sec). */
  get adhesionFactor() {
    const c = this.current;
    let f = 1 - this.wetness * 0.3 - c.snow * 0.25 - this.snowCover * 0.15;
    if (this.season === 'automne') f -= 0.1 * this.wetness; // feuilles mortes sur les rails
    return Math.max(0.45, f);
  }
}
