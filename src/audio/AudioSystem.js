// Ambiance sonore synthétisée en temps réel (Web Audio), spatialisée selon
// la position de la caméra : roulement, moteurs, freins, avertisseur,
// carillon et fermeture des portes, vent, pluie, tonnerre (retardé selon la
// distance), oiseaux, annonces en gare (synthèse vocale du navigateur).
// Aucun fichier son n'est requis ; des fichiers réels pourront remplacer
// chaque générateur plus tard.

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.8;
    this.trains = new Map();
    this.announcements = true;
  }

  /** À appeler depuis un geste utilisateur (contrainte des navigateurs). */
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    this.noise = this._noiseBuffer(3);
    // ambiances
    this.wind = this._loop(this.noise, 'lowpass', 500, 0);
    this.rain = this._loop(this.noise, 'highpass', 1800, 0);
    this.birdTimer = 2;
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  _noiseBuffer(seconds) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.6 + last * 3; }
    return b;
  }

  _loop(buffer, type, freq, gain, dest = this.master) {
    const src = this.ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(dest);
    src.start();
    return { src, filter: f, gain: g };
  }

  _panner(x, y, z) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 18; p.rolloffFactor = 1.3; p.maxDistance = 4000;
    this._setPos(p, x, y, z);
    p.connect(this.master);
    return p;
  }

  _setPos(node, x, y, z) {
    if (node.positionX) { node.positionX.value = x; node.positionY.value = y; node.positionZ.value = z; } else node.setPosition(x, y, z);
  }

  updateListener(camera) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const p = camera.position;
    const f = camera.getWorldDirection(camera.userData._dir ?? (camera.userData._dir = camera.position.clone()));
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }

  /** Sons d'un train : roulement (bruit filtré), moteur (oscillateurs), crissement de freins. */
  trainVoice(id) {
    if (!this.ctx) return null;
    if (this.trains.has(id)) return this.trains.get(id);
    const pan = this._panner(0, 0, 0);
    const roll = this._loop(this.noise, 'bandpass', 300, 0, pan);
    roll.filter.Q.value = 0.7;
    const rumble = this._loop(this.noise, 'lowpass', 120, 0, pan);
    const motor = this.ctx.createOscillator(); motor.type = 'sawtooth';
    const motor2 = this.ctx.createOscillator(); motor2.type = 'square';
    const mf = this.ctx.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 900;
    const mg = this.ctx.createGain(); mg.gain.value = 0;
    motor.connect(mf); motor2.connect(mf); mf.connect(mg).connect(pan);
    motor.start(); motor2.start();
    const squeal = this.ctx.createOscillator(); squeal.type = 'sine'; squeal.frequency.value = 2900;
    const sg = this.ctx.createGain(); sg.gain.value = 0;
    squeal.connect(sg).connect(pan); squeal.start();
    const v = { pan, roll, rumble, motor, motor2, mg, squeal, sg, clickPhase: 0 };
    this.trains.set(id, v);
    return v;
  }

  updateTrain(id, { position, speed, throttle, brake, inTunnel, diesel }) {
    const v = this.trainVoice(id);
    if (!v) return;
    const t = this.ctx.currentTime;
    this._setPos(v.pan, position.x, position.y, position.z);
    const k = Math.min(1, speed / 30);
    const tunnel = inTunnel ? 1.8 : 1;
    v.roll.gain.gain.setTargetAtTime(0.35 * k * tunnel, t, 0.2);
    v.roll.filter.frequency.setTargetAtTime(250 + speed * 18, t, 0.2);
    v.rumble.gain.gain.setTargetAtTime(0.5 * k * tunnel, t, 0.2);
    const base = diesel ? 38 + speed * 1.5 : 60 + speed * 9;
    v.motor.frequency.setTargetAtTime(base, t, 0.15);
    v.motor2.frequency.setTargetAtTime(base * (diesel ? 2.01 : 1.5), t, 0.15);
    v.mg.gain.setTargetAtTime((diesel ? 0.08 + 0.12 * throttle : 0.05 * throttle * (0.3 + k)) * tunnel, t, 0.2);
    const squeal = brake > 0.25 && speed > 0.3 && speed < 7 ? 0.05 * brake : 0;
    v.sg.gain.setTargetAtTime(squeal, t, 0.08);
    v.squeal.frequency.setTargetAtTime(2700 + Math.sin(t * 7) * 120, t, 0.05);
  }

  horn(position, long = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = this._panner(position.x, position.y, position.z);
    const g = this.ctx.createGain(); g.gain.value = 0;
    g.connect(pan);
    const dur = long ? 1.6 : 0.7;
    for (const f of [370, 466]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      o.connect(lp).connect(g); o.start(t); o.stop(t + dur + 0.2);
    }
    g.gain.setTargetAtTime(0.22, t, 0.03);
    g.gain.setTargetAtTime(0, t + dur, 0.06);
    setTimeout(() => pan.disconnect(), (dur + 1) * 1000);
  }

  /** Carillon d'information voyageurs (deux notes génériques). */
  chime(position) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = this._panner(position.x, position.y + 4, position.z);
    [[659, 0], [523, 0.45]].forEach(([f, d]) => {
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = this.ctx.createGain(); g.gain.value = 0;
      o.connect(g).connect(pan);
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.25, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + d + 1.2);
      o.start(t + d); o.stop(t + d + 1.3);
    });
  }

  /** Petits sons d'interface (non spatialisés) : 'coin' (encaissement), 'click' (achat). */
  play(kind) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const notes = kind === 'coin' ? [[1318, 0], [1760, 0.07]] : [[880, 0], [1175, 0.05]];
    for (const [f, d] of notes) {
      const o = this.ctx.createOscillator(); o.type = kind === 'coin' ? 'triangle' : 'sine'; o.frequency.value = f;
      const g = this.ctx.createGain(); g.gain.value = 0;
      o.connect(g).connect(this.master);
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.08, t + d + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.25);
      o.start(t + d); o.stop(t + d + 0.3);
    }
  }

  /** Signal sonore de fermeture des portes. */
  doorBeep(position) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pan = this._panner(position.x, position.y, position.z);
    for (let i = 0; i < 4; i++) {
      const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1450;
      const g = this.ctx.createGain(); g.gain.value = 0;
      o.connect(g).connect(pan);
      g.gain.setValueAtTime(0.05, t + i * 0.35); g.gain.setValueAtTime(0, t + i * 0.35 + 0.18);
      o.start(t + i * 0.35); o.stop(t + i * 0.35 + 0.2);
    }
    // soufflet pneumatique des portes
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0, t + 1.4); g.gain.linearRampToValueAtTime(0.12, t + 1.5); g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    src.connect(f).connect(g).connect(pan); src.start(t + 1.4); src.stop(t + 2.8);
  }

  announce(text, distance = 30) {
    if (!this.announcements || typeof speechSynthesis === 'undefined') return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR'; u.rate = 0.95;
    u.volume = Math.max(0, Math.min(1, this.volume * 25 / Math.max(25, distance)));
    if (u.volume < 0.05) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  thunder(distance) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(80, 600 - distance / 10);
    const g = this.ctx.createGain();
    const vol = Math.min(0.9, 600 / distance);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 3 + distance / 1500);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 6);
  }

  setWeather({ rain, wind, snow }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rain.gain.gain.setTargetAtTime(rain * 0.25, t, 0.5);
    this.wind.gain.gain.setTargetAtTime(0.03 + wind * 0.18 + snow * 0.05, t, 0.8);
    this.wind.filter.frequency.setTargetAtTime(300 + wind * 600 + Math.sin(t * 0.3) * 120, t, 0.8);
    this._weather = { rain, wind };
  }

  /** Oiseaux : gazouillis synthétisés, le jour et par beau temps. */
  ambient(dt, { day, cameraHeight }) {
    if (!this.ctx) return;
    this.birdTimer -= dt;
    if (this.birdTimer > 0) return;
    this.birdTimer = 1.5 + Math.random() * 5;
    if (day < 0.5 || (this._weather?.rain ?? 0) > 0.2 || cameraHeight > 250) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'sine';
    const g = this.ctx.createGain(); g.gain.value = 0;
    const p = this.ctx.createStereoPanner(); p.pan.value = Math.random() * 2 - 1;
    o.connect(g).connect(p).connect(this.master);
    const base = 2200 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const s = t + i * 0.13;
      o.frequency.setValueAtTime(base, s); o.frequency.exponentialRampToValueAtTime(base * 1.5, s + 0.06);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.03, s + 0.02); g.gain.linearRampToValueAtTime(0, s + 0.1);
    }
    o.start(t); o.stop(t + n * 0.13 + 0.2);
  }
}
