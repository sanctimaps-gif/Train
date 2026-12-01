// Heure, date et position astronomique du soleil et de la lune.
// Formules simplifiées (déclinaison solaire, angle horaire) suffisantes
// pour obtenir des levers/couchers et des durées de jour cohérents avec la
// latitude et la saison.

const DEG = Math.PI / 180;

export class TimeOfDay {
  constructor({ latitude = 46, dayOfYear = 140, hour = 9, timeScale = 60 } = {}) {
    this.latitude = latitude;
    this.dayOfYear = dayOfYear;
    this.hour = hour;
    this.timeScale = timeScale; // secondes de jeu par seconde réelle
    this.paused = false;
  }

  update(dt) {
    if (this.paused) return;
    this.hour += dt * this.timeScale / 3600;
    while (this.hour >= 24) { this.hour -= 24; this.dayOfYear = (this.dayOfYear % 365) + 1; }
  }

  get declination() { return 23.44 * DEG * Math.sin(2 * Math.PI * (284 + this.dayOfYear) / 365); }

  /** Direction (unitaire) vers le soleil, repère monde : +Y haut, nord = -Z, est = +X. */
  sunDirection(out = [0, 0, 0]) {
    const phi = this.latitude * DEG, dec = this.declination;
    const H = (this.hour - 12) * 15 * DEG;
    const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
    const alt = Math.asin(sinAlt);
    const cosAz = (Math.sin(dec) - Math.sin(alt) * Math.sin(phi)) / (Math.cos(alt) * Math.cos(phi));
    let az = Math.acos(Math.max(-1, Math.min(1, cosAz))); // depuis le nord
    if (H > 0) az = 2 * Math.PI - az;
    out[0] = Math.cos(alt) * Math.sin(az);
    out[1] = Math.sin(alt);
    out[2] = -Math.cos(alt) * Math.cos(az);
    return out;
  }

  get sunElevation() { return Math.asin(this.sunDirection()[1]) / DEG; }

  /** Lune : approximativement opposée au soleil, décalée selon la phase. */
  moonDirection(out = [0, 0, 0]) {
    const phase = ((this.dayOfYear % 29.53) / 29.53) * 2 * Math.PI;
    const saved = this.hour;
    this.hour = (saved + 12 + phase / (2 * Math.PI) * 24 * 0.15) % 24;
    this.sunDirection(out);
    this.hour = saved;
    return out;
  }

  /** Durée du jour (h) pour la date et la latitude. */
  dayLength() {
    const x = -Math.tan(this.latitude * DEG) * Math.tan(this.declination);
    if (x <= -1) return 24; if (x >= 1) return 0;
    return 2 * Math.acos(x) / (15 * DEG);
  }

  get label() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  /** Phase de la journée (pour l'interface). */
  get phase() {
    const e = this.sunElevation;
    if (e < -6) return 'Nuit';
    if (e < 2) return this.hour < 12 ? 'Lever du soleil' : 'Coucher du soleil';
    if (this.hour < 10) return 'Matin';
    if (this.hour < 14) return 'Midi';
    if (this.hour < 18.5) return 'Après-midi';
    return 'Soirée';
  }
}

export const SEASON_DAY = { printemps: 110, 'été': 190, automne: 290, hiver: 15 };
