// Économie : budget, recettes voyageurs (au voyageur-km) et marchandises
// (à la tonne-km), coûts d'entretien des voies et du matériel, énergie,
// constructions, récompenses. Toutes les écritures passent par le journal.

export const TARIFFS = {
  passengerKm: 0.16,       // € par voyageur-km
  freightTonKm: 0.07,      // € par tonne-km
  trackMaintenanceKmHour: 9,   // € par km de voie et par heure de jeu
  stationHour: 25,             // € par gare et par heure
  trainKm: { emu: 2.2, 'locomotive-electric': 3.4, 'locomotive-diesel': 4.6, steam: 6, hst: 5, wagon: 0.4, coach: 0.6 },
  energyKWh: 0.14,
};

export const PRICES = {
  'ter-3': 1_850_000 / 20,      // prix de jeu (échelle réduite pour la progression)
  'freight-containers': 2_400_000 / 20,
  'classic-express': 1_600_000 / 20,
  'commuter-2': 1_500_000 / 20,
  'hst-set': 3_200_000 / 20,
  'steam-heritage': 900_000 / 20,
  'freight-mixed': 2_200_000 / 20,
  trackKm: 45000,
  station: 60000,
};

export class Economy {
  constructor({ money = 250000, trackKm = 0, stations = 0 } = {}) {
    this.money = money;
    this.trackKm = trackKm;
    this.stations = stations;
    this.ledger = [];
    this.totals = { revenue: 0, costs: 0, passengers: 0, passengerKm: 0, freightTons: 0, freightTonKm: 0, construction: 0, rewards: 0 };
    this.listeners = new Set();
  }

  get profit() { return this.totals.revenue - this.totals.costs; }

  record(type, amount, label, time = 0) {
    this.money += amount;
    if (amount >= 0 && type !== 'reward') this.totals.revenue += amount;
    if (amount < 0 && type !== 'construction') this.totals.costs += -amount;
    if (type === 'construction') this.totals.construction += -amount;
    if (type === 'reward') this.totals.rewards += amount;
    this.ledger.push({ type, amount: Math.round(amount * 100) / 100, label, time });
    if (this.ledger.length > 400) this.ledger.shift();
    this.listeners.forEach((fn) => fn(type, amount));
  }

  canAfford(cost) { return this.money >= cost; }

  spend(cost, label, time) {
    if (!this.canAfford(cost)) return false;
    this.record('construction', -cost, label, time);
    return true;
  }

  passengerTrip(count, km, time) {
    if (count <= 0) return 0;
    const r = count * km * TARIFFS.passengerKm;
    this.totals.passengers += count; this.totals.passengerKm += count * km;
    this.record('passengers', r, `${count} voyageurs × ${km.toFixed(1)} km`, time);
    return r;
  }

  freightDelivery(tons, km, time) {
    if (tons <= 0) return 0;
    const r = tons * km * TARIFFS.freightTonKm;
    this.totals.freightTons += tons; this.totals.freightTonKm += tons * km;
    this.record('freight', r, `${tons.toFixed(0)} t × ${km.toFixed(1)} km`, time);
    return r;
  }

  /** Coûts récurrents, appelés à chaque heure de jeu écoulée (fractionnée). */
  operatingCosts(hours, time) {
    const c = hours * (this.trackKm * TARIFFS.trackMaintenanceKmHour + this.stations * TARIFFS.stationHour);
    if (c > 0) this.record('maintenance', -c, 'Entretien voies et gares', time);
  }

  runningCost(category, km, time) {
    const c = (TARIFFS.trainKm[category] ?? 2) * km;
    if (c > 0) this.record('operation', -c, `Exploitation (${category})`, time);
  }

  serialize() { return { money: this.money, totals: this.totals, trackKm: this.trackKm, stations: this.stations }; }
  static restore(d) { const e = new Economy(d); Object.assign(e.totals, d.totals ?? {}); return e; }
}

/** Demande voyageurs : génération selon population, heure, saison et météo. */
export class PassengerDemand {
  constructor(stations, demand, rng = Math.random) {
    this.rng = rng;
    this.waiting = new Map();   // station -> Map(destination -> count)
    this.demand = demand;
    this.stations = stations;
    for (const s of stations) this.waiting.set(s.id, new Map());
  }

  /** Coefficient horaire : pointes du matin et du soir. */
  static hourFactor(hour) {
    const peak = (h, c, w) => Math.exp(-((h - c) ** 2) / (2 * w * w));
    return 0.08 + 1.0 * peak(hour, 7.8, 1.2) + 0.85 * peak(hour, 17.8, 1.4) + 0.35 * peak(hour, 12.5, 2.5) - (hour < 5 || hour > 23 ? 0.06 : 0);
  }

  update(gameSeconds, hour, weatherFactor = 1) {
    for (const s of this.stations) {
      const pop = this.demand[s.id]?.population ?? 500;
      // voyageurs générés par heure ≈ 3 % de la population en pointe
      const perHour = pop * 0.03 * PassengerDemand.hourFactor(hour) * weatherFactor;
      const expected = perHour * gameSeconds / 3600;
      let n = Math.floor(expected);
      if (this.rng() < expected - n) n++;
      if (n <= 0) continue;
      const others = this.stations.filter((o) => o.id !== s.id);
      const w = this.waiting.get(s.id);
      for (let i = 0; i < n; i++) {
        // destination pondérée par la population
        const tot = others.reduce((a, o) => a + (this.demand[o.id]?.population ?? 500), 0);
        let r = this.rng() * tot;
        let dest = others[0];
        for (const o of others) { r -= this.demand[o.id]?.population ?? 500; if (r <= 0) { dest = o; break; } }
        w.set(dest.id, Math.min(400, (w.get(dest.id) ?? 0) + 1));
      }
    }
  }

  waitingAt(id) { let t = 0; for (const v of this.waiting.get(id)?.values() ?? []) t += v; return t; }

  /** Embarquement vers les destinations desservies ensuite par le train. */
  board(stationId, servedNext, capacityLeft) {
    const w = this.waiting.get(stationId);
    const boarded = new Map();
    let left = capacityLeft;
    for (const dest of servedNext) {
      if (left <= 0) break;
      const n = Math.min(left, w.get(dest) ?? 0);
      if (n > 0) { w.set(dest, w.get(dest) - n); boarded.set(dest, (boarded.get(dest) ?? 0) + n); left -= n; }
    }
    return boarded;
  }
}
