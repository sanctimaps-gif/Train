// Graphe du réseau ferré : tronçons (segments) reliés par des nœuds.
// Un nœud peut être une simple jonction, un heurtoir ou un aiguillage.
// Un aiguillage possède une branche "tronc" et deux branches déviées ;
// sa position n'est modifiable que si la zone d'aiguille est libre.

export class TrackSegment {
  /**
   * @param {string} id
   * @param {import('./TrackAlignment.js').TrackAlignment} alignment
   * @param {number} s0 début sur l'alignement
   * @param {number} s1 fin sur l'alignement
   */
  constructor(id, alignment, s0, s1, props = {}) {
    this.id = id;
    this.alignment = alignment;
    this.s0 = s0; this.s1 = s1;
    this.length = s1 - s0;
    this.startNode = null; this.endNode = null;
    this.speedLimit = props.speedLimit ?? 160 / 3.6;      // m/s
    this.electrified = props.electrified ?? true;
    this.zones = props.zones ?? [];  // {from,to,type:'viaduct'|'tunnel'|'station'...} en coordonnées locales
    this.occupiedBy = new Set();
    this.reservedBy = null;
  }
  frameAt(localS, out) { return this.alignment.frameAt(this.s0 + localS, out); }
  planAt(localS, out) { return this.alignment.planAt(this.s0 + localS, out); }
  elevationAt(localS) { return this.alignment.elevationAt(this.s0 + localS); }
  curvatureAt(localS) { return this.alignment.planAt(this.s0 + localS).curvature; }
}

export class TrackNode {
  constructor(id, type = 'junction') {
    this.id = id;
    this.type = type;          // 'junction' | 'switch' | 'buffer'
    this.links = [];           // {segment, end:'start'|'end'}
    this.trunk = null;         // aiguillage : lien tronc
    this.branches = [];        // aiguillage : [lien droit, lien dévié]
    this.state = 0;            // aiguillage : index de branche active
    this.lockedBy = null;      // itinéraire qui verrouille l'aiguille
    this.listeners = new Set();
  }
  get isSwitch() { return this.type === 'switch'; }
}

export class TrackNetwork {
  constructor() {
    this.segments = new Map();
    this.nodes = new Map();
  }

  addSegment(seg) { this.segments.set(seg.id, seg); return seg; }

  node(id, type) {
    let n = this.nodes.get(id);
    if (!n) { n = new TrackNode(id, type); this.nodes.set(id, n); }
    else if (type) n.type = type;
    return n;
  }

  /** Relie l'extrémité d'un segment à un nœud. */
  attach(nodeId, segment, end, role) {
    const n = this.node(nodeId);
    const link = { segment, end };
    n.links.push(link);
    if (end === 'start') segment.startNode = n; else segment.endNode = n;
    if (role === 'trunk') n.trunk = link;
    else if (role === 'branch') n.branches.push(link);
    return n;
  }

  /** Position monde de l'extrémité d'un segment. */
  endPosition(segment, end) {
    const f = segment.frameAt(end === 'start' ? 0 : segment.length);
    return f.position;
  }

  /**
   * Segment suivant en sortant de `segment` par l'extrémité `end`.
   * Pour un aiguillage pris en pointe, respecte la position de l'aiguille.
   * Pour un aiguillage pris en talon, renvoie le tronc (et signale si
   * l'aiguille est mal positionnée : `trailMismatch`).
   */
  next(segment, end) {
    const node = end === 'start' ? segment.startNode : segment.endNode;
    if (!node) return null;
    let link = null; let trailMismatch = false;
    if (node.isSwitch) {
      if (node.trunk.segment === segment && node.trunk.end === end) {
        link = node.branches[node.state];
      } else {
        const bi = node.branches.findIndex((b) => b.segment === segment && b.end === end);
        trailMismatch = bi !== node.state;
        link = node.trunk;
      }
    } else {
      link = node.links.find((l) => !(l.segment === segment && l.end === end)) || null;
    }
    if (!link) return null;
    // on entre dans le segment suivant par l'extrémité du lien ; on ressort par l'autre
    return { segment: link.segment, dir: link.end === 'start' ? 1 : -1, node, trailMismatch };
  }

  /** Toutes les continuations possibles (pour la recherche d'itinéraire). */
  options(segment, end) {
    const node = end === 'start' ? segment.startNode : segment.endNode;
    if (!node) return [];
    const mk = (link, state) => ({ segment: link.segment, dir: link.end === 'start' ? 1 : -1, node, state });
    if (node.isSwitch) {
      if (node.trunk.segment === segment && node.trunk.end === end) return node.branches.map((b, i) => mk(b, i));
      const bi = node.branches.findIndex((b) => b.segment === segment && b.end === end);
      return [mk(node.trunk, bi)];
    }
    return node.links.filter((l) => !(l.segment === segment && l.end === end)).map((l) => mk(l, null));
  }

  /**
   * Recherche d'itinéraire (largeur d'abord) depuis (segment, dir) jusqu'au segment cible.
   * Retourne la liste des pièces {segment, dir} et les positions d'aiguilles requises.
   */
  findRoute(fromSeg, fromDir, toSeg, filter = () => true) {
    const key = (s, d) => s.id + (d > 0 ? '+' : '-');
    const start = { segment: fromSeg, dir: fromDir, prev: null, sw: null };
    const queue = [start];
    const seen = new Set([key(fromSeg, fromDir)]);
    while (queue.length) {
      const cur = queue.shift();
      if (cur.segment === toSeg && cur !== start) return this._unwind(cur);
      if (cur.segment === toSeg && fromSeg === toSeg) return this._unwind(cur);
      const exitEnd = cur.dir > 0 ? 'end' : 'start';
      for (const o of this.options(cur.segment, exitEnd)) {
        const k = key(o.segment, o.dir);
        if (seen.has(k) || !filter(o.segment)) continue;
        seen.add(k);
        queue.push({ segment: o.segment, dir: o.dir, prev: cur, sw: o.node.isSwitch ? { node: o.node, state: o.state } : null });
      }
    }
    return null;
  }

  _unwind(last) {
    const pieces = []; const switches = [];
    for (let c = last; c; c = c.prev) {
      pieces.unshift({ segment: c.segment, dir: c.dir });
      if (c.sw) switches.unshift(c.sw);
    }
    return { pieces, switches };
  }

  /** Change la position d'un aiguillage si la sécurité le permet. */
  setSwitch(node, state, owner = null) {
    if (!node.isSwitch) return false;
    if (node.state === state) return true;
    if (node.lockedBy && node.lockedBy !== owner) return false;
    // zone d'aiguille occupée : interdit de manœuvrer
    for (const l of node.links) if (l.segment.occupiedBy.size > 0) return false;
    node.state = state;
    node.listeners.forEach((fn) => fn(node));
    return true;
  }

  /** Vérification géométrique : chaque nœud relie des extrémités coïncidentes et tangentes. */
  validate(tolerance = 0.02) {
    const errors = [];
    for (const n of this.nodes.values()) {
      if (n.links.length < 2) continue;
      const ref = n.trunk ?? n.links[0];
      const others = n.links.filter((l) => l !== ref);
      const p0 = this.endPosition(ref.segment, ref.end);
      for (const l of others) {
        const p = this.endPosition(l.segment, l.end);
        const d = Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]);
        if (d > tolerance) errors.push(`Nœud ${n.id}: écart de ${d.toFixed(3)} m entre ${ref.segment.id} et ${l.segment.id}`);
      }
      // tangentes : colinéaires (même sens ou opposé selon l'extrémité)
      const t = (l) => { const f = l.segment.frameAt(l.end === 'start' ? 0 : l.segment.length); const s = l.end === 'start' ? 1 : -1; return f.tangent.map((v) => v * s); };
      const t0 = t(ref);
      for (const l of others) {
        const t1 = t(l);
        const dot = t0[0] * t1[0] + t0[1] * t1[1] + t0[2] * t1[2];
        if (dot > -0.995) errors.push(`Nœud ${n.id}: rupture de tangente (${Math.acos(Math.max(-1, -dot)) * 180 / Math.PI}°) ${ref.segment.id}/${l.segment.id}`);
      }
      if (n.isSwitch && (!n.trunk || n.branches.length !== 2)) errors.push(`Aiguillage ${n.id} incomplet`);
    }
    return errors;
  }
}
