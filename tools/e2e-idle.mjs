// Test de bout en bout du jeu principal (téléphone, appuis réels) :
// encaissement, achat, quête, bonus, gains hors ligne, changement de région.
// Usage : node tools/e2e-idle.mjs [url]   (SHOTS=dossier/ pour des captures)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const S = process.env.SHOTS ?? null;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
let fail = 0; const check = (c, l) => { console.log(`${c ? '✔' : '✘'} ${l}`); if (!c) fail++; };
await page.goto(process.argv[2] ?? 'http://localhost:5173/');
await page.waitForSelector('.menu-item');
await page.evaluate(() => localStorage.clear());
await page.reload(); await page.waitForSelector('.menu-item');
await page.click('.menu-item:has-text("Jouer")');
await page.waitForSelector('.idle', { timeout: 300000 });
// attendre une livraison puis encaisser au doigt
await page.waitForSelector('.id-station.unload .cash:visible', { timeout: 120000 });
const before = await page.evaluate(() => window.game.idle.money);
await page.tap('.id-station.unload .cash', { force: true });
const after = await page.evaluate(() => window.game.idle.money);
check(after > before, `encaissement au toucher (${before.toFixed(0)} → ${after.toFixed(0)})`);
// appui sur la station de chargement : accélère
const t0 = await page.evaluate(() => window.game.idle.routes[0].trains[0].t);
// ouvrir la fiche de ligne et acheter
await page.evaluate(() => { window.game.idle.money = 500; });
await page.tap('.id-station.load .label', { force: true });
await page.waitForSelector('.id-sheet:not(.hidden) .id-offer');
const lvl0 = await page.evaluate(() => window.game.idle.routes[0].unload.level);
await page.tap('.id-offer:has-text("Centrale") .o-buy');
const lvl1 = await page.evaluate(() => window.game.idle.routes[0].unload.level);
check(lvl1 === lvl0 + 1, 'achat depuis la fiche de ligne');
await page.tap('.id-qty button:has-text("Max")');
await page.waitForTimeout(400);
if (S) await page.screenshot({ path: S + 'e2-sheet.png' });
await page.tap('.sh-close');
// quête : ouvrir le panneau puis réclamer
await page.evaluate(() => { const g = window.game.idle; g.departures = 50; g.money = 1e4; g.buyMany('charbon', 'unload', 6); g.buy('charbon', 'addTrain'); });
await page.tap('.id-qhead');
await page.waitForSelector('.q-claim');
const m0 = await page.evaluate(() => window.game.idle.money);
await page.tap('.q-claim');
await page.waitForTimeout(300);
check(await page.evaluate((m) => window.game.idle.money > m, m0), 'quête réclamée');
if (S) await page.screenshot({ path: S + 'e2-quests.png' });
// bonus
await page.tap('.id-btn.boost');
check(await page.evaluate(() => window.game.idle.boostActive), 'bonus ×2 actif');
// rechargement : gains hors ligne (sauvegarde vieillie de 2 h)
await page.evaluate(() => { const G = window.game; G.quitIdle(); const d = G.saves.load('empire').data; d.regions.vallee.savedAt -= 2 * 3600 * 1000; G.saves.save('empire', d); });
await page.reload(); await page.waitForSelector('.menu-item');
await page.click('.menu-item:has-text("Jouer")');
await page.waitForSelector('.id-modal', { timeout: 300000 });
if (S) await page.screenshot({ path: S + 'e2-offline.png' });
const m1 = await page.evaluate(() => window.game.idle.money);
await page.tap('.id-modal button.primary');
check(await page.evaluate((m) => window.game.idle.money > m, m1), 'gains hors ligne encaissés');
// régions : terminer la Vallée et partir pour les Plateaux
await page.evaluate(() => { const g = window.game.idle; g.completed = true; g.phase = 3; });
await page.tap('.id-btn:has-text("Régions")');
await page.tap('.id-region-card button.primary');
await page.waitForFunction(() => window.game.idle?.region.id === 'plateaux' && document.querySelector('.idle'), null, { timeout: 300000 });
await page.waitForTimeout(4000);
if (S) await page.screenshot({ path: S + 'e2-plateaux.png' });
check(true, 'région 2 chargée');
await page.evaluate(() => { window.game.idleSave.regions.plateaux = { ...window.game.idle.serialize(), completed: true }; window.game.idle.completed = true; });
await page.evaluate(() => window.game.startIdle('metropole'));
await page.waitForFunction(() => window.game.idle?.region.id === 'metropole' && document.querySelector('.idle'), null, { timeout: 300000 });
await page.evaluate(() => { const g = window.game.idle; g.money = 1e12; for (const r of g.routes) { g.buy(r.def.id, 'unlock'); g.buy(r.def.id, 'addTrain'); g.buyMany(r.def.id, 'load', 30); } });
await page.waitForTimeout(6000);
if (S) await page.screenshot({ path: S + 'e2-metropole.png' });
check(errors.length === 0, `aucune erreur console (${errors.slice(0, 5).join(' | ')})`);
console.log(fail ? `${fail} échec(s)` : 'OK');
process.exitCode = fail ? 1 : 0;
await browser.close();
