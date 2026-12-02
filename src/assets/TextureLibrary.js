// Bibliothèque de textures PBR. Pour chaque nom de texture :
//  1. si le manifeste (public/assets/manifest.json) déclare des fichiers,
//     ils sont chargés (albedo, normal, roughness, metalness, ao, displacement) ;
//  2. sinon une texture procédurale tileable est générée (provisoire).
// Les textures sont mises en cache et partagées entre les matériaux.

import * as THREE from 'three';
import { ASSET_BASE } from '../core/paths.js';
import { GENERATORS, heightToNormal } from './ProceduralTextures.js';

const MAP_KEYS = {
  map: { colorSpace: THREE.SRGBColorSpace },
  normalMap: {}, roughnessMap: {}, metalnessMap: {}, aoMap: {}, displacementMap: {}, emissiveMap: { colorSpace: THREE.SRGBColorSpace },
};

export class TextureLibrary {
  constructor({ basePath = ASSET_BASE, quality = 'medium', anisotropy = 4 } = {}) {
    this.basePath = basePath;
    this.loader = new THREE.TextureLoader();
    this.cache = new Map();
    this.declared = {};          // depuis le manifeste
    this.quality = quality;
    this.anisotropy = anisotropy;
    this.report = new Map();     // nom -> {source:'fichier'|'procédural', files, errors}
    this.clones = new Map();     // nom:clé -> textures clonées (mises à jour au chargement réel)
    this.listeners = new Set();
  }

  get size() { return { low: 256, medium: 512, high: 1024 }[this.quality] ?? 512; }

  setManifest(textures = {}) { this.declared = textures; }

  /**
   * Charge (ou génère) un jeu de textures PBR.
   * @returns {Promise<{map, normalMap, roughnessMap, ...}>}
   */
  async load(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const p = this._load(name);
    this.cache.set(name, p);
    return p;
  }

  /** Version synchrone : procédural immédiat, remplacé ensuite par les fichiers s'ils existent. */
  get(name) {
    const key = name + ':sync';
    if (this.cache.has(key)) return this.cache.get(key);
    const set = this._procedural(name);
    this.cache.set(key, set);
    if (this.declared[name]) {
      this.load(name).then((real) => {
        for (const k of Object.keys(MAP_KEYS)) {
          if (!real[k]) continue;
          const targets = [set[k], ...(this.clones.get(name + ':' + k) ?? [])].filter(Boolean);
          for (const t of targets) { t.image = real[k].image; t.colorSpace = real[k].colorSpace; t.needsUpdate = true; }
          if (!set[k]) set[k] = real[k];
        }
        set.source = real.source;
        this.listeners.forEach((fn) => fn(name));
      }).catch(() => {});
    }
    return set;
  }

  async _load(name) {
    const decl = this.declared[name];
    if (decl) {
      const set = { source: 'fichier' };
      const errors = [];
      await Promise.all(Object.keys(MAP_KEYS).filter((k) => decl[k]).map(async (k) => {
        try {
          const tex = await this.loader.loadAsync(this.basePath + decl[k]);
          this._configure(tex, MAP_KEYS[k].colorSpace);
          set[k] = tex;
        } catch (e) { errors.push(`${k}: ${decl[k]} introuvable`); }
      }));
      this.report.set(name, { source: set.map ? 'fichier' : 'procédural (fichier manquant)', files: decl, errors });
      if (set.map || set.normalMap) return set;
    }
    return this._procedural(name);
  }

  _procedural(name) {
    const gen = GENERATORS[name];
    if (!gen) throw new Error(`Texture inconnue : ${name}`);
    const size = this.size;
    const r = gen(size);
    const set = { source: 'procédural' };
    set.map = this._configure(new THREE.CanvasTexture(r.albedo), THREE.SRGBColorSpace);
    set.normalMap = this._configure(new THREE.CanvasTexture(heightToNormal(r.height, size, r.normalStrength)));
    set.roughnessMap = this._configure(new THREE.CanvasTexture(r.roughness));
    if (!this.report.has(name)) this.report.set(name, { source: 'procédural', files: null, errors: [] });
    return set;
  }

  _configure(tex, colorSpace) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.anisotropy;
    if (colorSpace) tex.colorSpace = colorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Crée un MeshStandardMaterial PBR utilisant le jeu de textures.
   * Les textures sont clonées pour pouvoir régler la répétition par matériau.
   */
  material(name, { repeat = [1, 1], color = 0xffffff, roughness = 1, metalness = 0, normalScale = 1, ...rest } = {}) {
    const set = this.get(name);
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...rest });
    for (const k of Object.keys(MAP_KEYS)) {
      if (!set[k]) continue;
      const t = set[k].clone();
      t.repeat.set(repeat[0], repeat[1]);
      t.needsUpdate = true;
      m[k] = t;
      const ck = name + ':' + k;
      if (!this.clones.has(ck)) this.clones.set(ck, []);
      this.clones.get(ck).push(t);
    }
    if (m.normalMap) m.normalScale = new THREE.Vector2(normalScale, normalScale);
    m.userData.textureSet = name;
    return m;
  }
}
