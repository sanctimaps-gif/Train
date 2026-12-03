// Point d'entrée : contrôleur de partie (modes carrière, construction
// libre, défis), profil joueur, sauvegardes automatiques et manuelles.

import './styles.css';
import { bootStage } from './core/timeout.js';

window.__mainRunning = true;
bootStage('Script du jeu chargé — démarrage…');
import { Engine } from './core/Engine.js';
import { mergeSettings, QUALITY_PRESETS } from './core/Settings.js';
import { UI } from './ui/UI.js';
import { World } from './world/World.js';
import { getLevel, loadDefinition } from './levels/LevelRegistry.js';
import { SaveSystem } from './game/SaveSystem.js';
import { Store } from './game/Store.js';
import { Progression } from './game/Missions.js';
import { PRICES } from './game/Economy.js';
import { ArcadeWorld } from './arcade/ArcadeWorld.js';
import { ArcadeUI } from './arcade/ArcadeUI.js';
import { ARCADE_LEVEL } from './arcade/arcadeLevel.js';
import { IdleGame } from './idle/IdleGame.js';
import { IdleWorld } from './idle/IdleWorld.js';
import { IdleUI } from './idle/IdleUI.js';
import { REGIONS, regionById } from './idle/regions.js';

class Game {
  constructor() {
    bootStage('Lecture des sauvegardes…');
    this.saves = new SaveSystem();
    const profile = this.saves.loadProfile() ?? {};
    this.settings = mergeSettings(profile.settings);
    // appareils mobiles : préréglage « bas » par défaut (mémoire et GPU limités)
    if (!profile.settings && (matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 820)) {
      this.settings.preset = 'bas';
      this.settings.graphics = { ...QUALITY_PRESETS.bas };
    }
    this.progression = new Progression(profile.progression);
    this.store = new Store({ entitlements: profile.store?.entitlements ?? {} });
    this.engine = new Engine(document.getElementById('viewport'), this.settings);
    this.ui = new UI(document.getElementById('ui'), this);
    this.mode = null;
    this.world = null;
    this.autosaveTimer = 0;
    this.hudTimer = 0;
    this.missionTimer = 0;
    window.game = this; // accès console / tests
  }

  async init() {
    bootStage('Préparation des textures et des modèles…');
    await this.engine.init();
    window.__gameStarted = true;
    document.getElementById('boot')?.remove();
    this.engine.start();
    this.engine.frameListeners.add((dt) => this._frame(dt));
    window.addEventListener('beforeunload', () => { if (this.mode === 'idle') this.saveIdle(); else if (this.mode === 'arcade') this.saveArcade(); else if (this.world && this.mode !== 'challenge') this.saveGame('auto', true); });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      if (this.mode === 'arcade') this.saveArcade();
      if (this.mode === 'idle') this.saveIdle();
    });
    document.addEventListener('pointerdown', () => this.engine.audio.start(), { once: true });
    this.ui.mainMenu();
  }

  persistProfile() {
    this.saves.saveProfile({ settings: this.settings, progression: this.progression.serialize(), store: this.store.serialize() });
  }

  async startLevel(levelId, opts = {}) {
    const meta = getLevel(levelId);
    if (!this.store.owns(meta.pack)) { this.ui.toast('Ce niveau nécessite une extension.', 'error'); return; }
    this.engine.audio.start();
    this.quitWorld();
    try {
      this.ui.showLoading('Chargement des modèles 3D', 0);
      await this.engine.modelsReady;
      const def = await loadDefinition(meta);
      this.mode = opts.mode ?? 'career';
      const world = new World(this.engine, def, {
        quality: this.settings.graphics, season: opts.season ?? def.defaultSeason, hour: opts.hour ?? def.defaultHour,
        weather: opts.weather ?? 'clear', weatherAuto: opts.weatherAuto ?? true, save: opts.save,
      });
      this.engine.suspended = true;
      const tBuild = performance.now();
      await world.build((label, f) => { console.info(`[chargement] ${(performance.now() - tBuild).toFixed(0)} ms — ${label}`); this.ui.showLoading(label, f); });
      if (this.mode === 'sandbox') world.economy.money = Infinity;
      if (opts.save) this._applySave(world, opts.save);
      if (this.mode === 'challenge') {
        world.economy.money = opts.challenge.budget;
        this.challenge = { def: opts.challenge, end: world.simTime + opts.challenge.durationHours * 3600, done: false };
      } else this.challenge = null;
      world.listeners.add((type, data) => {
        if (type === 'message') this.ui.toast(data);
        if (type === 'mission') {
          this.progression.addXp(data.xp);
          this.progression.medal(def.id, data.mission.id, data.tier);
          this.ui.toast(`Mission « ${data.mission.title} » : ${['bronze', 'argent', 'or'][data.tier]} ! +${data.reward.toLocaleString('fr-FR')} €`, 'ok');
          this.persistProfile();
        }
      });
      this.world = world;
      this.levelId = levelId;
      this.engine.suspended = false;
      this.engine.setWorld(world);
      this.engine.cameraSystem.setMode('free');
      this.engine.paused = false;
      this.engine.simSpeed = 1;
      this.ui.hideLoading();
      this.ui.showHud(world, this.mode);
      this.ui.toast(`${def.name} — ${world.treeCount} arbres, ${world.ops.services.length} trains en service.`);
    } catch (e) {
      console.error(e);
      this.engine.suspended = false;
      this.ui.hideLoading();
      this.ui.toast(`Erreur de chargement : ${e.message}`, 'error');
      this.ui.mainMenu();
    }
  }

  _applySave(world, save) {
    const d = save;
    world.time.hour = d.time?.hour ?? world.time.hour;
    if (d.season) world.setSeason(d.season);
    world.time.dayOfYear = d.time?.dayOfYear ?? world.time.dayOfYear;
    if (d.weather) world.weather.set(d.weather, 0);
    if (d.economy) { world.economy.money = d.economy.money; Object.assign(world.economy.totals, d.economy.totals); }
    world.simTime = d.simTime ?? 0;
    for (const c of d.extraTrains ?? []) this._spawnExtraTrain(world, typeof c === 'string' && c.includes('-') && !c.startsWith('TER-') ? c : 'commuter-2');
  }

  continueGame() {
    const latest = this.saves.list().find((s) => !['__profile', 'empire', 'aiguilleur'].includes(s.slot));
    if (latest) this.loadSave(latest.slot);
  }

  loadSave(slot) {
    const s = this.saves.load(slot);
    if (!s) { this.ui.toast('Sauvegarde illisible.', 'error'); return; }
    if (s.recovered) this.ui.toast('Sauvegarde principale endommagée : copie de secours utilisée.', 'error');
    this.startLevel(s.data.levelId, { mode: s.data.mode ?? 'career', save: s.data, season: s.data.season, weatherAuto: true });
  }

  saveGame(slot = 'manuelle', silent = false) {
    if (!this.world || this.mode === 'challenge') { if (!silent) this.ui.toast('Pas de sauvegarde pendant un défi.', 'error'); return; }
    const data = { ...this.world.serialize(), mode: this.mode };
    if (this.mode === 'sandbox') data.economy.money = 0;
    const ok = this.saves.save(slot, data);
    this.persistProfile();
    if (!silent) this.ui.toast(ok ? `Partie sauvegardée (${slot}).` : 'Échec de la vérification de sauvegarde.', ok ? 'ok' : 'error');
  }

  buyTrain(consist = 'commuter-2') {
    const w = this.world; if (!w) return;
    const price = PRICES[consist] ?? PRICES['ter-3'];
    if (this.mode !== 'sandbox' && !w.economy.canAfford(price)) { this.ui.toast('Budget insuffisant.', 'error'); return; }
    const svc = this._spawnExtraTrain(w, consist);
    if (!svc) { this.ui.toast('Aucun quai de terminus libre pour mettre le train en service. Réessayez plus tard.', 'error'); return; }
    if (this.mode !== 'sandbox') w.economy.spend(price, `Achat : ${svc.train.name}`, w.simTime);
    w.missions.counters.trainsBought++;
    this.ui.toast(`${svc.train.name} mis en service.`, 'ok');
  }

  _spawnExtraTrain(w, consist = 'commuter-2') {
    const free = ['SA-1', 'MV-1'].find((id) => {
      const p = w.line.platforms.find((x) => x.id === id);
      return p.segment.occupiedBy.size === 0 && !p.segment.reservedBy;
    });
    if (!free) return null;
    w.extraTrains = w.extraTrains ?? [];
    const n = w.extraTrains.length + 2;
    const base = w.def.trains[0];
    const start = free === 'SA-1' ? 0 : 2;
    const timetable = [...base.timetable.slice(start), ...base.timetable.slice(0, start)];
    const names = { 'commuter-2': 'TER', 'ter-3': 'TER', 'hst-set': 'Rapide', 'steam-heritage': 'Train vapeur', 'classic-express': 'Express' };
    const svc = w.addTrain({ id: `T-${n}`, name: `${names[consist] ?? 'Train'} 8714${String(n).padStart(2, '0')}`, consist, startPlatform: free, dir: free === 'SA-1' ? 1 : -1, timetable, initialDwell: 60 });
    w.extraTrains.push(consist);
    return svc;
  }

  // ------------------------------------------------------------------ jeu principal (gestion de lignes)
  /** Sauvegarde : { current, regions: { id: état } }. */
  get idleSave() {
    if (!this._idleSave) this._idleSave = this.saves.load('empire')?.data ?? { current: REGIONS[0].id, regions: {} };
    return this._idleSave;
  }

  async startIdle(regionId = null) {
    this.engine.audio.start();
    if (this.mode === 'idle') this.saveIdle();
    this.quitWorld();
    const store = this.idleSave;
    const region = regionById(regionId ?? store.current) ?? REGIONS[0];
    try {
      this.ui.showLoading('Chargement des modèles 3D', 0);
      await this.engine.modelsReady;
      const saved = store.regions[region.id];
      const game = new IdleGame(region, saved ?? {});
      this.engine.suspended = true;
      const world = new IdleWorld(this.engine, region, game);
      await world.build((label, f) => this.ui.showLoading(label, f));
      this.idle = game;
      this.world = world;
      this.mode = 'idle';
      store.current = region.id;
      this.engine.setWorld(world);
      this.engine.suspended = false;
      this.engine.paused = false; this.engine.simSpeed = 1;
      this.ui.hideLoading();
      this.ui.screen.classList.add('hidden');
      this.idleUI = new IdleUI(document.getElementById('ui'), this, world, game);
      if (saved?.savedAt) {
        const off = game.offlineEarnings((Date.now() - saved.savedAt) / 1000);
        if (off.seconds > 60 && off.amount > 0) this.idleUI.offlineModal(off.seconds, off.amount);
      }
      this.saveIdle();
    } catch (e) {
      console.error(e);
      this.engine.suspended = false;
      this.ui.hideLoading();
      this.ui.toast(`Erreur de chargement : ${e.message}`, 'error');
      this.ui.mainMenu();
    }
  }

  saveIdle() {
    if (this.mode !== 'idle' || !this.idle) return;
    const store = this.idleSave;
    store.regions[this.idle.region.id] = this.idle.serialize();
    store.current = this.idle.region.id;
    this.saves.save('empire', store);
  }

  quitIdle() {
    this.saveIdle();
    this.quitWorld();
    this.ui.mainMenu();
  }

  // ------------------------------------------------------------------ mode Aiguilleur
  async startArcade() {
    this.engine.audio.start();
    this.quitWorld();
    try {
      this.ui.showLoading('Chargement des modèles 3D', 0);
      await this.engine.modelsReady;
      const save = this.saves.load('aiguilleur')?.data ?? {};
      this.engine.suspended = true;
      const world = new ArcadeWorld(this.engine, ARCADE_LEVEL, save);
      await world.build((label, f) => this.ui.showLoading(label, f));
      this.world = world;
      this.mode = 'arcade';
      this.engine.setWorld(world);
      this.engine.suspended = false;
      this.engine.paused = false; this.engine.simSpeed = 1;
      this.ui.hideLoading();
      this.ui.screen.classList.add('hidden');
      this.arcadeUI = new ArcadeUI(document.getElementById('ui'), this, world);
      // gains pendant l'absence (30 % du rythme moyen, 2 h au plus)
      if (save.savedAt && save.incomePerMinute > 0) {
        const minutes = Math.min(120, (Date.now() - save.savedAt) / 60000);
        const gain = Math.round(minutes * save.incomePerMinute * 0.3);
        if (gain > 0) { world.state.money += gain; this.ui.toast(`Pendant votre absence, vos trains ont rapporté ${gain.toLocaleString('fr-FR')} €.`, 'ok'); }
      }
    } catch (e) {
      console.error(e);
      this.engine.suspended = false;
      this.ui.hideLoading();
      this.ui.toast(`Erreur de chargement : ${e.message}`, 'error');
      this.ui.mainMenu();
    }
  }

  saveArcade() {
    if (this.mode === 'arcade' && this.world) this.saves.save('aiguilleur', this.world.serialize());
  }

  quitArcade() {
    this.saveArcade();
    this.arcadeUI?.dispose(); this.arcadeUI = null;
    this.quitWorld();
    this.ui.mainMenu();
  }

  _frame(dt) {
    const w = this.world; if (!w) return;
    if (this.mode === 'idle') {
      this.idleUI?.update(dt);
      this.autosaveTimer += dt;
      if (this.autosaveTimer > 15) { this.autosaveTimer = 0; this.saveIdle(); }
      return;
    }
    if (this.mode === 'arcade') {
      this.arcadeUI?.update();
      this.autosaveTimer += dt;
      if (this.autosaveTimer > 20) { this.autosaveTimer = 0; this.saveArcade(); }
      return;
    }
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) { this.hudTimer = 0.3; this.ui.updateHud(); }
    this.missionTimer -= dt;
    if (this.missionTimer <= 0 && this.mode === 'career') { this.missionTimer = 1; w.evaluateMissions(); }
    if (this.mode === 'challenge' && this.challenge && !this.challenge.done) this._challengeTick(w);
    this.autosaveTimer += dt;
    if (this.autosaveTimer > this.settings.game.autosaveMinutes * 60 && this.mode !== 'challenge') { this.autosaveTimer = 0; this.saveGame('auto', true); }
  }

  _challengeTick(w) {
    const c = this.challenge;
    const goal = c.def.goal;
    let value = 0;
    if (goal.type === 'punctuality') {
      const s = w.ops.services.reduce((a, x) => ({ arr: a.arr + x.stats.arrivals, ok: a.ok + x.stats.onTime }), { arr: 0, ok: 0 });
      value = s.arr ? s.ok / s.arr : 1;
      c.progressLabel = `Ponctualité : ${Math.round(value * 100)} % (objectif ${Math.round(goal.value * 100)} %) sur ${s.arr} arrivées`;
    } else if (goal.type === 'passengers') {
      value = w.economy.totals.passengers;
      c.progressLabel = `Voyageurs : ${value} / ${goal.value}`;
      if (value >= goal.value) return this._endChallenge(true);
    }
    if (w.simTime >= c.end) this._endChallenge(goal.type === 'punctuality' ? value >= goal.value : value >= goal.value);
  }

  _endChallenge(success) {
    this.challenge.done = true;
    this.engine.paused = true;
    if (success) { this.progression.addXp(300); this.progression.medal('fr-villages', 'defi-' + this.challenge.def.id, 2); this.persistProfile(); }
    this.ui.toast(success ? `Défi réussi : ${this.challenge.def.title} !` : `Défi échoué : ${this.challenge.def.title}.`, success ? 'ok' : 'error');
    setTimeout(() => this.quitToMenu(), 4000);
  }

  quitWorld() {
    this.arcadeUI?.dispose(); this.arcadeUI = null;
    this.idleUI?.dispose(); this.idleUI = null; this.idle = null;
    if (!this.world) return;
    this.world.dispose();
    this.engine.world = null;
    this.world = null;
    this.ui.hudRefs = null;
  }

  quitToMenu() {
    if (this.world && this.mode !== 'challenge') this.saveGame('auto', true);
    this.quitWorld();
    this.ui.mainMenu();
  }
}

// outils de test (mode développement uniquement)
if (import.meta.env?.DEV) {
  import('three').then((m) => { window.__THREE = m; });
  import('three/examples/jsm/exporters/GLTFExporter.js').then((m) => { window.__GLTFExporter = m; });
}

let game;
try {
  bootStage('Création du moteur 3D (WebGL 2)…');
  game = new Game();
} catch (e) {
  console.error(e);
  const webgl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
  window.__bootError?.(webgl ? 'Erreur au démarrage du moteur 3D.' : 'WebGL 2 n\'est pas disponible sur cet appareil ou ce navigateur.', e.message);
  throw e;
}
game.init().catch((e) => { console.error(e); window.__bootError?.('Erreur d\'initialisation du jeu.', e.message); });
