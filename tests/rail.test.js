import { describe, it, expect } from 'vitest';
import { TrackAlignment } from '../src/rail/TrackAlignment.js';

import { RoutePath } from '../src/rail/RoutePath.js';
import { Interlocking } from '../src/rail/Interlocking.js';
import { sampleLine } from './fixtures.js';

describe('TrackAlignment', () => {
  it('arc pur : rayon et angle exacts', () => {
    const a = new TrackAlignment({ x: 0, z: 0, heading: 0 }).arc(500, 90);
    const e = a.endState();
    expect(e.x).toBeCloseTo(500, 1);
    expect(e.z).toBeCloseTo(500, 1);
    expect(e.heading).toBeCloseTo(Math.PI / 2, 4);
  });
  it('courbe avec clothoïdes : déviation totale respectée, courbure continue', () => {
    const a = new TrackAlignment({ x: 0, z: 0, heading: 0 }).straight(100).curve(400, 45, 60).straight(100);
    expect(a.endState().heading).toBeCloseTo(Math.PI / 4, 3);
    let prev = a.planAt(0).curvature;
    for (let s = 0; s <= a.length; s += 1) {
      const k = a.planAt(s).curvature;
      expect(Math.abs(k - prev)).toBeLessThan(1 / 400 / 30); // pas de saut de courbure
      prev = k;
    }
  });
  it('position et tangente continues (pas de discontinuité)', () => {
    const a = new TrackAlignment({ x: 0, z: 0, heading: 0.3 }).straight(50).curve(300, -60, 40).straight(80).curve(600, 30);
    let p = a.planAt(0);
    for (let s = 0.1; s <= a.length; s += 0.1) {
      const q = a.planAt(s);
      expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.1001);
      expect(Math.abs(q.heading - p.heading)).toBeLessThan(0.001);
      p = q;
    }
  });
  it('profil en long continu en altitude et en pente', () => {
    const a = new TrackAlignment({ x: 0, z: 0, heading: 0 }).straight(2000);
    a.setProfile([{ s: 0, h: 0 }, { s: 800, h: 12 }, { s: 1400, h: 4 }, { s: 2000, h: 4 }], 200);
    let h = a.elevationAt(0), g = a.gradeAt(1);
    for (let s = 1; s < 2000; s += 1) {
      const h2 = a.elevationAt(s), g2 = a.gradeAt(s);
      expect(Math.abs(h2 - h)).toBeLessThan(0.02);
      expect(Math.abs(g2 - g)).toBeLessThan(0.002);
      h = h2; g = g2;
    }
  });
  it('dévers dirigé vers le centre de la courbe', () => {
    const a = new TrackAlignment({ x: 0, z: 0, heading: 0 }).arc(300, 45);
    const f = a.frameAt(100);
    // k > 0 : centre du côté N = (-sin, 0, cos) ; up doit pencher vers N
    const N = [-Math.sin(f.heading), 0, Math.cos(f.heading)];
    expect(f.up[0] * N[0] + f.up[2] * N[2]).toBeGreaterThan(0.01);
  });
});

describe('LineBuilder + réseau', () => {
  it('construit un réseau sans rupture géométrique', () => {
    const line = sampleLine();
    expect(line.network.validate()).toEqual([]);
    expect(line.platforms.length).toBe(4);
  });
  it("l'aiguillage dirige vers la bonne branche", () => {
    const line = sampleLine();
    const { network } = line;
    const swA = network.nodes.get('sw-B-a');
    const trunk = swA.trunk.segment;
    network.setSwitch(swA, 0);
    expect(network.next(trunk, 'end').segment.alignment).toBe(line.main);
    network.setSwitch(swA, 1);
    expect(network.next(trunk, 'end').segment.id).toBe('loop-B-in');
  });
  it('itinéraire vers la voie d\'évitement et vérification des aiguilles', () => {
    const line = sampleLine();
    const il = new Interlocking(line.network);
    const first = line.mainSegments[0];
    const loopPl = line.network.segments.get('loop-B-platform');
    const fakeTrain = { id: 't', headLocation: () => ({ segment: first, local: 10, dir: 1 }) };
    const r = il.request(fakeTrain, [{ segment: loopPl }]);
    expect(r).not.toBeNull();
    expect(line.network.nodes.get('sw-B-a').state).toBe(1);
    expect(line.network.nodes.get('sw-B-a').lockedBy).toBe(fakeTrain);
    // un second train ne peut pas obtenir un itinéraire conflictuel
    const other = { id: 'u', headLocation: () => ({ segment: first, local: 5, dir: 1 }) };
    expect(il.request(other, [{ segment: loopPl }])).toBeNull();
    // une aiguille verrouillée ne peut pas être manœuvrée par un autre
    expect(line.network.setSwitch(line.network.nodes.get('sw-B-a'), 0, other)).toBe(false);
  });
  it('RoutePath : chemin continu au travers de l\'aiguillage', () => {
    const line = sampleLine();
    const route = line.network.findRoute(line.mainSegments[0], 1, line.network.segments.get('loop-B-platform'));
    const path = new RoutePath(route.pieces);
    let prev = path.frameAt(0).position;
    for (let s = 0.5; s < path.length; s += 0.5) {
      const p = path.frameAt(s).position;
      expect(Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2])).toBeLessThan(0.52);
      prev = p;
    }
    const rev = path.reversed();
    const a = path.frameAt(100), b = rev.frameAt(rev.length - 100);
    expect(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2])).toBeLessThan(1e-6);
    expect(a.tangent[0] * b.tangent[0] + a.tangent[2] * b.tangent[2]).toBeLessThan(-0.99);
  });
});
