// Poste d'aiguillage simplifié (enclenchements) :
//  - un itinéraire n'est accordé que si tous ses cantons sont libres et non réservés ;
//  - les aiguilles sont positionnées PUIS verrouillées avant l'ouverture du signal ;
//  - une aiguille ne peut pas être manœuvrée sous un train ;
//  - les cantons sont libérés au fur et à mesure que la queue du train les quitte.

import { RoutePath } from './RoutePath.js';

export class Interlocking {
  constructor(network) {
    this.network = network;
    this.routes = new Map(); // train -> {segments:Set, switches:[]}
    this.log = [];
  }

  isFreeFor(segment, train) {
    if (segment.reservedBy && segment.reservedBy !== train) return false;
    for (const t of segment.occupiedBy) if (t !== train) return false;
    return true;
  }

  /**
   * Demande un itinéraire depuis la tête du train vers l'un des segments cibles.
   * @returns {{path: RoutePath, target}|null}
   */
  request(train, targets) {
    const head = train.headLocation();
    for (const target of targets) {
      const route = this.network.findRoute(head.segment, head.dir, target.segment, (seg) => this.isFreeFor(seg, train));
      if (!route) continue;
      // contrôle des aiguilles : position correcte ou manœuvrable
      const ok = route.switches.every(({ node, state }) => node.state === state || (!node.lockedBy || node.lockedBy === train));
      if (!ok) continue;
      // positionnement des aiguilles (refus si une aiguille est occupée)
      let allSet = true;
      for (const { node, state } of route.switches) {
        if (!this.network.setSwitch(node, state, train)) { allSet = false; break; }
      }
      if (!allSet) continue;
      // vérification finale : l'itinéraire effectivement suivi par les aiguilles
      // correspond à celui demandé
      if (!this.verify(route)) { this.log.push(`Vérification d'itinéraire échouée pour ${train.id}`); continue; }
      const segs = new Set(route.pieces.map((p) => p.segment));
      for (const s of segs) s.reservedBy = train;
      for (const { node } of route.switches) node.lockedBy = train;
      const prev = this.routes.get(train);
      if (prev) { for (const sg of prev.segments) segs.add(sg); }
      const sw = new Set([...(prev?.switches ?? []), ...route.switches.map((x) => x.node)]);
      this.routes.set(train, { segments: segs, switches: [...sw] });
      // chemin à partir de la tête
      const full = new RoutePath(route.pieces.map((p) => ({ segment: p.segment, dir: p.dir })));
      const startS = full.find(head.segment, head.local) ?? 0;
      const path = full.slice(startS, full.length);
      return { path, target, route };
    }
    return null;
  }

  /** Reparcourt le graphe en suivant les aiguilles : doit retrouver les mêmes pièces. */
  verify(route) {
    for (let i = 0; i < route.pieces.length - 1; i++) {
      const p = route.pieces[i];
      const nx = this.network.next(p.segment, p.dir > 0 ? 'end' : 'start');
      if (!nx || nx.segment !== route.pieces[i + 1].segment || nx.dir !== route.pieces[i + 1].dir || nx.trailMismatch) return false;
    }
    return true;
  }

  /** Met à jour occupation et libérations (appelé à chaque pas de simulation). */
  update(trains) {
    for (const seg of this.network.segments.values()) seg.occupiedBy.clear();
    for (const t of trains) {
      const covered = t.coveredSegments();
      for (const seg of covered) seg.occupiedBy.add(t);
      const r = this.routes.get(t);
      if (!r) continue;
      // libération des cantons dégagés situés derrière la queue
      const ahead = t.path.segmentsBetween(t.tailS, t.path.length);
      for (const seg of [...r.segments]) {
        if (!covered.has(seg) && !ahead.has(seg)) {
          if (seg.reservedBy === t) seg.reservedBy = null;
          r.segments.delete(seg);
        }
      }
      for (const node of [...r.switches]) {
        if (!node.links.some((l) => r.segments.has(l.segment))) {
          if (node.lockedBy === t) node.lockedBy = null;
          r.switches.splice(r.switches.indexOf(node), 1);
        }
      }
    }
  }

  /** Libère tout ce que le train a réservé sauf les cantons qu'il occupe. */
  releaseAhead(train) {
    const r = this.routes.get(train);
    if (!r) return;
    for (const seg of r.segments) if (!seg.occupiedBy.has(train) && seg.reservedBy === train) seg.reservedBy = null;
    for (const n of r.switches) if (n.lockedBy === train) n.lockedBy = null;
    this.routes.delete(train);
  }
}
