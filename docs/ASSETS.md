# Intégrer des modèles 3D et des textures réels

Le projet fonctionne entièrement avec des **modèles provisoires procéduraux**
(vraie géométrie 3D générée par le code). Chaque objet du jeu occupe un
**emplacement d'asset** (`src/assets/AssetSlots.js`) qui peut être remplacé
par un modèle réel sans toucher au code du jeu.

Vérifiez toujours la **licence** d'un modèle avant de l'intégrer (CC0,
CC-BY avec attribution, licence commerciale…).

## Modèles intégrés au projet

15 modèles fournis sont déclarés dans `public/assets/manifest.json`
(crédits dans `CREDITS.md`) :

| Emplacement | Fichier | Pièces animées détectées |
|---|---|---|
| locomotives/vinish-commuter | vinish-commuter-train.glb (CC BY 4.0) | 2 bogies, 4 essieux, 10 vantaux de portes, pantographe, feux |
| locomotives/vinish-electric | vinish-electric-locomotive.glb (CC BY 4.0) | 2 bogies, 4 essieux, 2 portes, 2 pantographes (celui de l'arrière se lève) |
| locomotives/vinish-steam | vinish-steam-locomotive.glb (CC BY 4.0) | bogie avant + bogie arrière du tender, 9 essieux (dont roues motrices), 4 bielles |
| rails/track-module | vinish-railway-track.glb (CC BY 4.0) | — (textures de ballast et de traverses extraites pour la voie) |
| locomotives/model-electric-blue, model-diesel, model-hst, model-steam-small ; wagons/model-passenger, model-caboose, model-coal-tender, model-boxcar, model-hopper, model-flatcar, model-container | fichiers sans licence indiquée | caisse d'un seul tenant (roues non animables) ; roues et bielles animées pour model-steam-small |

Ces modèles alimentent de nouvelles entrées du catalogue
(`RollingStockCatalog.js`, dimensions mesurées sur les modèles) et de
nouvelles compositions : `commuter-2` (TER du niveau de référence),
`freight-mixed` (fret du niveau de référence), `steam-heritage`, `hst-set`.

Remarques :
- les deux fichiers `curved-track.glb.html` et `turnout-track.glb.html`
  reçus sont des pages web « Page not found », pas des modèles ;
- le module de voie (39 740 triangles pour 6 m) n'est pas répété le long des
  4,7 km de ligne (≈ 30 millions de triangles) : la voie reste générée en
  continu (exacte en courbe et aux aiguillages) mais utilise ses textures ;
- le kit Kenney « Train Kit » (CC0) n'a pas été intégré : ses trains sont
  stylisés au format jouet (≈ 2,4 m de long pour 1,1 m de large) ; les
  étirer à 20 m produirait des véhicules de 9 m de large. Il conviendrait à
  un mode « maquette » ou à une vue très lointaine.

## Formats pris en charge

| Format | Chargeur | Remarques |
|---|---|---|
| `.glb` / `.gltf` | `GLTFLoader` | Recommandé. Draco, Meshopt et KTX2 pris en charge (décodeurs copiés depuis `three` dans `public/libs/`). Les animations glTF sont conservées. |
| `.obj` (+ `.mtl`) | `OBJLoader` / `MTLLoader` | Les matériaux Phong sont convertis en matériaux PBR standard. |
| Textures `.png` `.jpg` `.webp` | `TextureLoader` | Cartes albedo, normal, roughness, metalness, ao, displacement, emissive. |

## Deux façons de remplacer un modèle provisoire

### 1. Dans le jeu (glisser-déposer)

Menu principal → **Collection → Modèles 3D et import** :

1. sélectionnez un emplacement (ex. « Automotrice régionale — motrice ») ;
2. déposez le fichier `.glb` (ou `.gltf` + `.bin` + textures, ou `.obj` + `.mtl` + textures) ;
3. le modèle est chargé, normalisé et affiché dans la visionneuse 3D, avec
   ses statistiques (triangles, dimensions) et les **avertissements**
   (échelle incohérente, roues ou bogies introuvables) ;
4. réglez si besoin l'axe **avant** et l'axe **haut** du modèle ;
5. les fichiers sont conservés dans le navigateur (IndexedDB) et utilisés
   immédiatement partout dans le monde (remplacement à chaud) ;
6. **Exporter le manifeste** produit le `manifest.json` correspondant pour
   rendre l'intégration permanente (étape 2).

### 2. Dans le projet (`public/assets/manifest.json`)

Copiez les fichiers dans `public/assets/models/<catégorie>/` et déclarez-les :

```json
{
  "version": 1,
  "models": {
    "locomotives/emu-regional-cab": {
      "file": "models/locomotives/ter_motrice.glb",
      "forward": "+z",
      "up": "+y",
      "fit": "length"
    },
    "buildings/church": { "file": "models/buildings/eglise.glb", "fit": "height" },
    "vegetation/conifer-1": { "file": "models/vegetation/sapin.obj", "mtl": "models/vegetation/sapin.mtl", "scale": 0.01 }
  },
  "textures": {
    "ballast": {
      "map": "textures/ballast/albedo.jpg",
      "normalMap": "textures/ballast/normal.jpg",
      "roughnessMap": "textures/ballast/roughness.jpg",
      "aoMap": "textures/ballast/ao.jpg"
    }
  }
}
```

Options d'un modèle :

| Clé | Rôle | Défaut |
|---|---|---|
| `file` | chemin relatif à `public/assets/` | — |
| `mtl` | fichier `.mtl` d'un `.obj` | — |
| `forward` | axe avant du modèle (`+x`, `-x`, `+y`, `-y`, `+z`, `-z`) | `+x` |
| `up` | axe haut du modèle | `+y` |
| `fit` | ajustement d'échelle sur la dimension de référence de l'emplacement : `length`, `height`, `width`, `none` | selon l'emplacement |
| `scale` | facteur d'échelle fixe (si `fit` vaut `none`) | `1` |
| `offset` | décalage `[x, y, z]` après normalisation (m) | `[0,0,0]` |
| `rotationY` | rotation supplémentaire autour de la verticale (degrés) | `0` |

Après normalisation, l'avant du modèle pointe vers **+X**, le haut vers
**+Y**, et le bas de l'emprise est posé à **y = 0** (plan de roulement pour
les véhicules ferroviaires).

Noms de textures disponibles : `ballast`, `grass`, `rock`, `dirt`, `plaster`,
`stonewall`, `rooftiles`, `slate`, `concrete`, `asphalt`, `wood`, `bark`,
`metal`, `corrugated`, `water`, `sleeper`. Une texture déclarée remplace la
texture procédurale correspondante dans tous les matériaux qui l'utilisent ;
un fichier manquant laisse la texture procédurale en place (signalé dans la
console).

## Conventions d'animation (véhicules)

Les pièces mobiles sont reconnues **par leur nom de nœud** (nœuds glTF ou
groupes OBJ). Le même code anime les modèles provisoires et les modèles
importés (`src/assets/AnimationRig.js`).

Les pièces sont animées **dans le repère du véhicule**, quels que soient
les axes internes du modèle (un modèle orienté +Z avec pivots dans son
propre repère fonctionne sans retouche). Si le nom ne suffit pas, le
manifeste accepte une correspondance explicite :
`"rig": { "bogieFront": "Leading_Bogie", "bogieRear": "Tender_Bogie_2" }`,
et `"hide": ["nom_du_noeud"]` masque une pièce (ex. voie incluse dans un
modèle de locomotive).

| Nom du nœud | Animation |
|---|---|
| `bogie_front`, `bogie_rear`, `Bogie_Front`, `Leading_Bogie`… (le plus en avant et le plus en arrière) | Pivots de bogies : détachés de la caisse et posés exactement sur la voie (orientation, pente, dévers). La caisse repose sur la corde entre les deux pivots. |
| `wheel*`, `*Wheelset*`, `axle*`, `Driver_*` | Rotation autour de l'axe transversal du véhicule, proportionnelle à la distance ; rayon mesuré automatiquement (ou `userData.radius`). |
| `door_L_*`, `Door_FL1a`, `Door_RR1b`… | Porte louvoyante-coulissante ; côté déduit de la position ; les vantaux « a »/« b » s'écartent. `slide`, `plug` réglables. |
| `pantograph*` avec sous-pièces `*lower`, `*upper`, `*head` | Levée/descente par rotation des articulations ; avec deux pantographes, seul celui de l'arrière (sens de marche) est levé. |
| `*rod*` | Bielles : mouvement circulaire de rayon `userData.crank`. |
| `light_head_F*`, `light_tail_R*`, `*head*lens*`, `*tail*lens*`, `*marker*`, matériaux `Lamp_Glow` / `Glow_Red` | Feux avant/arrière, extrémité déduite de la position (ou les deux). |
| `interior*`, matériau `Light` | Éclairage intérieur (nuit). |

Les valeurs `slide`, `plug`, `radius`, `crank`, `axis`… se règlent via les
**extras glTF** (Blender : *Propriétés personnalisées* de l'objet, exportées
dans `userData`).

Dans Blender : nommez les objets selon le tableau, placez l'origine de
chaque roue sur son axe, l'origine de chaque bogie sur son pivot, exportez en
glTF binaire (`.glb`) avec « +Y Up ».

## Emplacements disponibles

La liste complète (avec dimensions de référence) est visible dans
**Collection → Modèles 3D et import** et dans `src/assets/AssetSlots.js` :
locomotives et motrices, voitures et wagons, traverse, heurtoir, signal,
poteau caténaire, moteur d'aiguille, barrière de passage à niveau, bâtiment
voyageurs, abri de quai, lampadaire, banc, pile de viaduc, tête de tunnel,
travée métallique, maisons (6 variantes), grange, église, silo, château,
voiture, camion, feuillus, conifères, peuplier, arbre fruitier, buisson,
rocher.

Les objets répétitifs (traverses, arbres, maisons, poteaux) sont rendus par
**instanciation GPU** : un modèle importé est automatiquement « aplati » en
maillages instanciés, avec niveau de détail (LOD) par cellule spatiale.

## Bonnes pratiques

- Budget indicatif : locomotive 30 k–150 k triangles ; maison 2 k–15 k ;
  arbre 1 k–8 k (prévoir une version simplifiée pour le LOD lointain).
- Textures PBR en puissances de deux (1024 ou 2048), compressées (KTX2 de
  préférence) ; albedo en sRGB, autres cartes en linéaire.
- Unité : le mètre. En cas de doute, laissez `fit` ajuster l'échelle.
- Un modèle invalide ou introuvable n'interrompt jamais le jeu : le modèle
  provisoire reste affiché et l'erreur est indiquée dans la Collection.
