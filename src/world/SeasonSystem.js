// Saisons : modification réelle des matériaux (couleur et densité du
// feuillage, floraison, couleur de l'herbe, état des cultures, fleurs des
// prés, enneigement de base), de la date (hauteur du soleil, durée du jour)
// et des tables météorologiques.

import * as THREE from 'three';
import { SFX } from './SurfaceEffects.js';
import { SEASON_DAY } from './TimeOfDay.js';

const C = (h) => new THREE.Color(h);

// couleurs des cultures par saison : prairie, blé, colza, labour, tournesol, maïs, vigne
const CROPS = {
  printemps: [0x7fae4a, 0x8fbf52, 0xe9d42a, 0x6e5a42, 0x7a6248, 0x6d5a40, 0x8a7a52],
  'été': [0x8aa748, 0xd6b75a, 0x9a9a50, 0xa08a62, 0xe8c22a, 0x6f9a3a, 0x5e8a34],
  automne: [0x8e9a4c, 0x9a8156, 0x6a5a42, 0x5e4a36, 0x5a4a30, 0xb59a58, 0xa8462a],
  hiver: [0x7d8a5a, 0x8a9a5c, 0x6d7a4a, 0x5e4a38, 0x5e4c38, 0x6e5a42, 0x6a5a48],
};

export const SEASONS = {
  printemps: { leafA: 0x6f9e3a, leafB: 0x86b04a, leafC: 0x5d8f34, density: 0.92, blossom: 1, grass: 0x8fbf55, dry: 0.0, flowers: 1, snow: 0 },
  'été': { leafA: 0x4c7a2a, leafB: 0x3f6b25, leafC: 0x5d8a32, density: 1.0, blossom: 0, grass: 0x8eac52, dry: 0.35, flowers: 0.25, snow: 0 },
  automne: { leafA: 0xc8742a, leafB: 0xd9a531, leafC: 0xa8402a, density: 0.62, blossom: 0, grass: 0x8f9a55, dry: 0.45, flowers: 0, snow: 0 },
  hiver: { leafA: 0x6b5a40, leafB: 0x7a6040, leafC: 0x5a4a35, density: 0.0, blossom: 0, grass: 0x7d8a60, dry: 0.55, flowers: 0, snow: 0.0 },
};

export class SeasonSystem {
  constructor({ terrainMaterial, time, weather }) {
    this.terrainMaterial = terrainMaterial;
    this.time = time;
    this.weather = weather;
    this.season = 'printemps';
    this.leafMeshes = new Set();
  }

  /** Les maillages de feuillage caduc sont masqués quand les arbres sont nus (ombres incluses). */
  registerLeafMesh(mesh) { this.leafMeshes.add(mesh); }

  apply(season, { climate = 'temperate', setDate = true } = {}) {
    const s = SEASONS[season];
    if (!s) return;
    this.season = season;
    SFX.uLeafA.value.copy(C(s.leafA)); SFX.uLeafB.value.copy(C(s.leafB)); SFX.uLeafC.value.copy(C(s.leafC));
    SFX.uLeafDensity.value = s.density;
    SFX.uBlossom.value = s.blossom;
    const tu = this.terrainMaterial?.userData.terrainUniforms;
    if (tu) {
      tu.uGrassTint.value.copy(C(s.grass));
      tu.uDryness.value = s.dry;
      tu.uFlowers.value = s.flowers;
      CROPS[season].forEach((h, i) => tu.uCrop.value[i].copy(C(h)));
    }
    for (const m of this.leafMeshes) m.visible = s.density > 0.02;
    // neige de saison selon le climat
    const snowy = { alpine: 0.85, arctic: 1, temperate: 0.35, arid: 0, tropical: 0 }[climate] ?? 0.3;
    if (this.weather) {
      this.weather.seasonSnow = season === 'hiver' ? snowy : (season === 'printemps' && climate === 'arctic' ? 0.5 : 0);
      this.weather.setClimate(climate, season);
    }
    if (setDate && this.time) this.time.dayOfYear = SEASON_DAY[season];
  }
}
