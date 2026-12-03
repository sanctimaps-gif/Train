// Jeu principal « idle » : des lignes relient une station de production à
// une station de livraison ; chaque train fait la navette sur sa propre voie
// (chargement → aller → déchargement → retour). Les recettes s'accumulent
// dans la caisse de la station de livraison : le joueur la touche pour
// encaisser, ou recrute un chef de gare qui encaisse automatiquement.
// Le joueur améliore stations et locomotives, ajoute des trains, accomplit
// des quêtes par phases et débloque de nouvelles régions.
// Modèle pur (sans rendu), entièrement testable.

export const OFFLINE_CAP_H = 3;
export const BOOST_MINUTES = 5;
export const BOOST_COOLDOWN_MIN = 30;
const ACCEL = 1.4;

/** Grands nombres : 1,2 k · 3,4 M · 5,6 Md · 7,8 T · Qa · Qi … */
export function fmt(n) {
  if (!isFinite(n)) return '∞';
  const units = ['', 'k', 'M', 'Md', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  let u = 0, v = Math.abs(n);
  while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  const digits = u === 0 ? (v > 0 && v < 10 && v !== Math.round(v) ? (v < 1 ? 2 : 1) : 0) : v < 10 ? 2 : v < 100 ? 1 : 0;
  return (n < 0 ? '−' : '') + v.toFixed(digits).replace('.', ',') + (units[u] ? ' ' + units[u] : '');
}

// ---------------------------------------------------------------- formules
export const F = {
  stationCost: (base, level) => base * Math.pow(1.14, level - 1),
  /** multiplicateur de recette de la station de livraison (paliers ×2 tous les 10 niveaux) */
  unloadMult: (level) => (1 + 0.25 * (level - 1)) * Math.pow(2, Math.floor(level / 10)),
  /** durée de chargement (paliers ×0,8 tous les 10 niveaux) */
  loadTime: (base, level) => Math.max(0.6, base * Math.pow(0.965, level - 1) * Math.pow(0.8, Math.floor(level / 10))),
  trainSpeed: (base, level) => base * Math.min(2.2, 1 + 0.03 * (level - 1)),
  trainCapacity: (level) => 1 + 0.2 * (level - 1),
  trainUpgradeCost: (base, level) => base * 0.6 * Math.pow(1.18, level - 1),
  addTrainCost: (base, n) => base * Math.pow(4, n - 1),           // n = nombre de trains déjà en service
  managerMult: (level) => (level > 0 ? 1 + 0.5 * level : 1),
  managerUpgradeCost: (base, level) => base * Math.pow(3, level),
};

/** Durée d'un trajet de longueur L avec accélération et vitesse maximale v. */
export function travelTime(L, v, a = ACCEL) {
  const dAcc = v * v / a; // accélération + freinage
  return dAcc >= L ? 2 * Math.sqrt(L / a) : L / v + v / a;
}
/** Position au temps t d'un trajet (profil trapézoïdal). */
export function travelPos(L, v, t, a = ACCEL) {
  const T = travelTime(L, v, a);
  if (t >= T) return L;
  const vMax = Math.min(v, Math.sqrt(L * a));
  const tAcc = vMax / a, dAcc = vMax * vMax / (2 * a);
  if (t < tAcc) return 0.5 * a * t * t;
  if (t > T - tAcc) { const r = T - t; return L - 0.5 * a * r * r; }
  return dAcc + (t - tAcc) * vMax;
}

export class IdleGame {
  /**
   * @param {object} region définition de la région
   * @param {object} save état sauvegardé
   */
  constructor(region, save = {}) {
    this.region = region;
    this.listeners = new Set();
    this.money = save.money ?? region.startMoney ?? 50;
    this.earned = save.earned ?? 0;
    this.departures = save.departures ?? 0;
    this.xp = save.xp ?? 0;
    this.boostUntil = save.boostUntil ?? 0;
    this.boostReadyAt = save.boostReadyAt ?? 0;
    this.phase = save.phase ?? 0;
    this.claimed = new Set(save.claimed ?? []);
    this.completed = !!save.completed;
    this.now = save.now ?? 0; // temps de jeu (s), utilisé pour le bonus
    const rs = save.routes ?? {};
    this.routes = region.routes.map((def, i) => {
      const s = rs[def.id] ?? {};
      const r = {
        def, unlocked: s.unlocked ?? i === 0,
        load: { level: s.loadLevel ?? 1 }, unload: { level: s.unloadLevel ?? 1, cash: s.cash ?? 0 },
        trainLevel: s.trainLevel ?? 1, manager: s.manager ?? 0, trains: [],
      };
      const n = r.unlocked ? (s.trains ?? 1) : 0;
      for (let k = 0; k < n; k++) r.trains.push(this._newTrain(r, k));
      return r;
    });
  }

  emit(type, data) { this.listeners.forEach((fn) => fn(type, data)); }

  _newTrain(route, slot) {
    // départs décalés pour que les trains ne roulent pas tous ensemble
    return { slot, phase: 'load', t: -slot * 2.5, s: 0, dir: 1, progress: 0 };
  }

  // ---------------------------------------------------------------- valeurs dérivées
  get boostActive() { return this.now < this.boostUntil; }
  get boostMult() { return this.boostActive ? 2 : 1; }
  loadTime(r) { return F.loadTime(r.def.loadTime, r.load.level); }
  speed(r) { return F.trainSpeed(r.def.speed, r.trainLevel); }
  tripIncome(r) {
    return r.def.value * F.unloadMult(r.unload.level) * F.trainCapacity(r.trainLevel) * F.managerMult(r.manager) * this.boostMult * (this.region.mult ?? 1);
  }
  cycleTime(r) { return this.loadTime(r) + 2 * travelTime(r.def.length, this.speed(r)) + r.def.unloadTime * 2; }
  /** Recette moyenne par seconde de la ligne (tous trains). */
  rate(r) { return r.unlocked ? r.trains.length * this.tripIncome(r) / this.cycleTime(r) : 0; }
  get totalRate() { return this.routes.reduce((a, r) => a + this.rate(r), 0); }
  cashCap(r) { return this.tripIncome(r) * Math.max(8, r.trains.length * 6); }
  get level() { return 1 + Math.floor(Math.sqrt(this.xp / 10)); }

  // ---------------------------------------------------------------- simulation
  update(dt) {
    this.now += dt;
    for (const r of this.routes) {
      if (!r.unlocked) continue;
      const L = r.def.length, v = this.speed(r), T = travelTime(L, v), lt = this.loadTime(r), ut = r.def.unloadTime;
      for (const tr of r.trains) {
        tr.t += dt;
        let guard = 0;
        while (guard++ < 8) {
          if (tr.phase === 'load') {
            tr.progress = Math.max(0, Math.min(1, tr.t / lt));
            if (tr.t < lt) break;
            tr.t -= lt; tr.phase = 'go'; tr.dir = 1; this.departures++;
            this.emit('depart', { route: r, train: tr });
          } else if (tr.phase === 'go') {
            tr.s = travelPos(L, v, Math.max(0, tr.t));
            if (tr.t < T) break;
            tr.t -= T; tr.s = L; tr.phase = 'unload';
          } else if (tr.phase === 'unload') {
            if (tr.t < ut) break;
            tr.t -= ut; tr.phase = 'back'; tr.dir = -1;
            this._deliver(r);
          } else if (tr.phase === 'back') {
            tr.s = L - travelPos(L, v, Math.max(0, tr.t));
            if (tr.t < T) break;
            tr.t -= T; tr.s = 0; tr.phase = 'wait';
          } else if (tr.phase === 'wait') {
            // manœuvre au quai de chargement
            if (tr.t < ut) break;
            tr.t -= ut; tr.phase = 'load'; tr.progress = 0;
          }
        }
      }
    }
  }

  _deliver(r) {
    const inc = this.tripIncome(r);
    if (r.manager > 0) {
      this._earn(inc);
      this.emit('autocollect', { route: r, amount: inc });
    } else {
      r.unload.cash = Math.min(this.cashCap(r), r.unload.cash + inc);
      this.emit('cash', { route: r, amount: inc });
    }
  }

  _earn(n) { this.money += n; this.earned += n; }

  // ---------------------------------------------------------------- actions
  collect(routeId) {
    const r = this.routes.find((x) => x.def.id === routeId);
    if (!r || r.unload.cash <= 0) return 0;
    const n = r.unload.cash;
    r.unload.cash = 0;
    this._earn(n);
    this.emit('collect', { route: r, amount: n });
    return n;
  }

  /** Toucher la station de chargement accélère les trains en cours de chargement. */
  tapLoad(routeId) {
    const r = this.routes.find((x) => x.def.id === routeId);
    if (!r) return false;
    let any = false;
    for (const tr of r.trains) if (tr.phase === 'load' && tr.t >= 0) { tr.t += Math.max(0.35, this.loadTime(r) * 0.12); any = true; }
    return any;
  }

  /** Liste des achats possibles d'une ligne (id, libellé, prix). */
  offers(routeId) {
    const r = this.routes.find((x) => x.def.id === routeId);
    const d = r.def;
    const m = this.region.mult ?? 1; // les prix suivent l'échelle de la région
    if (!r.unlocked) return [{ id: 'unlock', label: `Ouvrir la ligne ${d.name}`, price: d.unlockCost * m }];
    const out = [
      { id: 'load', label: `${d.load.name} — niveau ${r.load.level + 1}`, price: F.stationCost(d.loadCost, r.load.level) * m },
      { id: 'unload', label: `${d.unload.name} — niveau ${r.unload.level + 1}`, price: F.stationCost(d.unloadCost, r.unload.level) * m },
      { id: 'train', label: `Locomotives — niveau ${r.trainLevel + 1}`, price: F.trainUpgradeCost(d.trainCost, r.trainLevel) * m },
    ];
    if (r.trains.length < (d.maxTrains ?? 4)) out.push({ id: 'addTrain', label: 'Ajouter un train', price: F.addTrainCost(d.trainCost, r.trains.length) * m });
    out.push(r.manager === 0
      ? { id: 'manager', label: 'Recruter un chef de gare', price: d.managerCost * m }
      : { id: 'manager', label: `Chef de gare — niveau ${r.manager + 1}`, price: F.managerUpgradeCost(d.managerCost, r.manager) * m });
    return out;
  }

  canAfford(routeId, offerId) {
    const o = this.offers(routeId).find((x) => x.id === offerId);
    return !!o && this.money >= o.price;
  }

  /** Une amélioration est-elle abordable sur cette ligne ? (flèche rouge) */
  upgradeAvailable(routeId) {
    return this.offers(routeId).some((o) => this.money >= o.price);
  }

  buy(routeId, offerId) {
    const r = this.routes.find((x) => x.def.id === routeId);
    const o = this.offers(routeId).find((x) => x.id === offerId);
    if (!o || this.money < o.price) return false;
    this.money -= o.price;
    this.xp += 1 + Math.log10(Math.max(1, o.price));
    switch (offerId) {
      case 'unlock': r.unlocked = true; r.trains.push(this._newTrain(r, 0)); break;
      case 'load': r.load.level++; break;
      case 'unload': r.unload.level++; break;
      case 'train': r.trainLevel++; break;
      case 'addTrain': r.trains.push(this._newTrain(r, r.trains.length)); break;
      case 'manager': r.manager++; if (r.unload.cash > 0) this.collect(r.def.id); break;
    }
    this.emit('buy', { route: r, offer: o });
    return true;
  }

  /** Achats multiples : jusqu'à n niveaux (ou le maximum abordable si n = Infinity). */
  buyMany(routeId, offerId, n) {
    let k = 0;
    while (k < n && this.buy(routeId, offerId)) k++;
    return k;
  }

  // ---------------------------------------------------------------- bonus ×2 (gratuit, avec temps de recharge)
  get boostReady() { return this.now >= this.boostReadyAt; }
  startBoost() {
    if (!this.boostReady) return false;
    this.boostUntil = this.now + BOOST_MINUTES * 60;
    this.boostReadyAt = this.now + BOOST_COOLDOWN_MIN * 60;
    this.emit('boost', {});
    return true;
  }

  // ---------------------------------------------------------------- gains hors ligne
  /**
   * Gains pendant l'absence (plafonnés à OFFLINE_CAP_H) : 100 % pour les lignes
   * avec chef de gare, 40 % sinon (les caisses non encaissées se remplissent).
   */
  offlineEarnings(seconds) {
    const sec = Math.min(OFFLINE_CAP_H * 3600, Math.max(0, seconds));
    let total = 0;
    for (const r of this.routes) {
      if (!r.unlocked) continue;
      const base = r.trains.length * this.tripIncome(r) / this.boostMult / this.cycleTime(r) * sec;
      total += r.manager > 0 ? base : base * 0.4;
    }
    return { seconds: sec, amount: total };
  }

  applyOffline(amount) { this._earn(amount); }

  // ---------------------------------------------------------------- quêtes par phases
  questProgress(q) {
    const r = q.route ? this.routes.find((x) => x.def.id === q.route) : null;
    switch (q.type) {
      case 'depart': return this.departures;
      case 'earn': return this.earned;
      case 'loadLevel': return r?.load.level ?? 0;
      case 'unloadLevel': return r?.unload.level ?? 0;
      case 'trainLevel': return r?.trainLevel ?? 0;
      case 'trains': return r?.trains.length ?? 0;
      case 'manager': return r?.manager ?? 0;
      case 'unlock': return r?.unlocked ? 1 : 0;
      default: return 0;
    }
  }

  get currentQuests() {
    const ph = this.region.phases[this.phase];
    if (!ph) return [];
    return ph.map((q, i) => {
      const id = `${this.phase}:${i}`;
      const p = this.questProgress(q);
      return { ...q, id, progress: Math.min(p, q.target), done: p >= q.target, claimed: this.claimed.has(id) };
    });
  }

  claim(questId) {
    const q = this.currentQuests.find((x) => x.id === questId);
    if (!q || !q.done || q.claimed) return false;
    this.claimed.add(questId);
    this._earn(q.reward);
    this.xp += 5;
    this.emit('claim', q);
    if (this.currentQuests.every((x) => x.claimed)) {
      this.phase++;
      if (this.phase >= this.region.phases.length) { this.completed = true; this.emit('regionComplete', this.region); }
      else this.emit('phase', this.phase);
    }
    return true;
  }

  serialize() {
    const routes = {};
    for (const r of this.routes) routes[r.def.id] = { unlocked: r.unlocked, loadLevel: r.load.level, unloadLevel: r.unload.level, cash: r.unload.cash, trainLevel: r.trainLevel, manager: r.manager, trains: r.trains.length };
    return { money: this.money, earned: this.earned, departures: this.departures, xp: this.xp, boostUntil: this.boostUntil, boostReadyAt: this.boostReadyAt, phase: this.phase, claimed: [...this.claimed], completed: this.completed, now: this.now, routes, savedAt: Date.now() };
  }
}
