// Chargement des modèles 3D : GLB / GLTF (avec Draco, KTX2, Meshopt) et
// OBJ (+ MTL optionnel). Les fichiers sont mis en cache ; chaque instance
// est un clone (SkeletonUtils pour les modèles animés/skinnés).
// Les matériaux OBJ (Phong) sont convertis en matériaux PBR standard.

import * as THREE from 'three';
import { ASSET_BASE, LIBS_BASE } from '../core/paths.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export const SUPPORTED_EXTENSIONS = ['glb', 'gltf', 'obj'];

export function extensionOf(path) {
  const clean = path.split(/[?#]/)[0];
  const m = /\.([a-z0-9]+)$/i.exec(clean);
  return m ? m[1].toLowerCase() : '';
}

export class AssetLoader {
  constructor({ renderer = null, basePath = ASSET_BASE, libsPath = LIBS_BASE } = {}) {
    this.basePath = basePath;
    this.manager = new THREE.LoadingManager();
    this.cache = new Map();
    this.gltf = new GLTFLoader(this.manager);
    const draco = new DRACOLoader(this.manager);
    draco.setDecoderPath(libsPath + 'draco/');
    this.gltf.setDRACOLoader(draco);
    this.gltf.setMeshoptDecoder(MeshoptDecoder);
    if (renderer) {
      const ktx2 = new KTX2Loader(this.manager).setTranscoderPath(libsPath + 'basis/');
      try { ktx2.detectSupport(renderer); this.gltf.setKTX2Loader(ktx2); } catch { /* KTX2 indisponible */ }
    }
    this.obj = new OBJLoader(this.manager);
    this.mtl = new MTLLoader(this.manager);
    this.blobUrls = new Map(); // nom de fichier -> URL blob (fichiers glissés-déposés)
    this.manager.setURLModifier((url) => {
      const name = decodeURIComponent(url.split('/').pop());
      return this.blobUrls.get(name) ?? url;
    });
  }

  resolve(path) {
    if (/^(blob:|data:|https?:|\/)/.test(path)) return path;
    return this.basePath + path;
  }

  /** Enregistre des fichiers locaux (glisser-déposer) pour résoudre les dépendances (textures, .bin, .mtl). */
  registerFiles(files) {
    for (const f of files) {
      if (this.blobUrls.has(f.name)) URL.revokeObjectURL(this.blobUrls.get(f.name));
      this.blobUrls.set(f.name, URL.createObjectURL(f));
    }
  }

  /**
   * Charge un modèle et renvoie {scene, animations, source}.
   * @param {string} path chemin relatif à public/assets ou URL
   * @param {{mtl?: string}} [opts]
   */
  load(path, opts = {}) {
    const key = path + '|' + (opts.mtl ?? '') + '|' + (opts.ext ?? '');
    if (this.cache.has(key)) return this.cache.get(key);
    const p = this._load(path, opts);
    this.cache.set(key, p);
    p.catch(() => this.cache.delete(key));
    return p;
  }

  async _load(path, opts) {
    const ext = opts.ext ?? extensionOf(path);
    const url = this.blobUrls.get(path) ?? this.resolve(path);
    if (ext === 'glb' || ext === 'gltf') {
      const g = await this.gltf.loadAsync(url);
      const scene = g.scene || g.scenes[0];
      prepareMeshes(scene);
      return { scene, animations: g.animations ?? [], source: path, format: ext };
    }
    if (ext === 'obj') {
      if (opts.mtl) {
        const mtlUrl = this.blobUrls.get(opts.mtl) ?? this.resolve(opts.mtl);
        const materials = await this.mtl.loadAsync(mtlUrl);
        materials.preload();
        this.obj.setMaterials(materials);
      } else this.obj.setMaterials(null);
      const scene = await this.obj.loadAsync(url);
      convertToStandard(scene);
      prepareMeshes(scene);
      return { scene, animations: [], source: path, format: 'obj' };
    }
    throw new Error(`Format non pris en charge : .${ext} (formats acceptés : ${SUPPORTED_EXTENSIONS.join(', ')})`);
  }

  /** Clone indépendant (hiérarchie, squelettes) partageant géométries et matériaux. */
  static clone(object) { return SkeletonUtils.clone(object); }
}

/** Ombres et espaces colorimétriques cohérents sur tous les maillages. */
export function prepareMeshes(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      if (m.map) m.map.anisotropy = Math.max(m.map.anisotropy, 4);
    }
  });
}

/** Conversion Phong/Lambert -> MeshStandardMaterial (rendu PBR homogène). */
export function convertToStandard(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const conv = (m) => {
      if (!m || m.isMeshStandardMaterial) return m;
      const s = new THREE.MeshStandardMaterial({
        name: m.name, color: m.color?.clone() ?? new THREE.Color(0xcccccc), map: m.map ?? null,
        normalMap: m.normalMap ?? null, transparent: m.transparent, opacity: m.opacity ?? 1,
        roughness: m.shininess !== undefined ? Math.max(0.15, 1 - Math.min(1, m.shininess / 100)) : 0.8,
        metalness: 0, side: m.side,
      });
      if (m.bumpMap && !s.normalMap) { s.bumpMap = m.bumpMap; s.bumpScale = m.bumpScale ?? 1; }
      if (m.emissive) s.emissive = m.emissive.clone();
      return s;
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
}

const AXES = {
  '+x': new THREE.Vector3(1, 0, 0), '-x': new THREE.Vector3(-1, 0, 0),
  '+y': new THREE.Vector3(0, 1, 0), '-y': new THREE.Vector3(0, -1, 0),
  '+z': new THREE.Vector3(0, 0, 1), '-z': new THREE.Vector3(0, 0, -1),
};

/**
 * Normalise un modèle importé dans la convention du jeu :
 *  - avant du modèle vers +X, haut vers +Y ;
 *  - mise à l'échelle (facteur fixe ou ajustement à une dimension cible) ;
 *  - origine au centre de l'emprise au sol (bas du modèle à y = 0).
 * Le modèle est placé dans un groupe parent ; le modèle source n'est pas modifié.
 */
export function normalizeModel(object, opts = {}) {
  const { forward = '+x', up = '+y', scale = 1, fit = null, align = 'bottom-center', offset = [0, 0, 0], rotationY = 0, hide = [] } = opts;
  // nœuds à masquer (ex. morceau de voie inclus dans un modèle de locomotive)
  if (hide.length) {
    const doomed = [];
    object.traverse((o) => { if (hide.includes(o.name)) doomed.push(o); });
    for (const o of doomed) o.removeFromParent();
  }
  const inner = new THREE.Group();
  inner.name = 'normalized';
  inner.add(object);
  // rotation : base (forward, up) -> (+X, +Y)
  const f = AXES[forward]?.clone(); const u = AXES[up]?.clone();
  if (!f || !u || Math.abs(f.dot(u)) > 0.01) throw new Error(`Axes invalides : forward=${forward} up=${up}`);
  const r = new THREE.Vector3().crossVectors(f, u); // droite dans le repère source
  const src = new THREE.Matrix4().makeBasis(f, u, r);           // colonnes = axes source
  const dst = new THREE.Matrix4().makeBasis(AXES['+x'], AXES['+y'], new THREE.Vector3(0, 0, 1));
  const rot = dst.multiply(src.invert());
  object.applyMatrix4(rot);
  if (rotationY) object.rotateOnWorldAxis(AXES['+y'], rotationY * Math.PI / 180);
  object.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  let k = typeof scale === 'number' ? scale : 1;
  if (fit && size.x > 0) {
    if (fit.length) k = fit.length / size.x;
    else if (fit.height) k = fit.height / size.y;
    else if (fit.width) k = fit.width / size.z;
  }
  object.scale.multiplyScalar(k);
  object.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(object);
  const c = box.getCenter(new THREE.Vector3());
  if (align === 'bottom-center') object.position.add(new THREE.Vector3(-c.x, -box.min.y, -c.z));
  else if (align === 'center') object.position.sub(c);
  object.position.add(new THREE.Vector3(...offset));
  object.updateMatrixWorld(true);
  return { group: inner, scaleApplied: k, size: new THREE.Box3().setFromObject(inner).getSize(new THREE.Vector3()) };
}

/** Statistiques et diagnostics d'un modèle. */
export function inspectModel(root) {
  let triangles = 0, meshes = 0; const materials = new Set(); const textures = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    triangles += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      materials.add(m);
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (m[k]) textures.add(m[k]);
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  return { meshes, triangles: Math.round(triangles), materials: materials.size, textures: textures.size, size: box.getSize(new THREE.Vector3()) };
}
