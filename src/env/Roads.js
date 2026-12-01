// Routes : tracé lissé (Catmull-Rom), profil en long lissé sur le terrain
// naturel, raccordé au niveau du rail aux passages à niveau ; découpe du
// terrain (chaussée + accotements), ruban de chaussée texturé avec
// marquage, voies de circulation pour le trafic.

import * as THREE from 'three';
import { clamp, smoothstep, lerp } from '../core/math/noise.js';

export class Road {
  /**
   * @param {string} id
   * @param {[number,number][]} controlPoints points de passage (x, z)
   * @param {{width?:number, fixed?:{x:number,z:number,h:number,radius:number}[]}} opts
   */
  constructor(id, controlPoints, opts = {}) {
    this.id = id;
    this.width = opts.width ?? 6;
    const curve = new THREE.CatmullRomCurve3(controlPoints.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const len = curve.getLength();
    const n = Math.max(2, Math.ceil(len / 4));
    this.points = curve.getSpacedPoints(n).map((p) => [p.x, p.z]);
    this.fixed = opts.fixed ?? [];
    this.cell = 20;
    this.hash = new Map();
    this.cum = [0];
    for (let i = 1; i < this.points.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.points[i][0] - this.points[i - 1][0], this.points[i][1] - this.points[i - 1][1]));
    this.length = this.cum[this.cum.length - 1];
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    this.points.forEach(([x, z], i) => {
      const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
      if (!this.hash.has(k)) this.hash.set(k, []);
      this.hash.get(k).push(i);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    });
    this.bbox = [minX - 20, minZ - 20, maxX + 20, maxZ + 20];
    this.heights = null;
  }

  /** Calcule le profil en long à partir du terrain naturel (avant découpe). */
  computeProfile(naturalFn) {
    const raw = this.points.map(([x, z]) => naturalFn(x, z));
    // lissage (moyenne glissante sur ~60 m) puis contraintes ponctuelles
    const k = 15;
    let h = raw.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - k); j <= Math.min(raw.length - 1, i + k); j++) { s += raw[j]; c++; } return s / c; });
    for (const f of this.fixed) {
      h = h.map((v, i) => {
        const d = Math.hypot(this.points[i][0] - f.x, this.points[i][1] - f.z);
        return lerp(v, f.h, smoothstep(f.radius, f.radius * 0.25, d));
      });
    }
    // remblai minimal au-dessus de l'eau éventuelle
    this.heights = h;
  }

  intersects(x0, z0, x1, z1) { const b = this.bbox; return !(x1 < b[0] || x0 > b[2] || z1 < b[1] || z0 > b[3]); }

  /** Point le plus proche : distance, hauteur de chaussée, abscisse. */
  nearest(x, z, radius = 30) {
    if (x < this.bbox[0] - radius || x > this.bbox[2] + radius || z < this.bbox[1] - radius || z > this.bbox[3] + radius) return null;
    const r = Math.ceil(radius / this.cell);
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    let best = null, bd = radius * radius;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const list = this.hash.get(`${cx + i},${cz + j}`);
      if (!list) continue;
      for (const idx of list) {
        for (const k of [idx, idx + 1]) {
          if (k <= 0 || k >= this.points.length) continue;
          const [ax, az] = this.points[k - 1], [bx, bz] = this.points[k];
          const dx = bx - ax, dz = bz - az;
          const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          const px = ax + dx * t - x, pz = az + dz * t - z;
          const d2 = px * px + pz * pz;
          if (d2 < bd) { bd = d2; best = { i: k - 1, t }; }
        }
      }
    }
    if (!best) return null;
    const h = this.heights ? lerp(this.heights[best.i], this.heights[best.i + 1], best.t) : 0;
    return { d: Math.sqrt(bd), h, s: this.cum[best.i] + best.t * (this.cum[best.i + 1] - this.cum[best.i]) };
  }

  /** Découpe du terrain : chaussée à niveau, accotements en pente douce. */
  carve(x, z, h) {
    if (!this.heights) return h;
    const n = this.nearest(x, z, this.width / 2 + 14);
    if (!n) return h;
    const half = this.width / 2 + 1.2;
    const road = n.h - 0.12;
    if (n.d < half) return road;
    const t = smoothstep(half + 12, half, n.d);
    return lerp(h, road + (h - road) * 0.2, t);
  }

  /** Échantillon le long de la route (position, direction). */
  sample(s, lateral = 0) {
    s = clamp(s, 0, this.length);
    let i = 0;
    let lo = 0, hi = this.cum.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[m] <= s) lo = m; else hi = m - 1; }
    i = Math.min(lo, this.points.length - 2);
    const t = (s - this.cum[i]) / (this.cum[i + 1] - this.cum[i] || 1);
    const [ax, az] = this.points[i], [bx, bz] = this.points[i + 1];
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    const x = lerp(ax, bx, t) + nx * lateral, z = lerp(az, bz, t) + nz * lateral;
    const h = this.heights ? lerp(this.heights[i], this.heights[i + 1], t) : 0;
    return { x, z, h, dir: new THREE.Vector3(dx / l, 0, dz / l), heading: Math.atan2(dz, dx) };
  }

  /** Maillage de la chaussée (posé sur le profil, avec marquage central). */
  buildMesh(asphalt, marking) {
    const pos = [], uv = [], idx = [], mpos = [], midx = [];
    const half = this.width / 2;
    for (let i = 0; i < this.points.length; i++) {
      const [x, z] = this.points[i];
      const j = Math.min(i, this.points.length - 2);
      const dx = this.points[j + 1][0] - this.points[j][0], dz = this.points[j + 1][1] - this.points[j][1];
      const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l;
      const y = this.heights[i] + 0.02;
      pos.push(x + nx * half, y, z + nz * half, x - nx * half, y, z - nz * half);
      uv.push(0, this.cum[i] / 6, this.width / 6, this.cum[i] / 6);
      if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      // pointillés centraux (3 m sur 10 m)
      const dash = (this.cum[i] % 10) < 3;
      const w = 0.07;
      mpos.push(x + nx * w, y + 0.012, z + nz * w, x - nx * w, y + 0.012, z - nz * w);
      if (i > 0 && dash) { const a = (i - 1) * 2; midx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(mpos, 3));
    mg.setIndex(midx); mg.computeVertexNormals();
    const group = new THREE.Group(); group.name = `road:${this.id}`;
    const m = new THREE.Mesh(g, asphalt); m.receiveShadow = true;
    const mm = new THREE.Mesh(mg, marking); mm.receiveShadow = true;
    group.add(m, mm);
    return group;
  }
}
