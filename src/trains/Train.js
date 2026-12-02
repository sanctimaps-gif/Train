// Un train = composition de véhicules + chemin + dynamique + conducteur.
// Positionnement : la tête du train est à l'abscisse `s` du chemin ; chaque
// véhicule occupe [front - longueur, front]. Les pivots de bogies sont
// échantillonnés sur la voie, la caisse est placée sur la corde entre pivots
// (comme un vrai véhicule ferroviaire). Les roues tournent de Δs / rayon.

import { RoutePath } from '../rail/RoutePath.js';
import { TrainPhysics, consistStats } from './TrainPhysics.js';
import { getStock } from './RollingStockCatalog.js';

export const COUPLER_GAP = 0.0; // les longueurs sont hors tampons/attelages

let NEXT_ID = 1;

export class Train {
  /**
   * @param {object} opts
   * @param {[string, boolean][]} opts.vehicles  [stockId, inversé]
   * @param {RoutePath} opts.path
   * @param {number} opts.headS abscisse initiale de la tête
   */
  constructor({ id, name, vehicles, path, headS, service = 'passengers', reversible = true }) {
    this.id = id ?? `train-${NEXT_ID++}`;
    this.name = name ?? this.id;
    this.service = service;
    this.reversible = reversible;
    this.vehicles = vehicles.map(([stockId, flipped], i) => ({
      index: i, stock: getStock(stockId), flipped: !!flipped,
      // état d'animation
      wheelAngle: 0, doorOpen: 0, doorTarget: 0, pantograph: 0,
      sFront: 0, bogieS: [0, 0], visual: null,
    }));
    this.stats = consistStats(this.vehicles.map((v) => v.stock));
    this.length = this.stats.length + COUPLER_GAP * (this.vehicles.length - 1);
    this.physics = new TrainPhysics(this.stats);
    this.path = path;
    this.s = headS;
    this.odometer = 0;
    this.listeners = new Set();
    this.occupied = new Set();
    this.lights = { head: true, tail: true, cabin: 0 };
    this.passengers = 0; this.cargo = 0;
    this.capacity = this.vehicles.reduce((a, v) => a + (v.stock.seats || 0), 0);
    this.cargoCapacity = this.vehicles.reduce((a, v) => a + (v.stock.capacity || 0), 0);
    this.layout();
  }

  get speed() { return this.physics.v; }
  get tailS() { return this.s - this.length; }

  /** Recalcule l'abscisse de chaque véhicule et de ses bogies. */
  layout() {
    let front = this.s;
    for (const v of this.vehicles) {
      v.sFront = front;
      const c = front - v.stock.length / 2;
      v.sCenter = c;
      // pivots (éventuellement décentrés) ; un véhicule retourné inverse avant/arrière
      const [of, or] = v.stock.bogieOffsets ?? [v.stock.bogieCenters / 2, -v.stock.bogieCenters / 2];
      v.bogieS[0] = c + (v.flipped ? -or : of);
      v.bogieS[1] = c + (v.flipped ? -of : or);
      front -= v.stock.length + COUPLER_GAP;
    }
  }

  /** Avance de ds mètres le long du chemin (ds >= 0). */
  advance(ds) {
    if (ds <= 0) return;
    this.s += ds;
    this.odometer += ds;
    for (const v of this.vehicles) {
      // le sens de rotation dépend de l'orientation du véhicule
      v.wheelAngle += (ds / v.stock.wheelRadius) * (v.flipped ? -1 : 1);
    }
    this.layout();
  }

  /** Segments couverts par le train (occupation des cantons). */
  coveredSegments() { return this.path.segmentsBetween(this.tailS, this.s); }

  /**
   * Rebroussement : la queue devient la tête. Le chemin est inversé,
   * l'ordre des véhicules aussi et chaque véhicule est retourné.
   */
  reverse() {
    if (this.physics.v > 0.05) throw new Error('Rebroussement impossible : le train roule');
    const occ = this.path.slice(Math.max(0, this.tailS), this.s);
    const tailGap = Math.max(0, this.tailS) - this.tailS;
    this.path = occ.reversed();
    this.s = this.path.length + tailGap;
    this.vehicles.reverse();
    this.vehicles.forEach((v, i) => { v.index = i; v.flipped = !v.flipped; });
    this.layout();
  }

  /** Remplace la suite du chemin à partir de la tête par `ahead` (chemin qui commence à la tête). */
  setPathAhead(ahead) {
    const keepFrom = Math.max(0, this.tailS - 5);
    const behind = this.path.slice(keepFrom, this.s);
    this.path = behind.concat(ahead);
    this.s = this.s - keepFrom;
    this.layout();
  }

  /** Position de la tête : segment + abscisse locale + sens. */
  headLocation() { return this.path.locate(this.s); }

  /** Déclivité moyenne sous le train. */
  averageGrade() {
    // différence d'altitude tête/queue divisée par la longueur (moyenne exacte)
    const a = this.path.locate(this.s), b = this.path.locate(Math.max(0, this.tailS));
    const ha = a.segment.elevationAt(a.local), hb = b.segment.elevationAt(b.local);
    return (ha - hb) / Math.max(1, this.s - Math.max(0, this.tailS));
  }

  openDoors(open) { for (const v of this.vehicles) if (v.stock.doors?.length) v.doorTarget = open ? 1 : 0; }
  get doorsClosed() { return this.vehicles.every((v) => v.doorOpen <= 0.001); }
  get doorsOpen() { return this.vehicles.every((v) => !v.stock.doors?.length || v.doorOpen >= 0.999); }

  /** Animations indépendantes du rendu (portes, pantographe). */
  updateAnimations(dt) {
    for (const v of this.vehicles) {
      const rate = dt / 3.0; // une porte met ~3 s à s'ouvrir
      if (v.doorOpen < v.doorTarget) v.doorOpen = Math.min(v.doorTarget, v.doorOpen + rate);
      else if (v.doorOpen > v.doorTarget) v.doorOpen = Math.max(v.doorTarget, v.doorOpen - rate);
      // pantographe levé uniquement sur le véhicule moteur arrière (sens de marche)
      if (v.stock.pantograph) {
        const want = this.electricRunning && this.isRearPowered(v) ? 1 : 0;
        v.pantograph += Math.sign(want - v.pantograph) * Math.min(Math.abs(want - v.pantograph), dt / 4);
      }
    }
  }

  isRearPowered(veh) {
    const powered = this.vehicles.filter((v) => v.stock.pantograph);
    return powered[powered.length - 1] === veh;
  }

  get electricRunning() { return this._electric ?? true; }
  set electricRunning(v) { this._electric = v; }

  emit(type, data) { this.listeners.forEach((fn) => fn(type, data, this)); }
}

export { RoutePath };
