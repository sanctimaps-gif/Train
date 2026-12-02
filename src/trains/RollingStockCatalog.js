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

  // ======== Matériel issu de modèles 3D réels (public/assets/models) ========
  // Dimensions mesurées sur les modèles (repère normalisé : centre de l'emprise
  // = centre du véhicule). bogieOffsets = position des pivots [avant, arrière]
  // par rapport au centre ; source = crédit / licence du modèle.
  'vinish-commuter': D({
    id: 'vinish-commuter', name: 'Automotrice de banlieue (modèle vinish.dev)', category: 'emu', era: 'moderne',
    regions: ['france', 'europe'], assetSlot: 'locomotives/vinish-commuter',
    length: 20.79, width: 2.95, height: 4.6, floorHeight: 1.15,
    bogieCenters: 13.2, bogieOffsets: [6.765, -6.435], axleSpacing: 2.4, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 52, power: 1200, maxSpeed: 140, tractiveEffort: 80, brakeDecel: 1.0,
    cab: 'front', pantograph: true, powered: true,
    doors: [{ at: 3.9, width: 1.4 }, { at: -3.9, width: 1.4 }, { at: 7.9, width: 0.95 }], windows: 8,
    livery: { body: 0x1d4f8a, stripe: 0xf2c230, roof: 0x8a9096, skirt: 0x2a2d31, glass: 0x1b2a33 },
    seats: 110, style: 'modern', source: 'vinish',
  }),
  'vinish-electric': D({
    id: 'vinish-electric', name: 'Locomotive électrique BB (modèle vinish.dev)', category: 'locomotive-electric', era: 'moderne',
    regions: ['france', 'europe'], assetSlot: 'locomotives/vinish-electric',
    length: 17.86, width: 3.0, height: 4.3, floorHeight: 1.35,
    bogieCenters: 9.2, axleSpacing: 2.7, wheelRadius: 0.61, axlesPerBogie: 2,
    mass: 84, power: 4400, maxSpeed: 160, tractiveEffort: 300, brakeDecel: 0.8,
    cab: 'both', pantograph: true, powered: true, doors: [], windows: 0,
    livery: { body: 0x1f3a7a, stripe: 0xd8202a, roof: 0x8a9096, skirt: 0x23272b, glass: 0x1b2a33 },
    seats: 0, style: 'locomotive', source: 'vinish',
  }),
  'vinish-steam': D({
    id: 'vinish-steam', name: 'Locomotive à vapeur 4021 + tender (modèle vinish.dev)', category: 'steam', era: 'vapeur',
    regions: ['europe'], assetSlot: 'locomotives/vinish-steam',
    length: 19.17, width: 3.0, height: 4.0, floorHeight: 1.0,
    bogieCenters: 14.55, bogieOffsets: [6.975, -7.575], axleSpacing: 1.72, wheelRadius: 0.88, axlesPerBogie: 2,
    mass: 140, power: 1500, maxSpeed: 110, tractiveEffort: 160, brakeDecel: 0.6,
    cab: 'rear', pantograph: false, powered: true, doors: [], windows: 0,
    livery: { body: 0x1b1d1c, stripe: 0x8a2a1c, roof: 0x1b1d1c, skirt: 0x8a2a1c, glass: 0x1d2a30 },
    seats: 0, style: 'steam', exhaust: true, source: 'vinish',
  }),
  'model-electric-blue': D({
    id: 'model-electric-blue', name: 'Locomotive électrique bleue', category: 'locomotive-electric', era: 'moderne',
    regions: ['europe'], assetSlot: 'locomotives/model-electric-blue',
    length: 19.0, width: 3.0, height: 4.4, floorHeight: 1.35, bogieCenters: 12.6, axleSpacing: 2.6, wheelRadius: 0.55, axlesPerBogie: 2,
    mass: 86, power: 4200, maxSpeed: 140, tractiveEffort: 290, brakeDecel: 0.8, cab: 'both', pantograph: true, powered: true, doors: [], windows: 0,
    livery: { body: 0x4a86c8, stripe: 0xffffff, roof: 0x8a9096, skirt: 0x23272b, glass: 0x1b2a33 }, seats: 0, style: 'locomotive', source: 'unknown',
  }),
  'model-diesel': D({
    id: 'model-diesel', name: 'Locomotive diesel rouge', category: 'locomotive-diesel', era: 'moderne',
    regions: ['europe', 'world'], assetSlot: 'locomotives/model-diesel',
    length: 17.0, width: 2.9, height: 4.4, floorHeight: 1.4, bogieCenters: 11.6, axleSpacing: 2.3, wheelRadius: 0.55, axlesPerBogie: 2,
    mass: 100, power: 2000, maxSpeed: 120, tractiveEffort: 330, brakeDecel: 0.7, cab: 'both', pantograph: false, powered: true, doors: [], windows: 0,
    livery: { body: 0xc8504a, stripe: 0xf0e0c0, roof: 0x3c4146, skirt: 0x1c1f22, glass: 0x1b2a33 }, seats: 0, style: 'locomotive', exhaust: true, source: 'unknown',
  }),
  'model-hst': D({
    id: 'model-hst', name: 'Motrice grande vitesse blanche', category: 'hst', era: 'moderne',
    regions: ['japan', 'europe'], assetSlot: 'locomotives/model-hst',
    length: 20.0, width: 3.0, height: 4.4, floorHeight: 1.2, bogieCenters: 12.4, bogieOffsets: [6.0, -6.4], axleSpacing: 2.5, wheelRadius: 0.43, axlesPerBogie: 2,
    mass: 60, power: 3600, maxSpeed: 300, tractiveEffort: 200, brakeDecel: 1.0, cab: 'front', pantograph: true, powered: true, doors: [], windows: 0,
    livery: { body: 0xf2f2ef, stripe: 0x3a9a6a, roof: 0xb8bcc0, skirt: 0x2a2d31, glass: 0x10181f }, seats: 40, style: 'hst', source: 'unknown',
  }),
  'model-steam-small': D({
    id: 'model-steam-small', name: 'Petite locomotive à vapeur + tender', category: 'steam', era: 'vapeur',
    regions: ['europe'], assetSlot: 'locomotives/model-steam-small',
    length: 11.2, width: 2.9, height: 3.6, floorHeight: 1.0, bogieCenters: 8.4, axleSpacing: 1.35, wheelRadius: 0.64, axlesPerBogie: 2,
    mass: 70, power: 700, maxSpeed: 80, tractiveEffort: 110, brakeDecel: 0.6, cab: 'rear', pantograph: false, powered: true, doors: [], windows: 0,
    livery: { body: 0x1b1d1c, stripe: 0xc0504a, roof: 0x1b1d1c, skirt: 0xc0504a, glass: 0x1d2a30 }, seats: 0, style: 'steam', exhaust: true, source: 'unknown',
  }),
  'model-passenger': D({
    id: 'model-passenger', name: 'Voiture voyageurs bleu et crème', category: 'coach', era: 'âge d\'or',
    regions: ['europe'], assetSlot: 'wagons/model-passenger',
    length: 24.0, width: 2.98, height: 4.2, floorHeight: 1.25, bogieCenters: 17.0, axleSpacing: 2.5, wheelRadius: 0.45, axlesPerBogie: 2,
    mass: 44, power: 0, maxSpeed: 160, tractiveEffort: 0, brakeDecel: 0.9, cab: 'none', pantograph: false, powered: false,
    doors: [], windows: 10, livery: { body: 0x2a6aa8, stripe: 0xf0e6c8, roof: 0x8a9096, skirt: 0x1d1e1f, glass: 0x1d2a30 }, seats: 72, style: 'classic', source: 'unknown',
  }),
  'model-caboose': D({
    id: 'model-caboose', name: 'Fourgon de queue', category: 'wagon', era: 'âge d\'or', regions: ['world'], assetSlot: 'wagons/model-caboose',
    length: 10.0, width: 3.0, height: 4.5, floorHeight: 1.2, bogieCenters: 6.6, axleSpacing: 1.6, wheelRadius: 0.42, axlesPerBogie: 2,
    mass: 20, power: 0, maxSpeed: 100, tractiveEffort: 0, brakeDecel: 0.6, cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0xc8504a, stripe: 0xf0e0c0, roof: 0x3a3f44, skirt: 0x222527, glass: 0 }, seats: 0, style: 'flat', source: 'unknown',
  }),
  'model-coal-tender': D({
    id: 'model-coal-tender', name: 'Tender à charbon', category: 'wagon', era: 'vapeur', regions: ['europe'], assetSlot: 'wagons/model-coal-tender',
    length: 8.0, width: 2.7, height: 3.2, floorHeight: 1.1, bogieCenters: 4.8, axleSpacing: 1.6, wheelRadius: 0.48, axlesPerBogie: 2,
    mass: 40, power: 0, maxSpeed: 100, tractiveEffort: 0, brakeDecel: 0.6, cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0xc8504a, stripe: 0xf0c430, roof: 0x3a3f44, skirt: 0x222527, glass: 0 }, seats: 0, cargo: 'coal', capacity: 12, style: 'hopper', source: 'unknown',
  }),
  'model-boxcar': D({
    id: 'model-boxcar', name: 'Wagon couvert', category: 'wagon', era: 'moderne', regions: ['world'], assetSlot: 'wagons/model-boxcar',
    length: 14.0, width: 3.0, height: 4.0, floorHeight: 1.15, bogieCenters: 10.0, axleSpacing: 1.8, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 60, power: 0, maxSpeed: 100, tractiveEffort: 0, brakeDecel: 0.55, cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0x7a4a32, stripe: 0x7a4a32, roof: 0x8a9096, skirt: 0x222527, glass: 0 }, seats: 0, cargo: 'goods', capacity: 45, style: 'flat', source: 'unknown',
  }),
  'model-hopper': D({
    id: 'model-hopper', name: 'Wagon trémie jaune', category: 'wagon', era: 'moderne', regions: ['world'], assetSlot: 'wagons/model-hopper',
    length: 14.0, width: 3.0, height: 4.35, floorHeight: 1.1, bogieCenters: 10.0, axleSpacing: 1.8, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 85, power: 0, maxSpeed: 100, tractiveEffort: 0, brakeDecel: 0.55, cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0xd8b040, stripe: 0x6e6b62, roof: 0x7a776e, skirt: 0x2a2a28, glass: 0 }, seats: 0, cargo: 'grain', capacity: 65, style: 'hopper', source: 'unknown',
  }),
  'model-flatcar': D({
    id: 'model-flatcar', name: 'Wagon plat chargé de grumes', category: 'wagon', era: 'moderne', regions: ['world'], assetSlot: 'wagons/model-flatcar',
    length: 15.0, width: 3.0, height: 3.0, floorHeight: 1.1, bogieCenters: 10.6, axleSpacing: 1.8, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 70, power: 0, maxSpeed: 100, tractiveEffort: 0, brakeDecel: 0.55, cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0x3a6aa8, stripe: 0x3a6aa8, roof: 0x3a6aa8, skirt: 0x222527, glass: 0 }, seats: 0, cargo: 'timber', capacity: 50, style: 'flat', source: 'unknown',
  }),
  'model-container': D({
    id: 'model-container', name: 'Wagon porte-conteneurs (2 × 20 pieds)', category: 'wagon', era: 'moderne', regions: ['world'], assetSlot: 'wagons/model-container',
    length: 18.0, width: 2.9, height: 3.8, floorHeight: 1.17, bogieCenters: 13.0, axleSpacing: 1.8, wheelRadius: 0.46, axlesPerBogie: 2,
    mass: 60, power: 0, maxSpeed: 120, tractiveEffort: 0, brakeDecel: 0.6, cab: 'none', pantograph: false, powered: false, doors: [], windows: 0,
    livery: { body: 0x3a3f44, stripe: 0x3a3f44, roof: 0x3a3f44, skirt: 0x222527, glass: 0 }, seats: 0, cargo: 'containers', capacity: 50, style: 'flat', source: 'unknown',
  }),
};

/** Crédits des modèles réels (affichés dans la Collection et CREDITS.md). */
export const MODEL_CREDITS = {
  vinish: { label: 'vinish.dev — CC BY 4.0', url: 'https://vinish.dev/free-3d-models/', license: 'CC BY 4.0' },
  unknown: { label: 'Fourni par l\'utilisateur — licence non indiquée dans le fichier', url: null, license: 'inconnue' },
};

/** Compositions de trains prêtes à l'emploi. */
export const CONSISTS = {
  'ter-3': { id: 'ter-3', name: 'Automotrice régionale 3 caisses', service: 'passengers',
    vehicles: [['emu-regional-cab', false], ['emu-regional-mid', false], ['emu-regional-cab', true]], reversible: true },
  'freight-containers': { id: 'freight-containers', name: 'Train de conteneurs', service: 'freight',
    vehicles: [['loco-electric-freight', false], ['wagon-container', false], ['wagon-container', false], ['wagon-hopper', false], ['wagon-hopper', false], ['wagon-container', false], ['loco-electric-freight', true]], reversible: true },
  'classic-express': { id: 'classic-express', name: 'Express classique', service: 'passengers',
    vehicles: [['loco-diesel', false], ['coach-classic', false], ['coach-classic', false], ['coach-classic', false], ['loco-diesel', true]], reversible: true },
  // compositions utilisant les modèles réels
  'commuter-2': { id: 'commuter-2', name: 'Automotrice de banlieue 2 caisses', service: 'passengers',
    vehicles: [['vinish-commuter', false], ['vinish-commuter', true]], reversible: true },
  'freight-mixed': { id: 'freight-mixed', name: 'Train de fret mixte', service: 'freight',
    vehicles: [['vinish-electric', false], ['model-container', false], ['model-hopper', false], ['model-flatcar', false], ['model-boxcar', false], ['model-hopper', false], ['vinish-electric', true]], reversible: true },
  'steam-heritage': { id: 'steam-heritage', name: 'Train patrimonial à vapeur', service: 'passengers',
    vehicles: [['vinish-steam', false], ['model-passenger', false], ['model-passenger', false], ['model-diesel', true]], reversible: true },
  'hst-set': { id: 'hst-set', name: 'Rame grande vitesse courte', service: 'passengers',
    vehicles: [['model-hst', false], ['model-passenger', false], ['model-hst', true]], reversible: true },
};

export function getStock(id) {
  const s = ROLLING_STOCK[id];
  if (!s) throw new Error(`Matériel roulant inconnu : ${id}`);
  return s;
}
