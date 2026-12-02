// Mode « Aiguilleur » : carte compacte où plusieurs lignes se croisent.
// Le joueur fait passer les trains sans collision, gagne de l'argent à chaque
// desserte et améliore ses installations. Disposition originale (campagne
// française), indépendante de tout autre jeu.

export const ARCADE_LEVEL = {
  id: 'aiguilleur-val-fleuri',
  name: 'Le carrefour du Val-Fleuri',
  seed: 4242,
  latitude: 46.5,
  terrain: { size: 1700, baseHeight: 100, hillAmp: 7, hillScale: 1 / 600, detailAmp: 1.2, seed: 4242, features: [] },
  // altitude commune des voies (croisements à niveau)
  railHeight: 100.6,
  // vue de départ : point visé et décalage de la caméra
  view: { target: [-40, 0, -45], offset: [40, 140, 115], portraitTarget: [-50, 0, -60], portraitOffset: [190, 210, 25] },
  lines: [
    {
      id: 'A', name: 'Ligne voyageurs', color: '#4fbf7a', unlocked: true,
      start: { x: -720, z: -110, heading: 0.07 }, plan: [['straight', 1460]],
      speed: 21, consist: [['model-diesel', false], ['model-passenger', false], ['model-passenger', false]],
      service: 'passengers', interval: [24, 17, 12, 9], passIncome: 15,
      station: { at: 535, length: 100, name: 'Val-Fleuri', dwell: 4 },
    },
    {
      id: 'B', name: 'Ligne fret', color: '#e0b84a', unlocked: true,
      start: { x: 30, z: -720, heading: 1.535 }, plan: [['straight', 1460]],
      speed: 17, consist: [['model-diesel', false], ['model-boxcar', false], ['model-hopper', false], ['model-container', false]],
      service: 'freight', interval: [30, 22, 16, 12], passIncome: 45,
    },
    {
      id: 'C', name: 'Ligne vapeur', color: '#c9a0f0', unlocked: false, unlockPrice: 4000,
      start: { x: 611, z: -520, heading: 2.30 }, plan: [['straight', 1500]],
      speed: 15, consist: [['vinish-steam', false], ['model-passenger', false]],
      service: 'passengers', interval: [34, 25, 18, 14], passIncome: 70,
    },
  ],
  road: { id: 'route-d12', width: 6, points: [[-110, -800], [-80, -300], [-55, -60], [-35, 200], [10, 800]], speed: 11, interval: [3.4, 2.4] },
  // améliorations : prix croissants ; effets appliqués par ArcadeWorld
  upgrades: {
    station: { label: 'Améliorer la gare', prices: [400, 1500, 4500], incomes: [40, 95, 200, 380] },
    trains: { label: 'Plus de trains', prices: [300, 900, 2400] },
    lights: { label: 'Feux au passage à niveau', price: 600 },
    overpass: { label: 'Pont routier au-dessus des voies', price: 2200 },
    signals: { label: 'Signalisation automatique aux croisements', price: 6000 },
  },
  goals: [
    { id: 'g1', text: 'Gagner 1 000 €', test: (s) => s.earned >= 1000 },
    { id: 'g2', text: 'Gare au niveau 3', test: (s) => s.stationLevel >= 3 },
    { id: 'g3', text: 'Construire le pont routier', test: (s) => s.overpass },
    { id: 'g4', text: 'Ouvrir la ligne vapeur', test: (s) => s.lineC },
    { id: 'g5', text: '100 trains sans collision d\'affilée', test: (s) => s.streak >= 100 },
  ],
};
