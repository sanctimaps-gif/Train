// Caméras : libre (orbite + déplacement), aérienne, cabine, latérale,
// face, arrière, rapprochée (bogies) et suivi. Transitions amorties ; la
// caméra ne traverse ni le terrain ni les bâtiments ; dans un tunnel, les
// vues de suivi restent dans le tube.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const CAMERA_MODES = {
  free: 'Libre', aerial: 'Aérienne', cab: 'Cabine', side: 'Latérale', front: 'Face', rear: 'Arrière', closeup: 'Rapprochée', follow: 'Suivi',
};

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

export class CameraSystem {
  constructor(camera, dom, { heightAt, colliders = [] }) {
    this.camera = camera;
    this.dom = dom;
    this.heightAt = heightAt;
    this.colliders = colliders; // {box: THREE.Box3} en monde
    this.mode = 'free';
    this.controls = new OrbitControls(camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 3500;
    this.controls.screenSpacePanning = false;
    this.keys = new Set();
    this.lookYaw = 0; this.lookPitch = 0;
    this.blend = 1;
    this.fromPos = new THREE.Vector3(); this.fromQuat = new THREE.Quaternion();
    this.target = null; // TrainVisual suivi
    this._onKey = (e) => { if (e.target?.tagName === 'INPUT') return; if (e.type === 'keydown') this.keys.add(e.code); else this.keys.delete(e.code); };
    window.addEventListener('keydown', this._onKey);
    window.addEventListener('keyup', this._onKey);
    this._drag = null;
    dom.addEventListener('pointerdown', (e) => { if (this.mode !== 'free' && this.mode !== 'aerial') this._drag = { x: e.clientX, y: e.clientY, yaw: this.lookYaw, pitch: this.lookPitch }; });
    window.addEventListener('pointerup', () => { this._drag = null; });
    window.addEventListener('pointermove', (e) => {
      if (!this._drag) return;
      this.lookYaw = this._drag.yaw - (e.clientX - this._drag.x) * 0.005;
      this.lookPitch = THREE.MathUtils.clamp(this._drag.pitch - (e.clientY - this._drag.y) * 0.004, -0.9, 0.9);
    });
  }

  setMode(mode, target = this.target) {
    if (!CAMERA_MODES[mode]) return;
    this.fromPos.copy(this.camera.position); this.fromQuat.copy(this.camera.quaternion);
    this.blend = 0;
    this.blendStart = performance.now();
    this.mode = mode;
    this.target = target;
    this.lookYaw = 0; this.lookPitch = 0;
    this._sideSign = undefined;
    const orbit = mode === 'free' || mode === 'aerial';
    this.controls.enabled = orbit;
    if (orbit && target) {
      const p = this._trainCenter();
      this.controls.target.copy(p);
      if (mode === 'aerial') this.camera.position.copy(p).add(new THREE.Vector3(-260, 420, 260));
      this.fromPos.copy(this.camera.position);
    }
  }

  _trainCenter() {
    const vv = this.target?.vehicles[Math.floor(this.target.vehicles.length / 2)];
    return vv ? _v.setFromMatrixPosition(vv.bodyHolder.matrixWorld).clone() : this.controls.target.clone();
  }

  /** Calcule la pose souhaitée pour les modes liés au train. */
  _trainPose(outPos, outQuat, inTunnel) {
    const lead = this.target.leadVisual();
    const tail = this.target.tailVisual();
    const t = this.target.train;
    const leadM = lead.bodyHolder.matrixWorld;
    const L = lead.vehicle.stock.length;
    const dirSign = lead.vehicle.flipped ? -1 : 1;
    const local = (m, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m);
    const fwd = new THREE.Vector3().setFromMatrixColumn(leadM, 0).multiplyScalar(dirSign).normalize();
    const center = this._trainCenter();
    let pos, look;
    switch (this.mode) {
      case 'cab': {
        pos = local(leadM, dirSign * (L / 2 - (lead.vehicle.stock.style === 'locomotive' ? 1.5 : 2.3)), lead.vehicle.stock.floorHeight + 1.7, dirSign * 0.45);
        look = pos.clone().add(fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.lookYaw)).add(new THREE.Vector3(0, Math.tan(this.lookPitch) - 0.04, 0));
        break;
      }
      case 'side': {
        const right = new THREE.Vector3().setFromMatrixColumn(leadM, 2).multiplyScalar(dirSign);
        const off = 13 + t.length * 0.12;
        // côté dégagé : on évite les bâtiments (gare, maisons)
        const blocked = (p) => this.colliders.some((c) => c.box.clone().expandByScalar(2).containsPoint(p));
        const cand = (s) => center.clone().addScaledVector(right, s * off).add(new THREE.Vector3(0, 3.2, 0)).addScaledVector(fwd, -4);
        if (this._sideSign === undefined || blocked(cand(this._sideSign))) this._sideSign = blocked(cand(1)) ? -1 : 1;
        pos = cand(this._sideSign);
        look = center.clone().add(new THREE.Vector3(0, 2, 0));
        break;
      }
      case 'front': {
        const head = local(leadM, dirSign * L / 2, 0, 0);
        pos = head.clone().addScaledVector(fwd, 28).add(new THREE.Vector3(0, 3.5, 0));
        if (inTunnel) pos = this._tunnelPoint(t.s + 25, 3.6);
        look = head.clone().add(new THREE.Vector3(0, 2, 0));
        break;
      }
      case 'rear': {
        const tm = tail.bodyHolder.matrixWorld;
        const tl = tail.vehicle.stock.length, ts = tail.vehicle.flipped ? -1 : 1;
        const end = local(tm, -ts * tl / 2, 0, 0);
        pos = end.clone().addScaledVector(fwd, -30).add(new THREE.Vector3(0, 5, 0));
        if (inTunnel) pos = this._tunnelPoint(t.tailS - 25, 4.2);
        look = end.clone().addScaledVector(fwd, 20).add(new THREE.Vector3(0, 2, 0));
        break;
      }
      case 'closeup': {
        const b = lead.rig.bogies[0] ?? lead.bodyHolder;
        const bp = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
        const right = new THREE.Vector3().setFromMatrixColumn(leadM, 2).multiplyScalar(dirSign);
        // côté sans quai ni bâtiment (le quai est du côté du bâtiment voyageurs)
        const blocked = (p) => this.colliders.some((c) => c.box.clone().expandByScalar(12).containsPoint(p));
        if (this._sideSign === undefined) this._sideSign = blocked(bp.clone().addScaledVector(right, 3.2)) ? -1 : 1;
        pos = bp.clone().addScaledVector(right, 3.4 * this._sideSign).addScaledVector(fwd, 2.5).add(new THREE.Vector3(0, 0.9, 0));
        look = bp.clone().add(new THREE.Vector3(0, 0.6, 0));
        break;
      }
      default: { // follow
        const back = 26 + t.length * 0.15;
        const head = local(leadM, 0, 0, 0);
        pos = head.clone().addScaledVector(fwd, -back).add(new THREE.Vector3(0, 9, 0));
        pos.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0).sub(head).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.lookYaw).add(head);
        if (inTunnel) pos = this._tunnelPoint(t.s - Math.min(18, lead.vehicle.stock.length * 0.7), 6.3); // sous la voûte, au-dessus de la toiture
        look = head.clone().addScaledVector(fwd, 12).add(new THREE.Vector3(0, 2, 0));
      }
    }
    outPos.copy(pos);
    _m.lookAt(pos, look, new THREE.Vector3(0, 1, 0));
    outQuat.setFromRotationMatrix(_m);
  }

  _tunnelPoint(s, h) {
    const f = this.target.train.path.frameAt(Math.max(0, Math.min(this.target.train.path.length, s)));
    return new THREE.Vector3(f.position[0], f.position[1] + h, f.position[2]);
  }

  update(dt, { inTunnel = false } = {}) {
    const cam = this.camera;
    if (this.mode === 'free' || this.mode === 'aerial') {
      // déplacement clavier (ZQSD / WASD / flèches)
      const speed = (this.keys.has('ShiftLeft') ? 240 : 70) * dt * Math.max(0.3, cam.position.distanceTo(this.controls.target) / 120);
      const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0; f.normalize();
      const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0));
      const mv = new THREE.Vector3();
      if (this.keys.has('KeyW') || this.keys.has('KeyZ') || this.keys.has('ArrowUp')) mv.add(f);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mv.sub(f);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mv.add(r);
      if (this.keys.has('KeyA') || this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) mv.sub(r);
      if (mv.lengthSq() > 0) { mv.normalize().multiplyScalar(speed); cam.position.add(mv); this.controls.target.add(mv); }
      this.controls.target.y = Math.max(this.controls.target.y, this.heightAt(this.controls.target.x, this.controls.target.z));
      this.controls.update();
      this._clamp(cam.position, 2.5);
      if (this.blend < 1) this.blend = 1;
      return;
    }
    if (!this.target) return;
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
    this._trainPose(pos, quat, inTunnel);
    if (!inTunnel && this.mode !== 'cab') this._clamp(pos, 1.8);
    // transition sur 1,2 s de temps réel ; coupure franche pour les longs sauts
    if (this.blend < 1 && this.fromPos.distanceTo(pos) > 600) this.blend = 1;
    if (this.blend < 1) {
      this.blend = Math.min(1, (performance.now() - this.blendStart) / 1200);
      const k = this.blend * this.blend * (3 - 2 * this.blend);
      cam.position.lerpVectors(this.fromPos, pos, k);
      cam.quaternion.slerpQuaternions(this.fromQuat, quat, k);
    } else {
      // amortissement léger (sauf cabine, solidaire du véhicule)
      if (this.mode === 'cab') { cam.position.copy(pos); cam.quaternion.copy(quat); }
      else { cam.position.lerp(pos, 1 - Math.exp(-dt * 6)); cam.quaternion.slerp(quat, 1 - Math.exp(-dt * 6)); }
    }
  }

  /** Empêche la caméra d'entrer dans le sol ou les bâtiments. */
  _clamp(p, minAbove) {
    const h = this.heightAt(p.x, p.z);
    if (p.y < h + minAbove) p.y = h + minAbove;
    for (const c of this.colliders) {
      if (!c.box.containsPoint(p)) continue;
      // sortie par la face la plus proche (au-dessus de préférence)
      const b = c.box;
      const exits = [[b.max.y + 0.5 - p.y, 'y', b.max.y + 0.5], [p.x - b.min.x + 0.5, 'x', b.min.x - 0.5], [b.max.x - p.x + 0.5, 'x', b.max.x + 0.5], [p.z - b.min.z + 0.5, 'z', b.min.z - 0.5], [b.max.z - p.z + 0.5, 'z', b.max.z + 0.5]];
      exits.sort((a, b2) => a[0] - b2[0]);
      p[exits[0][1]] = exits[0][2];
    }
  }

  focusOn(point) {
    const d = this.camera.position.clone().sub(this.controls.target);
    this.controls.target.copy(point);
    this.camera.position.copy(point).add(d);
  }

  dispose() { window.removeEventListener('keydown', this._onKey); window.removeEventListener('keyup', this._onKey); this.controls.dispose(); }
}
