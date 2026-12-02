// Liaison entre l'état simulé d'un véhicule et sa représentation 3D :
// bogies posés sur la voie (avec dévers et pente), caisse sur la corde des
// pivots, roues, portes, pantographe et feux animés.
// Le modèle provient du registre d'assets (provisoire ou réel) et peut être
// remplacé à chaud.

import * as THREE from 'three';
import { AnimationRig } from '../assets/AnimationRig.js';

const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

function frameToMatrix(f, out, flipped) {
  _t.set(f.tangent[0], f.tangent[1], f.tangent[2]);
  _u.set(f.up[0], f.up[1], f.up[2]);
  if (flipped) _t.negate();
  _r.crossVectors(_t, _u).normalize();
  _u.crossVectors(_r, _t).normalize();
  out.makeBasis(_t, _u, _r);
  out.setPosition(f.position[0], f.position[1], f.position[2]);
  return out;
}

export class VehicleVisual {
  constructor(registry, vehicle, params = {}) {
    this.vehicle = vehicle;
    this.root = new THREE.Group();
    this.root.name = `vehicle:${vehicle.stock.id}`;
    this.instance = registry.place(vehicle.stock.assetSlot, { stockId: vehicle.stock.id, ...params });
    this.instance.onRebuild = () => this._bind();
    this._bind();
  }

  _bind() {
    // le conteneur du slot est vidé puis reconstruit : on rattache tout au root
    for (const c of [...this.root.children]) this.root.remove(c);
    const obj = this.instance.object;
    this.model = obj;
    this.bodyHolder = new THREE.Group();
    this.bodyHolder.add(obj);
    this.root.add(this.bodyHolder);
    this.rig = new AnimationRig(obj);
    this.rig.detachBogies(this.root);
    this.hasBogies = this.rig.bogies.length === 2;
    this.lastLights = null;
  }

  /**
   * @param {import('../rail/RoutePath.js').RoutePath} path
   * @param {{lightsHeadEnd:'F'|'R'|null, lightsTailEnd:'F'|'R'|null, interior:number, lightIntensity:number}} state
   */
  update(path, state) {
    const v = this.vehicle;
    const st = v.stock;
    const fF = path.frameAt(v.bogieS[0]);
    const fR = path.frameAt(v.bogieS[1]);
    // bogies : posés exactement sur la voie, orientés selon la tangente locale
    if (this.hasBogies) {
      const [bf, br] = this.rig.bogies;
      // bogie "avant du modèle" = côté +X ; si le véhicule est retourné il est à l'arrière
      const frontFrame = v.flipped ? fR : fF;
      const rearFrame = v.flipped ? fF : fR;
      frameToMatrix(frontFrame, _m, v.flipped); this.rig.placeBogie(bf, _m);
      frameToMatrix(rearFrame, _m, v.flipped); this.rig.placeBogie(br, _m);
    }
    // caisse : milieu des pivots, axe = corde entre pivots, haut = moyenne des haut de voie
    // origine du modèle (centre du véhicule) sur la corde entre pivots, même si les bogies sont décentrés
    const k = (v.sCenter - v.bogieS[1]) / Math.max(0.01, v.bogieS[0] - v.bogieS[1]);
    _p.set(fR.position[0] + (fF.position[0] - fR.position[0]) * k, fR.position[1] + (fF.position[1] - fR.position[1]) * k, fR.position[2] + (fF.position[2] - fR.position[2]) * k);
    _t.set(fF.position[0] - fR.position[0], fF.position[1] - fR.position[1], fF.position[2] - fR.position[2]).normalize();
    _u.set(fF.up[0] + fR.up[0], fF.up[1] + fR.up[1], fF.up[2] + fR.up[2]).normalize();
    if (v.flipped) _t.negate();
    _r.crossVectors(_t, _u).normalize();
    _u.crossVectors(_r, _t).normalize();
    _m.makeBasis(_t, _u, _r).setPosition(_p);
    // flèche : sur une courbe, la corde passe à l'intérieur ; la caisse est
    // posée sur les pivots, c'est le comportement réel d'un véhicule à bogies.
    _m.decompose(this.bodyHolder.position, this.bodyHolder.quaternion, this.bodyHolder.scale);

    this.rig.setWheelAngle(v.wheelAngle, st.wheelRadius);
    this.rig.setDoors(v.doorOpen, state.doorSide ?? 'both');
    this.rig.setPantograph(v.pantograph, v.flipped ? 1 : -1);
    const key = `${state.headEnd}|${state.tailEnd}|${state.interior.toFixed(2)}|${state.lightIntensity.toFixed(2)}`;
    if (key !== this.lastLights) {
      this.lastLights = key;
      const ends = { F: null, R: null };
      if (state.headEnd) ends[state.headEnd] = 'head';
      if (state.tailEnd) ends[state.tailEnd] = 'tail';
      this.rig.setLights({ ends, intensity: state.lightIntensity, interior: state.interior });
    }
  }

  /** Position monde de la caisse (pour caméras et sons). */
  get bodyMatrix() { return this.bodyHolder.matrixWorld; }

  dispose() { this.instance.dispose(); this.root.removeFromParent(); }
}

export class TrainVisual {
  constructor(registry, train) {
    this.train = train;
    this.group = new THREE.Group();
    this.group.name = `train:${train.id}`;
    this.vehicles = train.vehicles.map((v, i) => {
      const vv = new VehicleVisual(registry, v, { seed: i * 7 + train.id.length });
      this.group.add(vv.root);
      return vv;
    });
  }

  update({ night = 0, lightIntensity = 1 } = {}) {
    const t = this.train;
    const n = t.vehicles.length;
    // la liste des véhicules est réordonnée lors d'un rebroussement : on
    // retrouve chaque visuel par son véhicule
    for (const vv of this.vehicles) {
      const v = vv.vehicle;
      const idx = t.vehicles.indexOf(v);
      // extrémité avant du modèle (F) dans le sens de marche ?
      const fEndLeads = !v.flipped;
      let headEnd = null, tailEnd = null;
      if (idx === 0) headEnd = fEndLeads ? 'F' : 'R';
      if (idx === n - 1) tailEnd = fEndLeads ? 'R' : 'F';
      vv.update(t.path, { headEnd, tailEnd, interior: night * (t.service === 'passengers' ? 1 : 0), lightIntensity: 0.25 + 0.75 * lightIntensity });
    }
  }

  /** Matrice monde du véhicule de tête (caméras). */
  leadVisual() { return this.vehicles.find((vv) => vv.vehicle === this.train.vehicles[0]); }
  tailVisual() { return this.vehicles.find((vv) => vv.vehicle === this.train.vehicles[this.train.vehicles.length - 1]); }
}
