// Chemin continu formé de pièces de segments parcourues dans un sens donné.
// Les véhicules d'un train sont positionnés par abscisse curviligne sur ce
// chemin : ils suivent donc exactement la voie, y compris au travers des
// aiguillages, et ne peuvent pas se chevaucher.

export class RoutePath {
  /** @param {{segment, dir:1|-1, a?:number, b?:number}[]} pieces */
  constructor(pieces = []) {
    this.pieces = [];
    this.length = 0;
    for (const p of pieces) this.push(p);
  }

  push({ segment, dir, a, b }) {
    const from = a ?? (dir > 0 ? 0 : segment.length);
    const to = b ?? (dir > 0 ? segment.length : 0);
    const len = Math.abs(to - from);
    this.pieces.push({ segment, dir, a: from, b: to, offset: this.length, length: len });
    this.length += len;
    return this;
  }

  _find(s) {
    const ps = this.pieces;
    let lo = 0, hi = ps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ps[mid].offset <= s) lo = mid; else hi = mid - 1;
    }
    return ps[lo];
  }

  /** Localise l'abscisse s : segment, abscisse locale, sens. */
  locate(s) {
    const p = this._find(Math.min(this.length, Math.max(0, s)));
    const u = Math.min(p.length, Math.max(0, s - p.offset));
    return { piece: p, segment: p.segment, local: p.a + p.dir * u, dir: p.dir };
  }

  /** Repère orienté dans le sens de parcours du chemin. */
  frameAt(s, out = {}) {
    const { segment, local, dir } = this.locate(s);
    const f = segment.frameAt(local, out);
    if (dir < 0) {
      f.tangent = f.tangent.map((v) => -v);
      f.right = f.right.map((v) => -v);
      f.curvature = -f.curvature;
      f.grade = -f.grade;
    }
    f.segment = segment;
    return f;
  }

  speedLimitAt(s) { return this.locate(s).segment.speedLimit; }

  /** Chemin inversé (pour le rebroussement d'un train réversible). */
  reversed() {
    const r = new RoutePath();
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      r.push({ segment: p.segment, dir: -p.dir, a: p.b, b: p.a });
    }
    return r;
  }

  /** Sous-chemin [s0, s1]. */
  slice(s0, s1) {
    const r = new RoutePath();
    for (const p of this.pieces) {
      const lo = Math.max(s0, p.offset), hi = Math.min(s1, p.offset + p.length);
      if (hi - lo <= 1e-6) continue;
      r.push({ segment: p.segment, dir: p.dir, a: p.a + p.dir * (lo - p.offset), b: p.a + p.dir * (hi - p.offset) });
    }
    return r;
  }

  /** Concatène un autre chemin (doit commencer là où celui-ci finit). */
  concat(other) {
    const r = new RoutePath();
    for (const p of this.pieces) r.push(p);
    for (const p of other.pieces) {
      const last = r.pieces[r.pieces.length - 1];
      // fusion de pièces contiguës sur un même segment
      if (last && last.segment === p.segment && last.dir === p.dir && Math.abs(last.b - p.a) < 1e-6) {
        last.b = p.b; last.length += p.length; r.length += p.length;
      } else r.push(p);
    }
    return r;
  }

  /** Abscisse de chemin correspondant à (segment, abscisse locale), ou null. */
  find(segment, local) {
    for (const p of this.pieces) {
      if (p.segment !== segment) continue;
      const u = (local - p.a) * p.dir;
      if (u >= -1e-6 && u <= p.length + 1e-6) return p.offset + u;
    }
    return null;
  }

  segmentsBetween(s0, s1) {
    const set = new Set();
    for (const p of this.pieces) if (p.offset < s1 && p.offset + p.length > s0) set.add(p.segment);
    return set;
  }
}
