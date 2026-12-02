// NIVEAU DE RÉFÉRENCE — « Villages français »
// Ligne régionale électrifiée à voie unique dans une vallée de l'est de la
// France (lieux fictifs). Ce niveau sert d'étalon de qualité pour les autres.

const at = (line, s, lateral = 0) => {
  const p = line.main.planAt(s);
  return [p.x + -Math.sin(p.heading) * lateral, p.z + Math.cos(p.heading) * lateral];
};
const acrossPath = (line, s, angleDeg, half, wiggle = 0, steps = 10) => {
  // polyligne traversant la voie au point s, inclinée d'un angle donné
  const p = line.main.planAt(s);
  const a = p.heading + Math.PI / 2 + angleDeg * Math.PI / 180;
  const pts = [];
  for (let i = -steps; i <= steps; i++) {
    const t = (i / steps) * half;
    const w = Math.sin(i * 1.3) * wiggle * Math.min(1, Math.abs(i) / 2);
    pts.push([p.x + Math.cos(a) * t - Math.sin(a) * w, p.z + Math.sin(a) * t + Math.cos(a) * w]);
  }
  return pts;
};

export default {
  id: 'fr-villages',
  name: 'Villages français — Val de Loue',
  seed: 1907,
  climate: 'temperate',
  latitude: 47.0,
  defaultSeason: 'printemps',
  defaultHour: 9.5,
  startMoney: 250000,
  snowLine: 640, // neiges éternelles sur les sommets lointains

  line: {
    start: { x: -1950, z: -250, heading: 0.1, elevation: 100 },
    plan: [['straight', 420], ['curve', 900, 28, 80], ['straight', 300], ['curve', 750, -28, 80], ['straight', 900], ['curve', 520, -62, 90], ['straight', 320], ['curve', 700, 50, 80], ['straight', 430]],
    lineSpeed: 140,
    electrified: true,
    profile: () => [
      { s: 0, h: 100 }, { s: 420, h: 100 }, { s: 1240, h: 104.5 }, { s: 1850, h: 106 }, { s: 2420, h: 106 },
      { s: 3000, h: 109 }, { s: 3600, h: 113 }, { s: 4300, h: 116 }, { s: 4680, h: 116 },
    ],
    stations: [
      { id: 'SA', name: 'Saint-Aubin-sur-Loue', at: 160, platformLength: 170, terminus: 'start' },
      { id: 'PF', name: 'Les Prés-Fleuris', at: 2130, platformLength: 180, loop: 'left' },
      { id: 'MV', name: 'Montvallon', at: 4530, platformLength: 170, terminus: 'end' },
    ],
    speedZones: [
      { from: 0, to: 420, limit: 60 }, { from: 4330, to: 4680, limit: 60 },
      { from: 1900, to: 2360, limit: 100 }, { from: 3230, to: 3570, limit: 120 },
    ],
    structures: [
      { type: 'truss', from: 1062, to: 1106, name: 'Pont de la Loue' },
      { type: 'viaduct', from: 2752, to: 2994, name: 'Viaduc des Combes', span: 22 },
      { type: 'tunnel', from: 3262, to: 3548, name: 'Tunnel du Mont-Rond' },
      { type: 'portal', from: 3222, to: 3262 }, { type: 'portal', from: 3548, to: 3588 },
    ],
  },
  // point de vue initial : abscisse, décalage latéral, hauteur au-dessus du rail, abscisse visée
  startView: { s: 2010, lateral: 95, height: 28, lookAt: 2130 },
  levelCrossings: [{ id: 'PN1', at: 1800, road: 'route-chateau' }],

  terrain: (line) => ({
    size: 4608, baseHeight: 101, hillAmp: 18, hillScale: 1 / 850, detailAmp: 2.5, seed: 1907,
    mountain: { dir: [0, -1], start: 1500, ramp: 1300, height: 620, scale: 1300 },
    features: [
      { type: 'river', path: acrossPath(line, 1084, 18, 2600, 140, 14), width: 24, level: 93.2, depth: 2.6, bank: 7, plain: 70 },
      { type: 'valley', path: acrossPath(line, 2873, -10, 2200, 60, 12), width: 70, depth: 24, floor: 77 },
      { type: 'river', path: acrossPath(line, 2873, -10, 2200, 60, 12), width: 7, level: 77.4, depth: 1.2, bank: 4, plain: 10 },
      { type: 'hill', x: at(line, 3405)[0], z: at(line, 3405)[1], radius: 215, height: 52 },
      { type: 'hill', x: at(line, 3700, -420)[0], z: at(line, 3700, -420)[1], radius: 380, height: 60 },
      { type: 'hill', x: at(line, 900, 600)[0], z: at(line, 900, 600)[1], radius: 420, height: 38 },
      { type: 'plateau', x: at(line, 2050, -470)[0], z: at(line, 2050, -470)[1], radius: 55, blend: 140, height: 142 },
    ],
  }),

  // Agglomérations : centre (abscisse, décalage), rues (points relatifs en m le long/à travers la voie)
  settlements: [
    { id: 'saint-aubin', name: 'Saint-Aubin-sur-Loue', s: 200, lateral: 150, radius: 170, houses: 34, church: true },
    { id: 'pres-fleuris', name: 'Les Prés-Fleuris', s: 2150, lateral: 160, radius: 200, houses: 42, church: true },
    { id: 'montvallon', name: 'Montvallon', s: 4500, lateral: 135, radius: 130, houses: 20, church: false },
  ],
  landmarks: [
    { slot: 'buildings/castle', s: 2050, lateral: -470, rotation: 0.4 },
    { slot: 'buildings/silo', s: 1450, lateral: 70, rotation: 0.5 },
    { slot: 'buildings/farm-barn', s: 1250, lateral: 260, rotation: 1.1 },
    { slot: 'buildings/farm-barn', s: 3900, lateral: 300, rotation: 2.0 },
    { slot: 'buildings/farm-barn', s: 600, lateral: -260, rotation: 0.3 },
  ],
  roads: (line) => [
    { id: 'route-chateau', width: 6, points: [at(line, 1800, 420), at(line, 1800, 160), at(line, 1800, 40), at(line, 1800, -40), at(line, 1810, -200), at(line, 1960, -330), at(line, 2040, -400)], crossing: { s: 1800 } },
    { id: 'grande-rue-pf', width: 6, points: [at(line, 1650, 170), at(line, 1800, 160), at(line, 2000, 150), at(line, 2150, 120), at(line, 2350, 150), at(line, 2560, 190)] },
    { id: 'route-gare-pf', width: 5, points: [at(line, 2150, 120), at(line, 2140, 38)] },
    { id: 'grande-rue-sa', width: 6, points: [at(line, 20, 260), at(line, 140, 160), at(line, 300, 140), at(line, 470, 200), at(line, 640, 330)] },
    { id: 'route-gare-sa', width: 5, points: [at(line, 200, 145), at(line, 170, 30)] },
    { id: 'rue-mv', width: 5, points: [at(line, 4330, 220), at(line, 4450, 130), at(line, 4600, 125), at(line, 4700, 210)] },
  ],

  trains: [
    { id: 'TER-1', name: 'TER 871401', consist: 'commuter-2', startPlatform: 'SA-1', dir: 1,
      timetable: [{ station: 'SA', platforms: ['SA-1'], dwell: 45 }, { station: 'PF', platforms: ['PF-1', 'PF-2'], dwell: 40 }, { station: 'MV', platforms: ['MV-1'], dwell: 60 }, { station: 'PF', platforms: ['PF-1', 'PF-2'], dwell: 40 }] },
    { id: 'FRET-1', name: 'Fret 58210', consist: 'freight-mixed', startPlatform: 'MV-1', dir: -1,
      timetable: [{ station: 'MV', platforms: ['MV-1'], dwell: 90 }, { station: 'PF', platforms: ['PF-2', 'PF-1'], dwell: 30 }, { station: 'SA', platforms: ['SA-1'], dwell: 90 }, { station: 'PF', platforms: ['PF-2', 'PF-1'], dwell: 30 }] },
  ],

  demand: {
    SA: { population: 2400, freight: 'grain', tonsPerHour: 120 },
    PF: { population: 1300 },
    MV: { population: 900, freight: 'containers', tonsPerHour: 90 },
  },

  missions: [
    { id: 'passagers', type: 'passengers', title: 'Desserte régulière', description: 'Transporter des voyageurs entre les trois villages.', tiers: [300, 700, 1200], reward: [15000, 30000, 60000], xp: [100, 200, 400] },
    { id: 'ponctualite', type: 'punctuality', title: 'Trains à l\'heure', description: 'Taux d\'arrivées à l\'heure (au moins 12 arrivées).', tiers: [0.8, 0.9, 0.97], minArrivals: 12, reward: [10000, 25000, 50000], xp: [100, 200, 400] },
    { id: 'fret', type: 'freight', title: 'Fret de la vallée', description: 'Acheminer des marchandises (céréales, conteneurs).', tiers: [600, 1500, 3000], reward: [12000, 30000, 60000], xp: [100, 200, 400] },
    { id: 'benefice', type: 'profit', title: 'Ligne rentable', description: 'Bénéfice cumulé d\'exploitation.', tiers: [40000, 120000, 300000], reward: [10000, 25000, 50000], xp: [150, 300, 500] },
    { id: 'flotte', type: 'build', title: 'Renfort de la desserte', description: 'Mettre en service un automoteur supplémentaire.', tiers: [1, 1, 1], reward: [5000, 5000, 5000], xp: [150, 150, 150], action: 'buyTrain' },
  ],
  challenges: [
    { id: 'tempete', title: 'Tempête d\'automne', description: 'Assurer 85 % de ponctualité pendant 2 heures de jeu sous la pluie et l\'orage.', season: 'automne', weather: 'storm', durationHours: 2, goal: { type: 'punctuality', value: 0.85 }, budget: 80000 },
    { id: 'hiver', title: 'Hiver rigoureux', description: 'Transporter 400 voyageurs en 3 heures de jeu sous la neige.', season: 'hiver', weather: 'snow', durationHours: 3, goal: { type: 'passengers', value: 400 }, budget: 80000 },
  ],
};
