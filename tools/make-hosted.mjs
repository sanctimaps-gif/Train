// Prépare dist/ pour un hébergement qui ne sert que des types web standard :
// chaque .glb est converti en glTF JSON autonome (données en base64, format
// glTF 2.0 officiel) enregistré en .gltf.json, et le manifeste est mis à jour.
// Usage : npm run build && node tools/make-hosted.mjs
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist/assets');
const manifestPath = resolve(dist, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

function glbToGltf(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('pas un GLB');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binHeader = 20 + jsonLen;
  if (binHeader < buf.length) {
    const binLen = buf.readUInt32LE(binHeader);
    const bin = buf.subarray(binHeader + 8, binHeader + 8 + binLen);
    json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
  }
  return JSON.stringify(json);
}

for (const [slot, e] of Object.entries(manifest.models)) {
  if (!e.file.endsWith('.glb')) continue;
  const src = resolve(dist, e.file);
  const out = e.file.replace(/\.glb$/, '.gltf.json');
  writeFileSync(resolve(dist, out), glbToGltf(readFileSync(src)));
  unlinkSync(src);
  e.file = out; e.format = 'gltf';
  console.log(slot, '->', out);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

// JavaScript et CSS intégrés dans la page : aucun fichier de script séparé à charger
import { readdirSync } from 'node:fs';
const htmlPath = resolve(dist, '../index.html');
let html = readFileSync(htmlPath, 'utf8');
html = html.replace(/<script type="module" crossorigin src="\.\/assets\/([^"]+\.js)"><\/script>/, (_, f) => {
  const js = readFileSync(resolve(dist, f), 'utf8').replace(/<\/script/gi, '<\\/script');
  unlinkSync(resolve(dist, f));
  console.log('script intégré :', f, (js.length / 1024).toFixed(0), 'Ko');
  return `<script type="module">${js}</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/assets\/([^"]+\.css)">/, (_, f) => {
  const css = readFileSync(resolve(dist, f), 'utf8');
  unlinkSync(resolve(dist, f));
  return `<style>${css}</style>`;
});
writeFileSync(htmlPath, html);
console.log('fichiers restants :', readdirSync(dist).join(', '));
