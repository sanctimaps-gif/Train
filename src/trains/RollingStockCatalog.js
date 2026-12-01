// Catalogue du matériel roulant. Chaque entrée décrit les caractéristiques
// physiques (utilisées par la simulation) et l'emplacement d'asset 3D qui
// permet de remplacer le modèle procédural provisoire par un modèle réel.
//
// Unités : longueurs en m, masses en t, puissance en kW, vitesses en km/h.

const D = (o) => Object.freeze(o);

export const ROLLING_STOCK = {
  // ---------- Automotrice régionale (élément de tête / remorque) ----------
  'emu-regional-cab': D({
    id: 'emu-regional-cab', name: 'Automotrice régionale — motrice', category: 'emu', era: 'moderne',
    regions: ['france', 'europe'], assetSlot: 'locomotives/emu-regional-cab',
    length: 26.5, width: 2.95, height: 4.05, floorHeight: 1.15,
    bogieCenters: 18.4, axleSpacing: 2.6, wheelRadius: 0.43, axlesPerBogie: 2,
    mass: 58, power: 1300, maxSpeed: 160, tractiveEffort: 85, brakeDecel: 1.0,
    cab: 'front', pantograph: true, powered: true,
    doors: [{ at: -6.2, width: 1.3 }, { at: 6.0, width: 1.3 }], windows: 7,
    livery: { body: 0x1a2733, stripe: 0xd8b04a, roof: 0x3b4148, skirt: 0x161b20, glass: 0x1b2a33 },
    seats: 70, style: 'modern',
  }),
  'emu-regional-mid': D({
    id: 'emu-regional-mid', name: 'Automotrice régionale — remorque', category: 'emu', era: 'moderne',
    regions: ['france', 'europe'], assetSlot: 'wagons/emu-regional-mid',
    length: 25.0, width: 2.95, height: 4.05, floorHeight: 1.15,
    bogieCenters: 18.0, axleSpacing: 2.6, wheelRadius: 0.43, axlesPerBogie: 2,
    mass: 42, power: 0, maxSpeed: 160, tractiveEffort: 0, brakeDecel: 1.0,
    cab: 'none', pantograph: false, powered: false,
    doors: [{ at: -6.0, width: 1.3 }, { at: 6.0, width: 1.3 }], windows: 8,
    livery: { body: 0x1a2733, stripe: 0xd8b04a, roof: 0x3b4148, skirt: 0x161b20, glass: 0x1b2a33 },
    seats: 86, style: 'modern',
  }),
  // ---------- Locomotive électrique fret ----------
  'loco-electric-freight': D({
    id: 'loco-electric-freight', name: 'Locomotive électrique fret BB', category: 'locomotive-electric', era: 'moderne',
    regions: ['france', 'europe'], assetSlot: 'locomotives/electric-freight',
    length: 19.5, width: 3.0, height: 4.3, floorHeight: 1.35,
    bogieCenters: 10.2, axleSpacing: 2.8, wheelRadius: 0.625, axlesPerBogie: 2,
    mass: 88, power: 4200, maxSpeed: 140, tractiveEffort: 300, brakeDecel: 0.8,
    cab: 'both', pantograph: true, powered: true, doors: [], windows: 0,
    livery: { body: 0x2c5d8f, stripe: 0xe8c22a, roof: 0x545a60, skirt: 0x23272b, glass: 0x1b2a33 },
    seats: 0, style: 'locomotive',
  }),
  // ---------- Locomotive diesel ----------
  'loco-diesel': D({
    id: 'loco-diesel', name: 'Locomotive diesel de ligne', category: 'locomotive-diesel', era: 'moderne',
    regions: ['europe', 'world'], assetSlot: 'locomotives/diesel-mainline',
    length: 21.4, width: 2.9, height: 4.25, floorHeight: 1.4,
    bogieCenters: 13.0, axleSpacing: 1.95, wheelRadius: 0.55, axlesPerBogie: 3,
    mass: 120, power: 2400, maxSpeed: 120, tractiveEffort: 400, brakeDecel: 0.7,
    cab: 'both', pantograph: false, powered: true, doors: [], windows: 0,
    livery: { body: 0x23468c, stripe: 0xf0c419, roof: 0x3c4146, skirt: 0x1c1f22, glass: 0x1b2a33 },
    seats: 0, style: 'locomotive', exhaust: true,
  }),
  // ---------- Wagons ----------
  'wagon-container': D({
    id: 'wagon-container', name: 'Wagon porte-conteneurs 60 pieds', category: 'wagon', era: 'moderne',
    regions: ['world'], assetSlot: 'wagons/container-flat',
    length: 19.7, width: 2.6, height: 3.9, floorHeight: 1.17,
    bogieCenters: 14.2, axleSpacing: 1.8, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 62, power: 0, maxSpeed: 120, tractiveEffort: 0, brakeDecel: 0.6,
    cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0x3a3f44, stripe: 0x3a3f44, roof: 0x3a3f44, skirt: 0x222527, glass: 0 },
    cargo: 'containers', capacity: 60, style: 'flat',
  }),
  'wagon-hopper': D({
    id: 'wagon-hopper', name: 'Wagon trémie céréalier', category: 'wagon', era: 'moderne',
    regions: ['france', 'europe'], assetSlot: 'wagons/grain-hopper',
    length: 15.4, width: 3.0, height: 4.05, floorHeight: 1.1,
    bogieCenters: 10.6, axleSpacing: 1.8, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 88, power: 0, maxSpeed: 100, tractiveEffort: 0, brakeDecel: 0.55,
    cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0x8d8a80, stripe: 0x6e6b62, roof: 0x7a776e, skirt: 0x2a2a28, glass: 0 },
    cargo: 'grain', capacity: 65, style: 'hopper',
  }),
  'coach-classic': D({
    id: 'coach-classic', name: 'Voiture voyageurs classique', category: 'coach', era: 'âge d\'or',
    regions: ['europe'], assetSlot: 'wagons/coach-classic',
    length: 26.4, width: 2.82, height: 4.05, floorHeight: 1.25,
    bogieCenters: 19.0, axleSpacing: 2.56, wheelRadius: 0.445, axlesPerBogie: 2,
    mass: 44, power: 0, maxSpeed: 160, tractiveEffort: 0, brakeDecel: 0.9,
    cab: 'none', pantograph: false, powered: false,
    doors: [{ at: -12.3, width: 0.8 }, { at: 12.3, width: 0.8 }], windows: 10,
    livery: { body: 0x7a1f24, stripe: 0xd9c08a, roof: 0x4a4d50, skirt: 0x1d1e1f, glass: 0x1d2a30 },
    seats: 64, style: 'classic',
  }),
  // ---------- Grande vitesse (pour les niveaux suivants) ----------
  'hst-power-car': D({
    id: 'hst-power-car', name: 'Motrice grande vitesse', category: 'hst', era: 'moderne',
    regions: ['france', 'japan', 'europe'], assetSlot: 'locomotives/hst-power-car',
    length: 22.2, width: 2.9, height: 4.0, floorHeight: 1.2,
    bogieCenters: 14.0, axleSpacing: 3.0, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 68, power: 4400, maxSpeed: 320, tractiveEffort: 220, brakeDecel: 1.0,
    cab: 'front', pantograph: true, powered: true, doors: [], windows: 0,
    livery: { body: 0xf2f2ef, stripe: 0x1f3f8a, roof: 0xb8bcc0, skirt: 0x2a2d31, glass: 0x10181f },
    seats: 0, style: 'hst',
  }),
  // ---------- Vapeur (époque historique) ----------
  'steam-tender-loco': D({
    id: 'steam-tender-loco', name: 'Locomotive à vapeur 2-3-0', category: 'steam', era: 'vapeur',
    regions: ['europe'], assetSlot: 'locomotives/steam-230',
    length: 13.8, width: 2.9, height: 4.2, floorHeight: 1.0,
    bogieCenters: 7.5, axleSpacing: 2.1, wheelRadius: 0.95, axlesPerBogie: 2,
    mass: 70, power: 1000, maxSpeed: 100, tractiveEffort: 120, brakeDecel: 0.6,
    cab: 'rear', pantograph: false, powered: true, doors: [], windows: 0,
    livery: { body: 0x1b1d1c, stripe: 0x8a2a1c, roof: 0x1b1d1c, skirt: 0x8a2a1c, glass: 0x1d2a30 },
    seats: 0, style: 'steam', exhaust: true,
  }),
};

/** Compositions de trains prêtes à l'emploi. */
export const CONSISTS = {
  'ter-3': { id: 'ter-3', name: 'Automotrice régionale 3 caisses', service: 'passengers',
    vehicles: [['emu-regional-cab', false], ['emu-regional-mid', false], ['emu-regional-cab', true]], reversible: true },
  'freight-containers': { id: 'freight-containers', name: 'Train de conteneurs', service: 'freight',
    vehicles: [['loco-electric-freight', false], ['wagon-container', false], ['wagon-container', false], ['wagon-hopper', false], ['wagon-hopper', false], ['wagon-container', false], ['loco-electric-freight', true]], reversible: true },
  'classic-express': { id: 'classic-express', name: 'Express classique', service: 'passengers',
    vehicles: [['loco-diesel', false], ['coach-classic', false], ['coach-classic', false], ['coach-classic', false], ['loco-diesel', true]], reversible: true },
};

export function getStock(id) {
  const s = ROLLING_STOCK[id];
  if (!s) throw new Error(`Matériel roulant inconnu : ${id}`);
  return s;
}
