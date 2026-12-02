// Persistance locale (IndexedDB) des modèles importés par glisser-déposer :
// les fichiers restent dans le navigateur et sont rechargés au démarrage.

const DB = 'railway-empire-assets';
const STORE = 'overrides';

function open() {
  return new Promise((resolve, reject) => {
    let idb = null;
    try { idb = globalThis.indexedDB; } catch { idb = null; }
    if (!idb) { reject(new Error('IndexedDB indisponible')); return; }
    let req;
    try { req = idb.open(DB, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r?.result);
    t.onerror = () => reject(t.error);
  }));
}

export const AssetStore = {
  /** @returns {Promise<Record<string, {files:{name,blob}[], settings:object}>>} */
  async all() {
    try {
      const db = await open();
      return await new Promise((resolve, reject) => {
        const out = {};
        const req = db.transaction(STORE).objectStore(STORE).openCursor();
        req.onsuccess = () => { const c = req.result; if (c) { out[c.key] = c.value; c.continue(); } else resolve(out); };
        req.onerror = () => reject(req.error);
      });
    } catch { return {}; }
  },
  put(slotId, value) { return tx('readwrite', (s) => s.put(value, slotId)).catch(() => {}); },
  remove(slotId) { return tx('readwrite', (s) => s.delete(slotId)).catch(() => {}); },
};
