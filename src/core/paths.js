// Emplacements des ressources publiques. Par défaut, à côté de la page
// (`assets/`, `libs/`). La version GitHub Pages (dossier play/) lit les
// fichiers du dépôt dans ../public/ pour ne pas dupliquer les modèles.
const env = import.meta.env ?? {};
export const ASSET_BASE = env.VITE_ASSET_BASE || 'assets/';
export const LIBS_BASE = env.VITE_LIBS_BASE || 'libs/';
