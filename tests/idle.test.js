import { describe, it, expect } from 'vitest';
import { IdleGame, fmt, F, travelTime, travelPos, OFFLINE_CAP_H, BOOST_MINUTES, BOOST_COOLDOWN_MIN } from '../src/idle/IdleGame.js';
import { REGIONS, regionById } from '../src/idle/regions.js';

const vallee = regionById('vallee');

/** Joueur glouton : encaisse toutes les 15 s, réclame les quêtes, achète l'offre la moins chère (priorité aux quêtes). */
function bot(g, maxSeconds) {
  let t = 0;
  while (!g.completed && t < maxSeconds) {
    g.update(1); t++;
    if (t % 15 === 0) for (const r of g.routes) g.collect(r.def.id);
    for (const q of g.currentQuests) if (q.done && !q.claimed) g.claim(q.id);
    const offers = g.routes.flatMap((r) => g.offers(r.def.id).map((o) => ({ ...o, r: r.def.id })));
    const want = g.currentQuests.filter((x) => !x.done && x.route).map((x) => x.route);
    offers.sort((a, b) => (want.includes(b.r) - want.includes(a.r)) * 1e3 || a.price - b.price);
    const o = offers[0];
    if (o && g.money >= o.price) g.buy(o.r, o.id);
  }
  return t;
}

describe('Jeu principal — formules', () => {
  it('format des montants', () => {
    expect(fmt(950)).toBe('950');
    expect(fmt(1500)).toMatch(/^1,50 ?k$/);
    expect(fmt(2.5e6)).toMatch(/M$/);
    expect(fmt(3e9)).toMatch(/Md$/);
  });

  it('paliers : la recette double tous les 10 niveaux de la station de livraison', () => {
    expect(F.unloadMult(10) / F.unloadMult(9)).toBeGreaterThan(2);
    expect(F.unloadMult(5) / F.unloadMult(4)).toBeLessThan(1.3);
  });

  it('trajet : position continue, arrivée à la longueur exacte', () => {
    const L = 150, v = 9, T = travelTime(L, v);
    expect(travelPos(L, v, 0)).toBe(0);
    expect(travelPos(L, v, T)).toBeCloseTo(L, 5);
    let prev = 0;
    for (let t = 0; t <= T; t += T / 50) { const s = travelPos(L, v, t); expect(s).toBeGreaterThanOrEqual(prev - 1e-9); prev = s; }
  });
});

describe('Jeu principal — partie', () => {
  it('un train fait le cycle chargement → aller → livraison → retour et rapporte', () => {
    const g = new IdleGame(vallee);
    const r = g.routes[0];
    const seen = new Set();
    for (let i = 0; i < 1200 && r.unload.cash === 0; i++) { g.update(0.1); seen.add(r.trains[0].phase); }
    expect([...seen]).toEqual(expect.arrayContaining(['load', 'go', 'unload']));
    expect(r.unload.cash).toBeCloseTo(g.tripIncome(r), 6);
    const m = g.money;
    expect(g.collect('charbon')).toBeGreaterThan(0);
    expect(g.money).toBeGreaterThan(m);
    expect(r.unload.cash).toBe(0);
  });

  it('achat : prix débité, niveau augmenté, refus si fonds insuffisants', () => {
    const g = new IdleGame(vallee);
    g.money = 0;
    expect(g.buy('charbon', 'unload')).toBe(false);
    g.money = 1000;
    const price = g.offers('charbon').find((o) => o.id === 'unload').price;
    expect(g.buy('charbon', 'unload')).toBe(true);
    expect(g.money).toBeCloseTo(1000 - price, 6);
    expect(g.routes[0].unload.level).toBe(2);
    expect(g.offers('voyageurs')).toEqual([expect.objectContaining({ id: 'unlock' })]);
  });

  it('chef de gare : encaissement automatique', () => {
    const g = new IdleGame(vallee);
    g.money = 1e6; g.buy('charbon', 'manager');
    const m = g.money;
    for (let i = 0; i < 600; i++) g.update(0.1);
    expect(g.routes[0].unload.cash).toBe(0);
    expect(g.money).toBeGreaterThan(m);
  });

  it('les caisses non encaissées sont plafonnées', () => {
    const g = new IdleGame(vallee);
    for (let i = 0; i < 3600; i++) g.update(1);
    expect(g.routes[0].unload.cash).toBeCloseTo(g.cashCap(g.routes[0]), 6);
  });

  it('bonus ×2 : durée puis temps de recharge', () => {
    const g = new IdleGame(vallee);
    const base = g.tripIncome(g.routes[0]);
    expect(g.startBoost()).toBe(true);
    expect(g.tripIncome(g.routes[0])).toBeCloseTo(base * 2, 6);
    expect(g.startBoost()).toBe(false);
    g.update(BOOST_MINUTES * 60 + 1);
    expect(g.boostActive).toBe(false);
    expect(g.boostReady).toBe(false);
    g.update((BOOST_COOLDOWN_MIN - BOOST_MINUTES) * 60);
    expect(g.boostReady).toBe(true);
  });

  it(`gains hors ligne plafonnés à ${OFFLINE_CAP_H} h, 40 % sans chef de gare`, () => {
    const g = new IdleGame(vallee);
    const a = g.offlineEarnings(10 * 3600);
    expect(a.seconds).toBe(OFFLINE_CAP_H * 3600);
    const full = g.rate(g.routes[0]) * OFFLINE_CAP_H * 3600;
    expect(a.amount).toBeCloseTo(full * 0.4, 3);
    g.money = 1e6; g.buy('charbon', 'manager');
    expect(g.offlineEarnings(3600).amount).toBeCloseTo(g.rate(g.routes[0]) * 3600, 3);
  });

  it('sauvegarde puis reprise à l\'identique', () => {
    const g = new IdleGame(vallee);
    g.money = 1e5;
    g.buy('voyageurs', 'unlock'); g.buy('charbon', 'addTrain'); g.buyMany('charbon', 'load', 5);
    for (let i = 0; i < 300; i++) g.update(0.5);
    const s = JSON.parse(JSON.stringify(g.serialize()));
    const h = new IdleGame(vallee, s);
    expect(h.money).toBe(g.money);
    expect(h.routes.map((r) => [r.unlocked, r.load.level, r.trains.length])).toEqual(g.routes.map((r) => [r.unlocked, r.load.level, r.trains.length]));
    expect(h.totalRate).toBeCloseTo(g.totalRate, 6);
    expect(h.phase).toBe(g.phase);
  });

  it('quêtes : une phase se termine quand ses trois quêtes sont réclamées', () => {
    const g = new IdleGame(vallee);
    expect(g.currentQuests).toHaveLength(3);
    expect(g.claim(g.currentQuests[0].id)).toBe(false); // pas encore faite
    g.departures = 1000; g.money = 1e6;
    g.buyMany('charbon', 'unload', 10); g.buy('charbon', 'addTrain');
    for (const q of g.currentQuests) expect(g.claim(q.id)).toBe(true);
    expect(g.phase).toBe(1);
  });
});

describe('Jeu principal — équilibrage (joueur glouton)', () => {
  for (const region of REGIONS) {
    it(`${region.number}. ${region.name} : terminable en 30 min à 3 h de jeu actif`, { timeout: 120000 }, () => {
      const g = new IdleGame(region);
      const t = bot(g, 4 * 3600);
      expect(g.completed).toBe(true);
      expect(t).toBeGreaterThan(30 * 60);
      expect(t).toBeLessThan(3 * 3600);
    });
  }
});
