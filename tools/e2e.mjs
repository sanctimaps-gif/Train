// Tests de bout en bout dans Chromium :
//  1. tous les écrans de menu s'ouvrent sans erreur ;
//  2. import réel d'un modèle GLB (généré dans la page par GLTFExporter) et
//     d'un OBJ dans un emplacement, remplacement à chaud dans le monde ;
//  3. sauvegarde puis rechargement d'une partie.
// Usage : node tools/e2e.mjs [url]   (serveur de dev Vite lancé)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:5173/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
let failures = 0;
const check = (cond, label) => { console.log(`${cond ? '✔' : '✘'} ${label}`); if (!cond) failures++; };

await page.goto(url);
await page.waitForSelector('.menu-item');
for (const [btn, sel] of [['Niveaux', '.level-card'], ['Carte du monde', '.world-map'], ['Collection', '.asset-row'], ['Extensions', '.pack'], ['Paramètres', '.form'], ['Défis', '.challenge'], ['Construction libre', '.form']]) {
  await page.click(`.menu-item:has-text("${btn}")`);
  const ok = await page.waitForSelector(sel, { timeout: 20000 }).then(() => true).catch(() => false);
  check(ok, `écran « ${btn} »`);
  if (btn === 'Niveaux') check((await page.$$('.level-card')).length === 60, '60 niveaux listés');
  if (btn === 'Extensions') {
    const disabled = await page.$$eval('.pack button', (bs) => bs.every((b) => b.disabled));
    check(disabled, 'achats désactivés sans fournisseur de paiement');
  }
  await page.click('button.back');
  await page.waitForSelector('.menu-item');
}

await page.evaluate(() => window.game.startLevel('fr-villages', { mode: 'career' }));
await page.waitForSelector('.hud:not(.hidden)', { timeout: 300000 });

// --- import GLB réel (fichier binaire produit par GLTFExporter) ---
const glb = await page.evaluate(async () => {
  const THREE = window.__THREE;
  const { GLTFExporter } = window.__GLTFExporter;
  // locomotive d'essai : avant vers +Z (convention glTF), unités en centimètres
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(290, 380, 2600), new THREE.MeshStandardMaterial({ color: 0xaa2222 }));
  body.position.y = 260; body.name = 'caisse_test'; root.add(body);
  for (const [n, z] of [['bogie_front', 900], ['bogie_rear', -900]]) {
    const b = new THREE.Group(); b.name = n; b.position.set(0, 0, z);
    for (const dz of [-130, 130]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(45, 45, 150, 16).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x333333 }));
      w.name = `wheel_${n}_${dz}`; w.position.set(0, 45, dz); b.add(w);
    }
    root.add(b);
  }
  const data = await new GLTFExporter().parseAsync(root, { binary: true });
  const file = new File([data], 'loco_test.glb', { type: 'model/gltf-binary' });
  const g = window.game, reg = g.engine.registry;
  const slot = g.world.trainVisuals[0].vehicles[0].vehicle.stock.assetSlot;
  const st = await reg.assignFiles(slot, [file], { forward: '+z', up: '+y' });
  const tv = g.world.trainVisuals[0];
  const vv = tv.vehicles.find((v) => v.vehicle.stock.assetSlot === slot);
  const test = vv.bodyHolder.getObjectByName('caisse_test');
  const len = test ? new THREE.Box3().setFromObject(test).getSize(new THREE.Vector3()).x : 0;
  return { state: st.state, message: st.message, hasTestBody: !!test, bogies: vv.rig.bogies.length, wheels: vv.rig.wheels.length, len, expected: vv.vehicle.stock.length };
});
console.log(JSON.stringify(glb));
check(glb.state === 'model', 'GLB chargé dans l\'emplacement');
check(glb.hasTestBody, 'les trains du monde utilisent le modèle importé (remplacement à chaud)');
check(glb.bogies === 2 && glb.wheels === 4, 'bogies et roues du modèle importé reconnus');
check(Math.abs(glb.len - glb.expected) < 0.05, `échelle ajustée à la longueur de référence (${glb.len.toFixed(2)} m)`);

// --- import OBJ réel ---
const obj = await page.evaluate(async () => {
  const objText = ['o heurtoir', 'v -1 0 -1', 'v 1 0 -1', 'v 1 0 1', 'v -1 0 1', 'v -1 1.4 -1', 'v 1 1.4 -1', 'v 1 1.4 1', 'v -1 1.4 1',
    'f 1 2 3 4', 'f 5 8 7 6', 'f 1 5 6 2', 'f 2 6 7 3', 'f 3 7 8 4', 'f 4 8 5 1'].join('\n');
  const file = new File([objText], 'heurtoir.obj', { type: 'text/plain' });
  const st = await window.game.engine.registry.assignFiles('rails/buffer-stop', [file]);
  const inst = window.game.engine.registry.create('rails/buffer-stop');
  return { state: st.state, source: inst.source };
});
check(obj.state === 'model' && obj.source === 'model', 'OBJ chargé et utilisé');

// --- retour au modèle provisoire ---
const back = await page.evaluate(async () => {
  const reg = window.game.engine.registry;
  const vv = window.game.world.trainVisuals[0].vehicles[0];
  await reg.reset(vv.vehicle.stock.assetSlot); // revient au modèle du manifeste
  await reg.reset('rails/buffer-stop');           // revient au modèle provisoire
  return { source: vv.instance.source, testGone: !vv.bodyHolder.getObjectByName('caisse_test'), bogies: vv.rig.bogies.length, buffer: reg.create('rails/buffer-stop').source };
});
check(back.source === 'model' && back.testGone && back.bogies === 2, 'retour au modèle du manifeste après réinitialisation');
check(back.buffer === 'placeholder', 'retour au modèle provisoire quand le manifeste ne déclare rien');
// --- modèles réels du manifeste chargés et animables ---
const real = await page.evaluate(() => {
  const g = window.game; const reg = g.engine.registry;
  const failed = [...reg.entries.keys()].filter((id) => reg.status.get(id)?.state !== 'model');
  const vv = g.world.trainVisuals[0].vehicles[0];
  return { failed, rig: vv.rig.summary() };
});
check(real.failed.length === 0, `tous les modèles du manifeste sont chargés (${real.failed.join(', ') || 'ok'})`);
check(real.rig.bogies === 2 && real.rig.wheels === 4 && real.rig.doors >= 4 && real.rig.pantographs === 1, `automotrice importée : bogies, roues, portes, pantographe animés (${JSON.stringify(real.rig)})`);

// --- locomotive à vapeur importée : bogie avant, bogie de tender, roues motrices, bielles ---
const steam = await page.evaluate(async () => {
  const { AnimationRig } = await import('/src/assets/AnimationRig.js');
  const obj = window.game.engine.registry.create('locomotives/vinish-steam').object;
  const rig = new AnimationRig(obj);
  return { ...rig.summary(), front: rig.bogies[0]?.name, rear: rig.bogies[1]?.name };
});
console.log(JSON.stringify(steam));
check(steam.front === 'Leading_Bogie' && steam.rear === 'Tender_Bogie_2' && steam.wheels >= 9 && steam.rods >= 2, 'vapeur importée : bogies, roues motrices et bielles reconnus');

// --- sauvegarde / chargement ---
const save = await page.evaluate(async () => {
  const g = window.game;
  for (let i = 0; i < 3000; i++) g.world.simulate(0.1);
  g.world.economy.money = 123456;
  const hour = g.world.time.hour;
  g.saveGame('e2e', true);
  const old = g.world;
  g.loadSave('e2e');
  await new Promise((r) => {
    const t = setInterval(() => { if (g.world && g.world !== old && !g.engine.suspended) { clearInterval(t); r(); } }, 300);
    setTimeout(() => { clearInterval(t); r(); }, 240000);
  });
  const res = { money: g.world?.economy.money, hour: g.world?.time.hour, savedHour: hour };
  g.saves.remove('e2e');
  return res;
});
console.log(JSON.stringify(save));
// le budget évolue dès la reprise (coûts d'exploitation) : tolérance de quelques euros
check(Math.abs(save.money - 123456) < 50, 'sauvegarde rechargée (budget restauré)');
check(Math.abs(save.hour - save.savedHour) < 0.05, 'sauvegarde rechargée (heure restaurée)');

check(errors.length === 0, `aucune erreur JavaScript (${errors.length})`);
for (const e of errors.slice(0, 10)) console.log('  ', e);
await browser.close();
process.exit(failures ? 1 : 0);
