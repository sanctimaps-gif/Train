import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { normalizeModel, inspectModel, extensionOf } from '../src/assets/AssetLoader.js';
import { AnimationRig } from '../src/assets/AnimationRig.js';
import { AssetRegistry, registerPlaceholder } from '../src/assets/AssetRegistry.js';
import { ASSET_SLOTS } from '../src/assets/AssetSlots.js';

const memStore = () => { const m = new Map(); return { all: async () => Object.fromEntries(m), put: async (k, v) => m.set(k, v), remove: async (k) => m.delete(k) }; };

function fakeLoco() {
  // modèle « importé » : avant vers +Z, 30 unités de long (échelle fausse)
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 30), new THREE.MeshStandardMaterial());
  body.position.y = 3; body.name = 'caisse';
  root.add(body);
  for (const [name, z] of [['bogie_front', 10], ['bogie_rear', -10]]) {
    const b = new THREE.Group(); b.name = name; b.position.set(0, 0.5, z);
    for (const dz of [-1.2, 1.2]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.2), new THREE.MeshStandardMaterial()); w.name = `wheel_${name}_${dz}`; w.position.z = dz; b.add(w); }
    root.add(b);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2, 1.3), new THREE.MeshStandardMaterial()); door.name = 'door_L_0'; door.position.set(-1.5, 2.5, 4);
  root.add(door);
  return root;
}

describe('Import de modèles', () => {
  it('extension détectée, y compris avec paramètres d\'URL', () => {
    expect(extensionOf('models/a/b.GLB')).toBe('glb');
    expect(extensionOf('x.obj?v=2')).toBe('obj');
  });
  it('normalisation : axe avant vers +X, échelle ajustée, posé à y = 0', () => {
    const { group, size } = normalizeModel(fakeLoco(), { forward: '+z', up: '+y', fit: { length: 20 } });
    expect(size.x).toBeCloseTo(20, 3);
    const box = new THREE.Box3().setFromObject(group);
    expect(box.min.y).toBeCloseTo(0, 4);
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(0, 4);
    const bf = group.getObjectByName('bogie_front');
    expect(new THREE.Vector3().setFromMatrixPosition(bf.matrixWorld).x).toBeGreaterThan(5); // l'avant est bien du côté +X
  });
  it('axes incohérents refusés', () => {
    expect(() => normalizeModel(new THREE.Group(), { forward: '+y', up: '+y' })).toThrow();
  });
  it('liaison des pièces animées par nom (bogies, roues, portes)', () => {
    const { group } = normalizeModel(fakeLoco(), { forward: '+z', up: '+y' });
    const rig = new AnimationRig(group);
    const s = rig.summary();
    expect(s.bogies).toBe(2); expect(s.wheels).toBe(4); expect(s.doors).toBe(1);
    const w = rig.wheels[0].node; const q0 = w.quaternion.clone();
    rig.setWheelAngle(1.0, rig.wheels[0].radius);
    expect(w.quaternion.angleTo(q0)).toBeCloseTo(1.0, 4);
    // l'axe de rotation est l'axe transversal du véhicule (Z), même si le modèle était orienté +Z
    const ax = rig.wheels[0].axis.clone().applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(rig._inRoot(w)));
    expect(Math.abs(ax.z)).toBeGreaterThan(0.99);
    // déplacement mesuré dans le repère véhicule (X = avant), quel que soit le repère interne du modèle
    const d = rig.doors[0];
    const wp = () => { group.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(d.node.matrixWorld); };
    const p0 = wp();
    rig.setDoors(1);
    const p1 = wp();
    expect(Math.abs(p1.x - p0.x)).toBeGreaterThan(1.2); // coulisse le long de la caisse, de la largeur de la porte
    expect(Math.abs(p1.y - p0.y)).toBeLessThan(1e-6);
    rig.setDoors(0);
    expect(wp().distanceTo(p0)).toBeLessThan(1e-6);
  });
  it('statistiques de modèle', () => {
    const info = inspectModel(fakeLoco());
    expect(info.meshes).toBe(6);
    expect(info.triangles).toBeGreaterThan(12);
  });
});

describe('Registre d\'assets', () => {
  it('modèle provisoire par défaut, remplacement à chaud puis retour au provisoire', async () => {
    registerPlaceholder('test-ph', () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))); g.children[0].name = 'provisoire'; return g; });
    const slotId = 'rails/buffer-stop';
    const reg = new AssetRegistry({ loader: { load: async () => ({ scene: fakeLoco(), animations: [] }), registerFiles() {}, cache: new Map() }, store: memStore() });
    // remplace temporairement le générateur de l'emplacement par le générateur de test
    const slot = ASSET_SLOTS[slotId];
    registerPlaceholder(slot.placeholder, () => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3)); m.name = 'provisoire'; g.add(m); return g; });
    const inst = reg.place(slotId);
    expect(inst.source).toBe('placeholder');
    expect(inst.object.getObjectByName('provisoire')).toBeTruthy();
    let rebuilt = 0; inst.onRebuild = () => rebuilt++;
    const st = await reg.assignFiles(slotId, [{ name: 'heurtoir.glb' }], { forward: '+z' });
    expect(st.state).toBe('model');
    expect(rebuilt).toBe(1);
    expect(inst.source).toBe('model');
    expect(inst.object.getObjectByName('caisse')).toBeTruthy();
    // ajusté à la longueur de référence de l'emplacement
    const size = new THREE.Box3().setFromObject(inst.object).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(slot.expected.length, 2);
    expect(JSON.parse(reg.exportManifest()).models[slotId].file).toBe('models/rails/heurtoir.glb');
    await reg.reset(slotId);
    expect(inst.source).toBe('placeholder');
  });
  it('un fichier introuvable laisse le modèle provisoire et signale l\'erreur', async () => {
    const reg = new AssetRegistry({ loader: { load: async () => { throw new Error('404'); }, registerFiles() {}, cache: new Map() }, store: memStore() });
    const st = await reg.assignFiles('rails/buffer-stop', [{ name: 'absent.glb' }]);
    expect(st.state).toBe('error');
    expect(reg.create('rails/buffer-stop').source).toBe('placeholder');
  });
  it('refuse un dépôt sans fichier 3D', async () => {
    const reg = new AssetRegistry({ loader: { registerFiles() {}, cache: new Map() }, store: memStore() });
    await expect(reg.assignFiles('rails/buffer-stop', [{ name: 'texture.png' }])).rejects.toThrow();
  });
});
