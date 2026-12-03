// Interface du jeu principal (gestion inactive) : barre du haut (niveau,
// argent, recette), quêtes par phases, marqueurs posés sur la carte 3D
// (stations, caisses à encaisser, lignes à ouvrir), barre du bas (bonus ×2,
// améliorations, personnel, régions) et fenêtres d'achat.

import * as THREE from 'three';
import { h } from '../ui/dom.js';
import { fmt, F, BOOST_MINUTES, OFFLINE_CAP_H } from './IdleGame.js';
import { REGIONS } from './regions.js';

const _v = new THREE.Vector3();
const money = (n) => `${fmt(n)} €`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const QUEST_TEXT = {
  depart: (q) => `Faire partir ${q.target} trains`,
  earn: (q) => `Gagner ${money(q.target)} au total`,
  loadLevel: (q, n) => `Améliorer « ${n.load} » au niveau ${q.target}`,
  unloadLevel: (q, n) => `Améliorer « ${n.unload} » au niveau ${q.target}`,
  trainLevel: (q, n) => `Locomotives de la ligne ${n.name} au niveau ${q.target}`,
  trains: (q, n) => `Avoir ${q.target} trains sur la ligne ${n.name}`,
  manager: (q, n) => q.target > 1 ? `Chef de gare de la ligne ${n.name} au niveau ${q.target}` : `Recruter un chef de gare (ligne ${n.name})`,
  unlock: (q, n) => `Ouvrir la ligne ${n.name}`,
};

export class IdleUI {
  constructor(root, app, world, game) {
    this.app = app; this.world = world; this.game = game;
    this.el = h('div', { class: 'idle' });
    this.layer = h('div', { class: 'id-layer' });
    // barre du haut
    this.lvl = h('div', { class: 'id-level' });
    this.lvlBar = h('div');
    this.money = h('div', { class: 'id-money' });
    this.rate = h('div', { class: 'id-rate' });
    const top = h('div', { class: 'id-top' },
      h('div', { class: 'id-level-box' }, this.lvl, h('div', { class: 'id-xp' }, this.lvlBar)),
      h('div', { class: 'id-cash' }, this.money, this.rate),
      h('button', { class: 'id-menu', 'aria-label': 'Menu', onclick: () => app.quitIdle() }, '☰'));
    this.region = h('div', { class: 'id-region' });
    this.quests = h('div', { class: 'id-quests' });
    // barre du bas
    this.boostBtn = h('button', { class: 'id-btn boost', onclick: () => this._boost() });
    this.upBtn = h('button', { class: 'id-btn', onclick: () => this.upgradesPanel() }, h('span', { class: 'ico' }, '⬆'), h('span', {}, 'Améliorer'));
    this.staffBtn = h('button', { class: 'id-btn', onclick: () => this.staffPanel() }, h('span', { class: 'ico' }, '👷'), h('span', {}, 'Personnel'));
    this.mapBtn = h('button', { class: 'id-btn', onclick: () => this.regionsPanel() }, h('span', { class: 'ico' }, '🗺'), h('span', {}, 'Régions'));
    const bottom = h('div', { class: 'id-bottom' }, this.boostBtn, this.upBtn, this.staffBtn, this.mapBtn);
    this.sheet = h('div', { class: 'id-sheet hidden' });
    this.el.append(this.layer, top, this.region, this.quests, bottom, this.sheet);
    root.append(this.el);
    this.markers = new Map();
    this.qty = 1;
    this.questsOpen = window.innerWidth >= 700;
    this.questKey = '';
    this._listener = (t, d) => this._onEvent(t, d);
    game.listeners.add(this._listener);
    this._renderQuests();
  }

  // ------------------------------------------------------------------ outils
  _project(p) {
    _v.copy(p).project(this.app.engine.camera);
    if (_v.z > 1) return null;
    const r = this.app.engine.renderer.domElement.getBoundingClientRect();
    return { x: (_v.x + 1) / 2 * r.width, y: (1 - _v.y) / 2 * r.height, visible: Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 };
  }

  _float(text, from, kind = '') {
    const f = h('div', { class: `id-float ${kind}` }, text);
    f.style.left = `${from.x}px`; f.style.top = `${from.y}px`;
    this.el.append(f);
    const t = this.money.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.transform = `translate(${t.left + t.width / 2 - from.x}px, ${t.top + t.height / 2 - from.y}px) scale(0.5)`;
      f.style.opacity = '0.2';
    }));
    setTimeout(() => { f.remove(); this.money.classList.add('bump'); setTimeout(() => this.money.classList.remove('bump'), 200); }, 800);
  }

  _anchor(routeId, end) {
    const r = this.world.routes.find((x) => x.def.id === routeId);
    const { center } = this.world.stationPoint(r, end);
    return center.clone().setY(this.world.def.railHeight + 12);
  }

  _onEvent(type, d) {
    if (type === 'collect' || type === 'autocollect') {
      const p = this._project(this._anchor(d.route.def.id, 'unload'));
      if (p?.visible) this._float(`+${money(d.amount)}`, p, type);
      this.app.engine.audio.play?.('coin');
    } else if (type === 'buy') {
      this.world.syncAll();
      if (d.offer.id === 'unlock' || d.offer.id === 'addTrain') {
        const end = d.offer.id === 'unlock' ? 'load' : 'load';
        this.world.puff(this._anchor(d.route.def.id, end).setY(this.world.def.railHeight + 3), 0xffffff);
      }
      this._renderQuests(true);
    } else if (type === 'claim' || type === 'phase') this._renderQuests(true);
    else if (type === 'regionComplete') this.regionCompleteModal();
  }

  // ------------------------------------------------------------------ quêtes
  _renderQuests(force = false) {
    const g = this.game;
    const list = g.currentQuests;
    const key = list.map((q) => `${q.id}:${q.progress}:${q.done}:${q.claimed}`).join('|') + g.phase;
    if (!force && key === this.questKey) return;
    this.questKey = key;
    this.region.textContent = `Région ${g.region.number} · ${g.region.name}`;
    const ready = list.filter((q) => q.done && !q.claimed).length;
    const head = h('button', { class: `id-qhead ${ready ? 'ready' : ''}`, onclick: () => { this.questsOpen = !this.questsOpen; this._renderQuests(true); } },
      `Quêtes · phase ${Math.min(g.phase + 1, g.region.phases.length)}/${g.region.phases.length}`, ready ? h('span', { class: 'dot' }, ready) : null, h('span', {}, this.questsOpen ? '▴' : '▾'));
    if (!this.questsOpen) { this.quests.replaceChildren(head); return; }
    if (g.completed) {
      this.quests.replaceChildren(head, h('div', { class: 'id-quest done' }, 'Région terminée ! Ouvrez la carte des régions pour continuer.'));
      return;
    }
    this.quests.replaceChildren(head, ...list.map((q) => {
      const r = q.route ? g.routes.find((x) => x.def.id === q.route).def : null;
      const names = r ? { name: r.name, load: r.load.name, unload: r.unload.name } : {};
      const text = QUEST_TEXT[q.type](q, names);
      const pct = Math.min(100, q.progress / q.target * 100);
      const showNum = q.type === 'earn' ? `${fmt(q.progress)} / ${fmt(q.target)}` : `${fmt(q.progress)} / ${fmt(q.target)}`;
      return h('div', { class: `id-quest ${q.claimed ? 'claimed' : q.done ? 'ready' : ''}` },
        h('div', { class: 'q-text' }, text),
        h('div', { class: 'q-bar' }, h('div', { style: { width: `${pct}%` } })),
        h('div', { class: 'q-foot' }, h('span', {}, q.claimed ? '✓ Réclamée' : showNum),
          q.done && !q.claimed
            ? h('button', { class: 'q-claim', onclick: () => { if (g.claim(q.id)) { this._float(`+${money(q.reward)}`, { x: 120, y: 160 }); this.app.saveIdle(); } } }, `Réclamer ${money(q.reward)}`)
            : h('span', { class: 'q-reward' }, money(q.reward))));
    }));
  }

  // ------------------------------------------------------------------ marqueurs de la carte
  _marker(key, build) {
    let m = this.markers.get(key);
    if (!m) { m = build(); this.layer.append(m.el); this.markers.set(key, m); }
    return m;
  }

  _place(m, pos) {
    const p = this._project(pos);
    if (!p || !p.visible) { m.el.style.display = 'none'; return; }
    m.el.style.display = '';
    m.el.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }

  _updateMarkers() {
    const g = this.game, w = this.world;
    for (const r of g.routes) {
      const id = r.def.id;
      // ligne fermée : panneau d'ouverture
      const lock = this._marker(`${id}:lock`, () => {
        const price = h('b');
        const el = h('button', { class: 'id-lock', onclick: () => this.routePanel(id) }, h('span', {}, '🔒 Nouvelle ligne'), h('span', { class: 'n' }, r.def.name), price);
        return { el, price };
      });
      if (!r.unlocked) {
        const o = g.offers(id)[0];
        lock.price.textContent = money(o.price);
        lock.el.classList.toggle('afford', g.money >= o.price);
        const wr = w.routes.find((x) => x.def.id === id);
        const mid = wr.slots[0].al.frameAt(wr.slots[0].al.length / 2).position;
        this._place(lock, _v.set(mid[0], w.def.railHeight + 6, mid[2]).clone());
      } else lock.el.style.display = 'none';

      // station de chargement : nom, niveau, chargement en cours, flèche d'amélioration
      const ld = this._marker(`${id}:load`, () => {
        const ring = h('div', { class: 'ring' });
        const lv = h('div', { class: 'lv' });
        const arrow = h('div', { class: 'arrow' }, '▲');
        const el = h('div', { class: 'id-station load' },
          h('button', { class: 'tap', 'aria-label': 'Accélérer le chargement', onpointerdown: (e) => { e.preventDefault(); if (g.tapLoad(id)) { el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 120); } } }, ring),
          h('button', { class: 'label', onclick: () => this.routePanel(id) }, h('span', { class: 'nm' }, r.def.load.name), lv), arrow);
        return { el, ring, lv, arrow };
      });
      // station de livraison : caisse à encaisser
      const ul = this._marker(`${id}:unload`, () => {
        const lv = h('div', { class: 'lv' });
        const cash = h('button', { class: 'cash', onclick: () => { g.collect(id); this.app.saveIdle(); } });
        const el = h('div', { class: 'id-station unload' }, cash, h('button', { class: 'label', onclick: () => this.routePanel(id) }, h('span', { class: 'nm' }, r.def.unload.name), lv));
        return { el, lv, cash };
      });
      if (!r.unlocked) { ld.el.style.display = 'none'; ul.el.style.display = 'none'; continue; }
      // train en cours de chargement le plus avancé (ceux qui attendent leur tour passent après)
      const loading = r.trains.filter((t) => t.phase === 'load').sort((a, b) => (b.t >= 0) - (a.t >= 0) || b.progress - a.progress)[0];
      const pr = loading && loading.t >= 0 ? loading.progress : 0;
      ld.ring.style.setProperty('--p', `${Math.round(pr * 360)}deg`);
      ld.ring.textContent = loading && loading.t >= 0 ? `${Math.max(0, g.loadTime(r) - loading.t).toFixed(g.loadTime(r) < 3 ? 1 : 0).replace('.', ',')}s` : '🚆';
      ld.lv.textContent = `Niv. ${r.load.level}`;
      ld.arrow.style.display = g.upgradeAvailable(id) ? '' : 'none';
      this._place(ld, this._anchor(id, 'load'));
      ul.lv.textContent = `Niv. ${r.unload.level}`;
      const c = r.unload.cash;
      ul.cash.style.display = r.manager > 0 || c > 0 ? '' : 'none';
      ul.cash.className = `cash ${r.manager > 0 ? 'auto' : ''} ${c >= g.cashCap(r) * 0.999 ? 'full' : ''}`;
      ul.cash.textContent = r.manager > 0 ? `👷 ${money(g.tripIncome(r))}/trajet` : money(c);
      this._place(ul, this._anchor(id, 'unload'));
    }
  }

  // ------------------------------------------------------------------ bonus ×2
  _boost() {
    const g = this.game;
    if (g.startBoost()) { this.app.ui.toast(`Recettes doublées pendant ${BOOST_MINUTES} minutes !`, 'ok'); this.app.saveIdle(); }
  }

  // ------------------------------------------------------------------ panneaux
  /** Ouvre un panneau ; `body()` renvoie son contenu, reconstruit seulement quand l'état d'achat change. */
  _openSheet(title, body) {
    this.sheet.classList.remove('hidden');
    this.sheetBody = h('div', { class: 'sh-body' });
    this.sheet.replaceChildren(h('div', { class: 'sh-head' }, h('h2', {}, title), h('button', { class: 'sh-close', 'aria-label': 'Fermer', onclick: () => this.closeSheet() }, '✕')), this.sheetBody);
    this.sheetBodyFn = body;
    this.sheetKey = null;
    this.refreshSheet(true);
  }

  /** Signature des achats affichés : prix, quantités et possibilité d'achat. */
  _sheetSignature() {
    const g = this.game;
    return `${this.qty}|${g.phase}|` + g.routes.map((r) => `${r.unlocked}:${r.trains.length}:` + g.offers(r.def.id).map((o) => { const b = this._bulk(r.def.id, o.id); return `${o.id}${b.n}:${Math.round(b.total)}:${g.money >= b.total}`; }).join(',')).join(';');
  }

  refreshSheet(force = false) {
    if (!this.sheetBodyFn) return;
    const key = this._sheetSignature();
    if (!force && key === this.sheetKey) return;
    this.sheetKey = key;
    const sc = this.sheetBody.scrollTop;
    this.sheetBody.replaceChildren(...this.sheetBodyFn().flat().filter(Boolean));
    this.sheetBody.scrollTop = sc;
  }

  closeSheet() { this.sheet.classList.add('hidden'); this.sheet.replaceChildren(); this.sheetBodyFn = null; }

  _qtyTabs() {
    return h('div', { class: 'id-qty' }, ...[[1, '×1'], [10, '×10'], [Infinity, 'Max']].map(([n, l]) =>
      h('button', { class: this.qty === n ? 'active' : '', onclick: () => { this.qty = n; this.refreshSheet(true); } }, l)));
  }

  _effect(r, id) {
    const g = this.game;
    switch (id) {
      case 'load': return `Chargement ${F.loadTime(r.def.loadTime, r.load.level).toFixed(1)} s → ${F.loadTime(r.def.loadTime, r.load.level + 1).toFixed(1)} s${(r.load.level + 1) % 10 === 0 ? ' · palier : ×0,8' : ''}`;
      case 'unload': { const a = F.unloadMult(r.unload.level), b = F.unloadMult(r.unload.level + 1); return `Recette par trajet ×${(b / a).toFixed(2).replace('.', ',')}${(r.unload.level + 1) % 10 === 0 ? ' · palier ×2 !' : ''}`; }
      case 'train': return `Vitesse ${(F.trainSpeed(r.def.speed, r.trainLevel) * 3.6).toFixed(0)} → ${(F.trainSpeed(r.def.speed, r.trainLevel + 1) * 3.6).toFixed(0)} km/h · capacité +20 %`;
      case 'addTrain': return `${r.trains.length} → ${r.trains.length + 1} trains sur la ligne`;
      case 'manager': return r.manager === 0 ? 'Encaisse automatiquement les recettes · ×1,5 et gains hors ligne à 100 %' : `Recettes ×${F.managerMult(r.manager).toFixed(1).replace('.', ',')} → ×${F.managerMult(r.manager + 1).toFixed(1).replace('.', ',')}`;
      case 'unlock': return `Nouvelle ligne : ${r.def.load.name} → ${r.def.unload.name}`;
      default: return '';
    }
  }

  /** Prix total pour n niveaux (n = Infinity : maximum abordable). */
  _bulk(routeId, offerId) {
    const g = this.game;
    const r = g.routes.find((x) => x.def.id === routeId);
    const snap = { load: r.load.level, unload: r.unload.level, train: r.trainLevel, manager: r.manager, n: r.trains.length };
    let total = 0, k = 0;
    const max = offerId === 'unlock' || offerId === 'addTrain' ? 1 : this.qty;
    // simulation sur une copie des niveaux (sans modifier l'état)
    while (k < max && k < 500) {
      const o = g.offers(routeId).find((x) => x.id === offerId);
      if (!o) break;
      if (this.qty === Infinity && total + o.price > g.money) break;
      total += o.price; k++;
      if (offerId === 'load') r.load.level++; else if (offerId === 'unload') r.unload.level++; else if (offerId === 'train') r.trainLevel++; else if (offerId === 'manager') r.manager++; else break;
    }
    r.load.level = snap.load; r.unload.level = snap.unload; r.trainLevel = snap.train; r.manager = snap.manager;
    if (k === 0) { const o = g.offers(routeId).find((x) => x.id === offerId); return { n: 1, total: o?.price ?? 0 }; }
    return { n: k, total };
  }

  _offerRow(routeId, o) {
    const g = this.game;
    const r = g.routes.find((x) => x.def.id === routeId);
    const b = this._bulk(routeId, o.id);
    const ok = g.money >= b.total;
    return h('div', { class: `id-offer ${ok ? 'afford' : ''}` },
      h('div', { class: 'o-txt' }, h('div', { class: 'o-label' }, o.label), h('div', { class: 'o-eff' }, this._effect(r, o.id))),
      h('button', { class: 'o-buy', disabled: !ok, onclick: () => {
        const n = g.buyMany(routeId, o.id, b.n);
        if (n > 0) { this.app.engine.audio.play?.('click'); this.app.saveIdle(); this.refreshSheet(true); }
      } }, b.n > 1 ? `×${b.n}` : '', h('b', {}, money(b.total))));
  }

  routePanel(routeId) {
    const g = this.game;
    const r = g.routes.find((x) => x.def.id === routeId);
    this._openSheet(`Ligne ${r.def.name}`, () => {
      const d = r.def;
      const stats = r.unlocked ? h('div', { class: 'id-stats' },
        h('div', {}, h('small', {}, 'Recette par trajet'), h('b', {}, money(g.tripIncome(r)))),
        h('div', {}, h('small', {}, 'Rythme'), h('b', {}, `${money(g.rate(r))}/s`)),
        h('div', {}, h('small', {}, 'Trains'), h('b', {}, `${r.trains.length}/${d.maxTrains ?? 4}`)),
        h('div', {}, h('small', {}, 'Aller-retour'), h('b', {}, `${g.cycleTime(r).toFixed(0)} s`))) : null;
      return [h('p', { class: 'id-sub' }, `${d.load.name} → ${d.unload.name}`), stats, r.unlocked ? this._qtyTabs() : null,
        ...g.offers(routeId).map((o) => this._offerRow(routeId, o))];
    });
  }

  upgradesPanel() {
    const g = this.game;
    this._openSheet('Améliorations', () => [this._qtyTabs(), ...g.routes.map((r) => h('div', { class: 'id-section' },
      h('h3', {}, `Ligne ${r.def.name}`, r.unlocked ? h('small', {}, ` · ${money(g.rate(r))}/s`) : h('small', {}, ' · fermée')),
      ...g.offers(r.def.id).filter((o) => o.id !== 'manager').map((o) => this._offerRow(r.def.id, o))))]);
  }

  staffPanel() {
    const g = this.game;
    this._openSheet('Personnel', () => [h('p', { class: 'id-sub' }, 'Un chef de gare encaisse les recettes de sa ligne à votre place, multiplie ses revenus et garantit 100 % des gains pendant votre absence (40 % sans lui).'),
      ...g.routes.filter((r) => r.unlocked).map((r) => h('div', { class: 'id-section' },
        h('h3', {}, `Chef de gare — ligne ${r.def.name}`, h('small', {}, r.manager ? ` · niveau ${r.manager} · recettes ×${F.managerMult(r.manager).toFixed(1).replace('.', ',')}` : ' · non recruté')),
        ...g.offers(r.def.id).filter((o) => o.id === 'manager').map((o) => this._offerRow(r.def.id, o))))]);
  }

  regionsPanel() {
    const app = this.app, g = this.game;
    const done = app.idleSave.regions ?? {};
    this._openSheet('Régions', () => [h('p', { class: 'id-sub' }, 'Chaque région a ses propres lignes et sa propre caisse. Terminez les trois phases de quêtes pour ouvrir la suivante.'),
      ...REGIONS.map((R, i) => {
        const unlocked = i === 0 || done[REGIONS[i - 1].id]?.completed || (REGIONS[i - 1].id === g.region.id && g.completed);
        const current = R.id === g.region.id;
        const st = current ? g : done[R.id];
        const status = current ? 'Vous êtes ici' : st?.completed ? 'Terminée ✓' : unlocked ? (st ? 'En cours' : 'Disponible') : 'Terminez la région précédente';
        return h('div', { class: `id-region-card ${current ? 'current' : ''} ${unlocked ? '' : 'locked'}` },
          h('div', { class: 'rc-num' }, R.number),
          h('div', { class: 'rc-txt' }, h('b', {}, R.name), h('small', {}, R.description), h('small', { class: 'rc-st' }, status)),
          !current && unlocked ? h('button', { class: 'primary', onclick: () => { this.closeSheet(); app.startIdle(R.id); } }, 'Y aller') : null);
      })]);
  }

  // ------------------------------------------------------------------ fenêtres
  modal(title, body, buttons) {
    const bg = h('div', { class: 'id-modal-bg' });
    const close = () => bg.remove();
    bg.append(h('div', { class: 'id-modal' }, h('h2', {}, title), ...[body].flat(),
      h('div', { class: 'id-modal-btns' }, ...buttons.map(([label, fn, cls]) => h('button', { class: cls ?? '', onclick: () => { close(); fn?.(); } }, label)))));
    this.el.append(bg);
    return close;
  }

  offlineModal(seconds, amount) {
    const hrs = Math.floor(seconds / 3600), min = Math.floor((seconds % 3600) / 60);
    const dur = hrs ? `${hrs} h ${String(min).padStart(2, '0')}` : `${min} min`;
    this.modal('Bon retour !', [
      h('p', {}, `Pendant votre absence (${dur}${seconds >= OFFLINE_CAP_H * 3600 ? `, plafonné à ${OFFLINE_CAP_H} h` : ''}), vos trains ont rapporté :`),
      h('div', { class: 'id-big' }, money(amount)),
      h('p', { class: 'id-sub' }, 'Les lignes avec un chef de gare rapportent 100 % hors ligne, les autres 40 %.')],
    [['Encaisser', () => { this.game.applyOffline(amount); this._float(`+${money(amount)}`, { x: window.innerWidth / 2, y: window.innerHeight / 2 }); this.app.saveIdle(); }, 'primary']]);
  }

  regionCompleteModal() {
    const R = this.game.region;
    const next = REGIONS[REGIONS.findIndex((x) => x.id === R.id) + 1];
    this.app.saveIdle();
    this.modal('Région terminée !', [h('p', {}, `Bravo, le réseau de la ${R.name} est complet.`), next ? h('p', {}, `Prochaine région : ${next.name}.`) : h('p', {}, 'Vous avez terminé toutes les régions disponibles. D\'autres arriveront dans les prochaines versions.')],
      next ? [['Plus tard', null], [`Partir pour ${next.name}`, () => this.app.startIdle(next.id), 'primary']] : [['Continuer', null, 'primary']]);
  }

  // ------------------------------------------------------------------ boucle
  update(dt) {
    const g = this.game;
    this.money.textContent = money(g.money);
    this.rate.textContent = `${money(g.totalRate)}/s${g.boostActive ? ' · ×2' : ''}`;
    const L = g.level, x0 = 10 * (L - 1) ** 2, x1 = 10 * L ** 2;
    this.lvl.textContent = `Niv. ${L}`;
    this.lvlBar.style.width = `${Math.min(100, (g.xp - x0) / (x1 - x0) * 100)}%`;
    // bouton bonus
    if (g.boostActive) { this.boostBtn.className = 'id-btn boost on'; this.boostBtn.replaceChildren(h('span', { class: 'ico' }, '×2'), h('span', {}, mmss(g.boostUntil - g.now))); }
    else if (g.boostReady) { this.boostBtn.className = 'id-btn boost ready'; this.boostBtn.replaceChildren(h('span', { class: 'ico' }, '×2'), h('span', {}, `${BOOST_MINUTES} min`)); }
    else { this.boostBtn.className = 'id-btn boost wait'; this.boostBtn.replaceChildren(h('span', { class: 'ico' }, '×2'), h('span', {}, mmss(g.boostReadyAt - g.now))); }
    this.upBtn.classList.toggle('badge', g.routes.some((r) => g.offers(r.def.id).some((o) => o.id !== 'manager' && g.money >= o.price)));
    this.staffBtn.classList.toggle('badge', g.routes.some((r) => r.unlocked && g.offers(r.def.id).some((o) => o.id === 'manager' && g.money >= o.price)));
    this._renderQuests();
    this._updateMarkers();
    // rafraîchit le panneau ouvert si un achat devient possible (vérifié 4 fois par seconde)
    this._sheetT = (this._sheetT ?? 0) + dt;
    if (this.sheetBodyFn && this._sheetT > 0.25) { this._sheetT = 0; this.refreshSheet(); }
  }

  dispose() { this.game.listeners.delete(this._listener); this.el.remove(); }
}
