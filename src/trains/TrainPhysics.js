// Dynamique longitudinale d'un train : effort de traction limité par la
// puissance et l'adhérence, résistance à l'avancement (formule de Davis),
// effet des déclivités, freinage progressif avec limitation du jerk.

export const G = 9.81;

export function consistStats(stocks) {
  let mass = 0, power = 0, te = 0, length = 0, brake = Infinity, maxSpeed = Infinity, poweredMass = 0, axles = 0;
  for (const s of stocks) {
    mass += s.mass; power += s.power; te += s.tractiveEffort; length += s.length;
    brake = Math.min(brake, s.brakeDecel); maxSpeed = Math.min(maxSpeed, s.maxSpeed);
    if (s.powered) poweredMass += s.mass;
    axles += s.axlesPerBogie * 2;
  }
  return { mass: mass * 1000, power: power * 1000, tractiveEffort: te * 1000, length,
    brakeDecel: brake, maxSpeed: maxSpeed / 3.6, poweredMass: poweredMass * 1000, axles };
}

export class TrainPhysics {
  constructor(stats) {
    this.stats = stats;
    this.v = 0;           // m/s (toujours >= 0 dans le sens de marche)
    this.a = 0;           // m/s²
    this.throttle = 0;    // 0..1
    this.brake = 0;       // 0..1
    this.adhesion = 0.33; // coefficient d'adhérence (rail sec)
    this.jerk = 0.6;      // m/s³
  }

  tractionForce(v) {
    const { power, tractiveEffort, poweredMass } = this.stats;
    const adhesionLimit = poweredMass * G * this.adhesion;
    const powerLimit = power / Math.max(v, 0.5);
    return Math.min(tractiveEffort, powerLimit, adhesionLimit);
  }

  resistance(v) {
    const m = this.stats.mass;
    // Davis : A + B v + C v² (valeurs typiques matériel européen)
    return m * G * 0.0016 + 22 * this.stats.axles * v * 0.1 + 0.6 * v * v * (1 + this.stats.length / 100);
  }

  /** Décélération de freinage maximale atteignable avec l'adhérence actuelle. */
  maxBrakeDecel() {
    return Math.min(this.stats.brakeDecel, this.adhesion * G * 0.85);
  }

  /**
   * Avance la simulation.
   * @param {number} dt
   * @param {number} grade déclivité moyenne sous le train (montée > 0)
   */
  step(dt, grade) {
    const m = this.stats.mass;
    const v = this.v;
    const Ft = this.throttle * this.tractionForce(v);
    const Fb = this.brake * this.maxBrakeDecel() * m;
    const Fg = m * G * grade / Math.sqrt(1 + grade * grade);
    const Fr = v > 0.01 ? this.resistance(v) : 0;
    let target = (Ft - Fb - Fr - Fg) / m;
    // à l'arrêt, freins et frottements maintiennent le train immobile
    if (v <= 0.001 && target < 0 && Ft < Fg + Fb + 1) {
      const hold = this.brake > 0.05 || Ft === 0;
      if (hold) target = 0;
    }
    // limitation du jerk pour des accélérations progressives
    const maxDa = this.jerk * dt;
    this.a += Math.max(-maxDa * 2, Math.min(maxDa, target - this.a));
    if (target < this.a && this.brake > 0.5) this.a = Math.max(target, this.a - maxDa * 3);
    let nv = v + this.a * dt;
    if (nv < 0) { nv = 0; this.a = 0; }
    if (nv > this.stats.maxSpeed * 1.02) nv = this.stats.maxSpeed * 1.02;
    const ds = (v + nv) / 2 * dt;
    this.v = nv;
    return ds;
  }
}
