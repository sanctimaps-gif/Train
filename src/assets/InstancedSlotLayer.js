// Couche d'objets répétitifs (maisons, arbres, poteaux, traverses…) rendue
// par instanciation GPU. Le modèle de l'emplacement (provisoire ou réel)
// est "aplati" : chaque maillage devient un InstancedMesh. Les instances
// sont regroupées par cellules spatiales (culling par cellule) et peuvent
// basculer vers un modèle simplifié à distance (LOD).

import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _local = new THREE.Matrix4();

export class InstancedSlotLayer {
  /**
   * @param {import('./AssetRegistry.js').AssetRegistry} registry
   * @param {string} slotId
   * @param {{matrix: THREE.Matrix4, color?: THREE.Color}[]} placements
   * @param {{cellSize?:number, lodSlot?:string, lodParams?:object, lodDistance?:number, params?:object, castShadow?:boolean, maxDistance?:number}} opts
   */
  constructor(registry, slotId, placements, opts = {}) {
    this.registry = registry; this.slotId = slotId; this.placements = placements;
    this.opts = { cellSize: 250, lodDistance: Infinity, castShadow: true, maxDistance: Infinity, ...opts };
    this.group = new THREE.Group();
    this.group.name = `layer:${slotId}`;
    this.cells = [];
    this.materialHook = null; // (material) => void : patch saisons/météo
    this.rebuild();
    registry.track(slotId, this);
    if (opts.lodSlot) registry.track(opts.lodSlot, this);
  }

  _flatten(template) {
    const parts = [];
    template.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(template.matrixWorld).invert();
    template.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const local = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      parts.push({ geometry: o.geometry, material: o.material, local, name: o.name, castShadow: o.castShadow !== false, tint: !!o.userData.tint });
    });
    return parts;
  }

  rebuild() {
    for (const c of this.cells) c.group.removeFromParent();
    this.cells = [];
    const tpl = this.registry.template(this.slotId, this.opts.params ?? {});
    const parts = this._flatten(tpl);
    const lowParts = this.opts.lodSlot ? this._flatten(this.registry.template(this.opts.lodSlot, this.opts.lodParams ?? {})) : null;
    const tintTarget = this.registry.slot(this.slotId).tint;
    // regroupement par cellules
    const byCell = new Map();
    const cs = this.opts.cellSize;
    const pos = new THREE.Vector3();
    for (const p of this.placements) {
      pos.setFromMatrixPosition(p.matrix);
      const key = `${Math.floor(pos.x / cs)},${Math.floor(pos.z / cs)}`;
      if (!byCell.has(key)) byCell.set(key, { list: [], center: new THREE.Vector3() });
      const c = byCell.get(key); c.list.push(p); c.center.add(pos);
    }
    for (const c of byCell.values()) {
      c.center.multiplyScalar(1 / c.list.length);
      const cell = { center: c.center, group: new THREE.Group(), high: null, low: null };
      cell.high = this._buildMeshes(parts, c.list, tintTarget);
      cell.group.add(cell.high);
      if (lowParts) { cell.low = this._buildMeshes(lowParts, c.list, tintTarget); cell.low.visible = false; cell.group.add(cell.low); }
      this.group.add(cell.group);
      this.cells.push(cell);
    }
  }

  _buildMeshes(parts, list, tintTarget) {
    const g = new THREE.Group();
    for (const part of parts) {
      const mats = Array.isArray(part.material) ? part.material : [part.material];
      const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      im.name = part.name;
      im.castShadow = this.opts.castShadow && part.castShadow;
      im.receiveShadow = true;
      const tinted = tintTarget && (part.tint || mats.some((m) => (m?.name ?? '').toLowerCase().includes(tintTarget)));
      list.forEach((p, i) => {
        _m.multiplyMatrices(p.matrix, part.local);
        im.setMatrixAt(i, _m);
        if (tinted) im.setColorAt(i, p.color ?? new THREE.Color(1, 1, 1));
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      if (this.materialHook) mats.forEach((m) => this.materialHook(m));
      g.add(im);
    }
    return g;
  }

  /** LOD et distance d'affichage par cellule. */
  update(camera) {
    const cp = camera.position;
    for (const c of this.cells) {
      const d = c.center.distanceTo(cp);
      c.group.visible = d < this.opts.maxDistance;
      if (c.low) { const far = d > this.opts.lodDistance; c.high.visible = !far; c.low.visible = far; }
    }
  }

  dispose() {
    this.registry.untrack(this.slotId, this);
    if (this.opts.lodSlot) this.registry.untrack(this.opts.lodSlot, this);
    this.group.removeFromParent();
  }
}
