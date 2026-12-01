// Conducteur automatique : suit la marche-type (limites de vitesse de la
// voie, vitesse en courbe selon le dévers, courbe de freinage jusqu'au point
// d'arrêt ou jusqu'à la fin de l'autorisation de mouvement), gère les arrêts
// en gare (ouverture/fermeture des portes) et les rebroussements.

import { TRACK_GAUGE } from '../rail/TrackAlignment.js';
import { G } from './TrainPhysics.js';

const LOOKAHEAD_STEP = 10;

export function curveSpeedLimit(curvature, bank) {
  const k = Math.abs(curvature);
  if (k < 1e-5) return Infinity;
  // accélération non compensée admise : 0,65 m/s² + compensation du dévers
  const aComp = G * Math.tan(Math.abs(bank));
  return Math.sqrt((0.65 + aComp) / k);
}

export class Driver {
  constructor(train) {
    this.train = train;
    this.stopS = null;          // abscisse de chemin où la tête doit s'arrêter
    this.authorityS = null;     // fin de l'autorisation de mouvement
    this.mode = 'idle';         // idle | running | stopping | stopped
    this.speedFactor = 1;       // < 1 en cas de mauvais temps (marche prudente)
    this.manual = false;
    this.manualThrottle = 0; this.manualBrake = 0;
  }

  /** Vitesse autorisée en un point du chemin (voie + courbe). */
  staticLimitAt(s) {
    const { segment, local } = this.train.path.locate(s);
    const al = segment.alignment;
    const k = al.planAt(segment.s0 + local, this._tmp || (this._tmp = {})).curvature;
    const cant = Math.min(al.maxCant, Math.abs(k) * al.cantFactor);
    const bank = Math.atan2(cant, TRACK_GAUGE + 0.07);
    return Math.min(segment.speedLimit, curveSpeedLimit(k, bank), this.train.stats.maxSpeed) * this.speedFactor;
  }

  planningDecel() { return Math.min(0.55, this.train.physics.maxBrakeDecel() * 0.7); }

  /** Vitesse cible compte tenu de toutes les contraintes à venir. */
  allowedSpeed(dt = 0) {
    const t = this.train, b = this.planningDecel();
    // les contraintes statiques (voie, courbes) sont recalculées 4 fois par seconde
    this._cacheAge = (this._cacheAge ?? 1) + dt;
    if (this._cacheAge >= 0.25 || this._cachePath !== t.path) {
      this._cacheAge = 0; this._cachePath = t.path;
      this._static = this._computeStatic(b);
    }
    const end = Math.min(this.stopS ?? Infinity, this.authorityS ?? Infinity, t.path.length - 1);
    const dStop = end - t.s;
    // restrictions à venir : [abscisse, vitesse] -> courbe de freinage
    let allowed = this._static.under;
    for (const [s, vc] of this._static.ahead) allowed = Math.min(allowed, Math.sqrt(vc * vc + 2 * b * Math.max(0, s - t.s - 15)));
    allowed = Math.min(allowed, Math.sqrt(2 * b * Math.max(0, dStop)));
    return { allowed, dStop };
  }

  _computeStatic(b) {
    const t = this.train;
    let under = Infinity;
    // sous le train : la restriction s'applique jusqu'au dégagement de la queue
    for (let s = Math.max(0, t.tailS); s <= t.s + LOOKAHEAD_STEP; s += LOOKAHEAD_STEP) under = Math.min(under, this.staticLimitAt(s));
    const v = t.physics.v;
    const horizon = (v + 5) * (v + 5) / (2 * b) + 250;
    const ahead = [];
    for (let d = LOOKAHEAD_STEP; d < horizon && t.s + d < t.path.length; d += LOOKAHEAD_STEP) {
      ahead.push([t.s + d, this.staticLimitAt(t.s + d)]);
    }
    return { under, ahead };
  }

  update(dt) {
    const t = this.train, ph = t.physics;
    if (this.manual) {
      ph.throttle = this.manualThrottle; ph.brake = this.manualBrake;
      const end = Math.min(this.authorityS ?? Infinity, t.path.length - 1);
      if (t.s >= end - 0.5) { ph.throttle = 0; ph.brake = 1; }
    } else if (this.mode === 'running') {
      const { allowed, dStop } = this.allowedSpeed(dt);
      const v = ph.v;
      if (dStop < 0.05 && v < 0.15) { this._halt(); return 0; }
      if (v < allowed - 0.6) { ph.throttle = Math.min(1, ph.throttle + dt * 0.8, (allowed - v) / 2); ph.brake = 0; }
      else if (v > allowed + 0.1) {
        ph.throttle = 0;
        const need = (v * v - allowed * allowed) / (2 * Math.max(1, dStop < 80 ? dStop : 80)) + 0.15;
        ph.brake = Math.min(1, Math.max(ph.brake - dt, need / ph.maxBrakeDecel()));
      } else { ph.throttle = Math.max(0, ph.throttle - dt * 0.5); ph.brake = Math.max(0, ph.brake - dt); }
      // approche finale : arrêt précis et doux sur le repère
      if (dStop < 6) {
        const vMax = Math.sqrt(2 * 0.35 * Math.max(0, dStop)) + 0.02;
        if (ph.v > vMax) { ph.v = Math.max(vMax, ph.v - 0.5 * dt); ph.throttle = 0; ph.brake = Math.max(ph.brake, 0.3); }
      }
    } else { ph.throttle = 0; ph.brake = 1; }

    let ds = ph.step(dt, t.averageGrade());
    const end = Math.min(this.stopS ?? Infinity, this.authorityS ?? Infinity, t.path.length - 0.01);
    if (t.s + ds > end) { ds = Math.max(0, end - t.s); ph.v = 0; ph.a = 0; if (this.mode === 'running') this._halt(); }
    t.advance(ds);
    return ds;
  }

  _halt() {
    const t = this.train;
    t.physics.v = 0; t.physics.a = 0; t.physics.throttle = 0; t.physics.brake = 1;
    this.mode = 'stopped';
    t.emit('stopped', { s: t.s });
  }

  go(stopS, authorityS = stopS) {
    this.stopS = stopS; this.authorityS = authorityS; this.mode = 'running';
  }
}
