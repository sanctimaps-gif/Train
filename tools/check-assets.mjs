// Vérifie public/assets/manifest.json : emplacements connus, fichiers
// présents, formats pris en charge. Usage : npm run check:assets
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_SLOTS } from '../src/assets/AssetSlots.js';
import { GENERATORS } from '../src/assets/ProceduralTextures.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = resolve(root, 'public/assets');
const manifest = JSON.parse(readFileSync(resolve(base, 'manifest.json'), 'utf8'));
const MODEL_EXT = ['glb', 'gltf', 'obj'];
const TEX_EXT = ['png', 'jpg', 'jpeg', 'webp', 'ktx2'];
let errors = 0, ok = 0;
const err = (m) => { console.log('✘', m); errors++; };

for (const [slot, e] of Object.entries(manifest.models ?? {})) {
  if (!ASSET_SLOTS[slot]) { err(`emplacement inconnu : ${slot}`); continue; }
  if (!e.file) { err(`${slot} : champ "file" manquant`); continue; }
  const ext = e.file.split('.').pop().toLowerCase();
  if (!MODEL_EXT.includes(ext)) err(`${slot} : format .${ext} non pris en charge`);
  if (!existsSync(resolve(base, e.file))) err(`${slot} : fichier introuvable ${e.file}`);
  else ok++;
  if (e.mtl && !existsSync(resolve(base, e.mtl))) err(`${slot} : fichier MTL introuvable ${e.mtl}`);
}
for (const [name, set] of Object.entries(manifest.textures ?? {})) {
  if (!GENERATORS[name]) err(`texture inconnue : ${name} (noms valides : ${Object.keys(GENERATORS).join(', ')})`);
  for (const [k, f] of Object.entries(set)) {
    if (k.startsWith('_')) continue;
    const ext = String(f).split('.').pop().toLowerCase();
    if (!TEX_EXT.includes(ext)) err(`texture ${name}.${k} : format .${ext} non pris en charge`);
    else if (!existsSync(resolve(base, f))) err(`texture ${name}.${k} : fichier introuvable ${f}`);
    else ok++;
  }
}
const total = Object.keys(ASSET_SLOTS).length;
const mapped = Object.keys(manifest.models ?? {}).length;
console.log(`${ok} fichier(s) valide(s), ${errors} erreur(s). Emplacements avec modèle réel : ${mapped}/${total} (les autres utilisent le modèle provisoire procédural).`);
process.exit(errors ? 1 : 0);
