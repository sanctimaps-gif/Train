// Liaison des pièces animées d'un modèle de véhicule par convention de nommage.
// Fonctionne à l'identique pour les modèles provisoires procéduraux et pour
// les modèles importés (GLB/GLTF/OBJ) :
//
//   bogie_front / bogie_rear  (ou bogie_1 / bogie_2)  -> pivots de bogies
//   wheel*, axle*, wheelset*                           -> roues (rotation autour de Z local)
//   door_L_*, door_R_*                                 -> portes louvoyantes-coulissantes
//   pantograph*  (+ enfants panto_lower / panto_upper) -> pantographe
//   rod*                                               -> bielles (vapeur)
//   light_head*, light_tail*                           -> feux avant / arrière
//   interior*                                          -> éclairage intérieur
//
// Les valeurs "extras" glTF (userData) permettent d'ajuster : slide (m),
// plug (m), axis ('x'|'y'|'z'), crank (m) pour les bielles.

import * as THREE from 'three';

const RX = {
  bogieFront: /^bogie[_-]?(front|f|1|a)\b/i,
  bogieRear: /^bogie[_-]?(rear|r|2|b)\b/i,
  wheel: /^(wheel|axle|wheelset|roue|essieu)/i,
  door: /^(door|porte)[_-]?([LR])/i,
  pantograph: /^pantograph|^panto(?!_)/i,
  pantoLower: /^panto_lower/i, pantoUpper: /^panto_upper/i, pantoHead: /^panto_head/i,
  rod: /^(rod|bielle)/i,
  headLight: /^light_head/i, tailLight: /^light_tail/i,
  interior: /^interior/i,
};

export class AnimationRig {
  constructor(root) {
    this.root = root;
    this.bogies = [];     // [front, rear]
    this.wheels = [];     // {node, axis, base:Quaternion, inBogie}
    this.doors = [];      // {node, side, base:Vector3, slide, plug}
    this.pantographs = [];// {node, lower, upper, head}
    this.rods = [];       // {node, base, crank, phase}
    this.headLights = []; this.tailLights = []; this.interiors = [];
    this.warnings = [];
    this._bind();
  }

  _bind() {
    let front = null, rear = null;
    this.root.traverse((o) => {
      const n = o.name || '';
      if (!front && RX.bogieFront.test(n)) front = o;
      else if (!rear && RX.bogieRear.test(n)) rear = o;
      else if (RX.wheel.test(n)) this.wheels.push({ node: o, axis: (o.userData.axis ?? 'z'), base: o.quaternion.clone() });
      else if (RX.door.test(n)) {
        const side = RX.door.exec(n)[2].toUpperCase();
        const box = new THREE.Box3().setFromObject(o);
        const w = box.getSize(new THREE.Vector3()).x;
        const slide = o.userData.slide ?? (Math.sign(o.position.x || 1) * Math.max(0.5, w * 0.95));
        this.doors.push({ node: o, side, base: o.position.clone(), slide, plug: o.userData.plug ?? 0.05 });
      } else if (RX.pantograph.test(n) && !RX.pantoLower.test(n) && !RX.pantoUpper.test(n)) {
        let lower = null, upper = null, head = null;
        o.traverse((c) => { if (RX.pantoLower.test(c.name)) lower = c; if (RX.pantoUpper.test(c.name)) upper = c; if (RX.pantoHead.test(c.name)) head = c; });
        this.pantographs.push({ node: o, lower, upper, head });
      } else if (RX.rod.test(n)) this.rods.push({ node: o, base: o.position.clone(), crank: o.userData.crank ?? 0.3, phase: o.userData.phase ?? (n.includes('R') ? Math.PI / 2 : 0) });
      else if (RX.headLight.test(n)) this.headLights.push(o);
      else if (RX.tailLight.test(n)) this.tailLights.push(o);
      else if (RX.interior.test(n)) this.interiors.push(o);
    });
    this.bogies = [front, rear].filter(Boolean);
    for (const w of this.wheels) {
      let p = w.node.parent; w.inBogie = false;
      while (p) { if (p === front || p === rear) { w.inBogie = true; break; } p = p.parent; }
    }
    if (this.bogies.length < 2) this.warnings.push('Bogies non trouvés (bogie_front / bogie_rear) : la caisse suivra la voie sans articulation de bogies.');
    if (this.wheels.length === 0) this.warnings.push('Aucune roue nommée wheel*/axle* : pas d\'animation de roues.');
  }

  /**
   * Détache les bogies de la caisse : ils seront positionnés indépendamment
   * sur la voie, la caisse reposant sur leurs pivots.
   */
  detachBogies(parent) {
    for (const b of this.bogies) {
      b.userData.restPosition = b.position.clone();
      parent.attach(b);
    }
  }

  /** @param {number} angle angle de la roue de référence ; @param {number} refRadius son rayon */
  setWheelAngle(angle, refRadius = null) {
    const q = new THREE.Quaternion();
    const ax = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
    for (const w of this.wheels) {
      // les roues tournent autour de leur axe (Z local, transversal) ; sens horaire en marche avant
      const r = w.node.userData.radius;
      const a = refRadius && r ? angle * refRadius / r : angle;
      q.setFromAxisAngle(ax[w.axis] ?? ax.z, -a);
      w.node.quaternion.copy(w.base).multiply(q);
    }
    for (const r of this.rods) {
      r.node.position.set(r.base.x + Math.cos(-angle + r.phase) * r.crank, r.base.y + Math.sin(-angle + r.phase) * r.crank, r.base.z);
    }
  }

  /** Portes : 0 = fermées, 1 = ouvertes. Mouvement louvoyant (sortie) puis coulissant. */
  setDoors(open, sides = 'both') {
    for (const d of this.doors) {
      const active = sides === 'both' || sides === d.side;
      const t = active ? open : 0;
      const plugT = Math.min(1, t / 0.25);
      const slideT = Math.max(0, (t - 0.25) / 0.75);
      const ease = slideT * slideT * (3 - 2 * slideT);
      const out = (d.side === 'L' ? -1 : 1) * d.plug * plugT;
      d.node.position.set(d.base.x + d.slide * ease, d.base.y, d.base.z + out);
    }
  }

  /**
   * Pantographe : 0 = baissé, 1 = levé. Géométrie en Z (bras inférieur,
   * bras supérieur, archet) : l'archet reste horizontal. La hauteur de
   * contact (userData.reach, m au-dessus de l'articulation) fixe l'angle levé.
   */
  setPantograph(raise) {
    for (const p of this.pantographs) {
      if (p.lower && p.upper) {
        const l1 = p.node.userData.l1 ?? 1.4, l2 = p.node.userData.l2 ?? 1.5;
        const reach = p.node.userData.reach ?? 1.1;
        const aUp = Math.asin(Math.min(0.95, reach / (l1 + l2)));
        const a = 0.06 + raise * (aUp - 0.06);
        p.lower.rotation.z = a;
        p.upper.rotation.z = Math.PI - 2 * a;
        if (p.head) p.head.rotation.z = a - Math.PI;
      } else {
        p.node.scale.y = 0.15 + 0.85 * raise;
      }
    }
  }

  /**
   * Feux et éclairage intérieur. `ends` indique pour chaque extrémité du
   * modèle (F = avant du modèle, R = arrière) si elle est en tête ou en queue
   * du train : {F:'head'|'tail'|null, R:...}.
   */
  setLights({ ends = { F: 'head', R: null }, intensity = 1, interior = 0 }) {
    const endOf = (o) => (/_R(\b|_|$)/.test(o.name) ? 'R' : 'F');
    const apply = (o, v, color) => o.traverse((m) => {
      if (!m.isMesh || !m.material || !('emissiveIntensity' in m.material)) return;
      if (!m.userData.ownMaterial) { m.material = m.material.clone(); m.userData.ownMaterial = true; }
      m.material.emissive.setHex(color);
      m.material.emissiveIntensity = v;
    });
    for (const o of this.headLights) apply(o, ends[endOf(o)] === 'head' ? 8 * intensity : 0, 0xfff1d2);
    for (const o of this.tailLights) apply(o, ends[endOf(o)] === 'tail' ? 5 * intensity : 0, 0xff1a0a);
    for (const o of this.interiors) apply(o, interior * 0.9, 0xffe6bf);
    for (const m of this.root.userData.interiorMaterials ?? []) { m.emissive.setHex(0xffe6bf); m.emissiveIntensity = interior * 0.9; }
  }

  summary() {
    return { bogies: this.bogies.length, wheels: this.wheels.length, doors: this.doors.length, pantographs: this.pantographs.length, rods: this.rods.length, lights: this.headLights.length + this.tailLights.length, warnings: this.warnings };
  }
}
