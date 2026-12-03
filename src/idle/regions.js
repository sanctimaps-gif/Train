// Régions du jeu principal. Chaque région : lignes (station de production →
// station de livraison), économie, quêtes en trois phases, décor.
// La disposition (layout) place le faisceau de voies de chaque ligne :
// point de départ (station de chargement), cap, tracé.

const HOPPERS = [['model-diesel', false], ['model-hopper', false], ['model-hopper', false]];
const PASSENGERS = [['model-diesel', false], ['model-passenger', false]];
const TIMBER = [['model-diesel', false], ['model-flatcar', false], ['model-flatcar', false]];
const BOXES = [['model-electric-blue', false], ['model-boxcar', false], ['model-boxcar', false]];
const CONTAINERS = [['vinish-electric', false], ['model-container', false], ['model-container', false]];
const STEAM = [['vinish-steam', false], ['model-passenger', false]];
const COMMUTER = [['vinish-commuter', false], ['vinish-commuter', true]];
const COAL_STEAM = [['model-steam-small', false], ['model-coal-tender', false], ['model-hopper', false]];

const q = (type, target, reward, route) => ({ type, target, reward, route });

export const REGIONS = [
  {
    id: 'vallee', number: 1, name: 'Vallée de la Loue', season: 'printemps', climate: 'temperate', snowLine: 1e5,
    description: 'Une petite mine, une gare de campagne : tout commence ici.',
    startMoney: 40, mult: 1,
    terrain: { size: 1400, baseHeight: 100, hillAmp: 9, hillScale: 1 / 520, detailAmp: 1.4, seed: 101, features: [] },
    routes: [
      { id: 'charbon', name: 'du charbon', cargo: 'charbon', value: 6, loadTime: 4, unloadTime: 2, length: 144, speed: 7.8,
        loadCost: 8, unloadCost: 10, trainCost: 60, managerCost: 400, unlockCost: 0, maxTrains: 4,
        load: { name: 'Mine de charbon', kind: 'mine' }, unload: { name: 'Centrale électrique', kind: 'usine' },
        consist: HOPPERS, layout: { start: { x: -125, z: -70, heading: 0 }, plan: [['straight', 144]] } },
      { id: 'voyageurs', name: 'des voyageurs', cargo: 'voyageurs', value: 45, loadTime: 5, unloadTime: 2.5, length: 180, speed: 9.6,
        loadCost: 90, unloadCost: 120, trainCost: 700, managerCost: 4000, unlockCost: 1500, maxTrains: 4,
        load: { name: 'Gare de Val-Fleuri', kind: 'gare' }, unload: { name: 'Gare de Montvallon', kind: 'gare' },
        consist: PASSENGERS, layout: { start: { x: -125, z: 0, heading: 0 }, plan: [['straight', 66], ['curve', 700, 7, 30], ['curve', 700, -7, 30], ['straight', 48]] } },
      { id: 'bois', name: 'du bois', cargo: 'bois', value: 420, loadTime: 6, unloadTime: 3, length: 192, speed: 9,
        loadCost: 900, unloadCost: 1200, trainCost: 8000, managerCost: 45000, unlockCost: 20000, maxTrains: 4,
        load: { name: 'Scierie du Bois-Joli', kind: 'scierie' }, unload: { name: 'Entrepôt du port', kind: 'entrepot' },
        consist: TIMBER, layout: { start: { x: -125, z: 70, heading: 0 }, plan: [['straight', 192]] } },
    ],
    phases: [
      [q('depart', 8, 120), q('unloadLevel', 5, 200, 'charbon'), q('trains', 2, 350, 'charbon')],
      [q('unlock', 1, 1200, 'voyageurs'), q('manager', 1, 1500, 'charbon'), q('loadLevel', 10, 3000, 'voyageurs')],
      [q('unlock', 1, 15000, 'bois'), q('earn', 120000, 30000), q('depart', 400, 40000)],
    ],
  },
  {
    id: 'plateaux', number: 2, name: 'Hauts Plateaux enneigés', season: 'hiver', climate: 'alpine', snowLine: 160,
    description: 'Pétrole, minerai et station de ski au cœur de l\'hiver.',
    startMoney: 30000, mult: 900,
    terrain: { size: 1500, baseHeight: 120, hillAmp: 9, hillScale: 1 / 500, detailAmp: 2, seed: 202, features: [] },
    routes: [
      { id: 'petrole', name: 'du pétrole', cargo: 'pétrole', value: 6, loadTime: 4.5, unloadTime: 2, length: 156, speed: 7.8,
        loadCost: 8, unloadCost: 10, trainCost: 60, managerCost: 400, unlockCost: 0, maxTrains: 4,
        load: { name: 'Puits de pétrole', kind: 'puits' }, unload: { name: 'Raffinerie', kind: 'usine' },
        consist: BOXES, layout: { start: { x: -125, z: -70, heading: 0 }, plan: [['straight', 156]] } },
      { id: 'minerai', name: 'du minerai', cargo: 'minerai', value: 50, loadTime: 5, unloadTime: 2.5, length: 180, speed: 8.4,
        loadCost: 90, unloadCost: 120, trainCost: 700, managerCost: 4000, unlockCost: 1500, maxTrains: 4,
        load: { name: 'Mine de fer', kind: 'mine' }, unload: { name: 'Aciérie', kind: 'usine' },
        consist: COAL_STEAM, layout: { start: { x: -125, z: 0, heading: 0 }, plan: [['straight', 72], ['curve', 700, -7, 30], ['curve', 700, 7, 30], ['straight', 42]] } },
      { id: 'ski', name: 'de la station de ski', cargo: 'skieurs', value: 450, loadTime: 6, unloadTime: 3, length: 192, speed: 9,
        loadCost: 900, unloadCost: 1200, trainCost: 8000, managerCost: 45000, unlockCost: 20000, maxTrains: 4,
        load: { name: 'Gare de la vallée', kind: 'gare' }, unload: { name: 'Station de ski', kind: 'gare' },
        consist: STEAM, layout: { start: { x: -125, z: 70, heading: 0 }, plan: [['straight', 192]] } },
    ],
    phases: [
      [q('depart', 20, 120000), q('unloadLevel', 10, 200000, 'petrole'), q('trains', 3, 300000, 'petrole')],
      [q('unlock', 1, 1e6, 'minerai'), q('manager', 2, 1.5e6, 'petrole'), q('trainLevel', 15, 3e6, 'minerai')],
      [q('unlock', 1, 1.5e7, 'ski'), q('earn', 2e8, 4e7), q('depart', 600, 5e7)],
    ],
  },
  {
    id: 'metropole', number: 3, name: 'La grande métropole', season: 'été', climate: 'temperate', snowLine: 1e5,
    description: 'Trains de banlieue, conteneurs et grande vitesse : le cœur du réseau.',
    startMoney: 3e7, mult: 8e5,
    terrain: { size: 1400, baseHeight: 100, hillAmp: 4, hillScale: 1 / 600, detailAmp: 0.8, seed: 303, features: [] },
    routes: [
      { id: 'banlieue', name: 'de banlieue', cargo: 'voyageurs', value: 6, loadTime: 3.5, unloadTime: 2, length: 156, speed: 9,
        loadCost: 8, unloadCost: 10, trainCost: 60, managerCost: 400, unlockCost: 0, maxTrains: 4,
        load: { name: 'Gare de banlieue', kind: 'gare' }, unload: { name: 'Gare centrale', kind: 'gare' },
        consist: COMMUTER, layout: { start: { x: -125, z: -70, heading: 0 }, plan: [['straight', 156]] } },
      { id: 'conteneurs', name: 'des conteneurs', cargo: 'conteneurs', value: 55, loadTime: 5, unloadTime: 2.5, length: 180, speed: 8.4,
        loadCost: 90, unloadCost: 120, trainCost: 700, managerCost: 4000, unlockCost: 1500, maxTrains: 4,
        load: { name: 'Port à conteneurs', kind: 'port' }, unload: { name: 'Plateforme logistique', kind: 'entrepot' },
        consist: CONTAINERS, layout: { start: { x: -125, z: 0, heading: 0 }, plan: [['straight', 72], ['curve', 700, 6, 30], ['curve', 700, -6, 30], ['straight', 48]] } },
      { id: 'rapide', name: 'à grande vitesse', cargo: 'voyageurs', value: 500, loadTime: 5, unloadTime: 3, length: 204, speed: 13.2,
        loadCost: 900, unloadCost: 1200, trainCost: 8000, managerCost: 45000, unlockCost: 20000, maxTrains: 3,
        load: { name: 'Gare de la Défense', kind: 'gare' }, unload: { name: 'Aéroport', kind: 'gare' },
        consist: [['model-hst', false], ['model-hst', true]], layout: { start: { x: -125, z: 70, heading: 0 }, plan: [['straight', 204]] } },
    ],
    phases: [
      [q('depart', 25, 1e8), q('unloadLevel', 15, 2e8, 'banlieue'), q('trains', 4, 3e8, 'banlieue')],
      [q('unlock', 1, 1e9, 'conteneurs'), q('manager', 3, 2e9, 'banlieue'), q('unloadLevel', 25, 4e9, 'conteneurs')],
      [q('unlock', 1, 2e10, 'rapide'), q('earn', 5e11, 5e10), q('depart', 1000, 8e10)],
    ],
  },
];

export const regionById = (id) => REGIONS.find((r) => r.id === id);
