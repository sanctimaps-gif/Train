import { describe, it, expect } from 'vitest';
import { Economy, PassengerDemand } from '../src/game/Economy.js';
import { MissionTracker } from '../src/game/Missions.js';
import { SaveSystem } from '../src/game/SaveSystem.js';
import { Store, PaymentProvider } from '../src/game/Store.js';
import { LEVELS } from '../src/levels/LevelRegistry.js';

class MemStorage { constructor() { this.m = new Map(); } getItem(k) { return this.m.get(k) ?? null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } key(i) { return [...this.m.keys()][i]; } get length() { return this.m.size; } }

describe('Économie', () => {
  it('recettes et coûts cohérents', () => {
    const e = new Economy({ money: 1000, trackKm: 5, stations: 3 });
    e.passengerTrip(10, 2, 0);
    expect(e.money).toBeCloseTo(1000 + 10 * 2 * 0.16);
    e.operatingCosts(1, 0);
    expect(e.money).toBeLessThan(1000);
    expect(e.spend(1e9, 'trop cher')).toBe(false);
  });
  it('demande voyageurs en pointe supérieure à la nuit', () => {
    expect(PassengerDemand.hourFactor(8)).toBeGreaterThan(PassengerDemand.hourFactor(3) * 5);
  });
});

describe('Missions', () => {
  it('paliers bronze/argent/or attribués une seule fois', () => {
    const mt = new MissionTracker([{ id: 'p', type: 'passengers', tiers: [10, 20, 30], reward: [1, 2, 3], xp: [1, 1, 1] }]);
    const game = { economy: { totals: { passengers: 25 }, profit: 0 }, services: [] };
    const ev = mt.evaluate(game);
    expect(ev.map((e) => e.tier)).toEqual([0, 1]);
    expect(mt.evaluate(game)).toEqual([]);
  });
});

describe('Sauvegardes', () => {
  it('aller-retour exact et récupération après corruption', () => {
    const st = new MemStorage();
    const s = new SaveSystem(st);
    expect(s.save('a', { x: 1, money: 5 })).toBe(true);
    expect(s.save('a', { x: 2, money: 6 })).toBe(true);
    expect(s.load('a').data.x).toBe(2);
    // corruption de l'emplacement principal -> copie de secours
    st.setItem('railway-empire-3d:slot:a', st.getItem('railway-empire-3d:slot:a').replace('"x\\":2', '"x\\":9'));
    const r = s.load('a');
    expect(r.recovered).toBe(true);
    expect(r.data.x).toBe(1);
  });
});

describe('Extensions', () => {
  it('aucun déverrouillage sans paiement validé', async () => {
    const store = new Store();
    const res = await store.buy('alpes');
    expect(res.ok).toBe(false);
    expect(store.owns('alpes')).toBe(false);
  });
  it('déverrouillage uniquement avec reçu vérifié', async () => {
    class P extends PaymentProvider { get available() { return true; } async purchase() { return { ok: true, receipt: 'r1' }; } async verify(_, r) { return r === 'ok'; } }
    const store = new Store({ provider: new P() });
    expect((await store.buy('alpes')).ok).toBe(false);
    expect(store.owns('alpes')).toBe(false);
  });
});

describe('Niveaux', () => {
  it('60 niveaux uniques, numérotés de 1 à 60', () => {
    expect(LEVELS.length).toBe(60);
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(60);
    expect(LEVELS.map((l) => l.number)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
  });
});
