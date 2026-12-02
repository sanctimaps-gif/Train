// Registre central des assets : résout chaque emplacement vers un modèle
// réel (manifeste ou import local) ou vers son modèle provisoire procédural.
// Les objets placés via `place()` / `InstancedSlotLayer` sont reconstruits
// automatiquement quand un emplacement change de modèle.

import * as THREE from 'three';
import { ASSET_BASE } from '../core/paths.js';
import { ASSET_SLOTS } from './AssetSlots.js';
import { AssetLoader, normalizeModel, inspectModel, extensionOf, SUPPORTED_EXTENSIONS } from './AssetLoader.js';
import { AssetStore } from './AssetStore.js';
import { withTimeout, bootStage } from '../core/timeout.js';

const placeholderBuilders = new Map();

/** Enregistre un générateur de modèle provisoire (appelé par les modules de contenu). */
export function registerPlaceholder(key, fn) { placeholderBuilders.set(key, fn); }

export class AssetRegistry {
  constructor({ loader = null, textures = null, renderer = null, basePath = ASSET_BASE, store = AssetStore } = {}) {
    this.loader = loader ?? new AssetLoader({ renderer, basePath });
    this.textures = textures;
    this.basePath = basePath;
    this.store = store;
    this.manifest = { version: 1, models: {}, textures: {} };
    this.entries = new Map();      // slotId -> {file, mtl, forward, up, scale, fit, ...}
    this.loaded = new Map();       // slotId -> {scene, animations, info}
    this.status = new Map();       // slotId -> {state:'placeholder'|'loading'|'model'|'error', message}
    this.instances = new Map();    // slotId -> Set<SlotInstance|Layer>
    this.listeners = new Set();
    this.placeholderCache = new Map();
    this.context = {};             // contexte partagé (textures, matériaux, qualité)
  }

  /** Charge le manifeste puis les imports locaux persistés. */
  async init(manifestUrl = this.basePath + 'manifest.json') {
    bootStage('Lecture du manifeste des modèles…');
    try {
      const res = await withTimeout(fetch(manifestUrl, { cache: 'no-cache' }), 10000, null);
      if (res?.ok) this.manifest = await withTimeout(res.json(), 10000, this.manifest);
    } catch { /* pas de manifeste : tout reste provisoire */ }
    for (const [slotId, entry] of Object.entries(this.manifest.models ?? {})) {
      if (!ASSET_SLOTS[slotId]) { console.warn(`[assets] emplacement inconnu dans le manifeste : ${slotId}`); continue; }
      if (entry && entry.file) this.entries.set(slotId, { ...entry, origin: 'manifeste' });
    }
    this.textures?.setManifest(this.manifest.textures ?? {});
    bootStage('Lecture des modèles importés localement…');
    const local = (await withTimeout(this.store.all(), 3000, {})) ?? {};
    for (const [slotId, rec] of Object.entries(local)) {
      if (!ASSET_SLOTS[slotId] || !rec?.files?.length) continue;
      this.loader.registerFiles(rec.files.map((f) => new File([f.blob], f.name)));
      this.entries.set(slotId, { ...rec.settings, origin: 'import local' });
    }
    for (const id of Object.keys(ASSET_SLOTS)) if (!this.status.has(id)) this.status.set(id, { state: this.entries.has(id) ? 'pending' : 'placeholder' });
  }

  slot(id) {
    const s = ASSET_SLOTS[id];
    if (!s) throw new Error(`Emplacement d'asset inconnu : ${id}`);
    return s;
  }

  /** Précharge les modèles réels déclarés (les erreurs laissent le modèle provisoire). */
  async preload(slotIds = [...this.entries.keys()]) {
    await Promise.all(slotIds.filter((id) => this.entries.has(id)).map((id) => this._loadSlot(id)));
  }

  async _loadSlot(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.status.set(id, { state: 'loading' });
    try {
      const res = await this.loader.load(entry.file, { mtl: entry.mtl, ext: entry.format });
      const slot = this.slot(id);
      // normalisation d'un clone de référence pour mesurer et diagnostiquer
      const probe = AssetLoader.clone(res.scene);
      const fit = this._fitFor(slot, entry);
      const norm = normalizeModel(probe, { forward: entry.forward ?? '+x', up: entry.up ?? '+y', scale: entry.scale ?? 1, fit, offset: entry.offset, rotationY: entry.rotationY ?? 0, hide: entry.hide ?? [] });
      const info = inspectModel(norm.group);
      const warnings = [];
      if (slot.expected) {
        const ratio = norm.size.x / slot.expected.length;
        if (!fit && (ratio < 0.7 || ratio > 1.4)) warnings.push(`Longueur ${norm.size.x.toFixed(2)} m pour ${slot.expected.length} m attendus : vérifier l'échelle.`);
        if (slot.expected.height && Math.abs(norm.size.y / slot.expected.height - 1) > 0.35) warnings.push(`Hauteur ${norm.size.y.toFixed(2)} m pour ${slot.expected.height} m attendus.`);
      }
      this.loaded.set(id, { ...res, entry, info, warnings });
      this.status.set(id, { state: 'model', message: `${entry.file} (${info.triangles.toLocaleString('fr-FR')} triangles)`, warnings, origin: entry.origin });
    } catch (e) {
      this.loaded.delete(id);
      this.status.set(id, { state: 'error', message: `Échec du chargement de ${entry.file} : ${e.message ?? e}. Modèle provisoire utilisé.` });
      console.warn('[assets]', id, e);
    }
    this._notify(id);
  }

  _fitFor(slot, entry) {
    const mode = entry.fit ?? slot.fit;
    if (!mode || mode === 'none' || !slot.expected) return null;
    return { [mode]: slot.expected[mode] };
  }

  hasModel(id) { return this.loaded.has(id); }

  /**
   * Crée une instance de l'emplacement : modèle réel normalisé ou provisoire.
   * @returns {{object: THREE.Object3D, source:'model'|'placeholder', animations: THREE.AnimationClip[]}}
   */
  create(id, params = {}) {
    const slot = this.slot(id);
    const real = this.loaded.get(id);
    if (real) {
      const clone = AssetLoader.clone(real.scene);
      const e = real.entry;
      const { group } = normalizeModel(clone, { forward: e.forward ?? '+x', up: e.up ?? '+y', scale: e.scale ?? 1, fit: this._fitFor(slot, e), offset: e.offset, rotationY: e.rotationY ?? 0, hide: e.hide ?? [] });
      group.userData.slot = id; group.userData.source = 'model';
      group.userData.rigMap = e.rig ?? {};
      group.userData.credit = e.credit ?? null;
      return { object: group, source: 'model', animations: real.animations };
    }
    const builder = placeholderBuilders.get(slot.placeholder);
    if (!builder) throw new Error(`Aucun modèle provisoire pour ${id} (${slot.placeholder})`);
    const object = builder({ ...slot.params, ...params }, this.context, slot);
    object.userData.slot = id; object.userData.source = 'placeholder';
    object.traverse((o) => { if (o.isMesh) { o.castShadow = o.castShadow !== false; o.receiveShadow = true; } });
    return { object, source: 'placeholder', animations: [] };
  }

  /**
   * Modèle de référence partagé (pour l'instanciation) : un seul exemplaire
   * par emplacement et jeu de paramètres.
   */
  template(id, params = {}) {
    const key = id + JSON.stringify(params) + (this.loaded.has(id) ? ':model' : ':ph');
    if (!this.placeholderCache.has(key)) {
      const { object } = this.create(id, params);
      object.updateMatrixWorld(true);
      this.placeholderCache.set(key, object);
    }
    return this.placeholderCache.get(key);
  }

  /** Place un objet remplaçable dans la scène. */
  place(id, params = {}) {
    const inst = new SlotInstance(this, id, params);
    this.track(id, inst);
    return inst;
  }

  track(id, consumer) {
    if (!this.instances.has(id)) this.instances.set(id, new Set());
    this.instances.get(id).add(consumer);
  }
  untrack(id, consumer) { this.instances.get(id)?.delete(consumer); }

  _notify(id) {
    for (const k of [...this.placeholderCache.keys()]) if (k.startsWith(id + '{')) this.placeholderCache.delete(k);
    for (const c of this.instances.get(id) ?? []) c.rebuild();
    this.listeners.forEach((fn) => fn(id, this.status.get(id)));
  }

  /**
   * Associe des fichiers locaux à un emplacement (glisser-déposer).
   * Le premier fichier .glb/.gltf/.obj est le modèle ; les autres sont ses
   * dépendances (.bin, .mtl, textures). Les fichiers sont persistés.
   */
  async assignFiles(id, files, settings = {}) {
    this.slot(id);
    const list = [...files];
    const main = list.find((f) => SUPPORTED_EXTENSIONS.includes(extensionOf(f.name)));
    if (!main) throw new Error(`Aucun fichier ${SUPPORTED_EXTENSIONS.join('/')} parmi les fichiers déposés.`);
    const mtl = list.find((f) => extensionOf(f.name) === 'mtl');
    this.loader.registerFiles(list);
    const entry = { file: main.name, mtl: mtl?.name, forward: '+x', up: '+y', ...settings, origin: 'import local' };
    this.entries.set(id, entry);
    await this.store.put(id, { files: list.map((f) => ({ name: f.name, blob: f })), settings: { ...entry, origin: undefined } });
    this.loader.cache.clear();
    await this._loadSlot(id);
    return this.status.get(id);
  }

  /** Met à jour les réglages (axes, échelle) d'un modèle importé. */
  async updateSettings(id, settings) {
    const e = this.entries.get(id);
    if (!e) return;
    Object.assign(e, settings);
    const rec = (await this.store.all())[id];
    if (rec) await this.store.put(id, { ...rec, settings: { ...rec.settings, ...settings } });
    await this._loadSlot(id);
  }

  /** Revient au modèle provisoire. */
  async reset(id) {
    const wasLocal = this.entries.get(id)?.origin === 'import local';
    this.entries.delete(id);
    this.loaded.delete(id);
    if (wasLocal) await this.store.remove(id);
    const m = this.manifest.models?.[id];
    if (m?.file) { this.entries.set(id, { ...m, origin: 'manifeste' }); await this._loadSlot(id); return; }
    this.status.set(id, { state: 'placeholder' });
    this._notify(id);
  }

  /** Manifeste JSON correspondant à la configuration actuelle (à copier dans public/assets). */
  exportManifest() {
    const models = {};
    for (const [id, e] of this.entries) {
      const { origin, ...rest } = e;
      models[id] = { ...rest, file: origin === 'import local' ? `models/${id.split('/')[0]}/${e.file}` : e.file };
    }
    return JSON.stringify({ version: 1, models, textures: this.manifest.textures ?? {} }, null, 2);
  }
}

/** Objet placé dans la scène, reconstruit si son emplacement change de modèle. */
export class SlotInstance {
  constructor(registry, id, params) {
    this.registry = registry; this.id = id; this.params = params;
    this.container = new THREE.Group();
    this.container.name = `slot:${id}`;
    this.onRebuild = null;
    this.rebuild();
  }
  rebuild() {
    for (const c of [...this.container.children]) this.container.remove(c);
    const { object, source, animations } = this.registry.create(this.id, this.params);
    this.object = object; this.source = source; this.animations = animations;
    this.container.add(object);
    this.onRebuild?.(this);
  }
  dispose() { this.registry.untrack(this.id, this); this.container.removeFromParent(); }
}
