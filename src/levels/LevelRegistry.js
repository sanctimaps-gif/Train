// Catalogue des 60 environnements. Chaque niveau est décrit de façon
// indépendante ; seuls les niveaux disposant d'une définition complète
// (fichier dans ./definitions) sont jouables. Les autres sont affichés
// « en développement » avec leur cahier des charges, sans être simulés
// avec une carte recolorée.

const L = (id, n, family, name, region, country, opts = {}) => ({
  id, number: n, family, name, region, country,
  climate: opts.climate ?? 'temperate', latitude: opts.lat ?? 46, longitude: opts.lon ?? 2,
  difficulty: opts.difficulty ?? Math.min(5, 1 + Math.floor((n - 1) / 12)),
  pack: opts.pack ?? null, era: opts.era ?? 'moderne',
  description: opts.description ?? '', focus: opts.focus ?? [],
  status: opts.status ?? 'planned', definition: opts.definition ?? null,
});

export const FAMILIES = {
  france: 'France', montagnes: 'Montagnes', metropoles: 'Métropoles', industrie: 'Industrie', extremes: 'Climats extrêmes',
  international: 'International', specialises: 'Transports spécialisés', histoire: 'Histoire', defis: 'Grands défis', futur: 'Futur', extensions: 'Extensions',
};

export const LEVELS = [
  L('fr-villages', 1, 'france', 'Villages français', 'Val de Loue (fictif)', 'France', { lat: 47, lon: 6, difficulty: 1, status: 'playable', definition: 'fr-villages',
    description: 'Ligne régionale électrifiée à voie unique entre trois villages : croisements en gare des Prés-Fleuris, viaduc courbe en maçonnerie, pont métallique sur la Loue, tunnel, passage à niveau.',
    focus: ['Ligne régionale', 'Croisements', 'Viaduc', 'Tunnel'] }),
  L('fr-campagnes', 2, 'france', 'Grandes campagnes', 'Beauce', 'France', { lat: 48.3, lon: 1.5, focus: ['Céréales', 'Silos', 'Grandes lignes droites'] }),
  L('fr-villes', 3, 'france', 'Villes françaises', 'Lyon (inspiration)', 'France', { lat: 45.7, lon: 4.8, focus: ['Gare urbaine', 'Trains régionaux denses'] }),
  L('fr-historiques', 4, 'france', 'Régions historiques', 'Périgord', 'France', { lat: 45, lon: 0.9, focus: ['Châteaux', 'Lignes patrimoniales'] }),
  L('fr-reseau-national', 5, 'france', 'Grand réseau national', 'France', 'France', { lat: 46.5, lon: 2.5, focus: ['Grande vitesse', 'Nœuds ferroviaires'] }),
  L('mt-alpes', 6, 'montagnes', 'Alpes', 'Savoie', 'France', { climate: 'alpine', lat: 45.6, lon: 6.5, pack: 'alpes', focus: ['Rampes', 'Neige', 'Tunnels hélicoïdaux'] }),
  L('mt-cols', 7, 'montagnes', 'Cols montagneux', 'Col (fictif)', 'France', { climate: 'alpine', lat: 45.1, lon: 6.4, pack: 'alpes' }),
  L('mt-neige', 8, 'montagnes', 'Montagnes enneigées', 'Haute montagne', 'Suisse', { climate: 'alpine', lat: 46.5, lon: 7.8, pack: 'alpes' }),
  L('mt-viaducs', 9, 'montagnes', 'Vallées et grands viaducs', 'Grisons (inspiration)', 'Suisse', { climate: 'alpine', lat: 46.7, lon: 9.7, pack: 'alpes' }),
  L('mt-internationales', 10, 'montagnes', 'Lignes alpines internationales', 'Alpes', 'Europe', { climate: 'alpine', lat: 46.2, lon: 8.5, pack: 'alpes' }),
  L('mp-paris', 11, 'metropoles', 'Paris', 'Île-de-France', 'France', { lat: 48.85, lon: 2.35, pack: 'metropoles' }),
  L('mp-londres', 12, 'metropoles', 'Londres', 'Angleterre', 'Royaume-Uni', { lat: 51.5, lon: -0.1, pack: 'metropoles' }),
  L('mp-berlin', 13, 'metropoles', 'Berlin', 'Brandebourg', 'Allemagne', { lat: 52.5, lon: 13.4, pack: 'metropoles' }),
  L('mp-tokyo', 14, 'metropoles', 'Tokyo', 'Kantō', 'Japon', { lat: 35.7, lon: 139.7, pack: 'japon' }),
  L('mp-new-york', 15, 'metropoles', 'New York', 'New York', 'États-Unis', { lat: 40.7, lon: -74, pack: 'metropoles' }),
  L('in-mines', 16, 'industrie', 'Mines', 'Bassin minier', 'France', { pack: 'industrie' }),
  L('in-usines', 17, 'industrie', 'Grandes usines', 'Lorraine', 'France', { pack: 'industrie' }),
  L('in-raffineries', 18, 'industrie', 'Raffineries', 'Estuaire', 'France', { pack: 'industrie' }),
  L('in-logistique', 19, 'industrie', 'Plateformes logistiques', 'Plaine', 'France', { pack: 'industrie' }),
  L('in-triage', 20, 'industrie', 'Centres de triage', 'Nœud ferroviaire', 'France', { pack: 'industrie' }),
  L('ex-grand-nord', 21, 'extremes', 'Grand Nord', 'Laponie', 'Suède', { climate: 'arctic', lat: 67.8, lon: 20.2, pack: 'nordique' }),
  L('ex-arctique', 22, 'extremes', 'Région arctique', 'Svalbard (fictif)', 'Norvège', { climate: 'arctic', lat: 78, lon: 15, pack: 'nordique' }),
  L('ex-desert', 23, 'extremes', 'Désert', 'Sahara', 'Afrique du Nord', { climate: 'arid', lat: 23, lon: 5 }),
  L('ex-tropiques', 24, 'extremes', 'Régions tropicales', 'Forêt tropicale', 'Asie du Sud-Est', { climate: 'tropical', lat: 5, lon: 101 }),
  L('ex-volcans', 25, 'extremes', 'Régions volcaniques', 'Islande (inspiration)', 'Islande', { climate: 'arctic', lat: 64, lon: -19, pack: 'nordique' }),
  L('it-suisse', 26, 'international', 'Suisse', 'Oberland', 'Suisse', { climate: 'alpine', lat: 46.6, lon: 7.9, pack: 'alpes' }),
  L('it-allemagne', 27, 'international', 'Allemagne', 'Rhin', 'Allemagne', { lat: 50.1, lon: 7.7 }),
  L('it-italie', 28, 'international', 'Italie', 'Toscane', 'Italie', { lat: 43.4, lon: 11.2 }),
  L('it-japon', 29, 'international', 'Japon', 'Honshū', 'Japon', { lat: 35.3, lon: 138.7, pack: 'japon' }),
  L('it-royaume-uni', 30, 'international', 'Royaume-Uni', 'Écosse', 'Royaume-Uni', { lat: 56.8, lon: -5.1, pack: 'royaume-uni' }),
  L('sp-port', 31, 'specialises', 'Grand port maritime', 'Port (fictif)', 'France', { lat: 49.5, lon: 0.1, pack: 'ports' }),
  L('sp-aeroports', 32, 'specialises', 'Aéroports', 'Aéroport', 'France', { pack: 'metropoles' }),
  L('sp-touristiques', 33, 'specialises', 'Réseaux touristiques', 'Littoral', 'France', {}),
  L('sp-forestiers', 34, 'specialises', 'Chemins de fer forestiers', 'Vosges', 'France', { lat: 48.1, lon: 7 }),
  L('sp-miniers-souterrains', 35, 'specialises', 'Réseaux miniers souterrains', 'Mine', 'France', { pack: 'industrie' }),
  L('hi-vapeur', 36, 'histoire', 'Époque de la vapeur', 'France 1880', 'France', { era: 'vapeur', pack: 'historique' }),
  L('hi-age-or', 37, 'histoire', 'Âge d\'or du chemin de fer', 'France 1930', 'France', { era: 'âge d\'or', pack: 'historique' }),
  L('hi-electrification', 38, 'histoire', 'Électrification des réseaux', 'France 1950', 'France', { era: 'électrification', pack: 'historique' }),
  L('hi-militaires', 39, 'histoire', 'Trains militaires historiques', 'Europe', 'Europe', { era: 'historique', pack: 'historique' }),
  L('hi-patrimoniaux', 40, 'histoire', 'Trains patrimoniaux', 'Ligne touristique', 'France', { era: 'patrimoine', pack: 'historique' }),
  L('df-continental', 41, 'defis', 'Méga-réseau continental', 'Europe', 'Europe', { pack: 'monde' }),
  L('df-iles', 42, 'defis', 'Îles et archipels', 'Archipel', 'International', {}),
  L('df-cotieres', 43, 'defis', 'Lignes côtières', 'Côte', 'France', {}),
  L('df-souterrains', 44, 'defis', 'Réseaux souterrains', 'Métropole', 'International', { pack: 'metropoles' }),
  L('df-multiniveaux', 45, 'defis', 'Réseaux à plusieurs niveaux', 'Métropole', 'International', { pack: 'metropoles' }),
  L('fu-villes', 46, 'futur', 'Villes du futur', '2080', 'International', { era: 'futur', pack: 'futuriste' }),
  L('fu-maglev', 47, 'futur', 'Trains à sustentation magnétique', '2080', 'International', { era: 'futur', pack: 'futuriste' }),
  L('fu-colonies', 48, 'futur', 'Colonies désertiques futuristes', '2100', 'International', { era: 'futur', climate: 'arid', pack: 'futuriste' }),
  L('fu-flottantes', 49, 'futur', 'Mégapoles flottantes', '2100', 'International', { era: 'futur', pack: 'futuriste' }),
  L('fu-mondial', 50, 'futur', 'Réseau ferroviaire mondial ultime', 'Monde', 'Monde', { era: 'futur', pack: 'monde' }),
  L('ext-transsiberien', 51, 'extensions', 'Transsibérien', 'Sibérie', 'Russie', { climate: 'arctic', lat: 56, lon: 104, pack: 'monde' }),
  L('ext-andes', 52, 'extensions', 'Cordillère des Andes', 'Andes', 'Pérou', { climate: 'alpine', lat: -13.5, lon: -72, pack: 'monde' }),
  L('ext-afrique-australe', 53, 'extensions', 'Afrique australe', 'Karoo', 'Afrique du Sud', { climate: 'arid', lat: -32, lon: 22, pack: 'monde' }),
  L('ext-rocheuses', 54, 'extensions', 'Rocheuses canadiennes', 'Alberta', 'Canada', { climate: 'alpine', lat: 51.4, lon: -116, pack: 'monde' }),
  L('ext-lagunes', 55, 'extensions', 'Lagunes et îles', 'Lagune', 'Italie', { lat: 45.4, lon: 12.3, pack: 'ports' }),
  L('ext-megapole-asiatique', 56, 'extensions', 'Mégapole asiatique', 'Asie', 'International', { lat: 31.2, lon: 121.5, pack: 'japon' }),
  L('ext-australie', 57, 'extensions', 'Australie intérieure', 'Outback', 'Australie', { climate: 'arid', lat: -25, lon: 133, pack: 'monde' }),
  L('ext-mediterranee', 58, 'extensions', 'Côte méditerranéenne', 'Riviera', 'France', { lat: 43.7, lon: 7.3 }),
  L('ext-voie-etroite', 59, 'extensions', 'Chemins de fer à voie étroite', 'Montagne', 'Suisse', { climate: 'alpine', lat: 46.5, lon: 9.9, pack: 'alpes' }),
  L('ext-souterrain-futuriste', 60, 'extensions', 'Réseau souterrain futuriste', '2100', 'International', { era: 'futur', pack: 'futuriste' }),
];

const definitions = import.meta.glob ? import.meta.glob('./definitions/*.js') : {};

export function getLevel(id) { return LEVELS.find((l) => l.id === id); }

export async function loadDefinition(level) {
  if (!level.definition) throw new Error(`Le niveau « ${level.name} » n'a pas encore de définition jouable.`);
  const key = `./definitions/${level.definition}.js`;
  const loader = definitions[key];
  if (!loader) throw new Error(`Définition introuvable : ${key}`);
  const mod = await loader();
  return mod.default;
}
