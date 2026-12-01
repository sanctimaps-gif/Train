// Bibliothèque de matériaux PBR partagés (une instance par usage), avec
// textures du TextureLibrary et effets météo/saisons injectés.

import * as THREE from 'three';
import { patchMaterial } from './SurfaceEffects.js';

export class MaterialLibrary {
  constructor(textures) {
    this.textures = textures;
    this.cache = new Map();
  }

  get(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const m = this._make(name);
    m.name = name;
    this.cache.set(name, m);
    return m;
  }

  /** Variante indépendante d'un matériau (ex. double face), effets inclus. */
  variant(name, props = {}) {
    const key = name + JSON.stringify(props);
    if (this.cache.has(key)) return this.cache.get(key);
    const m = this._make(name);
    Object.assign(m, props);
    m.name = name;
    this.cache.set(key, m);
    return m;
  }

  /** Revêtement de tunnel : seuls les éclairages directs (projecteurs, lampes, soleil aux têtes) l'éclairent. */
  tunnelLining() {
    if (this.cache.has('tunnelLining')) return this.cache.get('tunnelLining');
    const m = this._tex('stonewall', { repeat: [0.25, 0.25], color: 0x8a857c, roughness: 0.95, normalScale: 1.2 });
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 0.04; reflectedLight.indirectSpecular *= 0.04;`);
    };
    m.customProgramCacheKey = () => 'tunnel-lining';
    m.name = 'tunnelLining';
    this.cache.set('tunnelLining', m);
    return m;
  }

  _tex(set, opts) { return this.textures.material(set, opts); }

  _make(name) {
    const S = (o) => new THREE.MeshStandardMaterial(o);
    switch (name) {
      case 'ballast': return patchMaterial(this._tex('ballast', { repeat: [1, 6], roughness: 1, normalScale: 1.2 }), { snowBias: 0.1 });
      case 'formation': return patchMaterial(this._tex('dirt', { repeat: [1, 8], color: 0xb8a888 }));
      case 'rail': return patchMaterial(S({ color: 0x6d6258, roughness: 0.55, metalness: 0.85 }), { snow: false });
      case 'railHead': return patchMaterial(S({ color: 0xd8d8d8, roughness: 0.22, metalness: 1.0 }), { snow: false });
      case 'sleeper': return patchMaterial(this._tex('sleeper', { repeat: [2, 1], color: 0xc9c4bb, roughness: 0.9 }));
      case 'fastening': return S({ color: 0x2b2d2f, roughness: 0.6, metalness: 0.6 });
      case 'plaster': return patchMaterial(this._tex('plaster', { repeat: [0.25, 0.25], roughness: 0.95 }));
      case 'stone': return patchMaterial(this._tex('stonewall', { repeat: [0.2, 0.2], roughness: 0.9, normalScale: 1.4 }));
      case 'stoneDark': return patchMaterial(this._tex('stonewall', { repeat: [0.2, 0.2], color: 0x9a948a, roughness: 0.9, normalScale: 1.4 }));
      case 'roofTiles': return patchMaterial(this._tex('rooftiles', { repeat: [0.35, 0.5], roughness: 0.75, normalScale: 1.3 }), { snowBias: 0.2, wetGloss: 0.3 });
      case 'slate': return patchMaterial(this._tex('slate', { repeat: [0.4, 0.5], roughness: 0.55 }), { snowBias: 0.2 });
      case 'concrete': return patchMaterial(this._tex('concrete', { repeat: [0.25, 0.25], roughness: 0.9 }));
      case 'platform': return patchMaterial(this._tex('concrete', { repeat: [0.3, 0.3], color: 0xc9c4ba, roughness: 0.9 }), { wetGloss: 0.25 });
      case 'asphalt': return patchMaterial(this._tex('asphalt', { repeat: [0.15, 0.15], roughness: 0.95 }));
      case 'wood': return patchMaterial(this._tex('wood', { repeat: [0.5, 0.5], roughness: 0.85 }));
      case 'woodDark': return patchMaterial(this._tex('wood', { repeat: [0.5, 0.5], color: 0x6a5240, roughness: 0.85 }));
      case 'shutterGreen': return patchMaterial(this._tex('wood', { repeat: [1, 1], color: 0x5f8a73, roughness: 0.7 }), { snow: false });
      case 'shutterBlue': return patchMaterial(this._tex('wood', { repeat: [1, 1], color: 0x6f8fae, roughness: 0.7 }), { snow: false });
      case 'frame': return S({ color: 0xf1efe8, roughness: 0.6 });
      case 'glass': return S({ color: 0x1a2630, roughness: 0.08, metalness: 0.2, envMapIntensity: 1.4 });
      case 'windowLit': return patchMaterial(S({ color: 0x1a2630, roughness: 0.1, metalness: 0.1, emissive: 0xffc77a, emissiveIntensity: 1.6 }), { snow: false, litWindows: true });
      case 'metalPaint': return patchMaterial(this._tex('metal', { repeat: [1, 1], color: 0x4d5a52, roughness: 0.55, metalness: 0.6 }));
      case 'steelGrey': return patchMaterial(S({ color: 0x7c8287, roughness: 0.5, metalness: 0.8 }));
      case 'steelDark': return S({ color: 0x2c2f33, roughness: 0.55, metalness: 0.7 });
      case 'galvanized': return S({ color: 0xa8adb0, roughness: 0.4, metalness: 0.9 });
      case 'copperWire': return S({ color: 0x8a6a4a, roughness: 0.35, metalness: 1 });
      case 'rust': return patchMaterial(this._tex('metal', { repeat: [1, 1], color: 0x7a4a32, roughness: 0.8, metalness: 0.4 }));
      case 'bark': return patchMaterial(this._tex('bark', { repeat: [1, 2], roughness: 1 }), { wind: 0.25, snowBias: -0.1 });
      case 'leaves': return patchMaterial(S({ color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide }), { wind: 1, leaves: true, snowBias: 0.15 });
      case 'blossomLeaves': return patchMaterial(S({ color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide }), { wind: 1, leaves: true, blossom: true, snowBias: 0.15 });
      case 'needles': return patchMaterial(S({ color: 0x2f4a2c, roughness: 0.9 }), { wind: 0.5, snowBias: 0.3 });
      case 'bushLeaves': return patchMaterial(S({ color: 0xffffff, roughness: 0.85 }), { wind: 0.6, leaves: true, snowBias: 0.2 });
      case 'rock': return patchMaterial(this._tex('rock', { repeat: [0.3, 0.3], roughness: 0.9, normalScale: 1.5 }));
      case 'water': return new THREE.MeshPhysicalMaterial({ color: 0x2c4a52, roughness: 0.05, metalness: 0, transmission: 0, transparent: true, opacity: 0.88 });
      case 'rubber': return S({ color: 0x1b1b1b, roughness: 0.9 });
      case 'chrome': return S({ color: 0xdddddd, roughness: 0.15, metalness: 1 });
      case 'brick': return patchMaterial(this._tex('stonewall', { repeat: [0.4, 0.6], color: 0xb0624a, roughness: 0.9 }));
      case 'corrugated': return patchMaterial(this._tex('corrugated', { repeat: [0.25, 0.25], color: 0x8f969a, roughness: 0.5, metalness: 0.7 }), { snowBias: 0.2 });
      case 'lampOff': return S({ color: 0xf8f4e0, roughness: 0.3, emissive: 0xffe2a8, emissiveIntensity: 0 });
      case 'signalRed': return S({ color: 0x401010, emissive: 0xff2010, emissiveIntensity: 0 });
      case 'signalGreen': return S({ color: 0x103a18, emissive: 0x20ff60, emissiveIntensity: 0 });
      case 'signalYellow': return S({ color: 0x3a3010, emissive: 0xffc020, emissiveIntensity: 0 });
      case 'white': return S({ color: 0xf2f2f2, roughness: 0.7 });
      case 'yellowLine': return S({ color: 0xe8c21e, roughness: 0.7 });
      case 'black': return S({ color: 0x151515, roughness: 0.8 });
      case 'redWhite': return S({ color: 0xc8202a, roughness: 0.6 });
      default: throw new Error(`Matériau inconnu : ${name}`);
    }
  }
}
