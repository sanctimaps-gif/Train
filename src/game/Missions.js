// Missions avec trois paliers (bronze, argent, or). L'avancement est
// calculé à partir de l'état réel de la partie (économie, exploitation).

export const TIERS = ['bronze', 'argent', 'or'];

export class MissionTracker {
  constructor(defs, saved = {}) {
    this.missions = defs.map((d) => ({ ...d, progress: 0, achieved: saved[d.id]?.achieved ?? -1, value: saved[d.id]?.value ?? 0 }));
    this.listeners = new Set();
    this.counters = { trainsBought: saved.__counters?.trainsBought ?? 0 };
  }

  /** @param {{economy, services}} game */
  evaluate(game) {
    const events = [];
    for (const m of this.missions) {
      let v = 0;
      switch (m.type) {
        case 'passengers': v = game.economy.totals.passengers; break;
        case 'freight': v = game.economy.totals.freightTons; break;
        case 'profit': v = game.economy.profit; break;
        case 'build': v = this.counters.trainsBought; break;
        case 'punctuality': {
          const s = game.services.reduce((a, x) => ({ arr: a.arr + x.stats.arrivals, ok: a.ok + x.stats.onTime }), { arr: 0, ok: 0 });
          v = s.arr >= (m.minArrivals ?? 1) ? s.ok / s.arr : 0;
          m.detail = `${s.ok}/${s.arr} à l'heure`;
          break;
        }
        default: v = 0;
      }
      m.value = v;
      const top = m.tiers[m.tiers.length - 1];
      m.progress = Math.min(1, v / top);
      let tier = -1;
      for (let i = 0; i < m.tiers.length; i++) if (v >= m.tiers[i]) tier = i;
      while (m.achieved < tier) {
        m.achieved++;
        events.push({ mission: m, tier: m.achieved, reward: m.reward[m.achieved], xp: m.xp[m.achieved] });
      }
    }
    for (const e of events) this.listeners.forEach((fn) => fn(e));
    return events;
  }

  serialize() {
    const out = { __counters: this.counters };
    for (const m of this.missions) out[m.id] = { achieved: m.achieved, value: m.value };
    return out;
  }
}

/** Progression du joueur : expérience, niveaux, déblocages. */
export class Progression {
  constructor(saved = {}) {
    this.xp = saved.xp ?? 0;
    this.medals = saved.medals ?? {};       // levelId -> {missionId: tier}
    this.unlocked = new Set(saved.unlocked ?? ['fr-villages', 'ter-3', 'freight-containers']);
  }
  get rank() { return Math.floor(Math.sqrt(this.xp / 100)) + 1; }
  addXp(n) { this.xp += n; }
  medal(levelId, missionId, tier) {
    (this.medals[levelId] ??= {});
    this.medals[levelId][missionId] = Math.max(this.medals[levelId][missionId] ?? -1, tier);
  }
  serialize() { return { xp: this.xp, medals: this.medals, unlocked: [...this.unlocked] }; }
}
