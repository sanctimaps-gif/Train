// Niveaux du jeu principal. Chaque niveau met en scène une situation :
// croisement, jonction, passage à niveau encombré, aiguillage avec
// destinations, grand carrefour. Trois objectifs = trois étoiles ; le
// niveau suivant se débloque à la première étoile… et à la troisième pour
// la fin de la carte.

const PASSENGER = [['model-diesel', false], ['model-passenger', false], ['model-passenger', false]];
const FREIGHT = [['model-diesel', false], ['model-boxcar', false], ['model-hopper', false], ['model-container', false]];
const SHORT_FREIGHT = [['model-electric-blue', false], ['model-flatcar', false], ['model-hopper', false]];
const STEAM = [['vinish-steam', false], ['model-passenger', false]];
const COMMUTER = [['vinish-commuter', false], ['vinish-commuter', true]];

const base = (o) => ({ railHeight: 100.6, latitude: 46.5, seed: 1, startMoney: 120, stationIncome: [40, 95, 200, 380], ...o });

export const LEVELS = [
  base({
    id: 'n1-croisement', number: 1, name: 'Premier croisement', seed: 11,
    intro: 'Deux lignes se croisent. Touchez un train pour l\'arrêter avant le croisement, puis touchez-le à nouveau pour le relancer.',
    terrain: { size: 1300, baseHeight: 100, hillAmp: 5, hillScale: 1 / 500, detailAmp: 1, seed: 11, features: [] },
    view: { target: [-40, 0, 0], offset: [40, 120, 95], portraitTarget: [-20, 0, 0], portraitOffset: [160, 190, 25] },
    segments: [
      { id: 'a', start: { x: -520, z: 0, heading: 0 }, plan: [['straight', 1040]] },
      { id: 'b', start: { x: 70, z: -520, heading: Math.PI / 2 }, plan: [['straight', 1040]] },
    ],
    stations: [{ id: 'g1', seg: 'a', at: 400, length: 100, name: 'Val-Fleuri', services: ['passengers'], dwell: 4, side: 1 }],
    lines: [
      { id: 'A', name: 'Voyageurs', color: '#4fbf7a', route: [['a', 1]], speed: 20, consist: PASSENGER, service: 'passengers', interval: [16, 12, 9], passIncome: 15, firstDelay: 1 },
      { id: 'B', name: 'Fret', color: '#e0b84a', route: [['b', 1]], speed: 16, consist: FREIGHT, service: 'freight', interval: [20, 15, 11], passIncome: 40, firstDelay: 6 },
    ],
    upgrades: { station: [250, 900], trains: [300, 800] },
    tutorial: 'stop',
    goals: [
      { id: 'a', text: 'Gagner 600 €', test: (s) => s.earned >= 600 },
      { id: 'b', text: 'Améliorer la gare', test: (s) => s.stationLevel >= 2 },
      { id: 'c', text: '20 trains sans collision d\'affilée', test: (s) => s.best >= 20 },
    ],
  }),
  base({
    id: 'n2-jonction', number: 2, name: 'La jonction', seed: 22, startMoney: 200,
    intro: 'Deux voies se rejoignent avant la gare. Un seul train peut passer à la fois : arrêtez l\'un pour laisser passer l\'autre.',
    terrain: { size: 1300, baseHeight: 100, hillAmp: 6, hillScale: 1 / 500, detailAmp: 1, seed: 22, features: [] },
    view: { target: [60, 0, 10], offset: [30, 125, 100], portraitTarget: [40, 0, 0], portraitOffset: [170, 200, 25] },
    segments: [
      { id: 'm', start: { x: 0, z: 0, heading: 0 }, plan: [['straight', 560]] },
      { id: 'a', from: { seg: 'm', end: 'start', flip: true }, plan: [['straight', 560]] },
      { id: 'b', from: { seg: 'm', end: 'start', flip: true }, plan: [['arc', 260, 22], ['straight', 520]] },
    ],
    merges: [{ trunk: 'm', branches: ['a', 'b'] }],
    stations: [{ id: 'g2', seg: 'm', at: 260, length: 100, name: 'Pont-l\'Abbé-sur-Loue', services: ['passengers'], dwell: 4, side: 1 }],
    lines: [
      { id: 'A', name: 'Voyageurs', color: '#4fbf7a', route: [['a', -1], ['m', 1]], speed: 19, consist: COMMUTER, service: 'passengers', interval: [17, 13, 10], passIncome: 20, firstDelay: 1 },
      { id: 'B', name: 'Fret', color: '#e0b84a', route: [['b', -1], ['m', 1]], speed: 16, consist: SHORT_FREIGHT, service: 'freight', interval: [21, 16, 12], passIncome: 45, firstDelay: 4 },
    ],
    upgrades: { station: [400, 1400], trains: [400, 1100], signals: 3000 },
    goals: [
      { id: 'a', text: 'Gagner 1 500 €', test: (s) => s.earned >= 1500 },
      { id: 'b', text: '30 trains sans collision d\'affilée', test: (s) => s.best >= 30 },
      { id: 'c', text: 'Installer la signalisation automatique', test: (s) => s.signals },
    ],
  }),
  base({
    id: 'n3-passage-a-niveau', number: 3, name: 'Le passage à niveau', seed: 33, startMoney: 250,
    intro: 'La route départementale est saturée. Les voitures bloquent les trains au passage à niveau : installez des feux ou construisez un pont routier.',
    terrain: { size: 1300, baseHeight: 100, hillAmp: 5, hillScale: 1 / 500, detailAmp: 1, seed: 33, features: [] },
    view: { target: [-20, 0, 10], offset: [55, 120, 90], portraitTarget: [-30, 0, 10], portraitOffset: [170, 190, 30] },
    segments: [
      { id: 'a', start: { x: -540, z: 0, heading: 0 }, plan: [['straight', 1080]] },
      { id: 'b', start: { x: 540, z: 22, heading: Math.PI }, plan: [['straight', 1080]] },
    ],
    stations: [{ id: 'g3', seg: 'a', at: 400, length: 100, name: 'Les Prés', services: ['passengers'], dwell: 4, side: -1 }],
    road: { id: 'rd', width: 6, points: [[-60, -560], [-40, -150], [-20, 10], [10, 160], [40, 560]], speed: 11, interval: [1.7, 1.1], max: 50 },
    lines: [
      { id: 'A', name: 'Voyageurs', color: '#4fbf7a', route: [['a', 1]], speed: 20, consist: PASSENGER, service: 'passengers', interval: [15, 11, 8], passIncome: 20, firstDelay: 1 },
      { id: 'B', name: 'Fret', color: '#e0b84a', route: [['b', 1]], speed: 16, consist: FREIGHT, service: 'freight', interval: [18, 14, 10], passIncome: 45, firstDelay: 5 },
    ],
    upgrades: { station: [500, 1600], trains: [450, 1200], lights: 500, overpass: 1500 },
    tutorial: 'road',
    goals: [
      { id: 'a', text: 'Équiper le passage à niveau', test: (s) => s.lights || s.overpass },
      { id: 'b', text: 'Construire le pont routier', test: (s) => s.overpass },
      { id: 'c', text: 'Gagner 4 000 €', test: (s) => s.earned >= 4000 },
    ],
  }),
  base({
    id: 'n4-aiguillage', number: 4, name: 'L\'aiguillage', seed: 44, startMoney: 300,
    intro: 'Chaque train a une destination : vert pour la gare, bleu pour le dépôt. Touchez l\'aiguillage pour diriger chaque train sur la bonne voie.',
    terrain: { size: 1400, baseHeight: 100, hillAmp: 6, hillScale: 1 / 500, detailAmp: 1, seed: 44, features: [] },
    view: { target: [40, 0, 0], offset: [30, 135, 105], portraitTarget: [20, 0, 0], portraitOffset: [185, 210, 25] },
    segments: [
      { id: 'in', start: { x: -560, z: 0, heading: 0 }, plan: [['straight', 470]] },
      { id: 'x', from: { seg: 'in', end: 'end' }, plan: [['arc', 380, -16], ['straight', 560]] },
      { id: 'y', from: { seg: 'in', end: 'end' }, plan: [['arc', 380, 16], ['straight', 560]] },
      { id: 'c', start: { x: 260, z: -600, heading: Math.PI / 2 }, plan: [['straight', 1200]] },
    ],
    switches: [{ id: 'S', options: [[['x', 1]], [['y', 1]]], labels: ['Gare', 'Dépôt'], colors: ['#2fb45a', '#3a8ee6'] }],
    stations: [{ id: 'g4', seg: 'x', at: 150, length: 100, name: 'Saint-Aubin', services: ['passengers', 'mixed'], dwell: 3, side: -1 }],
    lines: [
      { id: 'A', name: 'Navette', color: '#ffffff', route: [['in', 1], { switch: 'S' }], speed: 18, consist: PASSENGER, service: 'mixed', interval: [15, 11, 8], passIncome: 30, firstDelay: 1,
        destinations: [{ option: 0, label: 'Gare', color: '#2fb45a' }, { option: 1, label: 'Dépôt', color: '#3a8ee6' }] },
      { id: 'C', name: 'Fret', color: '#e0b84a', route: [['c', 1]], speed: 15, consist: SHORT_FREIGHT, service: 'freight', interval: [22, 17, 13], passIncome: 45, firstDelay: 8 },
    ],
    depot: { seg: 'y', at: 300 },
    upgrades: { station: [500, 1800], trains: [500, 1300], signals: 3500 },
    tutorial: 'switch',
    goals: [
      { id: 'a', text: '15 trains bien aiguillés', test: (s) => s.delivered >= 15 },
      { id: 'b', text: 'Gare au niveau 3', test: (s) => s.stationLevel >= 3 },
      { id: 'c', text: '40 trains bien aiguillés', test: (s) => s.delivered >= 40 },
    ],
  }),
  base({
    id: 'n5-grand-carrefour', number: 5, name: 'Le grand carrefour', seed: 55, startMoney: 400,
    intro: 'Trois lignes, une route et une gare très fréquentée : tout ce que vous avez appris, en même temps.',
    terrain: { size: 1700, baseHeight: 100, hillAmp: 7, hillScale: 1 / 600, detailAmp: 1.2, seed: 55, features: [] },
    view: { target: [-40, 0, -45], offset: [40, 140, 115], portraitTarget: [-50, 0, -60], portraitOffset: [190, 210, 25] },
    segments: [
      { id: 'a', start: { x: -720, z: -110, heading: 0.07 }, plan: [['straight', 1460]] },
      { id: 'b', start: { x: 30, z: -720, heading: 1.535 }, plan: [['straight', 1460]] },
      { id: 'c', start: { x: 611, z: -520, heading: 2.30 }, plan: [['straight', 1500]] },
    ],
    stations: [{ id: 'g5', seg: 'a', at: 535, length: 100, name: 'Val-Fleuri-Carrefour', services: ['passengers'], dwell: 4, side: 1 }],
    road: { id: 'rd', width: 6, points: [[-110, -800], [-80, -300], [-55, -60], [-35, 200], [10, 800]], speed: 11, interval: [3.0, 2.0] },
    lines: [
      { id: 'A', name: 'Voyageurs', color: '#4fbf7a', route: [['a', 1]], speed: 21, consist: PASSENGER, service: 'passengers', interval: [20, 15, 11, 8], passIncome: 20, firstDelay: 1 },
      { id: 'B', name: 'Fret', color: '#e0b84a', route: [['b', 1]], speed: 17, consist: FREIGHT, service: 'freight', interval: [26, 19, 14, 11], passIncome: 50, firstDelay: 6 },
      { id: 'C', name: 'Vapeur', color: '#c9a0f0', route: [['c', 1]], speed: 15, consist: STEAM, service: 'passengers', interval: [30, 22, 16, 12], passIncome: 80, locked: true, unlockPrice: 3500, unlockAt: 520 },
    ],
    upgrades: { station: [600, 1800, 4500], trains: [500, 1400, 3000], lights: 700, overpass: 2400, signals: 6000 },
    goals: [
      { id: 'a', text: 'Ouvrir la ligne vapeur', test: (s) => !!s.unlocked.C },
      { id: 'b', text: 'Gagner 15 000 €', test: (s) => s.earned >= 15000 },
      { id: 'c', text: '100 trains sans collision d\'affilée', test: (s) => s.best >= 100 },
    ],
  }),
];

export function levelById(id) { return LEVELS.find((l) => l.id === id); }
