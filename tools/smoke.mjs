// Test de fumée dans un vrai navigateur : charge le jeu, lance le niveau de
// référence, fait tourner la simulation et vérifie l'absence d'erreurs.
// Usage : node tools/smoke.mjs [url] [dossier_captures]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? null;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); else if (m.type() === 'info') console.log(m.text()); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}\n${e.stack}`));
await page.goto(url);
await page.waitForSelector('.menu-item', { timeout: 30000 });
if (out) await page.screenshot({ path: `${out}/01-menu.png` });
const t0 = Date.now();
await page.click('text=Nouvelle partie');
await Promise.race([page.waitForSelector('.hud:not(.hidden)', { timeout: 900000 }), page.waitForSelector('.toast.error', { timeout: 900000 }).then(async () => { throw new Error('Erreur affichée : ' + await page.textContent('.toast.error')); })]);
console.log('Niveau chargé en', ((Date.now() - t0) / 1000).toFixed(1), 's');
await page.waitForTimeout(4000);
const info = await page.evaluate(() => {
  const g = window.game; const w = g.world;
  return { fps: g.engine.stats.fps, calls: g.engine.stats.drawCalls, tris: g.engine.stats.triangles, trees: w.treeCount, trains: w.ops.services.map((s) => ({ name: s.train.name, s: s.train.s, v: s.train.speed, msg: s.message })) };
});
console.log(JSON.stringify(info, null, 1));
if (out) await page.screenshot({ path: `${out}/02-level.png` });
// Vues supplémentaires : la simulation est accélérée pour voir les trains rouler
const { readFileSync } = await import('node:fs');
const shots = process.argv[4] ? JSON.parse(readFileSync(process.argv[4], 'utf8')) : [];
for (const { name, code, wait } of shots) {
  await page.evaluate(code);
  await page.waitForTimeout(Number(wait ?? 4000));
  if (out) await page.screenshot({ path: `${out}/${name}.png` });
  console.log('capture', name, await page.evaluate(() => JSON.stringify(window.game.world.ops.services.map((s) => [s.train.name, Math.round(s.train.speed * 3.6), s.message]))));
}
console.log('Erreurs/avertissements :', errors.length);
for (const e of errors.slice(0, 30)) console.log(e);
await browser.close();
