// Tracé géométrique d'une voie : alignement en plan (droites, raccordements
// progressifs de type clothoïde, arcs de cercle) + profil en long (déclivités
// raccordées par des paraboles) + dévers dans les courbes.
//
// Conventions :
//  - plan horizontal XZ, Y vers le haut ;
//  - cap θ : direction = (cos θ, 0, sin θ) ;
//  - N = (-sin θ, 0, cos θ) est le côté DROIT du sens de marche (repère main droite
//    de Three.js) ; une courbure k > 0 fait tourner la voie vers N.
// La continuité de la position et de la tangente (G1) est garantie par
// construction : chaque élément part exactement de la fin du précédent.

export const TRACK_GAUGE = 1.435;          // écartement standard (m)
export const RAIL_CENTER_OFFSET = 0.7535;  // distance axe voie -> axe rail (m)
const STEP = 0.25;                          // pas d'intégration (m)

export class TrackAlignment {
  /**
   * @param {{x:number,z:number,heading:number,elevation?:number}} start
   * @param {{maxCant?:number, cantFactor?:number}} [opts]
   */
  constructor(start, opts = {}) {
    this.start = { ...start };
    this.elements = [];            // {type, length, k0, k1}
    this.maxCant = opts.maxCant ?? 0.15;       // dévers maxi (m)
    this.cantFactor = opts.cantFactor ?? 45;   // dévers = k * facteur (m)
    this.profile = [{ s: 0, h: start.elevation ?? 0 }];
    this.verticalCurveLength = 160;
    this._dirty = true;
  }

  straight(length) { this.elements.push({ type: 'straight', length, k0: 0, k1: 0 }); this._dirty = true; return this; }

  /**
   * Courbe avec raccordements progressifs d'entrée et de sortie.
   * @param {number} radius rayon (m)
   * @param {number} angleDeg angle total de déviation (degrés, signe = sens)
   * @param {number} [spiral] longueur de chaque raccordement progressif (m)
   */
  curve(radius, angleDeg, spiral = 40) {
    const sign = Math.sign(angleDeg) || 1;
    const k = sign / radius;
    const total = Math.abs(angleDeg) * Math.PI / 180;
    // une clothoïde de longueur L tourne de k*L/2 ; on borne pour garder un arc >= 0
    let L = Math.min(spiral, total * radius);
    const arcAngle = total - (L / radius);
    const arcLen = Math.max(0, arcAngle * radius);
    if (L > 0) this.elements.push({ type: 'spiral', length: L, k0: 0, k1: k });
    if (arcLen > 0) this.elements.push({ type: 'arc', length: arcLen, k0: k, k1: k });
    if (L > 0) this.elements.push({ type: 'spiral', length: L, k0: k, k1: 0 });
    this._dirty = true;
    return this;
  }

  /** Arc pur sans raccordement (utilisé pour les branches d'aiguillage). */
  arc(radius, angleDeg) {
    const k = (Math.sign(angleDeg) || 1) / radius;
    this.elements.push({ type: 'arc', length: Math.abs(angleDeg) * Math.PI / 180 * radius, k0: k, k1: k });
    this._dirty = true;
    return this;
  }

  /** Définit le profil en long : liste de points d'intersection verticaux. */
  setProfile(points, verticalCurveLength = 160) {
    this.profile = [...points].sort((a, b) => a.s - b.s);
    this.verticalCurveLength = verticalCurveLength;
    return this;
  }

  get length() { this._build(); return this._length; }

  /** Points d'échantillonnage du plan (pour la génération de maillages). */
  get samples() { this._build(); return this._S; }

  _build() {
    if (!this._dirty) return;
    // intégration élément par élément : les frontières d'éléments tombent
    // exactement sur des échantillons (aucun mélange de courbures dans un pas)
    const S = [0], X = [this.start.x], Z = [this.start.z], TH = [this.start.heading], K0 = [], K1 = [];
    let x = this.start.x, z = this.start.z, th = this.start.heading, s = 0;
    for (const e of this.elements) {
      const n = Math.max(1, Math.ceil(e.length / STEP));
      const ds = e.length / n;
      for (let i = 0; i < n; i++) {
        const k0 = e.k0 + (e.k1 - e.k0) * (i / n);
        const k1 = e.k0 + (e.k1 - e.k0) * ((i + 1) / n);
        const km = (k0 + k1) / 2;
        const thMid = th + ds / 2 * (k0 + km) / 2;
        const thEnd = th + ds * (k0 + k1) / 2;
        x += ds * (Math.cos(th) + 4 * Math.cos(thMid) + Math.cos(thEnd)) / 6;
        z += ds * (Math.sin(th) + 4 * Math.sin(thMid) + Math.sin(thEnd)) / 6;
        th = thEnd; s += ds;
        S.push(s); X.push(x); Z.push(z); TH.push(th); K0.push(k0); K1.push(k1);
      }
    }
    if (K0.length === 0) { S.push(0); X.push(x); Z.push(z); TH.push(th); K0.push(0); K1.push(0); }
    this._S = Float64Array.from(S); this._X = Float64Array.from(X); this._Z = Float64Array.from(Z);
    this._TH = Float64Array.from(TH); this._K0 = Float64Array.from(K0); this._K1 = Float64Array.from(K1);
    this._length = s;
    this._dirty = false;
  }

  /** Altitude du rail au point curviligne s (profil en long). */
  elevationAt(s) {
    const p = this.profile;
    if (p.length === 1) return p[0].h;
    if (s <= p[0].s) return p[0].h + (s - p[0].s) * (p[1].h - p[0].h) / (p[1].s - p[0].s);
    const last = p.length - 1;
    if (s >= p[last].s) return p[last].h + (s - p[last].s) * (p[last].h - p[last - 1].h) / (p[last].s - p[last - 1].s);
    // segment linéaire courant
    let i = 0;
    while (i < last - 1 && s > p[i + 1].s) i++;
    const g = (p[i + 1].h - p[i].h) / (p[i + 1].s - p[i].s);
    let h = p[i].h + g * (s - p[i].s);
    // raccordements paraboliques aux sommets voisins
    for (const j of [i, i + 1]) {
      if (j <= 0 || j >= last) continue;
      const g1 = (p[j].h - p[j - 1].h) / (p[j].s - p[j - 1].s);
      const g2 = (p[j + 1].h - p[j].h) / (p[j + 1].s - p[j].s);
      const L = Math.min(this.verticalCurveLength, (p[j].s - p[j - 1].s), (p[j + 1].s - p[j].s));
      const a = p[j].s - L / 2;
      if (s >= a && s <= a + L) {
        const xx = s - a;
        h = p[j].h - g1 * L / 2 + g1 * xx + (g2 - g1) / (2 * L) * xx * xx;
      }
    }
    return h;
  }

  gradeAt(s) {
    const e = 0.5;
    return (this.elevationAt(s + e) - this.elevationAt(s - e)) / (2 * e);
  }

  /** Échantillonne le plan : position XZ, cap et courbure. */
  planAt(s, out = {}) {
    this._build();
    const L = this._length;
    const ss = Math.min(L, Math.max(0, s));
    const S = this._S;
    let lo = 0, hi = this._K0.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m] <= ss) lo = m; else hi = m - 1; }
    const i = lo;
    const len = S[i + 1] - S[i] || 1;
    const d = ss - S[i];
    const k0 = this._K0[i], k1 = this._K1[i];
    const k = k0 + (k1 - k0) * (d / len);
    const th0 = this._TH[i];
    const thm = th0 + 0.5 * d * (k0 + (k0 + k) / 2) / 2;
    const the = th0 + d * (k0 + k) / 2;
    out.x = this._X[i] + d * (Math.cos(th0) + 4 * Math.cos(thm) + Math.cos(the)) / 6;
    out.z = this._Z[i] + d * (Math.sin(th0) + 4 * Math.sin(thm) + Math.sin(the)) / 6;
    out.heading = the;
    out.curvature = k;
    // extrapolation linéaire hors bornes
    if (s > L) { out.x += (s - L) * Math.cos(out.heading); out.z += (s - L) * Math.sin(out.heading); }
    if (s < 0) { out.x += s * Math.cos(out.heading); out.z += s * Math.sin(out.heading); }
    return out;
  }

  /** Dévers (m) au point s : proportionnel à la courbure, donc progressif dans les clothoïdes. */
  cantAt(s) {
    const k = this.planAt(s).curvature;
    return Math.sign(k) * Math.min(this.maxCant, Math.abs(k) * this.cantFactor);
  }

  /**
   * Repère complet au point s.
   * position : axe de la voie au niveau du plan de roulement.
   * tangent, up, right : vecteurs unitaires (up inclut le dévers).
   */
  frameAt(s, out = {}) {
    const p = this.planAt(s);
    const h = this.elevationAt(s);
    const g = this.gradeAt(s);
    const c = Math.cos(p.heading), sn = Math.sin(p.heading);
    const inv = 1 / Math.sqrt(1 + g * g);
    const T = [c * inv, g * inv, sn * inv];
    const N = [-sn, 0, c];             // normale horizontale côté droit
    const bank = Math.atan2(this.cantAt(s), TRACK_GAUGE + 0.07);
    // up sans dévers = N x T (pour cap/pente), puis rotation autour de T
    let U = [N[1] * T[2] - N[2] * T[1], N[2] * T[0] - N[0] * T[2], N[0] * T[1] - N[1] * T[0]];
    if (U[1] < 0) U = U.map((v) => -v);
    const cb = Math.cos(bank), sb = Math.sin(bank);
    // la voie s'incline vers le centre de la courbe (côté N si k > 0)
    const Uc = [U[0] * cb + N[0] * sb, U[1] * cb + N[1] * sb, U[2] * cb + N[2] * sb];
    const R = [T[1] * Uc[2] - T[2] * Uc[1], T[2] * Uc[0] - T[0] * Uc[2], T[0] * Uc[1] - T[1] * Uc[0]];
    out.position = [p.x, h, p.z];
    out.tangent = T; out.up = Uc; out.right = R;
    out.heading = p.heading; out.curvature = p.curvature; out.grade = g; out.bank = bank;
    return out;
  }

  /** Points de contrôle utiles (fin de tracé) pour raccorder d'autres éléments. */
  endState() {
    const L = this.length;
    const p = this.planAt(L);
    return { x: p.x, z: p.z, heading: p.heading, elevation: this.elevationAt(L), s: L };
  }
}
