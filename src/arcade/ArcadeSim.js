// Logique du jeu principal (sans rendu, testable) : réseau de segments,
// lignes et itinéraires (avec jonctions et aiguillages), trains en marche /
// arrêt au toucher, points de conflit (croisements, jonctions, passages à
// niveau), collisions, voitures, gares, recettes, améliorations, objectifs,
// signalisation automatique par réservation.

import { TrackAlignment } from '../rail/TrackAlignment.js';
import { TrackSegment } from '../rail/TrackNetwork.js';
import { RoutePath } from '../rail/RoutePath.js';
import { Train } from '../trains/Train.js';
import { Road } from '../env/Roads.js';
import { RNG } from '../core/math/random.js';

export const HOLD_BEFORE = 9;     // arrêt à cette distance avant un point de conflit (m)
export const FOLLOW_GAP = 16;     // espacement minimal entre deux trains qui se suivent (m)
const ACCEL = 1.6, DECEL = 3.2;
const SWITCH_LOOKAHEAD = 130;     // l'aiguille est verrouillée quand un train s'en approche à moins de…

function segIntersect(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, sin: Math.abs(den / (Math.hypot(...r) * Math.hypot(...s))) };
}

export class ArcadeSim {
  /**
   * @param {object} def définition du niveau
   * @param {object} save état sauvegardé du niveau
   */
  constructor(def, save = {}) {
    this.def = def;
    this.rng = new RNG(def.seed ?? 1);
    this.time = 0;
    this.listeners = new Set();
    this.trains = [];
    this.cars = [];
    this.incomeLog = [];
    const up = def.upgrades ?? {};
    this.state = {
      money: save.money ?? def.startMoney ?? 150,
      earned: save.earned ?? 0, stationLevel: save.stationLevel ?? 1, trainsLevel: save.trainsLevel ?? 0,
      lights: !!save.lights, overpass: !!save.overpass, signals: !!save.signals,
      unlocked: save.unlocked ?? {}, streak: 0, best: save.best ?? 0, passed: save.passed ?? 0,
      crashes: save.crashes ?? 0, delivered: save.delivered ?? 0, misrouted: save.misrouted ?? 0,
      goals: save.goals ?? {}, stopsUsed: save.stopsUsed ?? 0, switchesUsed: save.switchesUsed ?? 0,
    };
    void up;
    this._buildNetwork();
  }

  emit(type, data) { this.listeners.forEach((fn) => fn(type, data)); }

  // ------------------------------------------------------------------ réseau
  _buildNetwork() {
    const def = this.def;
    this.segments = new Map();
    const poseOf = (ref) => {
      const s = this.segments.get(ref.seg);
      if (!s) throw new Error(`Segment inconnu : ${ref.seg}`);
      const at = ref.end === 'start' ? 0 : s.alignment.length;
      const p = s.alignment.planAt(at);
      return { x: p.x, z: p.z, heading: p.heading + (ref.flip ? Math.PI : 0) };
    };
    for (const sd of def.segments) {
      const start = sd.from ? poseOf(sd.from) : sd.start;
      const al = new TrackAlignment({ ...start, elevation: def.railHeight }, { maxCant: 0.05 });
      for (const [op, ...a] of sd.plan) op === 'straight' ? al.straight(a[0]) : (op === 'arc' ? al.arc(a[0], a[1]) : al.curve(a[0], a[1], a[2] ?? 30));
      const seg = new TrackSegment(sd.id, al, 0, al.length, { speedLimit: 30, electrified: false });
      const pts = []; for (let s = 0; s <= al.length; s += 2) { const p = al.planAt(s); pts.push([p.x, p.z, s]); }
      this.segments.set(sd.id, { id: sd.id, def: sd, alignment: al, seg, pts });
    }
    // aiguillages (bifurcations commandées par le joueur)
    this.switches = new Map((def.switches ?? []).map((sw) => [sw.id, { ...sw, state: sw.state ?? 0, lockers: new Map() }]));
    // lignes
    this.lines = def.lines.map((ld) => ({ ...ld, unlocked: ld.locked ? !!this.state.unlocked[ld.id] : true, spawnT: ld.firstDelay ?? 2 + this.rng.float(0, 3) }));
    // points de conflit
    this.conflicts = [];
    const segList = [...this.segments.values()];
    // croisements à niveau (intersections de segments sans nœud commun)
    for (let i = 0; i < segList.length; i++) for (let j = i + 1; j < segList.length; j++) {
      const A = segList[i], B = segList[j];
      for (let a = 0; a < A.pts.length - 1; a++) for (let b = 0; b < B.pts.length - 1; b++) {
        const x = segIntersect(A.pts[a], A.pts[a + 1], B.pts[b], B.pts[b + 1]);
        if (!x) continue;
        const sA = A.pts[a][2] + 2 * x.t, sB = B.pts[b][2] + 2 * x.u;
        // ignorer les extrémités confondues (jonctions, aiguilles : traitées à part)
        if ((sA < 25 || sA > A.alignment.length - 25) && (sB < 25 || sB > B.alignment.length - 25)) continue;
        if (x.sin < 0.15) continue;
        const p = A.alignment.planAt(sA);
        // une même intersection peut être trouvée sur deux échantillons voisins
        if (this.conflicts.some((c) => c.type === 'cross' && Math.hypot(c.x - p.x, c.z - p.z) < 10)) continue;
        this.conflicts.push({ id: `x-${A.id}-${B.id}-${this.conflicts.length}`, type: 'cross', entries: [{ seg: A.id, local: sA }, { seg: B.id, local: sB }], x: p.x, z: p.z, margin: 4.5 / Math.max(0.35, x.sin), holder: null, warn: 0 });
      }
    }
    // jonctions (deux branches qui convergent vers un tronc)
    for (const m of def.merges ?? []) {
      const s = this.segments.get(m.trunk);
      const p = s.alignment.planAt(0);
      this.conflicts.push({ id: `m-${m.trunk}`, type: 'merge', entries: m.branches.map((b) => ({ seg: b, local: 0 })).concat([{ seg: m.trunk, local: 0 }]), x: p.x, z: p.z, margin: 7, holder: null, warn: 0, branches: m.branches });
    }
    // route
    this.roadCrossings = [];
    if (def.road) {
      const road = this.road = new Road(def.road.id, def.road.points, { width: def.road.width ?? 6 });
      const rp = road.points;
      for (const S of segList) for (let a = 0; a < S.pts.length - 1; a++) for (let r = 0; r < rp.length - 1; r++) {
        const x = segIntersect(S.pts[a], S.pts[a + 1], rp[r], rp[r + 1]);
        if (!x) continue;
        const local = S.pts[a][2] + 2 * x.t;
        const sR = road.cum[r] + x.u * (road.cum[r + 1] - road.cum[r]);
        const p = S.alignment.planAt(local);
        this.roadCrossings.push({ seg: S.id, local, sR, x: p.x, z: p.z, margin: 5 / Math.max(0.35, x.sin), barrierClosed: 0 });
      }
    }
    // gares
    this.stations = (def.stations ?? []).map((st) => {
      const seg = this.segments.get(st.seg);
      const f = seg.alignment.frameAt(st.at);
      const side = st.side ?? 1;
      return { ...st, side, x: f.position[0] + f.right[0] * 12 * side, z: f.position[2] + f.right[2] * 12 * side };
    });
    for (const sw of this.switches.values()) {
      const seg = this.segments.get(sw.options[0][0][0]);
      const p = seg.alignment.planAt(0);
      sw.x = p.x; sw.z = p.z;
    }
  }

  segment(id) { return this.segments.get(id); }

  // ------------------------------------------------------------------ itinéraires
  /** Pièces d'itinéraire jusqu'au prochain aiguillage (non résolu). */
  _routePieces(line, fromIndex = 0) {
    const pieces = []; let i = fromIndex;
    for (; i < line.route.length; i++) {
      const item = line.route[i];
      if (item.switch) break;
      pieces.push({ segment: this.segments.get(item[0]).seg, dir: item[1] });
    }
    return { pieces, next: i };
  }

  _spawn(line) {
    const live = this.trains.filter((t) => t.line === line && !t.crashed);
    if (live.length >= (line.maxTrains ?? 4)) return false;
    const { pieces, next } = this._routePieces(line, 0);
    const path = new RoutePath(pieces);
    const train = new Train({ id: `${line.id}-${Math.round(this.time * 10)}`, name: line.name, vehicles: line.consist, path, headS: 0, service: line.service, reversible: false });
    const head = train.length + 1;
    // entrée libre ?
    const firstSeg = pieces[0].segment;
    for (const o of this.trains) {
      if (o.crashed) continue;
      for (const iv of this._occupied(o)) if (iv.seg === firstSeg.id) {
        const p1 = path.find(firstSeg, iv.lo), p2 = path.find(firstSeg, iv.hi);
        const near = Math.min(p1 ?? Infinity, p2 ?? Infinity);
        if (near < head + FOLLOW_GAP + 30) return false;
      }
    }
    train.s = head; train.layout();
    train.electricRunning = false;
    train.physics.v = line.speed;
    let destination = null;
    if (line.destinations) {
      const opts = line.destinations;
      destination = opts[Math.floor(this.rng.next() * opts.length)];
    }
    const t = { id: train.id, train, line, routeIndex: next, userStop: false, served: new Set(), dwell: 0, crashed: false, fade: 0, done: false, destination, branchTaken: null };
    this.trains.push(t);
    this.emit('spawn', t);
    return true;
  }

  /** Prolonge le chemin au-delà d'un aiguillage quand le train approche (aiguille alors verrouillée). */
  _extendPath(t) {
    const line = t.line;
    if (t.routeIndex >= line.route.length) return;
    const item = line.route[t.routeIndex];
    if (!item.switch) return;
    if (t.train.path.length - t.train.s > SWITCH_LOOKAHEAD) return;
    const sw = this.switches.get(item.switch);
    sw.lockers.set(t, t.train.path.length); // abscisse du nœud sur le chemin du train
    const opt = sw.options[sw.state];
    t.branchTaken = sw.state;
    const extra = new RoutePath(opt.map(([seg, dir]) => ({ segment: this.segments.get(seg).seg, dir })));
    const tr = t.train;
    tr.path = tr.path.concat(extra);
    t.routeIndex++;
    // les éléments d'itinéraire qui suivent (rares) sont ignorés : un aiguillage termine la ligne
  }

  /** Intervalles occupés par un train : [{seg, lo, hi}] en abscisses locales. */
  _occupied(t) {
    const tr = t.train, out = [];
    const a = Math.max(0, tr.tailS), b = tr.s;
    for (const p of tr.path.pieces) {
      const lo = Math.max(a, p.offset), hi = Math.min(b, p.offset + p.length);
      if (hi <= lo) continue;
      const l1 = p.a + p.dir * (lo - p.offset), l2 = p.a + p.dir * (hi - p.offset);
      out.push({ seg: p.segment.id, lo: Math.min(l1, l2), hi: Math.max(l1, l2) });
    }
    return out;
  }

  /** Abscisse (chemin du train) d'un point (segment, abscisse locale), ou null. */
  _pathPos(t, segId, local) {
    const s = this.segments.get(segId);
    return s ? t.train.path.find(s.seg, local) : null;
  }

  /** Conflits à venir sur le chemin du train : [{c, pos}] triés. */
  _conflictsAhead(t) {
    const out = [];
    for (const c of this.conflicts) {
      if (!this._conflictActive(c)) continue;
      let pos = null;
      for (const e of c.entries) { const p = this._pathPos(t, e.seg, e.local); if (p !== null) { pos = p; break; } }
      if (pos !== null && pos + c.margin > t.train.s - 0.5) out.push({ c, pos });
    }
    for (const rc of this.roadCrossings) {
      if (this.state.overpass) continue;
      const pos = this._pathPos(t, rc.seg, rc.local);
      if (pos !== null && pos + rc.margin > t.train.s - 0.5) out.push({ rc, pos, c: null });
    }
    return out.sort((p, q) => p.pos - q.pos);
  }

  _conflictActive(c) {
    // un conflit n'existe que si les lignes concernées sont ouvertes
    return c.entries.every((e) => this.lines.some((l) => l.unlocked && this._lineUses(l, e.seg))) || c.type === 'merge';
  }

  _lineUses(line, segId) {
    for (const item of line.route) {
      if (item.switch) { const sw = this.switches.get(item.switch); if (sw.options.some((o) => o.some(([s]) => s === segId))) return true; }
      else if (item[0] === segId) return true;
    }
    return false;
  }

  /** Distance jusqu'au train qui précède sur le chemin (queue), ou Infinity. */
  _gapAhead(t) {
    let gap = Infinity;
    for (const o of this.trains) {
      if (o === t || o.crashed) continue;
      // trains d'une autre ligne : suivis seulement une fois entièrement engagés sur notre chemin
      // (à une jonction, c'est au joueur d'éviter l'arrivée simultanée)
      if (o.line !== t.line) {
        const tail = o.train.path.locate(Math.max(0, o.train.tailS));
        const pt = this._pathPos(t, tail.segment.id, tail.local);
        if (pt === null || pt <= t.train.s) continue;
      }
      for (const iv of this._occupied(o)) {
        const p1 = this._pathPos(t, iv.seg, iv.lo), p2 = this._pathPos(t, iv.seg, iv.hi);
        const cand = [p1, p2].filter((p) => p !== null && p > t.train.s);
        if (!cand.length) continue;
        gap = Math.min(gap, Math.min(...cand) - t.train.s);
      }
    }
    return gap;
  }

  /** Le train t a-t-il le train o devant lui sur son chemin ? */
  _sees(t, o) {
    for (const iv of this._occupied(o)) {
      const p1 = this._pathPos(t, iv.seg, iv.lo), p2 = this._pathPos(t, iv.seg, iv.hi);
      if ((p1 !== null && p1 > t.train.s - 0.5) || (p2 !== null && p2 > t.train.s - 0.5)) return true;
    }
    return false;
  }

  /** Point d'arrêt demandé par le joueur : avant le prochain conflit. */
  holdPoint(t) {
    for (const x of this._conflictsAhead(t)) {
      const margin = x.c ? x.c.margin : x.rc.margin;
      const p = x.pos - margin - HOLD_BEFORE;
      if (p > t.train.s - 0.5) return p;
    }
    return Infinity;
  }

  _stationStop(t) {
    for (const st of this.stations) {
      if (t.served.has(st.id) || (st.services && !st.services.includes(t.line.service))) continue;
      const a = this._pathPos(t, st.seg, st.at - st.length / 2), b = this._pathPos(t, st.seg, st.at + st.length / 2);
      if (a === null || b === null) continue;
      const stop = Math.max(a, b) - 6;
      if (stop > t.train.s - 1) return { st, stop };
    }
    return null;
  }

  targetSpeed(t) {
    const L = t.line, s = t.train.s;
    let limit = L.speed;
    const brake = (d) => Math.sqrt(2 * DECEL * 0.8 * Math.max(0, d));
    if (t.userStop) {
      const hp = this.holdPoint(t);
      limit = Math.min(limit, hp === Infinity || hp - s < 1.5 ? 0 : brake(hp - s));
    }
    const ss = this._stationStop(t);
    if (ss) limit = Math.min(limit, brake(ss.stop - s) + (ss.stop - s > 0.3 ? 0.4 : 0));
    const gap = this._gapAhead(t);
    if (gap < 500) limit = Math.min(limit, brake(gap - FOLLOW_GAP));
    // fin de chemin avant un aiguillage non encore résolu (aiguille tenue par un autre train)
    if (t.routeIndex < L.route.length) limit = Math.min(limit, brake(t.train.path.length - s - 5));
    for (const x of this._conflictsAhead(t)) {
      const d = x.pos - (x.c ? x.c.margin : x.rc.margin) - HOLD_BEFORE - s;
      if (x.c && this.state.signals && x.c.holder && x.c.holder !== t && d > -1 && d < 400) limit = Math.min(limit, d < 1 ? 0 : brake(d));
      if (x.rc && !this.state.lights && d > -1 && d < 200) {
        const carOn = this.cars.some((c) => Math.abs(c.s - x.rc.sR) < x.rc.margin + 2.5);
        if (carOn) limit = Math.min(limit, brake(d));
      }
    }
    return Math.max(0, limit);
  }

  // ------------------------------------------------------------------ boucle
  simulate(dt) {
    this.time += dt;
    for (const L of this.lines) {
      if (!L.unlocked) continue;
      L.spawnT -= dt;
      if (L.spawnT <= 0) {
        const iv = L.interval[Math.min(L.interval.length - 1, this.state.trainsLevel)];
        L.spawnT = this._spawn(L) ? iv * this.rng.float(0.85, 1.2) : 1.5;
      }
    }
    for (const t of this.trains) {
      const tr = t.train;
      if (t.crashed) { t.fade += dt; continue; }
      this._extendPath(t);
      if (t.dwell > 0) {
        t.dwell -= dt;
        tr.openDoors(t.dwell > 1.5);
        if (t.dwell <= 0) tr.openDoors(false);
        tr.updateAnimations(dt);
        continue;
      }
      const target = this.targetSpeed(t);
      const v = tr.physics.v;
      const nv = target > v ? Math.min(target, v + ACCEL * dt) : Math.max(target, v - DECEL * dt);
      tr.physics.v = nv;
      tr.physics.throttle = nv > v ? 1 : 0; tr.physics.brake = nv < v ? 1 : 0;
      tr.advance((v + nv) / 2 * dt);
      tr.updateAnimations(dt);
      const ss = this._stationStop(t);
      if (ss && nv < 0.05 && Math.abs(tr.s - ss.stop) < 1.5) {
        t.dwell = ss.st.dwell ?? 4;
        t.served.add(ss.st.id);
        const inc = (this.def.stationIncome ?? [40, 95, 200, 380])[Math.min(3, this.state.stationLevel - 1)];
        this.earn(inc, { x: ss.st.x, z: ss.st.z, y: 6 }, 'gare');
      }
      // aiguille libérée quand la queue a dégagé le nœud
      for (const sw of this.switches.values()) if (sw.lockers.has(t) && tr.tailS > sw.lockers.get(t) + 12) sw.lockers.delete(t);
      // fin de parcours
      if (t.routeIndex >= t.line.route.length && tr.tailS > tr.path.length - 3) this._finish(t);
    }
    if (this.state.signals) this._updateReservations();
    this._checkCollisions();
    if (this.road) this._updateCars(dt);
    for (const t of this.trains) if (t.crashed && t.fade > 2.5) t.removed = true;
    const gone = this.trains.filter((t) => t.done || t.removed);
    for (const t of gone) {
      for (const sw of this.switches.values()) sw.lockers.delete(t);
      for (const c of this.conflicts) if (c.holder === t) c.holder = null;
      this.emit('remove', t);
    }
    this.trains = this.trains.filter((t) => !t.done && !t.removed);
    this.incomeLog = this.incomeLog.filter((e) => e.t > this.time - 60);
    this._checkGoals();
  }

  _finish(t) {
    t.done = true;
    const s = this.state;
    s.passed++; s.streak++; s.best = Math.max(s.best, s.streak);
    let amount = t.line.passIncome * (1 + s.trainsLevel * 0.15);
    let kind = 'passage';
    if (t.destination) {
      if (t.destination.option === t.branchTaken) { s.delivered++; amount *= 1.6; kind = 'livraison'; }
      else { s.misrouted++; amount *= 0.25; kind = 'erreur'; this.emit('misrouted', t); }
    }
    const end = t.train.path.frameAt(t.train.path.length - 1).position;
    this.earn(amount, { x: end[0], z: end[2], y: 4 }, kind);
  }

  earn(amount, pos, kind) {
    amount = Math.round(amount);
    this.state.money += amount;
    this.state.earned += amount;
    this.incomeLog.push({ t: this.time, a: amount });
    this.emit('earn', { amount, pos, kind });
  }

  get incomePerMinute() {
    const span = Math.min(60, Math.max(15, this.time));
    return this.incomeLog.reduce((a, e) => a + e.a, 0) * 60 / span;
  }

  // ------------------------------------------------------------------ signalisation automatique
  _updateReservations() {
    for (const c of this.conflicts) {
      const h = c.holder;
      if (h) {
        const pos = this._conflictPosFor(h, c);
        const cleared = h.crashed || h.done || pos === null || h.train.tailS - c.margin > pos;
        const gaveUp = h.userStop && pos !== null && h.train.s + c.margin < pos;
        if (cleared || gaveUp) c.holder = null;
      }
      if (c.holder) continue;
      let best = null, bestT = Infinity;
      for (const t of this.trains) {
        if (t.crashed || t.userStop) continue;
        const ahead = this._conflictsAhead(t).find((x) => x.c);
        if (!ahead || ahead.c !== c) continue;
        const d = ahead.pos - c.margin - t.train.s;
        if (d > 170) continue;
        if (this._gapAhead(t) < d + c.margin) continue; // un autre train passe d'abord
        const eta = Math.max(0, d) / Math.max(1, t.train.speed);
        if (eta < bestT) { bestT = eta; best = t; }
      }
      c.holder = best;
    }
  }

  _conflictPosFor(t, c) {
    for (const e of c.entries) { const p = this._pathPos(t, e.seg, e.local); if (p !== null) return p; }
    return null;
  }

  // ------------------------------------------------------------------ collisions
  _occupiesConflict(t, c) {
    if (t.crashed) return false;
    for (const iv of this._occupied(t)) for (const e of c.entries) {
      if (iv.seg === e.seg && iv.lo - c.margin < e.local && iv.hi + c.margin > e.local) return true;
    }
    return false;
  }

  _checkCollisions() {
    for (const c of this.conflicts) {
      const occ = this.trains.filter((t) => this._occupiesConflict(t, c));
      // alerte : deux trains différents à l'approche
      const near = this.trains.filter((t) => { if (t.crashed) return false; const p = this._conflictPosFor(t, c); return p !== null && p - t.train.s > -t.train.length && p - t.train.s < 90; });
      c.warn = new Set(near.map((t) => t.line.id)).size >= 2 || (c.type === 'merge' && near.length >= 2) ? 1 : 0;
      if (occ.length >= 2) {
        // deux trains qui se suivent sur le tronc d'une jonction n'entrent pas en conflit
        // (des trains qui se suivent normalement gardent un espacement supérieur
        // à la zone de conflit : ils ne peuvent pas l'occuper ensemble)
        this._crash([occ[0], occ[1]], c);
      }
    }
    // rattrapage sur un même segment (jonctions)
    for (let i = 0; i < this.trains.length; i++) for (let j = i + 1; j < this.trains.length; j++) {
      const a = this.trains[i], b = this.trains[j];
      if (a.crashed || b.crashed) continue;
      const A = this._occupied(a), B = this._occupied(b);
      if (A.some((x) => B.some((y) => x.seg === y.seg && x.lo < y.hi - 0.5 && y.lo < x.hi - 0.5))) {
        const seg = this.segments.get(A[0].seg);
        const p = seg.alignment.planAt(A[0].lo);
        this._crash([a, b], { x: p.x, z: p.z });
      }
    }
    if (this.state.overpass) return;
    for (const rc of this.roadCrossings) {
      const tr = this.trains.find((t) => !t.crashed && this._occupied(t).some((iv) => iv.seg === rc.seg && iv.lo - rc.margin < rc.local && iv.hi + rc.margin > rc.local));
      if (!tr) continue;
      const car = this.cars.find((c) => Math.abs(c.s - rc.sR) < rc.margin + 1.5 && c.v > 0.1);
      if (car) this._crash([tr], rc, car);
    }
  }

  _crash(trains, where, car = null) {
    for (const t of trains) { t.crashed = true; t.train.physics.v = 0; }
    if (car) { car.crashed = true; this.cars.splice(this.cars.indexOf(car), 1); this.emit('carRemoved', car); }
    this.state.streak = 0;
    this.state.crashes++;
    const penalty = Math.min(this.state.money, 50 + 35 * trains.length);
    this.state.money -= penalty;
    this.emit('crash', { pos: { x: where.x, z: where.z, y: 2 }, penalty });
  }

  // ------------------------------------------------------------------ voitures
  _updateCars(dt) {
    const R = this.road, cfg = this.def.road;
    this.carTimer = (this.carTimer ?? 0) - dt;
    if (this.carTimer <= 0) {
      this.carTimer = this.rng.float(cfg.interval[1], cfg.interval[0]);
      const dir = this.rng.chance(0.5) ? 1 : -1;
      const s0 = dir > 0 ? 3 : R.length - 3;
      if (!this.cars.some((c) => c.dir === dir && Math.abs(c.s - s0) < 14) && this.cars.length < (cfg.max ?? 40)) {
        const car = { id: Math.round(this.time * 100), s: s0, dir, v: cfg.speed, len: this.rng.chance(0.15) ? 9.5 : 4.4, wheel: 0, wait: 0 };
        car.truck = car.len > 5;
        this.cars.push(car);
        this.emit('carAdded', car);
      }
    }
    for (const car of this.cars) {
      let gap = Infinity;
      for (const o of this.cars) {
        if (o === car || o.dir !== car.dir) continue;
        const d = (o.s - car.s) * car.dir;
        if (d > 0 && d < gap) gap = d - o.len - 3;
      }
      if (!this.state.overpass) {
        for (const rc of this.roadCrossings) {
          const d = (rc.sR - car.s) * car.dir - rc.margin - 3;
          if (d < -0.5 || d > 60) continue;
          const onIt = this.trains.some((t) => !t.crashed && this._occupied(t).some((iv) => iv.seg === rc.seg && iv.lo - rc.margin < rc.local && iv.hi + rc.margin > rc.local));
          const near = this.state.lights && this.trains.some((t) => { if (t.crashed) return false; const p = this._pathPos(t, rc.seg, rc.local); return p !== null && p - t.train.s > -2 && p - t.train.s < 160 && t.train.speed > 0.5; });
          if (onIt || near) gap = Math.min(gap, d);
        }
      }
      const desired = gap === Infinity ? cfg.speed : Math.min(cfg.speed, Math.max(0, gap) * 0.8);
      car.v += Math.max(-6 * dt, Math.min(3 * dt, desired - car.v));
      if (gap < 0.3) car.v = 0;
      car.wait = car.v < 0.5 ? car.wait + dt : 0;
      car.s += car.v * car.dir * dt;
      car.wheel += car.v * dt / 0.32;
    }
    for (const car of this.cars.filter((c) => c.s < 0 || c.s > R.length)) this.emit('carRemoved', car);
    this.cars = this.cars.filter((c) => c.s >= 0 && c.s <= R.length);
  }

  // ------------------------------------------------------------------ actions du joueur
  toggleTrain(id) {
    const t = this.trains.find((x) => x.id === id);
    if (!t || t.crashed) return false;
    t.userStop = !t.userStop;
    this.state.stopsUsed++;
    return true;
  }

  toggleSwitch(id) {
    const sw = this.switches.get(id);
    if (!sw || sw.lockers.size) return false;
    sw.state = (sw.state + 1) % sw.options.length;
    this.state.switchesUsed++;
    this.emit('switch', sw);
    return true;
  }

  /** Améliorations proposées par le niveau, avec leur point d'ancrage dans la scène. */
  offers() {
    const s = this.state, U = this.def.upgrades ?? {}, out = [];
    const st0 = this.stations[0];
    if (U.station && st0 && s.stationLevel <= U.station.length) out.push({ id: 'station', label: 'Améliorer', price: U.station[s.stationLevel - 1], anchor: { x: st0.x, z: st0.z, y: 14 }, big: true });
    if (U.trains && s.trainsLevel < U.trains.length) out.push({ id: 'trains', label: 'Plus de trains', price: U.trains[s.trainsLevel], anchor: null });
    if (this.roadCrossings.length && !s.overpass) {
      const rc = this.roadCrossings[0];
      if (U.lights && !s.lights) out.push({ id: 'lights', label: 'Feux', price: U.lights, anchor: { x: rc.x, z: rc.z, y: 10 }, icon: 'feux' });
      if (U.overpass) out.push({ id: 'overpass', label: 'Pont routier', price: U.overpass, anchor: { x: rc.x, z: rc.z, y: 10 }, icon: 'pont' });
    }
    for (const L of this.lines) if (L.locked && !L.unlocked) {
      const seg = this.segments.get(L.route[0][0]);
      const p = seg.alignment.planAt(Math.min(seg.alignment.length - 1, L.unlockAt ?? seg.alignment.length * 0.6));
      out.push({ id: `line:${L.id}`, label: `Ouvrir : ${L.name}`, price: L.unlockPrice, anchor: { x: p.x, z: p.z, y: 8 } });
    }
    if (U.signals && !s.signals) out.push({ id: 'signals', label: 'Signalisation automatique', price: U.signals, anchor: null });
    return out;
  }

  buy(id) {
    const o = this.offers().find((x) => x.id === id);
    if (!o || this.state.money < o.price) return false;
    this.state.money -= o.price;
    const s = this.state;
    if (id === 'station') s.stationLevel++;
    else if (id === 'trains') s.trainsLevel++;
    else if (id === 'lights') s.lights = true;
    else if (id === 'overpass') s.overpass = true;
    else if (id === 'signals') s.signals = true;
    else if (id.startsWith('line:')) { const L = this.lines.find((l) => l.id === id.slice(5)); L.unlocked = true; L.spawnT = 2; s.unlocked[L.id] = true; }
    this.emit('upgrade', { id, offer: o });
    return true;
  }

  // ------------------------------------------------------------------ objectifs
  _checkGoals() {
    for (const g of this.def.goals) {
      if (this.state.goals[g.id]) continue;
      if (g.test(this.state, this)) { this.state.goals[g.id] = true; this.emit('goal', g); }
    }
  }

  get stars() { return this.def.goals.filter((g) => this.state.goals[g.id]).length; }
  get complete() { return this.stars === this.def.goals.length; }

  serialize() {
    const s = this.state;
    return { money: s.money, earned: s.earned, stationLevel: s.stationLevel, trainsLevel: s.trainsLevel, lights: s.lights, overpass: s.overpass, signals: s.signals, unlocked: s.unlocked, best: s.best, passed: s.passed, crashes: s.crashes, delivered: s.delivered, misrouted: s.misrouted, goals: s.goals, stopsUsed: s.stopsUsed, switchesUsed: s.switchesUsed, incomePerMinute: this.incomePerMinute, savedAt: Date.now() };
  }
}
