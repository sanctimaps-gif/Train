# Intégrer des modèles 3D et des textures réels

Le projet fonctionne entièrement avec des **modèles provisoires procéduraux**
(vraie géométrie 3D générée par le code). Chaque objet du jeu occupe un
**emplacement d'asset** (`src/assets/AssetSlots.js`) qui peut être remplacé
par un modèle réel sans toucher au code du jeu.

Aucun modèle externe n'est fourni : les sites listés (Sketchfab, CGTrader,
TurboSquid, Poly Haven, ambientCG, BlenderKit, Kenney…) n'ont pas été
consultés. Vérifiez toujours la **licence** d'un modèle avant de l'intégrer
(CC0, CC-BY avec attribution, licence commerciale…).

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

| Nom du nœud | Animation |
|---|---|
| `bogie_front`, `bogie_rear` (ou `bogie_1`, `bogie_2`) | Pivots de bogies : détachés de la caisse et posés exactement sur la voie (orientation, pente, dévers). La caisse repose sur la corde entre les deux pivots. |
| `wheel*`, `axle*`, `wheelset*` | Rotation autour de l'axe Z local, proportionnelle à la distance parcourue (`userData.radius` = rayon de la roue si différent de celui du véhicule). |
| `door_L_*`, `door_R_*` | Porte louvoyante-coulissante : sortie (`plug`, m) puis coulissement (`slide`, m, signé). |
| `pantograph*` avec enfants `panto_lower`, `panto_upper`, `panto_head` | Levée/descente ; l'archet reste horizontal (`userData.l1`, `l2`, `reach`). |
| `rod*` | Bielles (vapeur) : mouvement circulaire de rayon `userData.crank`. |
| `light_head_F*`, `light_tail_F*`, `light_head_R*`, `light_tail_R*` | Feux avant/arrière de l'extrémité F (avant du modèle) ou R. Allumés selon le sens de marche. |
| `interior*` | Éclairage intérieur (nuit). |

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
