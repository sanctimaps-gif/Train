// Copie les décodeurs Draco / Basis fournis par le paquet three dans public/libs
// (aucun téléchargement externe : ils sont déjà dans node_modules).
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const pairs = [
  ['node_modules/three/examples/jsm/libs/draco/gltf', 'public/libs/draco'],
  ['node_modules/three/examples/jsm/libs/basis', 'public/libs/basis'],
];
for (const [from, to] of pairs) {
  const src = resolve(root, from);
  if (!existsSync(src)) { console.warn('[decoders] absent :', from); continue; }
  mkdirSync(resolve(root, to), { recursive: true });
  cpSync(src, resolve(root, to), { recursive: true });
  console.log('[decoders] copié', from, '->', to);
}
