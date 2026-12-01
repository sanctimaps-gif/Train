// Textures procédurales raccordables (tileables) générées sur canvas :
// albédo, carte de hauteur -> normal map, rugosité. Elles servent de
// matériaux provisoires PBR tant que de vraies textures (Poly Haven,
// ambientCG…) n'ont pas été déposées dans public/assets/textures.

import { mulberry32 } from '../core/math/random.js';

// ---------- bruit périodique (tileable) ----------
function makeLattice(period, rand) {
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return g;
}
function periodicValueNoise(lat, period, x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const w = (v) => ((v % period) + period) % period;
  const a = lat[w(yi) * period + w(xi)], b = lat[w(yi) * period + w(xi + 1)];
  const c = lat[w(yi + 1) * period + w(xi)], d = lat[w(yi + 1) * period + w(xi + 1)];
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
/** fBm périodique sur une grille size×size, valeurs ~[0,1]. */
export function tileableFbm(size, basePeriod, octaves, seed, gain = 0.5) {
  const rand = mulberry32(seed);
  const out = new Float32Array(size * size);
  let amp = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const period = basePeriod << o;
    const lat = makeLattice(period, rand);
    const scale = period / size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      out[y * size + x] += amp * periodicValueNoise(lat, period, x * scale, y * scale);
    }
    norm += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}
/** Cellules de Voronoï périodiques : distance au germe (F1) et identifiant. */
export function tileableVoronoi(size, cells, seed, jitter = 0.9) {
  const rand = mulberry32(seed);
  const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    pts.push([(i + 0.5 + (rand() - 0.5) * jitter) / cells, (j + 0.5 + (rand() - 0.5) * jitter) / cells, rand()]);
  }
  const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size), id = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const ci = Math.floor(u * cells), cj = Math.floor(v * cells);
    let d1 = 9, d2 = 9, best = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const ii = ((ci + di) % cells + cells) % cells, jj = ((cj + dj) % cells + cells) % cells;
      const p = pts[jj * cells + ii];
      // position décalée pour le raccord périodique
      const px = p[0] + Math.floor((ci + di) / cells), py = p[1] + Math.floor((cj + dj) / cells);
      const d = Math.hypot(u - px, v - py);
      if (d < d1) { d2 = d1; d1 = d; best = p[2]; } else if (d < d2) d2 = d;
    }
    f1[y * size + x] = d1 * cells; f2[y * size + x] = d2 * cells; id[y * size + x] = best;
  }
  return { f1, f2, id };
}

// ---------- utilitaires canvas ----------
function makeCanvas(size) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size, size);
  const c = document.createElement('canvas'); c.width = c.height = size; return c;
}
function toCanvas(size, fill) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = fill(i);
    d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
/** Normal map tangent-space à partir d'une carte de hauteur périodique. */
export function heightToNormal(h, size, strength = 2) {
  return toCanvas(size, (i) => {
    const x = i % size, y = (i / size) | 0;
    const at = (xx, yy) => h[((yy + size) % size) * size + ((xx + size) % size)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const nz = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    return [(-dx * nz * 0.5 + 0.5) * 255, (dy * nz * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255];
  });
}
const mix = (a, b, t) => a + (b - a) * t;
const mixc = (c1, c2, t) => [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
const sat = (x) => Math.min(1, Math.max(0, x));

// ---------- générateurs ----------
// Chaque générateur renvoie {albedo:canvas, height:Float32Array, roughness:canvas, normalStrength}

export const GENERATORS = {
  ballast(size, seed = 11) {
    const v = tileableVoronoi(size, 22, seed);
    const n = tileableFbm(size, 16, 4, seed + 1);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) h[i] = sat(1 - v.f1[i] * 1.6) * 0.8 + n[i] * 0.2 - (v.f2[i] - v.f1[i] < 0.08 ? 0.3 : 0);
    const albedo = toCanvas(size, (i) => {
      const tone = 95 + v.id[i] * 70 + n[i] * 30;
      const gap = v.f2[i] - v.f1[i] < 0.08 ? 0.45 : 1;
      const warm = v.id[i] > 0.8 ? 12 : 0;
      return [(tone + warm) * gap, (tone + warm * 0.5) * gap, (tone - 4) * gap];
    });
    const rough = toCanvas(size, (i) => { const r = 200 + h[i] * 40; return [r, r, r]; });
    return { albedo, height: h, roughness: rough, normalStrength: 6 };
  },
  grass(size, seed = 21) {
    const n = tileableFbm(size, 8, 6, seed), m = tileableFbm(size, 32, 3, seed + 3);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) h[i] = n[i] * 0.5 + m[i] * 0.5;
    const albedo = toCanvas(size, (i) => {
      const t = sat(n[i] * 1.2 - 0.1), s = m[i];
      const c = mixc([62, 92, 38], [118, 140, 62], t);
      return mixc(c, [92, 82, 52], sat((s - 0.62) * 3) * 0.4);
    });
    const rough = toCanvas(size, () => [235, 235, 235]);
    return { albedo, height: h, roughness: rough, normalStrength: 3 };
  },
  rock(size, seed = 31) {
    const n = tileableFbm(size, 6, 7, seed, 0.55);
    const v = tileableVoronoi(size, 7, seed + 2, 1);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) h[i] = n[i] * 0.7 + sat(v.f2[i] - v.f1[i]) * 0.5;
    const albedo = toCanvas(size, (i) => mixc([96, 92, 86], [152, 146, 136], sat(n[i] * 1.4 - 0.2 + v.id[i] * 0.2)));
    const rough = toCanvas(size, (i) => { const r = 190 + n[i] * 50; return [r, r, r]; });
    return { albedo, height: h, roughness: rough, normalStrength: 5 };
  },
  dirt(size, seed = 41) {
    const n = tileableFbm(size, 8, 6, seed);
    const albedo = toCanvas(size, (i) => mixc([92, 74, 52], [138, 112, 80], n[i]));
    const rough = toCanvas(size, () => [240, 240, 240]);
    return { albedo, height: n, roughness: rough, normalStrength: 3 };
  },
  plaster(size, seed = 51) {
    const n = tileableFbm(size, 16, 6, seed);
    const albedo = toCanvas(size, (i) => { const t = 0.85 + n[i] * 0.15; return [236 * t, 226 * t, 204 * t]; });
    const rough = toCanvas(size, () => [230, 230, 230]);
    return { albedo, height: n, roughness: rough, normalStrength: 2.5 };
  },
  stonewall(size, seed = 61) {
    // moellons irréguliers jointoyés
    const rows = 8;
    const n = tileableFbm(size, 16, 5, seed);
    const rand = mulberry32(seed);
    const h = new Float32Array(size * size), tint = new Float32Array(size * size);
    const rowH = size / rows;
    const offsets = Array.from({ length: rows }, () => rand());
    const widths = Array.from({ length: rows }, () => Array.from({ length: 6 }, () => 0.6 + rand() * 0.8));
    for (let y = 0; y < size; y++) {
      const r = Math.floor(y / rowH), fy = (y % rowH) / rowH;
      const ws = widths[r]; const tot = ws.reduce((a, b) => a + b, 0);
      for (let x = 0; x < size; x++) {
        let u = ((x / size + offsets[r]) % 1) * tot, k = 0;
        while (u > ws[k]) { u -= ws[k]; k++; }
        const fx = u / ws[k];
        const edge = Math.min(fx, 1 - fx, fy * 1.5, (1 - fy) * 1.5);
        const i = y * size + x;
        h[i] = edge < 0.06 ? 0 : 0.6 + 0.4 * sat(edge * 4) * (0.7 + 0.3 * n[i]);
        tint[i] = ((r * 7 + k * 13) % 10) / 10;
      }
    }
    const albedo = toCanvas(size, (i) => h[i] === 0 ? [150, 144, 132] : mixc([150, 136, 112], [196, 182, 156], sat(tint[i] * 0.7 + n[i] * 0.5)));
    const rough = toCanvas(size, () => [225, 225, 225]);
    return { albedo, height: h, roughness: rough, normalStrength: 5 };
  },
  rooftiles(size, seed = 71) {
    // tuiles canal (terre cuite) en rangs
    const rows = 10, cols = 12;
    const n = tileableFbm(size, 16, 4, seed);
    const h = new Float32Array(size * size), tint = new Float32Array(size * size);
    const rand = mulberry32(seed); const tints = Array.from({ length: rows * cols }, () => rand());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fy = (y / size) * rows, r = Math.floor(fy), ty = fy - r;
      const fx = (x / size) * cols + (r % 2) * 0.5, c = Math.floor(fx) % cols, tx = fx - Math.floor(fx);
      const i = y * size + x;
      h[i] = Math.sin(tx * Math.PI) * 0.7 + (1 - ty) * 0.3;
      tint[i] = tints[r * cols + c];
    }
    const albedo = toCanvas(size, (i) => mixc([150, 66, 40], [196, 104, 64], sat(tint[i] * 0.8 + n[i] * 0.4)).map((v) => v * (0.75 + h[i] * 0.3)));
    const rough = toCanvas(size, () => [200, 200, 200]);
    return { albedo, height: h, roughness: rough, normalStrength: 4 };
  },
  slate(size, seed = 81) {
    const rows = 14, cols = 10;
    const n = tileableFbm(size, 16, 4, seed);
    const h = new Float32Array(size * size), tint = new Float32Array(size * size);
    const rand = mulberry32(seed); const tints = Array.from({ length: rows * cols }, () => rand());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fy = (y / size) * rows, r = Math.floor(fy), ty = fy - r;
      const fx = (x / size) * cols + (r % 2) * 0.5, c = Math.floor(fx) % cols, tx = fx - Math.floor(fx);
      const i = y * size + x;
      h[i] = (tx < 0.04 || tx > 0.96 ? 0.2 : 1) * (0.5 + (1 - ty) * 0.5);
      tint[i] = tints[r * cols + c];
    }
    const albedo = toCanvas(size, (i) => mixc([52, 56, 62], [84, 88, 96], sat(tint[i] * 0.7 + n[i] * 0.3)).map((v) => v * (0.8 + h[i] * 0.2)));
    const rough = toCanvas(size, (i) => { const r = 150 + tint[i] * 60; return [r, r, r]; });
    return { albedo, height: h, roughness: rough, normalStrength: 3 };
  },
  concrete(size, seed = 91) {
    const n = tileableFbm(size, 8, 7, seed);
    const albedo = toCanvas(size, (i) => { const t = 150 + n[i] * 50; return [t, t * 0.99, t * 0.96]; });
    const rough = toCanvas(size, (i) => { const r = 210 + n[i] * 30; return [r, r, r]; });
    return { albedo, height: n, roughness: rough, normalStrength: 1.5 };
  },
  asphalt(size, seed = 101) {
    const n = tileableFbm(size, 32, 4, seed);
    const albedo = toCanvas(size, (i) => { const t = 52 + n[i] * 34; return [t, t, t * 1.02]; });
    const rough = toCanvas(size, () => [225, 225, 225]);
    return { albedo, height: n, roughness: rough, normalStrength: 2 };
  },
  wood(size, seed = 111) {
    const n = tileableFbm(size, 4, 5, seed);
    const albedo = toCanvas(size, (i) => {
      const x = i % size, y = (i / size) | 0;
      const grain = Math.sin((y / size) * 80 + n[i] * 12) * 0.5 + 0.5;
      const plank = (x % (size / 4)) < 2 ? 0.6 : 1;
      return mixc([92, 62, 38], [140, 98, 60], grain).map((v) => v * plank);
    });
    const rough = toCanvas(size, () => [215, 215, 215]);
    return { albedo, height: n, roughness: rough, normalStrength: 2 };
  },
  bark(size, seed = 121) {
    const n = tileableFbm(size, 4, 6, seed);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) { const x = i % size; h[i] = Math.abs(Math.sin((x / size) * Math.PI * 12 + n[i] * 6)) * 0.7 + n[i] * 0.3; }
    const albedo = toCanvas(size, (i) => mixc([58, 46, 36], [104, 90, 74], h[i]));
    const rough = toCanvas(size, () => [245, 245, 245]);
    return { albedo, height: h, roughness: rough, normalStrength: 6 };
  },
  metal(size, seed = 131) {
    const n = tileableFbm(size, 16, 5, seed);
    const albedo = toCanvas(size, (i) => { const t = 200 + n[i] * 30; return [t, t, t]; });
    const rough = toCanvas(size, (i) => { const r = 90 + n[i] * 70; return [r, r, r]; });
    return { albedo, height: n, roughness: rough, normalStrength: 0.8 };
  },
  corrugated(size, seed = 141) {
    const n = tileableFbm(size, 16, 4, seed);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) { const x = i % size; h[i] = Math.sin((x / size) * Math.PI * 2 * 24) * 0.5 + 0.5; }
    const albedo = toCanvas(size, (i) => { const t = 0.8 + 0.2 * h[i] + n[i] * 0.1; return [255 * t, 255 * t, 255 * t]; });
    const rough = toCanvas(size, (i) => { const r = 150 + n[i] * 60; return [r, r, r]; });
    return { albedo, height: h, roughness: rough, normalStrength: 3 };
  },
  water(size, seed = 151) {
    const n = tileableFbm(size, 8, 5, seed, 0.55);
    const albedo = toCanvas(size, () => [255, 255, 255]);
    const rough = toCanvas(size, () => [20, 20, 20]);
    return { albedo, height: n, roughness: rough, normalStrength: 4 };
  },
  sleeper(size, seed = 161) {
    const n = tileableFbm(size, 16, 5, seed);
    const albedo = toCanvas(size, (i) => { const t = 140 + n[i] * 40; return [t, t * 0.98, t * 0.94]; });
    const rough = toCanvas(size, () => [230, 230, 230]);
    return { albedo, height: n, roughness: rough, normalStrength: 2 };
  },
};
