// Exploitation : chaque train suit une grille horaire cyclique (gares
// desservies, quais acceptés, temps d'arrêt). Le service demande les
// itinéraires au poste d'aiguillage, gère les portes, les rebroussements,
// et mesure la ponctualité par rapport à une marche de référence.

import { Driver } from './Driver.js';

export class TrainService {
  constructor(ops, train, timetable, opts = {}) {
    this.ops = ops;
    this.train = train;
    this.driver = new Driver(train);
    this.timetable = timetable;      // [{station, platforms:[ids], dwell}]
    this.index = opts.startIndex ?? 0;
    this.state = 'dwell';
    this.timer = opts.initialDwell ?? 5;
    this.retry = 0;
    this.target = null;
    this.departedAt = 0;
    this.plannedArrival = null;
    this.stats = { arrivals: 0, onTime: 0, totalDelay: 0, distance: 0 };
    this.message = 'En gare';
  }

  get currentStop() { return this.timetable[this.index]; }
  get nextStop() { return this.timetable[(this.index + 1) % this.timetable.length]; }

  update(dt, time) {
    const t = this.train;
    switch (this.state) {
      case 'dwell': {
        if (t.service === 'passengers' && this.timer > 1.5) t.openDoors(true);
        this.timer -= dt;
        if (this.timer <= 0 && (t.doorsOpen || t.service !== 'passengers' || this.timer < -6)) {
          t.openDoors(false);
          this.state = 'closing';
          this.message = 'Fermeture des portes';
        }
        break;
      }
      case 'closing':
        if (t.doorsClosed) { this.state = 'request'; this.retry = 0; t.emit('doorsClosed'); }
        break;
      case 'request': {
        this.retry -= dt;
        if (this.retry > 0) break;
        this.retry = 2;
        const stop = this.nextStop;
        const targets = stop.platforms.map((id) => this.ops.platforms.get(id)).filter(Boolean);
        // rebroussement si la gare suivante n'est pas atteignable en marche avant
        const head = t.headLocation();
        const reachable = targets.some((p) => this.ops.network.findRoute(head.segment, head.dir, p.segment));
        if (!reachable && t.reversible) { t.reverse(); t.emit('reversed'); }
        const grant = this.ops.interlocking.request(t, targets);
        if (!grant) { this.message = 'Attente de voie libre'; break; }
        t.setPathAhead(grant.path);
        this.target = grant.target;
        const stopS = this.stopPointOnPath(grant.target);
        this.driver.go(stopS, stopS);
        this.state = 'running';
        this.departedAt = time;
        this.plannedArrival = time + this.ops.referenceRunTime(this, stopS);
        this.message = `Vers ${this.ops.stationName(stop.station)}`;
        t.emit('departed', { to: stop.station });
        break;
      }
      case 'running':
        if (this.driver.mode === 'stopped') {
          this.index = (this.index + 1) % this.timetable.length;
          const delay = Math.max(0, time - (this.plannedArrival ?? time));
          this.stats.arrivals++; this.stats.totalDelay += delay;
          if (delay <= 60) this.stats.onTime++;
          this.state = 'dwell';
          this.timer = this.currentStop.dwell ?? 30;
          this.message = `En gare de ${this.ops.stationName(this.currentStop.station)}`;
          t.emit('arrived', { station: this.currentStop.station, platform: this.target?.id, delay });
        }
        break;
    }
    const ds = this.driver.update(dt);
    this.stats.distance += ds;
    t.updateAnimations(dt);
  }

  /** Point d'arrêt de la tête : 10 m avant l'extrémité du quai dans le sens de marche. */
  stopPointOnPath(platform) {
    const path = this.train.path;
    const sA = path.find(platform.segment, platform.from);
    const sB = path.find(platform.segment, platform.to);
    const far = Math.max(sA ?? -Infinity, sB ?? -Infinity);
    const near = Math.min(sA ?? Infinity, sB ?? Infinity);
    const platLen = far - near;
    // centrer les trains courts, aligner les trains longs en tête de quai
    const margin = Math.max(8, (platLen - this.train.length) / 2);
    return Math.max(this.train.s + 1, far - Math.min(margin, platLen / 2));
  }
}

export class Operations {
  constructor({ network, interlocking, platforms, stations }) {
    this.network = network;
    this.interlocking = interlocking;
    this.platforms = new Map(platforms.map((p) => [p.id, p]));
    this.stations = new Map(stations.map((s) => [s.id, s]));
    this.services = [];
    this.time = 0;
    this.runTimeCache = new Map();
    this.weatherFactor = 1;
  }

  stationName(id) { return this.stations.get(id)?.name ?? id; }

  add(train, timetable, opts) {
    const s = new TrainService(this, train, timetable, opts);
    this.services.push(s);
    return s;
  }

  /**
   * Marche de référence : simulation hors ligne, sans conflit, sur le même
   * chemin, avec la même dynamique. Sert à mesurer les retards.
   */
  referenceRunTime(service, stopS) {
    const t = service.train;
    const key = `${t.id}:${service.index}:${t.path.locate(stopS).segment.id}`;
    if (this.runTimeCache.has(key)) return this.runTimeCache.get(key) + 0;
    const ghost = {
      path: t.path, s: t.s, length: t.length, stats: t.stats, tailS: 0,
      physics: Object.assign(Object.create(Object.getPrototypeOf(t.physics)), { ...t.physics, v: 0, a: 0, throttle: 0, brake: 0, adhesion: 0.33 }),
      advance(ds) { this.s += ds; this.tailS = this.s - this.length; },
      averageGrade() { return t.path.frameAt(this.s - this.length / 2).grade; },
      emit() {},
    };
    ghost.tailS = ghost.s - ghost.length;
    const d = new Driver(ghost);
    d.go(stopS, stopS);
    let time = 0;
    while (d.mode === 'running' && time < 3600) { d.update(0.5); time += 0.5; }
    // marge de régularité de 5 %
    const ref = time * 1.05 + 10;
    this.runTimeCache.set(key, ref);
    return ref;
  }

  update(dt) {
    this.time += dt;
    const trains = this.services.map((s) => s.train);
    for (const s of this.services) {
      s.train.physics.adhesion = 0.33 * this.weatherFactor;
      s.driver.speedFactor = this.weatherFactor < 0.8 ? 0.85 : 1;
      s.update(dt, this.time);
    }
    this.interlocking.update(trains);
  }
}
