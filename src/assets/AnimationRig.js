// Liaison des pièces animées d'un modèle de véhicule, par convention de
// nommage. Fonctionne pour les modèles provisoires procéduraux comme pour
// les modèles importés (GLB/GLTF/OBJ), quels que soient leurs axes internes :
// tous les mouvements sont exprimés dans le repère du véhicule (X avant,
// Y haut, Z droite) puis convertis dans le repère local de chaque pièce.
//
// Noms reconnus (insensibles à la casse, préfixes tolérés, séparateurs _ - . espace) :
//   bogies   : bogie_front / bogie_rear, bogie_1 / bogie_2, Leading_Bogie,
//              Tender_Bogie_2 (le plus en arrière)… ou correspondance explicite
//              via le manifeste ("rig": {"bogieFront": "...", "bogieRear": "..."})
//   roues    : wheel*, *wheelset*, axle*, driver_* (roues motrices vapeur)
//   portes   : door_L_*, door_R_*, Door_FL1a (côté déduit de la position)
//              — vantaux « a » / « b » d'une même porte s'écartent l'un de l'autre
//   pantographe : pantograph* avec sous-pièces *lower, *upper, *head
//   bielles  : *rod* (bielles d'accouplement, côté déduit de la position)
//   feux     : light_head_F*, light_tail_R*, *head*lens*, *tail*lens*, *marker*…
//              ou matériaux Lamp_Glow / Glow_Red / headlight / taillight
//   intérieur: interior*, matériau « Light »
// Extras glTF (userData) : slide, plug, radius, crank, phase.

import * as THREE from 'three';

const tokens = (name) => (name || '').toLowerCase().split(/[_\-.\s]+/).filter(Boolean);
const has = (t, ...w) => w.some((x) => t.includes(x));
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

export class AnimationRig {
  /**
   * @param {THREE.Object3D} root modèle normalisé (avant +X)
   * @param {{bogieFront?:string, bogieRear?:string, hide?:string[]}} [map] correspondances explicites
   */
  constructor(root, map = root.userData.rigMap ?? {}) {
    this.root = root;
    this.map = map;
    this.bogies = [];
    this.wheels = [];
    this.doors = [];
    this.pantographs = [];
    this.rods = [];
    this.lights = [];      // {target: Mesh|Object3D, kind:'head'|'tail'|'interior', end:'F'|'R'|'both'}
    this.warnings = [];
    this._bind();
  }

  /** Matrice du nœud dans le repère racine du modèle. */
  _inRoot(node) {
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    return new THREE.Matrix4().multiplyMatrices(inv, node.matrixWorld);
  }
  _boxInRoot(node) {
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const b = new THREE.Box3();
    node.traverse((o) => { if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))); } });
    return b;
  }
  /** Convertit un déplacement exprimé dans le repère racine en déplacement local (repère du parent). */
  _toParentLocal(node, vec) {
    const pm = node.parent ? this._inRoot(node.parent) : new THREE.Matrix4();
    const lin = new THREE.Matrix3().setFromMatrix4(pm).invert();
    return vec.clone().applyMatrix3(lin);
  }
  /** Axe du repère racine exprimé dans le repère local du nœud. */
  _axisInNode(node, axis) {
    this._inRoot(node).decompose(_v, _q, _s);
    return axis.clone().applyQuaternion(_q.clone().invert()).normalize();
  }

  _bind() {
    const claimed = new Set();
    const isUnderClaimed = (o) => { for (let p = o.parent; p; p = p.parent) if (claimed.has(p)) return true; return false; };
    const all = [];
    this.root.traverse((o) => { if (o !== this.root) all.push(o); });
    const byName = (n) => all.find((o) => o.name === n);

    // ---------------------------------------------------------------- bogies
    let front = this.map.bogieFront ? byName(this.map.bogieFront) : null;
    let rear = this.map.bogieRear ? byName(this.map.bogieRear) : null;
    if (!front || !rear) {
      const isBogie = (o) => { const t = tokens(o.name); return has(t, 'bogie', 'truck') && !has(t, 'wheelset', 'wheel', 'axle'); };
      const isAnc = (x, y) => { for (let p = y.parent; p; p = p.parent) if (p === x) return true; return false; };
      // nœuds « bogie » de plus haut niveau (les sous-maillages d'un même bogie sont ignorés)
      const cands = all.filter(isBogie).filter((o) => !all.some((p) => p !== o && isBogie(p) && isAnc(p, o)));
      const withX = cands.map((o) => ({ o, x: new THREE.Vector3().setFromMatrixPosition(this._inRoot(o)).x })).sort((m, n) => n.x - m.x);
      if (withX.length >= 2) { front ??= withX[0].o; rear ??= withX[withX.length - 1].o; }
    }
    this.bogies = front && rear && front !== rear ? [front, rear] : [];
    for (const b of this.bogies) claimed.add(b);

    // ---------------------------------------------------------------- pièces
    const doorNodes = [];
    for (const o of all) {
      if (isUnderClaimed(o) && !this.bogies.some((b) => isDesc(b, o))) continue;
      const t = tokens(o.name);
      if (!t.length) continue;
      if (has(t, 'wheel', 'wheelset', 'axle', 'roue', 'essieu') || (t[0] === 'driver' && t.length <= 2) || /^wheel/.test(t.join(''))) {
        if (this.wheels.some((w) => isDesc(w.node, o))) continue;
        this.wheels.push({ node: o });
        claimed.add(o);
      } else if (t[0] === 'door' || t[0] === 'porte' || has(t, 'door')) {
        if (doorNodes.some((d) => isDesc(d, o))) continue;
        doorNodes.push(o); claimed.add(o);
      } else if (has(t, 'pantograph') || t[0] === 'panto') {
        if (has(t, 'lower', 'upper', 'head') || this.pantographs.some((p) => isDesc(p.node, o))) continue;
        const parts = { lower: null, upper: null, head: null };
        o.traverse((c) => { if (c === o) return; const ct = tokens(c.name); for (const k of ['lower', 'upper', 'head']) if (!parts[k] && ct.includes(k)) parts[k] = c; });
        this.pantographs.push({ node: o, ...parts });
        claimed.add(o);
      } else if (has(t, 'rod', 'bielle')) {
        if (this.rods.some((r) => isDesc(r.node, o))) continue;
        this.rods.push({ node: o }); claimed.add(o);
      } else if (has(t, 'interior')) {
        this.lights.push({ target: o, kind: 'interior' });
      } else if (t[0] === 'light' || has(t, 'lens', 'marker', 'headlight', 'taillight', 'lamp')) {
        if (this.lights.some((l) => isDesc(l.target, o))) continue;
        const kind = has(t, 'tail', 'taillight', 'marker') ? 'tail' : 'head';
        this.lights.push({ target: o, kind, named: true });
      }
    }
    function isDesc(a, b) { for (let p = b.parent; p; p = p.parent) if (p === a) return true; return false; }
    // feux par matériau (modèles dont les optiques font partie d'un même maillage)
    this.root.traverse((m) => {
      if (!m.isMesh || this.lights.some((l) => l.target === m || isDesc(l.target, m))) return;
      const n = (Array.isArray(m.material) ? m.material[0] : m.material)?.name?.toLowerCase() ?? '';
      if (/lamp_glow|headlight|head_light/.test(n)) this.lights.push({ target: m, kind: 'head' });
      else if (/glow_red|taillight|tail_light/.test(n)) this.lights.push({ target: m, kind: 'tail' });
      else if (/^light$|ceiling_light/.test(n)) this.lights.push({ target: m, kind: 'interior' });
    });

    // ---------------------------------------------------------------- mesures dans le repère véhicule
    const vb = this._boxInRoot(this.root);
    this.length = vb.max.x - vb.min.x;
    const lateral = new THREE.Vector3(0, 0, 1);
    for (const w of this.wheels) {
      w.base = w.node.quaternion.clone();
      w.axis = this._axisInNode(w.node, lateral);
      if (w.node.userData.radius === undefined) {
        const b = this._boxInRoot(w.node);
        w.radius = Math.max(0.1, (b.max.y - b.min.y) / 2);
      } else w.radius = w.node.userData.radius;
      w.inBogie = this.bogies.some((b) => isDesc(b, w.node));
    }
    // portes : côté et coulissement d'après la géométrie
    const groups = new Map();
    for (const d of doorNodes) {
      const key = d.name.replace(/[ab]$/i, '');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(d);
    }
    for (const [, leaves] of groups) {
      const boxes = leaves.map((l) => this._boxInRoot(l));
      const gc = boxes.reduce((a, b) => a + (b.min.x + b.max.x) / 2, 0) / boxes.length;
      leaves.forEach((node, i) => {
        const b = boxes[i];
        const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
        const width = b.max.x - b.min.x;
        const nameSide = /door[_\-]?[fr]?([lr])/i.exec(node.name)?.[1]?.toUpperCase();
        const side = Math.abs(cz) > 0.3 ? (cz < 0 ? 'L' : 'R') : (nameSide ?? 'L');
        const dir = leaves.length > 1 ? Math.sign(cx - gc) || 1 : (Math.sign(node.position.x || cx) || 1);
        const slide = node.userData.slide ?? dir * Math.max(0.4, width * 0.95);
        const plug = node.userData.plug ?? 0.05;
        this.doors.push({
          node, side, base: node.position.clone(),
          slideVec: this._toParentLocal(node, new THREE.Vector3(slide, 0, 0)),
          plugVec: this._toParentLocal(node, new THREE.Vector3(0, 0, (side === 'L' ? -1 : 1) * plug)),
        });
      });
    }
    // pantographes : position (pour lever celui de l'arrière), axe d'articulation
    for (const p of this.pantographs) {
      p.x = new THREE.Vector3().setFromMatrixPosition(this._inRoot(p.node)).x;
      p.procedural = p.node.userData.l1 !== undefined;
      if (!p.procedural) {
        for (const k of ['lower', 'upper', 'head']) {
          const n = p[k]; if (!n) continue;
          const q = n.quaternion.clone().normalize();
          const angle = 2 * Math.acos(Math.max(-1, Math.min(1, q.w)));
          const s = Math.sqrt(Math.max(0, 1 - q.w * q.w));
          const axis = s > 1e-4 ? new THREE.Vector3(q.x / s, q.y / s, q.z / s) : this._axisInNode(n, lateral);
          p[k + 'Rest'] = { angle, axis };
        }
        // pose au repos repliée (bras inférieur < 17°) ou levée
        p.restFolded = p.lowerRest ? Math.abs(p.lowerRest.angle) < 0.3 : false;
      }
    }
    for (const r of this.rods) {
      r.base = r.node.position.clone();
      const b = this._boxInRoot(r.node);
      r.crank = r.node.userData.crank ?? 0.28;
      const side = (b.min.z + b.max.z) / 2 < 0 ? -1 : 1;
      r.phase = r.node.userData.phase ?? (side > 0 ? Math.PI / 2 : 0);
      r.xVec = this._toParentLocal(r.node, new THREE.Vector3(1, 0, 0));
      r.yVec = this._toParentLocal(r.node, new THREE.Vector3(0, 1, 0));
    }
    for (const l of this.lights) {
      if (l.kind === 'interior') continue;
      const b = this._boxInRoot(l.target);
      const span = b.max.x - b.min.x;
      if (l.named && /light_(head|tail)_([FR])/i.test(l.target.name)) l.end = /light_(head|tail)_R/i.test(l.target.name) ? 'R' : 'F';
      else if (span > this.length * 0.6) l.end = 'both';
      else l.end = (b.min.x + b.max.x) / 2 >= 0 ? 'F' : 'R';
    }
    if (this.bogies.length < 2) this.warnings.push('Bogies non trouvés : la caisse suit la voie sans articulation de bogies.');
    if (this.wheels.length === 0) this.warnings.push('Aucune roue nommée : roues non animées (roues fusionnées dans la caisse).');
  }

  /**
   * Détache les bogies de la caisse. Chaque bogie garde son orientation de
   * repos relativement au repère véhicule (indépendant des axes du modèle) ;
   * il sera posé sur la voie à son pivot.
   */
  detachBogies(parent) {
    for (const b of this.bogies) {
      const inRoot = this._inRoot(b);
      const pivot = new THREE.Vector3().setFromMatrixPosition(inRoot);
      pivot.y = 0; // pivot au niveau du plan de roulement
      b.userData.pivot = pivot;
      b.userData.rest = new THREE.Matrix4().makeTranslation(-pivot.x, 0, -pivot.z).multiply(inRoot);
      parent.attach(b);
    }
  }

  /** Pose un bogie : matrice du repère de voie au pivot × pose de repos. */
  placeBogie(bogie, trackMatrix) {
    _m.multiplyMatrices(trackMatrix, bogie.userData.rest);
    _m.decompose(bogie.position, bogie.quaternion, bogie.scale);
  }

  /** @param {number} angle angle de la roue de référence ; @param {number} refRadius son rayon */
  setWheelAngle(angle, refRadius = null) {
    for (const w of this.wheels) {
      const a = refRadius ? angle * refRadius / w.radius : angle;
      _q.setFromAxisAngle(w.axis, -a);
      w.node.quaternion.copy(w.base).multiply(_q);
    }
    for (const r of this.rods) {
      const c = Math.cos(-angle + r.phase) * r.crank, s = Math.sin(-angle + r.phase) * r.crank;
      r.node.position.copy(r.base).addScaledVector(r.xVec, c).addScaledVector(r.yVec, s);
    }
  }

  /** Portes : 0 = fermées, 1 = ouvertes. Mouvement louvoyant (sortie) puis coulissant. */
  setDoors(open, sides = 'both') {
    for (const d of this.doors) {
      const t = sides === 'both' || sides === d.side ? open : 0;
      const plugT = Math.min(1, t / 0.25);
      const st = Math.max(0, (t - 0.25) / 0.75);
      const ease = st * st * (3 - 2 * st);
      d.node.position.copy(d.base).addScaledVector(d.plugVec, plugT).addScaledVector(d.slideVec, ease);
    }
  }

  /**
   * Pantographes : 0 = baissé, 1 = levé. S'il y en a plusieurs, seul celui
   * situé à l'arrière dans le sens de marche est levé (trailingSign = signe
   * de X de l'extrémité arrière du véhicule).
   */
  setPantograph(raise, trailingSign = -1) {
    const list = this.pantographs;
    const pick = list.length > 1 ? list.reduce((a, b) => (Math.sign(b.x) === trailingSign ? b : a), list[0]) : list[0];
    for (const p of list) {
      const r = p === pick ? raise : 0;
      if (p.procedural) {
        const l1 = p.node.userData.l1 ?? 1.4, l2 = p.node.userData.l2 ?? 1.5;
        const reach = p.node.userData.reach ?? 1.1;
        const aUp = Math.asin(Math.min(0.95, reach / (l1 + l2)));
        const a = 0.06 + r * (aUp - 0.06);
        if (p.lower) p.lower.rotation.z = a;
        if (p.upper) p.upper.rotation.z = Math.PI - 2 * a;
        if (p.head) p.head.rotation.z = a - Math.PI;
      } else if (p.lowerRest) {
        // articulations en Z : tous les angles évoluent proportionnellement
        // (pose repliée = 10 % de la pose levée, archet maintenu horizontal)
        const frac = (0.1 + 0.9 * r) / (p.restFolded ? 0.1 : 1);
        for (const k of ['lower', 'upper', 'head']) {
          const rest = p[k + 'Rest']; if (!rest) continue;
          p[k].quaternion.setFromAxisAngle(rest.axis, rest.angle * frac);
        }
      } else {
        p.node.scale.y = 0.15 + 0.85 * r;
      }
    }
  }

  /**
   * Feux et éclairage intérieur. ends : {F:'head'|'tail'|null, R:...} pour
   * les extrémités F (avant du modèle) et R.
   */
  setLights({ ends = { F: 'head', R: null }, intensity = 1, interior = 0 }) {
    const apply = (o, v, color) => o.traverse((m) => {
      if (!m.isMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (!mats.every((x) => 'emissiveIntensity' in x)) return;
      if (!m.userData.ownMaterial) { m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone(); m.userData.ownMaterial = true; }
      for (const x of Array.isArray(m.material) ? m.material : [m.material]) { x.emissive.setHex(color); x.emissiveIntensity = v; }
    });
    const vehicleState = ends.F === 'head' || ends.R === 'head' ? 'head' : (ends.F === 'tail' || ends.R === 'tail' ? 'tail' : null);
    for (const l of this.lights) {
      if (l.kind === 'interior') { apply(l.target, interior * 0.9, 0xffe6bf); continue; }
      const state = l.end === 'both' ? vehicleState : ends[l.end];
      if (l.kind === 'head') apply(l.target, state === 'head' ? 8 * intensity : 0, 0xfff1d2);
      else apply(l.target, state === 'tail' ? 5 * intensity : 0, 0xff1a0a);
    }
    for (const m of this.root.userData.interiorMaterials ?? []) { m.emissive.setHex(0xffe6bf); m.emissiveIntensity = interior * 0.9; }
  }

  summary() {
    return { bogies: this.bogies.length, wheels: this.wheels.length, doors: this.doors.length, pantographs: this.pantographs.length, rods: this.rods.length, lights: this.lights.length, warnings: this.warnings };
  }

  // compatibilité : listes nommées
  get headLights() { return this.lights.filter((l) => l.kind === 'head').map((l) => l.target); }
  get tailLights() { return this.lights.filter((l) => l.kind === 'tail').map((l) => l.target); }
}
