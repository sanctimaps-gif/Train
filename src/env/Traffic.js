// Trafic routier : chaque véhicule suit une voie de circulation (route +
// décalage latéral), garde ses distances avec le véhicule qui le précède,
// s'arrête aux passages à niveau fermés et fait demi-tour en bout de route.
// Les véhicules sont des emplacements d'assets remplaçables (roues animées).

import * as THREE from 'three';
import { AnimationRig } from '../assets/AnimationRig.js';

const COLORS = [0xb8262b, 0x1f4f8f, 0xdedede, 0x2b2b2b, 0x7a8c94, 0x2f6b3a, 0xd9a520, 0x5a3a7a];

export class Traffic {
  constructor({ registry, roads, crossings = [], count = 10, seed = 3 }) {
    this.registry = registry;
    this.roads = roads;
    this.crossings = crossings;
    this.group = new THREE.Group();
    this.group.name = 'traffic';
    this.cars = [];
    let a = seed;
    const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
    const usable = roads.filter((r) => r.length > 150);
    for (let i = 0; i < count && usable.length; i++) {
      const road = usable[i % usable.length];
      const truck = rnd() < 0.15;
      const inst = registry.place(truck ? 'vehicles/truck' : 'vehicles/car');
      const color = new THREE.Color(COLORS[Math.floor(rnd() * COLORS.length)]);
      const car = { road, s: rnd() * road.length, dir: rnd() < 0.5 ? 1 : -1, v: 0, vmax: (truck ? 13 : 15) + rnd() * 4, len: truck ? 9.5 : 4.4, inst, color, rig: null, wheel: 0 };
      inst.onRebuild = () => this._bindCar(car);
      this._bindCar(car);
      this.group.add(inst.container);
      this.cars.push(car);
    }
    // pré-calcul : position des passages à niveau sur chaque route
    for (const c of crossings) {
      for (const r of roads) {
        const n = r.nearest(c.position.x, c.position.z, 12);
        if (n) (r.crossings ??= []).push({ s: n.s, crossing: c });
      }
    }
  }

  _bindCar(car) {
    car.rig = new AnimationRig(car.inst.object);
    car.inst.object.traverse((o) => {
      if (o.isMesh && o.material?.name === 'paint') { o.material = o.material.clone(); o.material.color.copy(car.color); }
    });
  }

  update(dt, night = 0) {
    for (const car of this.cars) {
      const r = car.road;
      // véhicule qui précède sur la même voie
      let gap = Infinity;
      for (const o of this.cars) {
        if (o === car || o.road !== r || o.dir !== car.dir) continue;
        const d = (o.s - car.s) * car.dir;
        if (d > 0 && d < gap) gap = d - o.len;
      }
      // passage à niveau fermé devant
      for (const pc of r.crossings ?? []) {
        if (!pc.crossing.wantClosed && pc.crossing.closed < 0.05) continue;
        const d = (pc.s - car.s) * car.dir - 9;
        if (d > -1 && d < gap) gap = d;
      }
      const desired = gap < Infinity ? Math.min(car.vmax, Math.max(0, (gap - 3) * 0.9)) : car.vmax;
      const acc = desired > car.v ? 2.2 : -5.5;
      car.v = THREE.MathUtils.clamp(car.v + acc * dt, 0, Math.max(desired, 0));
      if (gap < 2.5) car.v = 0;
      car.s += car.v * car.dir * dt;
      // demi-tour en bout de route
      if (car.s > r.length - 6 || car.s < 6) {
        car.dir *= -1; car.s = THREE.MathUtils.clamp(car.s, 6, r.length - 6);
      }
      const p = r.sample(car.s, car.dir > 0 ? -1.6 : 1.6);
      const ahead = r.sample(car.s + car.dir * 2.5, car.dir > 0 ? -1.6 : 1.6);
      const obj = car.inst.container;
      obj.position.set(p.x, p.h + 0.02, p.z);
      const yaw = Math.atan2(ahead.z - p.z, ahead.x - p.x);
      const pitch = Math.atan2(ahead.h - p.h, 2.5);
      obj.rotation.set(0, -yaw, pitch, 'YXZ');
      car.wheel += car.v * dt / 0.32;
      car.rig.setWheelAngle(car.wheel, 0.32);
      if (car.lightState !== night > 0.3) {
        car.lightState = night > 0.3;
        car.rig.setLights({ ends: car.lightState ? { F: 'head', R: 'tail' } : { F: null, R: null }, intensity: 0.6, interior: 0 });
      }
    }
  }
}
