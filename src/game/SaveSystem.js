// Sauvegardes fiables : format versionné, somme de contrôle, écriture en
// deux temps (copie de secours puis emplacement principal), emplacements
// manuels et automatique, récupération en cas de données corrompues.

export const SAVE_VERSION = 2;
const PREFIX = 'railway-empire-3d:';

function checksum(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

/** localStorage peut lever une exception dans une iframe isolée : repli en mémoire. */
function safeLocalStorage() {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    const k = '__test__';
    s.setItem(k, '1'); s.removeItem(k);
    return s;
  } catch { return null; }
}

export class SaveSystem {
  constructor(storage = safeLocalStorage()) {
    this.storage = storage;
    this.memory = new Map(); // repli si le stockage est indisponible
  }

  _get(k) { try { return this.storage ? this.storage.getItem(PREFIX + k) : (this.memory.get(k) ?? null); } catch { return this.memory.get(k) ?? null; } }
  _set(k, v) {
    try { if (this.storage) { this.storage.setItem(PREFIX + k, v); return true; } } catch (e) { console.warn('[save] écriture impossible', e); }
    this.memory.set(k, v); return false;
  }
  _del(k) { try { this.storage?.removeItem(PREFIX + k); } catch { /* ignore */ } this.memory.delete(k); }

  /** Écrit une sauvegarde. Renvoie true si la relecture est identique. */
  save(slot, data) {
    const payload = JSON.stringify({ version: SAVE_VERSION, savedAt: new Date().toISOString(), data });
    const record = JSON.stringify({ sum: checksum(payload), payload });
    const prev = this._get('slot:' + slot);
    if (prev) this._set('backup:' + slot, prev);
    this._set('slot:' + slot, record);
    const check = this.load(slot);
    return !!check && JSON.stringify(check.data) === JSON.stringify(data);
  }

  _parse(raw) {
    if (!raw) return null;
    try {
      const rec = JSON.parse(raw);
      if (checksum(rec.payload) !== rec.sum) return null;
      const p = JSON.parse(rec.payload);
      return migrate(p);
    } catch { return null; }
  }

  /** Lecture ; utilise la copie de secours si l'emplacement est corrompu. */
  load(slot) {
    const main = this._parse(this._get('slot:' + slot));
    if (main) return main;
    const backup = this._parse(this._get('backup:' + slot));
    if (backup) { backup.recovered = true; return backup; }
    return null;
  }

  list() {
    const out = [];
    const keys = [];
    try { if (this.storage) for (let i = 0; i < this.storage.length; i++) keys.push(this.storage.key(i)); } catch { /* ignore */ }
    for (const k of this.memory.keys()) keys.push(PREFIX + k);
    for (const k of new Set(keys)) {
      if (!k?.startsWith(PREFIX + 'slot:')) continue;
      const slot = k.slice((PREFIX + 'slot:').length);
      const s = this.load(slot);
      if (s) out.push({ slot, savedAt: s.savedAt, level: s.data?.levelId, money: s.data?.economy?.money });
    }
    return out.sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
  }

  remove(slot) { this._del('slot:' + slot); this._del('backup:' + slot); }

  // profil global (progression, paramètres, droits d'extensions)
  saveProfile(profile) { return this.save('__profile', profile); }
  loadProfile() { return this.load('__profile')?.data ?? null; }
}

function migrate(p) {
  if (p.version === SAVE_VERSION) return p;
  if (p.version === 1) { p.data = { ...p.data, settings: p.data.settings ?? {} }; p.version = 2; return p; }
  return p;
}
