// Interface : menu principal, niveaux, carte du monde, collection (matériel
// roulant et modèles 3D importables), extensions, paramètres, sauvegardes,
// HUD de jeu (trains, missions, caméras, temps, météo, saisons).

import { h, fmtMoney, stars } from './dom.js';
import { LEVELS, FAMILIES, getLevel, loadDefinition } from '../levels/LevelRegistry.js';
import { PACKS } from '../game/Store.js';
import { QUALITY_PRESETS } from '../core/Settings.js';
import { WEATHER_TYPES } from '../world/WeatherSystem.js';
import { CAMERA_MODES } from '../camera/CameraSystem.js';
import { ROLLING_STOCK, CONSISTS } from '../trains/RollingStockCatalog.js';
import { CATEGORIES, slotsByCategory } from '../assets/AssetSlots.js';
import { SUPPORTED_EXTENSIONS } from '../assets/AssetLoader.js';
import { AssetViewer } from './AssetViewer.js';
import { buildLine } from '../rail/LineBuilder.js';
import { PRICES } from '../game/Economy.js';

const MEDALS = ['🥉', '🥈', '🥇'];

export class UI {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.screen = h('div', { class: 'screen' });
    this.hud = h('div', { class: 'hud hidden' });
    this.toasts = h('div', { class: 'toasts' });
    this.loading = h('div', { class: 'loading hidden' });
    root.append(this.screen, this.hud, this.toasts, this.loading);
  }

  toast(text, kind = 'info') {
    const t = h('div', { class: `toast ${kind}` }, text);
    this.toasts.append(t);
    setTimeout(() => t.classList.add('out'), 4200);
    setTimeout(() => t.remove(), 5000);
  }

  showLoading(label, frac) {
    this.loading.classList.remove('hidden');
    this.loading.replaceChildren(h('div', { class: 'loading-box' }, h('h2', {}, 'Chargement du niveau'), h('div', { class: 'bar' }, h('div', { style: { width: `${Math.round(frac * 100)}%` } })), h('p', {}, label)));
  }
  hideLoading() { this.loading.classList.add('hidden'); }

  _panel(title, ...content) {
    return h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('button', { class: 'back', onclick: () => this.mainMenu() }, '← Menu'), h('h1', {}, title)),
      h('div', { class: 'panel-body' }, ...content));
  }

  _show(el) { this.screen.classList.remove('hidden'); this.hud.classList.add('hidden'); this.viewer?.dispose(); this.viewer = null; this.screen.replaceChildren(el); }

  // ------------------------------------------------------------------ menu
  mainMenu() {
    const g = this.game;
    const latest = g.saves.list().find((s) => !['__profile', 'empire', 'aiguilleur'].includes(s.slot));
    const item = (label, fn, opts = {}) => h('button', { class: 'menu-item', onclick: fn, disabled: opts.disabled }, label, opts.sub ? h('small', {}, opts.sub) : null);
    this._show(h('div', { class: 'main-menu' },
      h('div', { class: 'brand' }, h('div', { class: 'logo' }, 'RAILWAY EMPIRE 3D'), h('div', { class: 'tag' }, 'Simulateur ferroviaire — construction, transport, gestion')),
      h('nav', {},
        item('Jouer', () => g.startIdle(), { sub: g.saves.load('empire') ? 'Reprendre votre réseau — vos trains ont continué de rouler' : 'Bâtissez votre empire ferroviaire : lignes, gares, trains, chefs de gare' }),
        item('Défi Aiguilleur', () => g.startArcade(), { sub: 'Arrêtez et relancez les trains aux croisements, évitez les collisions' }),
        item('Simulation de conduite', () => g.startLevel('fr-villages', { mode: 'career' }), { sub: 'Simulateur détaillé — Villages français' }),
        item('Continuer la simulation', () => g.continueGame(), { disabled: !latest, sub: latest ? `Sauvegarde du ${new Date(latest.savedAt).toLocaleString('fr-FR')}` : 'Aucune sauvegarde' }),
        item('Carte du monde', () => this.worldMap()),
        item('Niveaux', () => this.levels()),
        item('Construction libre', () => this.sandboxSetup()),
        item('Défis', () => this.challenges()),
        item('Collection', () => this.collection()),
        item('Extensions', () => this.store()),
        item('Paramètres', () => this.settings()),
      ),
      h('div', { class: 'profile' }, `Rang ${g.progression.rank} · ${g.progression.xp} XP`),
      h('div', { class: 'credits' }, 'Modèles 3D : « Commuter Train », « Electric Locomotive », « Steam Locomotive », « Railway Track » par vinish.dev (vinish.dev/free-3d-models) — licence CC BY 4.0. Autres modèles fournis par l\'utilisateur. Détails : CREDITS.md et Collection.'),
    ));
  }

  // ------------------------------------------------------------------ niveaux
  levels(filter = null) {
    const families = Object.entries(FAMILIES);
    const list = h('div', { class: 'level-grid' });
    const render = (fam) => {
      list.replaceChildren(...LEVELS.filter((l) => !fam || l.family === fam).map((l) => this._levelCard(l)));
    };
    const tabs = h('div', { class: 'tabs' }, h('button', { onclick: () => render(null) }, 'Tous'), ...families.map(([k, v]) => h('button', { onclick: () => render(k) }, v)));
    render(filter);
    this._show(this._panel('Niveaux (60 environnements)', tabs, list));
  }

  _levelCard(l) {
    const g = this.game;
    const pack = l.pack ? PACKS.find((p) => p.id === l.pack) : null;
    const owned = g.store.owns(l.pack);
    const playable = l.status === 'playable';
    const medals = g.progression.medals[l.id] ?? {};
    const status = playable ? (owned ? 'Disponible' : 'Extension requise') : 'En développement';
    return h('div', { class: `level-card ${playable ? 'playable' : 'planned'}`, onclick: () => this.levelDetail(l) },
      h('div', { class: 'num' }, String(l.number).padStart(2, '0')),
      h('div', { class: 'title' }, l.name),
      h('div', { class: 'meta' }, `${l.region} · ${l.country}`),
      h('div', { class: 'meta' }, `Difficulté ${stars(l.difficulty)}`),
      h('div', { class: `badge ${playable ? 'ok' : 'dev'}` }, status),
      pack ? h('div', { class: 'price' }, `${pack.name} — ${pack.price.toFixed(2).replace('.', ',')} €`) : h('div', { class: 'price free' }, 'Jeu de base'),
      Object.keys(medals).length ? h('div', { class: 'medals' }, Object.values(medals).map((t) => MEDALS[t]).join(' ')) : null,
    );
  }

  async levelDetail(l) {
    const g = this.game;
    const playable = l.status === 'playable';
    const preview = h('canvas', { class: 'line-preview', width: 640, height: 360 });
    const body = [
      h('div', { class: 'detail' },
        h('div', {},
          h('h2', {}, `${l.number}. ${l.name}`),
          h('p', { class: 'meta' }, `${l.region}, ${l.country} · Famille : ${FAMILIES[l.family]} · Climat : ${l.climate} · Époque : ${l.era}`),
          h('p', {}, `Difficulté : ${stars(l.difficulty)}`),
          h('p', {}, l.description || 'Cahier des charges en cours : ce niveau sera construit avec son propre relief, ses infrastructures et ses missions.'),
          l.focus.length ? h('p', {}, h('b', {}, 'Points forts : '), l.focus.join(', ')) : null,
          h('p', {}, h('b', {}, 'Statut : '), playable ? 'jouable' : 'en développement (non jouable dans cette version)'),
          l.pack ? h('p', {}, h('b', {}, 'Extension : '), `${PACKS.find((p) => p.id === l.pack).name} (${PACKS.find((p) => p.id === l.pack).price.toFixed(2).replace('.', ',')} €)`) : h('p', {}, 'Inclus dans le jeu de base.'),
          playable ? h('div', { class: 'row' },
            h('button', { class: 'primary', onclick: () => g.startLevel(l.id, { mode: 'career' }) }, 'Jouer (carrière)'),
            h('button', { onclick: () => this.sandboxSetup(l.id) }, 'Construction libre')) : null,
        ),
        playable ? h('div', {}, h('p', { class: 'meta' }, 'Aperçu du tracé (données réelles du niveau)'), preview) : null,
      ),
    ];
    if (playable) {
      try {
        const def = await loadDefinition(l);
        const missionList = h('div', { class: 'missions-list' }, h('h3', {}, 'Objectifs et récompenses'),
          ...def.missions.map((m) => h('div', { class: 'mission-row' }, h('b', {}, m.title), ` — ${m.description} `, h('span', { class: 'meta' }, `Paliers : ${m.tiers.map((t, i) => `${MEDALS[i]} ${m.type === 'punctuality' ? Math.round(t * 100) + ' %' : t.toLocaleString('fr-FR')}`).join('  ')} · Récompenses : ${m.reward.map(fmtMoney).join(' / ')}`))));
        body.push(missionList);
        this._drawLinePreview(preview, def);
      } catch (e) { body.push(h('p', { class: 'error' }, e.message)); }
    }
    this._show(this._panel('Niveau', ...body));
  }

  _drawLinePreview(canvas, def) {
    const line = buildLine(def.line);
    const ctx = canvas.getContext('2d');
    const pts = [];
    for (const seg of line.network.segments.values()) for (let s = 0; s <= seg.length; s += 10) { const p = seg.planAt(s); pts.push([p.x, p.z, seg]); }
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const k = Math.min((canvas.width - 60) / (maxX - minX), (canvas.height - 60) / (maxZ - minZ));
    const X = (x) => 30 + (x - minX) * k, Y = (z) => 30 + (z - minZ) * k;
    ctx.fillStyle = '#1b2430'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const colors = { viaduct: '#d8a24a', truss: '#5aa0e0', tunnel: '#777', portal: '#bbb' };
    for (const seg of line.network.segments.values()) {
      ctx.beginPath();
      for (let s = 0; s <= seg.length; s += 5) { const p = seg.planAt(s); if (s === 0) ctx.moveTo(X(p.x), Y(p.z)); else ctx.lineTo(X(p.x), Y(p.z)); }
      ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 3; ctx.stroke();
      for (const z of seg.zones ?? []) {
        if (!colors[z.type]) continue;
        ctx.beginPath();
        for (let s = z.from; s <= z.to; s += 4) { const p = seg.planAt(s); if (s === z.from) ctx.moveTo(X(p.x), Y(p.z)); else ctx.lineTo(X(p.x), Y(p.z)); }
        ctx.strokeStyle = colors[z.type]; ctx.lineWidth = z.type === 'tunnel' ? 5 : 6; ctx.setLineDash(z.type === 'tunnel' ? [6, 4] : []); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.font = '13px sans-serif';
    for (const st of line.stations) {
      const p = line.main.planAt(st.at);
      ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.arc(X(p.x), Y(p.z), 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(st.name, X(p.x) + 9, Y(p.z) - 8);
    }
    ctx.fillStyle = '#9ab'; ctx.fillText(`Longueur : ${(line.length / 1000).toFixed(2)} km · ${line.stations.length} gares · ${line.structures.filter((z) => z.type !== 'portal').length} ouvrages d'art`, 14, canvas.height - 12);
  }

  // ------------------------------------------------------------------ carte du monde
  worldMap() {
    const c = h('canvas', { class: 'world-map', width: 1200, height: 600 });
    const info = h('div', { class: 'map-info' }, 'Survolez un repère pour voir le niveau ; cliquez pour ouvrir sa fiche.');
    this._show(this._panel('Carte du monde', h('p', { class: 'meta' }, 'Projection équirectangulaire schématique (latitude / longitude des niveaux). Les tracés des côtes ne sont pas représentés.'), c, info));
    const ctx = c.getContext('2d');
    const X = (lon) => (lon + 180) / 360 * c.width, Y = (lat) => (90 - lat) / 180 * c.height;
    const famColors = ['#e0b84a', '#7fc8f8', '#f28a6b', '#b8a07a', '#9ae0d8', '#c9a0f0', '#7ad07a', '#d0a070', '#f0f07a', '#7af0f0', '#f07ab8'];
    const fams = Object.keys(FAMILIES);
    const draw = (hover) => {
      ctx.fillStyle = '#122030'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = '#25405a'; ctx.lineWidth = 1;
      for (let lon = -180; lon <= 180; lon += 30) { ctx.beginPath(); ctx.moveTo(X(lon), 0); ctx.lineTo(X(lon), c.height); ctx.stroke(); }
      for (let lat = -90; lat <= 90; lat += 30) { ctx.beginPath(); ctx.moveTo(0, Y(lat)); ctx.lineTo(c.width, Y(lat)); ctx.stroke(); }
      ctx.strokeStyle = '#3d6c90'; ctx.beginPath(); ctx.moveTo(0, Y(0)); ctx.lineTo(c.width, Y(0)); ctx.stroke();
      for (const l of LEVELS) {
        const jitter = (l.number % 5) * 1.6;
        const x = X(l.longitude) + jitter, y = Y(l.latitude) + jitter;
        ctx.fillStyle = famColors[fams.indexOf(l.family)];
        ctx.beginPath(); ctx.arc(x, y, l === hover ? 8 : (l.status === 'playable' ? 7 : 4.5), 0, Math.PI * 2); ctx.fill();
        if (l.status === 'playable') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
      }
    };
    const pick = (e) => {
      const r = c.getBoundingClientRect();
      const mx = (e.clientX - r.left) * c.width / r.width, my = (e.clientY - r.top) * c.height / r.height;
      let best = null, bd = 12;
      for (const l of LEVELS) { const d = Math.hypot(X(l.longitude) + (l.number % 5) * 1.6 - mx, Y(l.latitude) + (l.number % 5) * 1.6 - my); if (d < bd) { bd = d; best = l; } }
      return best;
    };
    c.addEventListener('mousemove', (e) => { const l = pick(e); draw(l); info.textContent = l ? `${l.number}. ${l.name} — ${l.region}, ${l.country} (${l.status === 'playable' ? 'jouable' : 'en développement'})` : ''; });
    c.addEventListener('click', (e) => { const l = pick(e); if (l) this.levelDetail(l); });
    draw(null);
  }

  // ------------------------------------------------------------------ construction libre / défis
  sandboxSetup(levelId = 'fr-villages') {
    const sel = (name, opts, val) => h('select', { name }, ...opts.map(([v, t]) => h('option', { value: v, selected: v === val }, t)));
    const season = sel('season', [['printemps', 'Printemps'], ['été', 'Été'], ['automne', 'Automne'], ['hiver', 'Hiver']], 'été');
    const weather = sel('weather', Object.entries(WEATHER_TYPES).map(([k, v]) => [k, v.label]), 'clear');
    const hour = h('input', { type: 'range', min: 0, max: 24, step: 0.25, value: 10 });
    const hourLbl = h('span', {}, '10:00');
    hour.addEventListener('input', () => { const v = +hour.value; hourLbl.textContent = `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}`; });
    this._show(this._panel('Construction libre',
      h('p', {}, 'Carte ouverte, budget illimité, aucune mission obligatoire. Achetez des trains et observez votre réseau sous toutes les conditions.'),
      h('p', { class: 'meta' }, 'Version actuelle : la pose libre de nouvelles voies n\'est pas encore disponible ; seuls l\'achat et la mise en service de trains sont possibles.'),
      h('div', { class: 'form' }, h('label', {}, 'Saison ', season), h('label', {}, 'Météo ', weather), h('label', {}, 'Heure ', hour, hourLbl)),
      h('button', { class: 'primary', onclick: () => this.game.startLevel(levelId, { mode: 'sandbox', season: season.value, weather: weather.value, hour: +hour.value, weatherAuto: false }) }, 'Lancer'),
    ));
  }

  async challenges() {
    const def = await loadDefinition(getLevel('fr-villages'));
    this._show(this._panel('Défis',
      ...def.challenges.map((c) => h('div', { class: 'challenge' },
        h('h3', {}, c.title), h('p', {}, c.description),
        h('p', { class: 'meta' }, `Saison : ${c.season} · Météo : ${WEATHER_TYPES[c.weather].label} · Durée : ${c.durationHours} h de jeu · Budget : ${fmtMoney(c.budget)}`),
        h('button', { class: 'primary', onclick: () => this.game.startLevel('fr-villages', { mode: 'challenge', challenge: c, season: c.season, weather: c.weather, weatherAuto: false }) }, 'Relever le défi'))),
    ));
  }

  // ------------------------------------------------------------------ collection et modèles 3D
  collection(tab = 'stock') {
    const tabs = h('div', { class: 'tabs' },
      h('button', { class: tab === 'stock' ? 'active' : '', onclick: () => this.collection('stock') }, 'Matériel roulant'),
      h('button', { class: tab === 'assets' ? 'active' : '', onclick: () => this.collection('assets') }, 'Modèles 3D et import'));
    const viewerBox = h('div', { class: 'viewer' });
    const info = h('div', { class: 'asset-info' });
    const list = h('div', { class: 'asset-list' });
    this._show(this._panel('Collection', tabs, h('div', { class: 'collection' }, list, h('div', { class: 'viewer-col' }, viewerBox, info))));
    this.viewer = new AssetViewer(viewerBox, this.game.engine.registry);
    if (tab === 'stock') this._stockList(list, info);
    else this._assetList(list, info);
  }

  _stockList(list, info) {
    for (const st of Object.values(ROLLING_STOCK)) {
      list.append(h('button', { class: 'asset-row', onclick: () => {
        const r = this.viewer.show(st.assetSlot, { stockId: st.id });
        info.replaceChildren(
          h('h3', {}, st.name),
          h('p', {}, `Catégorie : ${st.category} · Époque : ${st.era}`),
          h('p', {}, `Longueur ${st.length} m · Largeur ${st.width} m · Masse ${st.mass} t · Vitesse max ${st.maxSpeed} km/h${st.power ? ` · Puissance ${st.power} kW` : ''}${st.seats ? ` · ${st.seats} places` : ''}`),
          h('p', {}, `Modèle : ${r.source === 'model' ? 'modèle 3D importé' : 'modèle provisoire procédural'} · ${r.info.triangles.toLocaleString('fr-FR')} triangles · ${r.info.meshes} maillages`),
          this.game.engine.registry.entries.get(st.assetSlot)?.credit ? h('p', { class: 'meta' }, `Crédit : ${this.game.engine.registry.entries.get(st.assetSlot).credit}`) : null,
          h('p', {}, `Pièces animées : ${r.rig.bogies} bogies, ${r.rig.wheels} essieux/roues, ${r.rig.doors} portes, ${r.rig.pantographs} pantographe(s), ${r.rig.rods} bielles`),
          ...r.rig.warnings.map((w) => h('p', { class: 'warn' }, w)));
      } }, st.name));
    }
    list.append(h('h4', {}, 'Compositions'), ...Object.values(CONSISTS).map((c) => h('div', { class: 'meta' }, `${c.name} — ${c.vehicles.length} véhicules — ${fmtMoney(PRICES[c.id] ?? 0)}`)));
    list.querySelector('.asset-row')?.click();
  }

  _assetList(list, info) {
    const reg = this.game.engine.registry;
    const byCat = slotsByCategory();
    list.append(h('p', { class: 'meta' }, `Formats acceptés : ${SUPPORTED_EXTENSIONS.map((e) => '.' + e).join(', ')} (+ .bin, .mtl et textures associées). Glissez-déposez les fichiers sur la fiche d'un emplacement.`),
      h('button', { onclick: () => this._downloadManifest() }, 'Exporter le manifeste (manifest.json)'));
    const statusLabel = (id) => {
      const s = reg.status.get(id) ?? { state: 'placeholder' };
      return { placeholder: 'provisoire', pending: 'en attente', loading: 'chargement…', model: 'modèle réel', error: 'erreur' }[s.state];
    };
    for (const [cat, slots] of Object.entries(byCat)) {
      list.append(h('h4', {}, CATEGORIES[cat] ?? cat));
      for (const s of slots) {
        const row = h('button', { class: 'asset-row', onclick: () => this._slotDetail(s, info) }, s.label, h('span', { class: `state ${reg.status.get(s.id)?.state ?? 'placeholder'}` }, statusLabel(s.id)));
        list.append(row);
      }
    }
    this._slotDetail(Object.values(byCat)[0][0], info);
  }

  _slotDetail(slot, info) {
    const reg = this.game.engine.registry;
    const r = this.viewer.show(slot.id, slot.params ?? {});
    const st = reg.status.get(slot.id) ?? { state: 'placeholder' };
    const entry = reg.entries.get(slot.id);
    const fileInput = h('input', { type: 'file', multiple: true, accept: '.glb,.gltf,.obj,.mtl,.bin,.png,.jpg,.jpeg,.webp,.ktx2' });
    const doImport = async (files) => {
      try {
        info.prepend(h('p', { class: 'meta' }, 'Import en cours…'));
        const res = await reg.assignFiles(slot.id, files);
        this.toast(res.state === 'model' ? `Modèle importé pour « ${slot.label} »` : res.message, res.state === 'model' ? 'ok' : 'error');
      } catch (e) { this.toast(e.message, 'error'); }
      this._slotDetail(slot, info);
    };
    fileInput.addEventListener('change', () => doImport(fileInput.files));
    const axis = (name, val) => h('select', { onchange: (e) => reg.updateSettings(slot.id, { [name]: e.target.value }).then(() => this._slotDetail(slot, info)) }, ...['+x', '-x', '+y', '-y', '+z', '-z'].map((a) => h('option', { value: a, selected: a === val }, a)));
    const drop = h('div', { class: 'dropzone' }, 'Déposez ici un fichier .glb / .gltf / .obj (avec ses dépendances)', fileInput);
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); doImport(e.dataTransfer.files); });
    info.replaceChildren(
      h('h3', {}, slot.label), h('p', { class: 'meta' }, `Emplacement : ${slot.id}`),
      h('p', {}, `Source : ${r.source === 'model' ? 'modèle importé' : 'modèle provisoire (géométrie procédurale)'} · ${r.info.triangles.toLocaleString('fr-FR')} triangles · dimensions ${r.size.x.toFixed(2)} × ${r.size.y.toFixed(2)} × ${r.size.z.toFixed(2)} m`),
      slot.expected ? h('p', { class: 'meta' }, `Dimensions de référence : ${slot.expected.length} × ${slot.expected.height} × ${slot.expected.width} m (ajustement automatique : ${slot.fit ?? 'aucun'})`) : null,
      slot.rig ? h('p', { class: 'meta' }, `Nœuds animés attendus : ${slot.rig.join(', ')}`) : null,
      st.message ? h('p', { class: st.state === 'error' ? 'error' : '' }, st.message) : null,
      entry?.credit ? h('p', { class: 'meta' }, `Crédit : ${entry.credit}`) : null,
      ...(st.warnings ?? []).map((w) => h('p', { class: 'warn' }, w)),
      ...(r.rig.warnings ?? []).filter(() => slot.animated).map((w) => h('p', { class: 'warn' }, w)),
      drop,
      entry ? h('div', { class: 'form' }, h('label', {}, 'Avant du modèle ', axis('forward', entry.forward ?? '+x')), h('label', {}, 'Haut du modèle ', axis('up', entry.up ?? '+y')),
        h('button', { onclick: async () => { await reg.reset(slot.id); this._slotDetail(slot, info); } }, 'Revenir au modèle provisoire')) : null,
    );
  }

  _downloadManifest() {
    const blob = new Blob([this.game.engine.registry.exportManifest()], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'manifest.json' });
    a.click();
    this.toast('Manifeste exporté : copiez-le dans public/assets/ avec les fichiers des modèles.', 'ok');
  }

  // ------------------------------------------------------------------ extensions
  store() {
    const g = this.game;
    const providerInfo = g.store.provider.available ? `Paiement sécurisé via ${g.store.provider.name}.` : 'Aucun système de paiement sécurisé n\'est configuré sur cette plateforme : les achats sont désactivés. Le jeu de base reste complet.';
    this._show(this._panel('Extensions',
      h('p', { class: g.store.provider.available ? '' : 'warn' }, providerInfo),
      h('div', { class: 'pack-grid' }, ...PACKS.map((p) => {
        const owned = g.store.owns(p.id);
        const levels = LEVELS.filter((l) => l.pack === p.id);
        return h('div', { class: 'pack' },
          h('h3', {}, p.name), h('div', { class: 'price' }, `${p.price.toFixed(2).replace('.', ',')} € TTC`),
          h('p', {}, p.description),
          h('p', { class: 'meta' }, `${levels.length} niveau(x) : ${levels.map((l) => l.name).join(', ')}`),
          h('p', { class: 'meta' }, levels.every((l) => l.status !== 'playable') ? 'Contenu en développement : non disponible à l\'achat tant qu\'il n\'est pas jouable.' : ''),
          owned ? h('div', { class: 'badge ok' }, 'Possédé') : h('button', { disabled: !g.store.provider.available || levels.every((l) => l.status !== 'playable'), onclick: async () => { const r = await g.store.buy(p.id); this.toast(r.ok ? 'Achat validé.' : r.error, r.ok ? 'ok' : 'error'); g.persistProfile(); this.store(); } }, 'Acheter'));
      })),
      h('button', { onclick: async () => { const r = await g.store.restore(); this.toast(r.ok ? 'Achats restaurés.' : r.error, r.ok ? 'ok' : 'error'); } }, 'Restaurer mes achats'),
    ));
  }

  // ------------------------------------------------------------------ paramètres
  settings() {
    const g = this.game;
    const s = g.settings;
    const gr = { ...s.graphics };
    const sel = (key, opts, note) => h('label', {}, h('span', {}, note), h('select', { onchange: (e) => { gr[key] = e.target.value; } }, ...opts.map(([v, t]) => h('option', { value: v, selected: gr[key] === v }, t))));
    const lvl = [['low', 'Faible'], ['medium', 'Moyen'], ['high', 'Élevé']];
    const presetSel = h('select', { onchange: (e) => { Object.assign(gr, QUALITY_PRESETS[e.target.value]); s.preset = e.target.value; this._applySettings(gr); this.settings(); } }, ...Object.keys(QUALITY_PRESETS).map((k) => h('option', { value: k, selected: s.preset === k }, k)));
    const range = (key, min, max, step, note, fmt = (v) => v) => {
      const out = h('span', {}, fmt(gr[key]));
      const r = h('input', { type: 'range', min, max, step, value: gr[key] });
      r.addEventListener('input', () => { gr[key] = +r.value; out.textContent = fmt(gr[key]); });
      return h('label', {}, h('span', {}, note), r, out);
    };
    const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.audio.volume });
    vol.addEventListener('input', () => { s.audio.volume = +vol.value; g.engine.audio.setVolume(s.audio.volume); });
    const ann = h('input', { type: 'checkbox', checked: s.audio.announcements });
    ann.addEventListener('change', () => { s.audio.announcements = ann.checked; g.engine.audio.announcements = ann.checked; });
    this._show(this._panel('Paramètres',
      h('h3', {}, 'Graphismes'),
      h('div', { class: 'form grid' },
        h('label', {}, h('span', {}, 'Préréglage'), presetSel),
        sel('textures', lvl, 'Qualité des textures *'),
        sel('shadows', [['off', 'Désactivées'], ...lvl], 'Qualité des ombres'),
        range('drawDistance', 3000, 25000, 500, 'Distance d\'affichage', (v) => `${(v / 1000).toFixed(1)} km`),
        sel('vegetation', lvl, 'Densité de végétation *'),
        sel('lighting', lvl, 'Qualité de l\'éclairage'),
        range('resolution', 0.5, 1, 0.05, 'Résolution de rendu', (v) => `${Math.round(v * 100)} %`),
        sel('weather', lvl, 'Effets météorologiques *'),
        sel('terrain', lvl, 'Détail du terrain *'),
      ),
      h('p', { class: 'meta' }, '* appliqué au prochain chargement de niveau.'),
      h('button', { class: 'primary', onclick: () => { this._applySettings(gr); this.toast('Paramètres enregistrés.', 'ok'); } }, 'Appliquer'),
      h('h3', {}, 'Audio'),
      h('div', { class: 'form' }, h('label', {}, 'Volume ', vol), h('label', {}, ann, ' Annonces en gare (synthèse vocale)')),
      h('h3', {}, 'Sauvegardes'),
      h('div', {}, ...g.saves.list().filter((x) => x.slot !== '__profile').map((x) => h('div', { class: 'save-row' }, `${x.slot} — ${x.level} — ${new Date(x.savedAt).toLocaleString('fr-FR')} — ${fmtMoney(x.money ?? 0)}`, h('button', { onclick: () => g.loadSave(x.slot) }, 'Charger'), h('button', { onclick: () => { g.saves.remove(x.slot); this.settings(); } }, 'Supprimer')))),
    ));
  }

  _applySettings(gr) {
    this.game.settings.graphics = { ...gr };
    this.game.engine.applyGraphics(this.game.settings.graphics);
    this.game.persistProfile();
  }

  // ------------------------------------------------------------------ HUD
  showHud(world, mode) {
    this.screen.classList.add('hidden');
    this.screen.replaceChildren();
    this.hud.classList.remove('hidden');
    const g = this.game, e = g.engine;
    const speeds = [0, 1, 2, 5, 10, 30, 60];
    const top = h('div', { class: 'hud-top' },
      h('div', { class: 'money' }), h('div', { class: 'clock' }),
      h('div', { class: 'speeds' }, ...speeds.map((s) => h('button', { 'data-speed': s, onclick: () => { if (s === 0) e.paused = !e.paused; else { e.paused = false; e.simSpeed = s; } } }, s === 0 ? '⏸' : `×${s}`))),
      h('div', { class: 'fps' }),
      h('div', { class: 'panel-toggles' },
        h('button', { title: 'Trains', onclick: () => this.hud.classList.toggle('show-trains') }, '🚆'),
        h('button', { title: 'Missions', onclick: () => this.hud.classList.toggle('show-missions') }, '🏅'),
        h('button', { title: 'Caméras', onclick: () => this.hud.classList.toggle('show-cams') }, '🎥'),
        h('button', { title: 'Environnement et actions', onclick: () => this.hud.classList.toggle('show-env') }, '⚙')),
      h('button', { onclick: () => this.pauseMenu() }, '☰ Menu'));
    const trains = h('div', { class: 'hud-trains' });
    const missions = h('div', { class: 'hud-missions' });
    const cams = h('div', { class: 'hud-cams' }, ...Object.entries(CAMERA_MODES).map(([k, v]) => h('button', { 'data-cam': k, onclick: () => e.cameraSystem.setMode(k) }, v)));
    const envSeason = h('select', { onchange: (ev) => world.setSeason(ev.target.value) }, ...['printemps', 'été', 'automne', 'hiver'].map((x) => h('option', { value: x, selected: world.seasons.season === x }, x)));
    const envWeather = h('select', { onchange: (ev) => { world.weather.auto = ev.target.value === 'auto'; if (ev.target.value !== 'auto') world.weather.set(ev.target.value, 15); } }, h('option', { value: 'auto' }, 'Automatique (climat)'), ...Object.entries(WEATHER_TYPES).map(([k, v]) => h('option', { value: k }, v.label)));
    const hour = h('input', { type: 'range', min: 0, max: 23.9, step: 0.1, value: world.time.hour });
    hour.addEventListener('input', () => { world.time.hour = +hour.value; });
    const buySel = h('select', {}, ...['commuter-2', 'hst-set', 'steam-heritage', 'ter-3', 'classic-express'].map((c) => h('option', { value: c }, `${CONSISTS[c].name} — ${fmtMoney(PRICES[c])}`)));
    const env = h('div', { class: 'hud-env' }, h('label', {}, 'Saison ', envSeason), h('label', {}, 'Météo ', envWeather), h('label', {}, 'Heure ', hour),
      h('button', { onclick: () => { const t = e.cameraSystem.target; if (t) e.audio.horn(new (t.group.position.constructor)().setFromMatrixPosition(t.leadVisual().bodyHolder.matrixWorld), true); } }, '📯 Avertisseur'),
      buySel, h('button', { onclick: () => g.buyTrain(buySel.value) }, '🚆 Acheter et mettre en service'),
      h('button', { onclick: () => g.saveGame('manuelle') }, '💾 Sauvegarder'));
    this.hud.replaceChildren(top, trains, missions, cams, env);
    this.hudRefs = { top, trains, missions, cams, hour, season: envSeason, world, mode };
    this.updateHud();
  }

  updateHud() {
    const r = this.hudRefs; if (!r) return;
    const { world } = r, e = this.game.engine;
    r.top.querySelector('.money').textContent = this.game.mode === 'sandbox' ? 'Budget illimité' : fmtMoney(world.economy.money);
    const w = world.weather.current;
    r.top.querySelector('.clock').textContent = `${world.time.label} · ${world.time.phase} · ${world.seasons.season} · ${w.label} · ${Math.round(world.weather.temperature)} °C`;
    r.top.querySelector('.fps').textContent = `${e.stats.fps} i/s · ${e.stats.drawCalls} appels`;
    r.top.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('active', (+b.dataset.speed === 0 && e.paused) || (!e.paused && +b.dataset.speed === e.simSpeed)));
    r.cams.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === e.cameraSystem.mode));
    if (document.activeElement !== r.hour) r.hour.value = world.time.hour;
    if (r.season && document.activeElement !== r.season) r.season.value = world.seasons.season;
    r.trains.replaceChildren(h('h4', {}, 'Trains'), ...world.ops.services.map((s) => {
      const t = s.train;
      const tv = world.trainVisuals.find((v) => v.train === t);
      const delay = s.stats.arrivals ? Math.round(s.stats.totalDelay / s.stats.arrivals / 60) : 0;
      return h('div', { class: `train-row ${e.cameraSystem.target === tv ? 'active' : ''}`, onclick: () => { e.cameraSystem.target = tv; e.cameraSystem.setMode(e.cameraSystem.mode === 'free' ? 'follow' : e.cameraSystem.mode, tv); } },
        h('b', {}, t.name), h('span', { class: 'speed' }, `${Math.round(t.speed * 3.6)} km/h`),
        h('div', { class: 'meta' }, s.message),
        h('div', { class: 'meta' }, t.service === 'passengers' ? `${t.passengers ?? 0}/${t.capacity} voyageurs` : `${Math.round(t.cargo ?? 0)} t transportées`, ` · ponctualité ${s.stats.arrivals ? Math.round(s.stats.onTime / s.stats.arrivals * 100) : 100} % · retard moyen ${delay} min`));
    }), h('div', { class: 'meta' }, `En attente : ${world.line.stations.map((st) => `${st.name.split(' ')[0]} ${world.demand.waitingAt(st.id)}`).join(' · ')}`));
    if (this.game.mode === 'challenge' && this.game.challenge) {
      const c = this.game.challenge;
      r.missions.replaceChildren(h('h4', {}, `Défi : ${c.def.title}`), h('div', {}, c.def.description), h('div', { class: 'meta' }, `Temps restant : ${Math.max(0, Math.ceil((c.end - world.simTime) / 60))} min de jeu`), h('div', { class: 'meta' }, c.progressLabel ?? ''));
    } else {
      r.missions.replaceChildren(h('h4', {}, 'Missions'), ...world.missions.missions.map((m) => h('div', { class: 'mission' },
        h('div', {}, m.achieved >= 0 ? MEDALS[m.achieved] + ' ' : '', h('b', {}, m.title)),
        h('div', { class: 'bar' }, h('div', { style: { width: `${Math.round(m.progress * 100)}%` } })),
        h('div', { class: 'meta' }, m.type === 'punctuality' ? `${Math.round(m.value * 100)} % (${m.detail ?? ''})` : `${Math.round(m.value).toLocaleString('fr-FR')} / ${m.tiers.map((t) => t.toLocaleString('fr-FR')).join(' · ')}`))));
    }
  }

  pauseMenu() {
    const g = this.game;
    const wasPaused = g.engine.paused;
    g.engine.paused = true;
    const close = () => { overlay.remove(); g.engine.paused = wasPaused; };
    const overlay = h('div', { class: 'overlay' }, h('div', { class: 'pause' },
      h('h2', {}, 'Pause'),
      h('button', { onclick: close }, 'Reprendre'),
      h('button', { onclick: () => { g.saveGame('manuelle'); close(); } }, 'Sauvegarder'),
      h('button', { onclick: () => { overlay.remove(); g.quitToMenu(); } }, 'Quitter vers le menu'),
      h('div', { class: 'meta' }, 'Commandes : clic gauche + glisser = orbite ; clic droit = déplacer ; molette = zoom ; ZQSD/WASD/flèches = se déplacer (Maj = rapide).')));
    this.hud.append(overlay);
  }
}
