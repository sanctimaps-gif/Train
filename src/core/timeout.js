// Limite de temps : certaines intégrations (iframes isolées, navigation privée
// sur iOS) laissent IndexedDB ou fetch sans réponse ; le jeu ne doit jamais
// rester bloqué au démarrage pour autant.
export function withTimeout(promise, ms, fallback) {
  let t;
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((r) => { t = setTimeout(() => r(fallback), ms); }),
  ]).finally(() => clearTimeout(t));
}

/** Rapport d'étape sur l'écran de démarrage (diagnostic visible par le joueur). */
export function bootStage(text) {
  try { window.__bootStage?.(text); } catch { /* écran déjà retiré */ }
}
