# Architecture

Technologies : **Three.js 0.170** (WebGL 2), **Vite 6**, **Vitest 3**,
JavaScript (modules ES). Aucune autre dépendance d'exécution.

```
src/
  main.js                 contrôleur de partie (modes, sauvegardes auto, profil)
  core/                   moteur (rendu, boucle), paramètres, maths (bruit, aléatoire), géométrie
  assets/                 import GLB/GLTF/OBJ, textures PBR, emplacements, registre, instanciation, animation
  rail/                   tracé, réseau, chemin, enclenchements, construction de ligne, maillage de voie
  trains/                 catalogue, physique, train, conducteur, exploitation, modèles provisoires, visuels
  infra/                  gares, quais, viaducs, ponts, tunnels, caténaire, signaux, passages à niveau
  env/                    bâtiments, végétation, véhicules routiers (provisoires), routes, trafic
  world/                  terrain, arrière-plan, eau, ciel, lumière, météo, saisons, matériaux, assemblage
  levels/                 registre des 60 niveaux + définitions jouables (un fichier par niveau)
  game/                   économie, demande, missions, progression, sauvegardes, extensions
  audio/                  sons synthétisés spatialisés
  camera/                 8 modes de caméra
  ui/                     menus, HUD, visionneuse d'assets
tests/                    tests unitaires (Vitest)
tools/                    copie des décodeurs, vérification du manifeste, tests navigateur
public/assets/            manifest.json + emplacements pour models/ et textures/
```

## Flux principal

1. `Engine` crée le rendu, la scène, la caméra, la bibliothèque de
   textures, les matériaux, le registre d'assets et l'audio.
2. `World.build()` lit une **définition de niveau** et construit, dans
   l'ordre : la ligne (`buildLine`), le terrain (relief naturel +
   terrassements + routes), l'eau, la voie, les infrastructures, les
   villages, la végétation, les trains et l'exploitation, puis le ciel, la
   lumière, la météo et les saisons.
3. Boucle (`Engine._loop`) : la simulation avance par pas fixes de 0,1 s
   (accélérable ×1 à ×60), puis les visuels sont mis à jour, puis la
   caméra, puis le rendu.

## Jeu principal (`src/idle/`)

- `IdleGame.js` : règles sans rendu ni DOM (cycle chargement → aller →
  livraison → retour de chaque train, achats, chefs de gare, bonus, gains
  hors ligne, quêtes). Entièrement testé (`tests/idle.test.js`).
- `IdleWorld.js` : construit la région (terrain, un faisceau de voies par
  ligne avec une voie par train, portiques, bâtiments par palier de niveau,
  stocks) et place chaque `Train` réel à l'abscisse donnée par le modèle ;
  le sens de marche est inversé au retour (véhicules retournés). Il cadre
  la caméra sur toutes les lignes (lignes verticales en portrait).
- `IdleUI.js` : marqueurs DOM projetés sur la scène, panneaux d'achat
  reconstruits seulement quand un prix ou une possibilité d'achat change.
- Sauvegarde `empire` : `{ current, regions: { id: état } }`.

## Voie et circulation

- `TrackAlignment` : alignement en plan intégré élément par élément
  (droites, clothoïdes, arcs), profil en long, dévers. Fournit un repère
  (position, tangente, haut, droite) en tout point.
- `TrackNetwork` : segments + nœuds (jonctions, heurtoirs, aiguillages).
  `findRoute` cherche un itinéraire ; `setSwitch` refuse de manœuvrer une
  aiguille occupée ou verrouillée ; `validate` vérifie positions et
  tangentes à chaque nœud.
- `RoutePath` : chemin continu (pièces de segments + sens) sur lequel les
  véhicules sont positionnés par abscisse curviligne.
- `Interlocking` : réservation des cantons, positionnement/verrouillage
  des aiguilles, vérification de l'itinéraire avant ouverture,
  libération derrière la queue.
- `Train` / `TrainPhysics` / `Driver` / `Operations` : composition,
  dynamique, conduite automatique, grille horaire, ponctualité.

## Assets remplaçables

- `AssetSlots` : 43 emplacements (matériel roulant, voie, gares, ouvrages,
  bâtiments, végétation, véhicules) avec dimensions de référence.
- `AssetRegistry` : résout un emplacement vers un modèle réel (manifeste,
  import local persisté en IndexedDB) ou vers son générateur provisoire ;
  reconstruit à chaud les objets placés quand un modèle change.
- `InstancedSlotLayer` : rendu instancié par cellules avec LOD.
- `AnimationRig` : animation par convention de nommage, identique pour les
  modèles provisoires et importés.
- `TextureLibrary` : jeux PBR depuis fichiers ou générés.

## Ajouter un niveau

1. Créer `src/levels/definitions/<id>.js` (voir `fr-villages.js` :
   tracé, gares, ouvrages, relief, villages, routes, trains, demande,
   missions, défis).
2. Dans `LevelRegistry.js`, renseigner `definition: '<id>'` et
   `status: 'playable'` pour ce niveau.

Aucun autre fichier n'est à modifier : le niveau est chargé
dynamiquement et construit par `World`.

## Performances

- Instanciation GPU de tous les objets répétitifs, culling par cellule,
  LOD des arbres, distance d'affichage maximale par couche.
- Terrain en tuiles (culling) à résolution adaptative (2 m près des voies,
  4 à 16 m ailleurs) avec jupes anti-fissures.
- Ombres : une carte unique centrée sur la zone observée, taille selon la
  qualité (1024 à 4096), calage sur les texels.
- Préréglages bas/moyen/élevé (textures, ombres, distance, végétation,
  résolution, météo, terrain).
