import { describe, it, expect } from 'vitest';
import { sampleLine } from './fixtures.js';
import { Interlocking } from '../src/rail/Interlocking.js';
import { RoutePath } from '../src/rail/RoutePath.js';
import { Train } from '../src/trains/Train.js';
import { Operations } from '../src/trains/Operations.js';
import { CONSISTS } from '../src/trains/RollingStockCatalog.js';
import { TrainPhysics, consistStats } from '../src/trains/TrainPhysics.js';
import { getStock } from '../src/trains/RollingStockCatalog.js';

function setup() {
  const line = sampleLine();
  const il = new Interlocking(line.network);
  const ops = new Operations({ network: line.network, interlocking: il, platforms: line.platforms, stations: line.stations });
  const pA = line.platforms.find((p) => p.id === 'A-1');
  const pC = line.platforms.find((p) => p.id === 'C-1');
  const mk = (consist, platform, dir) => {
    const path = new RoutePath([{ segment: platform.segment, dir }]);
    const c = CONSISTS[consist];
    const t = new Train({ id: consist, vehicles: c.vehicles, path, headS: 0, service: c.service });
    t.s = Math.min(path.length - 2, t.length + 5); t.layout();
    return t;
  };
  const t1 = mk('ter-3', pA, 1);
  const t2 = mk('freight-containers', pC, -1);
  ops.add(t1, [{ station: 'A', platforms: ['A-1'], dwell: 20 }, { station: 'B', platforms: ['B-1', 'B-2'], dwell: 25 }, { station: 'C', platforms: ['C-1'], dwell: 20 }, { station: 'B', platforms: ['B-1', 'B-2'], dwell: 25 }]);
  ops.add(t2, [{ station: 'C', platforms: ['C-1'], dwell: 30 }, { station: 'B', platforms: ['B-2', 'B-1'], dwell: 20 }, { station: 'A', platforms: ['A-1'], dwell: 30 }, { station: 'B', platforms: ['B-2', 'B-1'], dwell: 20 }]);
  return { line, il, ops, t1, t2 };
}

describe('Physique', () => {
  it('accélère progressivement et respecte la vitesse maxi', () => {
    const ph = new TrainPhysics(consistStats([getStock('emu-regional-cab'), getStock('emu-regional-mid'), getStock('emu-regional-cab')]));
    ph.throttle = 1;
    let maxA = 0;
    for (let i = 0; i < 6000; i++) { ph.step(0.05, 0); maxA = Math.max(maxA, ph.a); }
    expect(maxA).toBeLessThan(1.3);
    expect(ph.v).toBeLessThanOrEqual(160 / 3.6 * 1.021);
    expect(ph.v).toBeGreaterThan(120 / 3.6);
  });
});

describe('Exploitation de la ligne', () => {
  it('deux trains se croisent à la gare B sans conflit, pendant 2 h simulées', { timeout: 60000 }, () => {
    const { ops, t1, t2, line } = setup();
    const arrivals = [];
    t1.listeners.add((type, d) => type === 'arrived' && arrivals.push(['t1', d.station, d.platform]));
    t2.listeners.add((type, d) => type === 'arrived' && arrivals.push(['t2', d.station, d.platform]));
    const wheel0 = t1.vehicles[0].wheelAngle;
    const dt = 0.2;
    for (let i = 0; i < 36000; i++) {
      ops.update(dt);
      // aucun canton occupé par deux trains
      for (const seg of line.network.segments.values()) expect(seg.occupiedBy.size).toBeLessThanOrEqual(1);
      // les véhicules ne se chevauchent pas
      if (i % 50 === 0) {
        for (const t of [t1, t2]) {
          for (let k = 1; k < t.vehicles.length; k++) {
            const a = t.vehicles[k - 1], b = t.vehicles[k];
            expect(a.sFront - a.stock.length - b.sFront).toBeGreaterThanOrEqual(-1e-6);
          }
          expect(t.speed).toBeLessThanOrEqual(t.stats.maxSpeed * 1.03);
        }
        // distance physique entre les trains (sur le même canton impossible ci-dessus)
      }
    }
    expect(arrivals.filter((a) => a[0] === 't1').length).toBeGreaterThan(6);
    expect(arrivals.filter((a) => a[0] === 't2').length).toBeGreaterThan(4);
    // les deux quais de B sont utilisés (croisements)
    expect(new Set(arrivals.filter((a) => a[1] === 'B').map((a) => a[2])).size).toBe(2);
    expect(t1.vehicles[0].wheelAngle).not.toBe(wheel0);
  });

  it('les trains s\'arrêtent précisément au point d\'arrêt', { timeout: 30000 }, () => {
    const { ops, t1 } = setup();
    const errors = [];
    t1.listeners.add((type) => {
      if (type === 'arrived') {
        const svc = ops.services[0];
        errors.push(Math.abs(t1.s - svc.driver.stopS));
      }
    });
    for (let i = 0; i < 20000; i++) ops.update(0.1);
    expect(errors.length).toBeGreaterThan(1);
    for (const e of errors) expect(e).toBeLessThan(0.2);
  });

  it('les roues tournent proportionnellement à la distance', () => {
    const { t1 } = setup();
    const v = t1.vehicles[0];
    const a0 = v.wheelAngle;
    t1.advance(10);
    expect(v.wheelAngle - a0).toBeCloseTo(10 / v.stock.wheelRadius * (v.flipped ? -1 : 1), 6);
  });
});
