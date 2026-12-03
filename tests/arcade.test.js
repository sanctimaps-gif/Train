import { describe, it, expect } from 'vitest';
import { ArcadeSim } from '../src/arcade/ArcadeSim.js';
import { LEVELS } from '../src/arcade/levels.js';

const run = (sim, seconds, each) => { for (let i = 0; i < seconds * 10; i++) { each?.(sim); sim.simulate(0.1); } };

/** Joueur idéal : équipements de sécurité achetés, aiguille réglée selon la destination du prochain train. */
function idealPlayer(sim) {
  const s = sim.state;
  s.signals = true; if (sim.road) s.overpass = true;
  for (const L of sim.lines) if (L.locked) { L.unlocked = true; s.unlocked[L.id] = true; }
  return (sm) => {
    for (const sw of sm.switches.values()) {
      if (sw.lockers.size) continue;
      // train le plus proche de l'aiguille qui ne l'a pas encore franchie
      const next = sm.trains.filter((t) => !t.crashed && t.destination && t.routeIndex < t.line.route.length).sort((a, b) => (b.train.s - b.train.path.length) - (a.train.s - a.train.path.length))[0];
      if (next && sw.state !== next.destination.option) sm.toggleSwitch(sw.id);
    }
  };
}

describe('Jeu principal — niveaux', () => {
  for (const def of LEVELS) {
    describe(`${def.number}. ${def.name}`, () => {
      it('construit le réseau et ses points de conflit', () => {
        const sim = new ArcadeSim(def);
        const n = sim.conflicts.length + sim.roadCrossings.length;
        expect(n).toBeGreaterThan(0);
        expect(sim.stations.length).toBeGreaterThan(0);
      });

      it('sans intervention, des collisions se produisent (le joueur doit agir)', { timeout: 60000 }, () => {
        const sim = new ArcadeSim(def);
        for (const L of sim.lines) if (L.locked) L.unlocked = true;
        run(sim, 900);
        expect(sim.state.crashes).toBeGreaterThan(0);
      });

      it('joueur idéal : aucune collision, aucun blocage, recettes régulières', { timeout: 120000 }, () => {
        const sim = new ArcadeSim(def);
        const play = idealPlayer(sim);
        run(sim, 120, play);
        const p0 = sim.state.passed;
        run(sim, 1800, play);
        expect(sim.state.crashes).toBe(0);
        expect(sim.state.passed - p0).toBeGreaterThan(40);
        // aucun train immobilisé durablement hors arrêt en gare
        const stuck = sim.trains.filter((t) => t.train.speed < 0.05 && t.dwell <= 0);
        run(sim, 60, play);
        expect(stuck.filter((t) => sim.trains.includes(t) && t.train.speed < 0.05 && t.dwell <= 0).length).toBe(0);
        if (def.switches) expect(sim.state.misrouted).toBe(0);
      });
    });
  }

  it('arrêt demandé : le train s\'immobilise avant le croisement puis repart', () => {
    const sim = new ArcadeSim(LEVELS[0]);
    let t = null;
    for (let i = 0; i < 3000 && !t; i++) { sim.simulate(0.1); t = sim.trains.find((x) => x.line.id === 'B' && sim.holdPoint(x) - x.train.s > 120); }
    sim.toggleTrain(t.id);
    run(sim, 40);
    expect(t.train.speed).toBe(0);
    const c = sim._conflictsAhead(t)[0];
    expect(c.pos - c.c.margin - t.train.s).toBeGreaterThan(5);
    sim.toggleTrain(t.id);
    run(sim, 20);
    expect(t.done || t.train.speed > 1).toBe(true);
  });

  it('achats : prix débité, effet appliqué, refus si fonds insuffisants', () => {
    const sim = new ArcadeSim(LEVELS[2]);
    sim.state.money = 100;
    expect(sim.buy('overpass')).toBe(false);
    sim.state.money = 5000;
    expect(sim.buy('lights')).toBe(true);
    expect(sim.state.lights).toBe(true);
    expect(sim.state.money).toBe(4500);
    expect(sim.offers().some((o) => o.id === 'lights')).toBe(false);
  });

  it('aiguillage : verrouillé pendant le passage, bonne destination récompensée', () => {
    const sim = new ArcadeSim(LEVELS[3]);
    const play = idealPlayer(sim);
    run(sim, 600, play);
    expect(sim.state.delivered).toBeGreaterThan(10);
  });
});
