// Interface du mode Aiguilleur : compteur d'argent, bouton marche/arrêt
// au-dessus de chaque train (touche directe), gains qui s'envolent vers le
// compteur, alertes de croisement, cartes d'amélioration, objectifs.

import * as THREE from 'three';
import { h, fmtMoney } from '../ui/dom.js';

const _v = new THREE.Vector3();

export class ArcadeUI {
  constructor(root, game, world) {
    this.game = game;
    this.world = world;
    this.el = h('div', { class: 'arcade' });
    this.money = h('div', { class: 'ar-money' });
    this.rate = h('div', { class: 'ar-rate' });
    this.streak = h('div', { class: 'ar-streak' });
    this.goal = h('div', { class: 'ar-goal' });
    this.layer = h('div', { class: 'ar-layer' });
    this.cards = h('div', { class: 'ar-cards' });
    this.help = h('div', { class: 'ar-help' }, 'Touchez un train pour l\'arrêter ou le relancer. Évitez les collisions aux croisements !');
    const top = h('div', { class: 'ar-top' },
      h('button', { class: 'ar-menu', onclick: () => game.quitArcade() }, '☰'),
      h('div', { class: 'ar-stats' }, this.money, this.rate, this.streak));
    this.el.append(this.layer, top, this.goal, this.help, this.cards);
    root.append(this.el);
    this.buttons = new Map();
    this.warnings = new Map();
    setTimeout(() => this.help.classList.add('fade'), 9000);
    world.listeners.add((type, d) => this._onEvent(type, d));
    this._renderCards();
  }

  _project(p) {
    const cam = this.game.engine.camera;
    _v.copy(p).project(cam);
    if (_v.z > 1) return null;
    const r = this.game.engine.renderer.domElement.getBoundingClientRect();
    return { x: (_v.x + 1) / 2 * r.width, y: (1 - _v.y) / 2 * r.height, visible: Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1 };
  }

  _onEvent(type, d) {
    if (type === 'earn') {
      const p = d.pos ? this._project(d.pos) : null;
      const start = p ?? { x: window.innerWidth * 0.5, y: window.innerHeight * 0.25 };
      const f = h('div', { class: `ar-float ${d.kind}` }, `+${d.amount.toLocaleString('fr-FR')} €`);
      f.style.left = `${start.x}px`; f.style.top = `${start.y}px`;
      this.el.append(f);
      const target = this.money.getBoundingClientRect();
      requestAnimationFrame(() => {
        f.style.transform = `translate(${target.left + target.width / 2 - start.x}px, ${target.top + 8 - start.y}px) scale(0.6)`;
        f.style.opacity = '0';
      });
      setTimeout(() => { f.remove(); this.money.classList.add('bump'); setTimeout(() => this.money.classList.remove('bump'), 250); }, 950);
    } else if (type === 'crash') {
      const p = this._project(d.pos);
      if (p) {
        const f = h('div', { class: 'ar-float crash' }, `Collision ! −${d.penalty} €`);
        f.style.left = `${p.x}px`; f.style.top = `${p.y - 30}px`;
        this.el.append(f);
        requestAnimationFrame(() => { f.style.transform = 'translateY(-60px)'; f.style.opacity = '0'; });
        setTimeout(() => f.remove(), 1800);
      }
    } else if (type === 'upgrade') this._renderCards();
  }

  _renderCards() {
    const w = this.world;
    this.cards.replaceChildren(...w.upgradeInfo().filter((u) => !u.done && u.price !== undefined).map((u) => {
      const b = h('button', { class: 'ar-card', 'data-id': u.id, onclick: () => { if (w.buy(u.id)) { this._renderCards(); this.game.saveArcade(); } } },
        h('span', { class: 'ar-card-label' }, u.label), h('span', { class: 'ar-card-price' }, fmtMoney(u.price)));
      return b;
    }));
  }

  update() {
    const w = this.world, s = w.state;
    this.money.textContent = fmtMoney(s.money);
    this.rate.textContent = `${Math.round(w.incomePerMinute).toLocaleString('fr-FR')} €/min`;
    this.streak.textContent = `Série ${s.streak} · record ${s.best}`;
    const next = w.def.goals.find((g) => !s.goals[g.id]);
    for (const g of w.def.goals) if (!s.goals[g.id] && g.test(s)) { s.goals[g.id] = true; this.game.ui.toast(`Objectif atteint : ${g.text}`, 'ok'); }
    this.goal.textContent = next ? `Objectif : ${next.text}` : 'Tous les objectifs sont atteints !';
    for (const b of this.cards.children) {
      const u = w.upgradeInfo().find((x) => x.id === b.dataset.id);
      b.classList.toggle('afford', !!u && s.money >= u.price);
    }
    // boutons marche/arrêt au-dessus des trains
    const seen = new Set();
    for (const t of w.trains) {
      if (t.crashed) continue;
      seen.add(t.id);
      let b = this.buttons.get(t.id);
      if (!b) {
        b = h('button', { class: 'ar-train', 'aria-label': 'Arrêter / relancer le train', onpointerdown: (e) => { e.stopPropagation(); w.toggleTrain(t.id); } });
        b.style.setProperty('--line', t.line.color);
        this.layer.append(b);
        this.buttons.set(t.id, b);
      }
      const lead = t.visual.leadVisual();
      const p = this._project(_v.setFromMatrixPosition(lead.bodyHolder.matrixWorld).add({ x: 0, y: 7, z: 0 }).clone());
      if (!p || !p.visible) { b.style.display = 'none'; continue; }
      b.style.display = '';
      b.style.transform = `translate(${p.x}px, ${p.y}px)`;
      const waiting = t.dwell > 0 || (!t.userStop && t.train.speed < 0.3);
      b.className = `ar-train ${t.userStop ? 'stop' : waiting ? 'wait' : 'go'}`;
      b.textContent = t.userStop ? '■' : '▶';
    }
    for (const [id, b] of this.buttons) if (!seen.has(id)) { b.remove(); this.buttons.delete(id); }
    // alertes de croisement
    for (const c of w.crossings) {
      let el = this.warnings.get(c);
      if (!el) { el = h('div', { class: 'ar-warn' }, '!'); this.layer.append(el); this.warnings.set(c, el); }
      const visibleLines = c.lines.every((L) => L.unlocked);
      const p = this._project(c.pos);
      el.style.display = c.warn && visibleLines && p?.visible && !w.state.signals ? '' : 'none';
      if (p) el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
  }

  dispose() { this.el.remove(); }
}
