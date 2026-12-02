// Emplacements d'assets 3D. Chaque emplacement possède un modèle provisoire
// procédural (vraie géométrie 3D) et peut être remplacé par un modèle réel
// (GLB / GLTF / OBJ) via public/assets/manifest.json ou par glisser-déposer
// dans le menu « Collection > Modèles 3D ».
//
// expected : dimensions de référence (m) — utilisées pour l'ajustement
// automatique d'échelle (fit) et pour détecter une échelle incohérente.

import { ROLLING_STOCK } from '../trains/RollingStockCatalog.js';

export const CATEGORIES = {
  locomotives: 'Locomotives et motrices',
  wagons: 'Voitures et wagons',
  rails: 'Voie et équipements',
  stations: 'Gares et quais',
  bridges: 'Ponts, viaducs et tunnels',
  buildings: 'Bâtiments',
  vehicles: 'Véhicules routiers',
  vegetation: 'Végétation',
};

const slots = [];
const add = (s) => slots.push({ fit: 'length', animated: false, tint: null, ...s });

// --- matériel roulant (depuis le catalogue) ---
for (const st of Object.values(ROLLING_STOCK)) {
  const [category] = st.assetSlot.split('/');
  add({ id: st.assetSlot, category, label: st.name, placeholder: 'rollingStock', params: { stockId: st.id },
    expected: { length: st.length, width: st.width, height: st.height }, animated: true,
    rig: ['bogie_front', 'bogie_rear', 'wheel*', ...(st.doors?.length ? ['door_L_*', 'door_R_*'] : []), ...(st.pantograph ? ['pantograph*'] : []), 'light_head*', 'light_tail*'] });
}

// --- voie ---
add({ id: 'rails/sleeper', category: 'rails', label: 'Traverse béton bi-bloc', placeholder: 'sleeper', expected: { length: 0.3, width: 2.4, height: 0.22 }, fit: 'width' });
add({ id: 'rails/buffer-stop', category: 'rails', label: 'Heurtoir', placeholder: 'bufferStop', expected: { length: 2.2, width: 3.0, height: 1.4 } });
add({ id: 'rails/track-module', category: 'rails', label: 'Module de voie 6 m (ballast, traverses, rails)', placeholder: 'trackModule', expected: { length: 6, width: 4.2, height: 0.4 }, fit: null });
add({ id: 'rails/signal', category: 'rails', label: 'Signal lumineux', placeholder: 'signal', expected: { length: 0.6, width: 0.6, height: 5.2 }, fit: 'height', rig: ['lamp_red', 'lamp_green', 'lamp_yellow'] });
add({ id: 'rails/catenary-mast', category: 'rails', label: 'Poteau caténaire avec console', placeholder: 'catenaryMast', expected: { length: 0.4, width: 3.6, height: 7.6 }, fit: 'height' });
add({ id: 'rails/switch-stand', category: 'rails', label: "Moteur d'aiguille", placeholder: 'switchMotor', expected: { length: 1.2, width: 0.6, height: 0.5 } });
add({ id: 'rails/level-crossing-barrier', category: 'rails', label: 'Barrière de passage à niveau', placeholder: 'crossingBarrier', expected: { length: 0.6, width: 7.5, height: 1.6 }, fit: 'width', rig: ['boom'] });

// --- gares ---
add({ id: 'stations/station-building', category: 'stations', label: 'Bâtiment voyageurs (gare de village)', placeholder: 'stationBuilding', expected: { length: 18, width: 10, height: 10 } });
add({ id: 'stations/shelter', category: 'stations', label: 'Abri de quai', placeholder: 'shelter', expected: { length: 8, width: 3, height: 3.2 } });
add({ id: 'stations/lamp', category: 'stations', label: 'Lampadaire de quai', placeholder: 'platformLamp', expected: { length: 0.4, width: 0.6, height: 4.5 }, fit: 'height' });
add({ id: 'stations/bench', category: 'stations', label: 'Banc', placeholder: 'bench', expected: { length: 1.8, width: 0.6, height: 0.9 } });

// --- ouvrages ---
add({ id: 'bridges/stone-pier', category: 'bridges', label: 'Pile de viaduc en pierre', placeholder: 'stonePier', expected: { length: 4, width: 6.5, height: 20 }, fit: null });
add({ id: 'bridges/tunnel-portal', category: 'bridges', label: 'Tête de tunnel', placeholder: 'tunnelPortal', expected: { length: 3, width: 22, height: 14 }, fit: 'width' });
add({ id: 'bridges/steel-truss', category: 'bridges', label: 'Pont métallique à treillis (travée)', placeholder: 'steelTruss', expected: { length: 40, width: 6.5, height: 7 } });

// --- bâtiments ---
for (let i = 1; i <= 6; i++) add({ id: `buildings/house-village-${i}`, category: 'buildings', label: `Maison de village ${i}`, placeholder: 'villageHouse', params: { variant: i }, expected: null, fit: null, tint: 'wall' });
add({ id: 'buildings/farm-barn', category: 'buildings', label: 'Grange agricole', placeholder: 'barn', expected: { length: 20, width: 11, height: 9 } });
add({ id: 'buildings/church', category: 'buildings', label: 'Église de village', placeholder: 'church', expected: { length: 28, width: 12, height: 34 }, fit: 'height' });
add({ id: 'buildings/silo', category: 'buildings', label: 'Silo à grains', placeholder: 'silo', expected: { length: 8, width: 8, height: 26 }, fit: 'height' });
add({ id: 'buildings/castle', category: 'buildings', label: 'Château sur la colline', placeholder: 'castle', expected: { length: 44, width: 30, height: 30 }, fit: null });

// --- véhicules routiers ---
add({ id: 'vehicles/car', category: 'vehicles', label: 'Voiture', placeholder: 'car', expected: { length: 4.2, width: 1.8, height: 1.5 }, animated: true, tint: 'paint', rig: ['wheel*'] });
add({ id: 'vehicles/truck', category: 'vehicles', label: 'Camion', placeholder: 'truck', expected: { length: 9, width: 2.5, height: 3.4 }, animated: true, rig: ['wheel*'] });

// --- végétation ---
for (let i = 1; i <= 3; i++) add({ id: `vegetation/deciduous-${i}`, category: 'vegetation', label: `Feuillu ${i}`, placeholder: 'tree', params: { kind: 'deciduous', variant: i }, expected: null, fit: null, tint: 'leaves' });
for (let i = 1; i <= 2; i++) add({ id: `vegetation/conifer-${i}`, category: 'vegetation', label: `Conifère ${i}`, placeholder: 'tree', params: { kind: 'conifer', variant: i }, expected: null, fit: null, tint: 'leaves' });
add({ id: 'vegetation/poplar', category: 'vegetation', label: 'Peuplier', placeholder: 'tree', params: { kind: 'poplar', variant: 1 }, expected: null, fit: null, tint: 'leaves' });
add({ id: 'vegetation/fruit-tree', category: 'vegetation', label: 'Arbre fruitier', placeholder: 'tree', params: { kind: 'fruit', variant: 1 }, expected: null, fit: null, tint: 'leaves' });
add({ id: 'vegetation/bush', category: 'vegetation', label: 'Buisson / haie', placeholder: 'bush', expected: null, fit: null, tint: 'leaves' });
add({ id: 'vegetation/rock', category: 'vegetation', label: 'Rocher', placeholder: 'rock', expected: null, fit: null });

export const ASSET_SLOTS = Object.freeze(Object.fromEntries(slots.map((s) => [s.id, Object.freeze(s)])));

export function slotsByCategory() {
  const out = {};
  for (const s of Object.values(ASSET_SLOTS)) (out[s.category] ??= []).push(s);
  return out;
}
