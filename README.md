# Railway Empire 3D (nom provisoire)

Simulateur ferroviaire 3D de construction, de transport et de gestion,
développé avec **Three.js** (WebGL) et **Vite**, en JavaScript modulaire.

Le projet part d'un dépôt vide. Cette première étape livre un **socle
technique complet** et un **niveau de référence jouable** : « Villages
français » (Val de Loue, lieux fictifs). Les 59 autres environnements sont
catalogués mais pas encore construits (voir `docs/ROADMAP.md`).

## Démarrer

```bash
npm install        # installe three, vite, vitest ; copie les décodeurs Draco/Basis
npm run dev        # http://localhost:5173
npm run build      # version de production dans dist/
npm test           # tests unitaires (tracé, réseau, trains, économie, sauvegardes, import d'assets)
npm run test:e2e   # tests navigateur (serveur de dev lancé) : écrans, import GLB/OBJ réel, sauvegarde, jeu principal au doigt
npm run check:assets  # vérifie public/assets/manifest.json
```

Commandes en jeu : clic gauche + glisser = orbite, clic droit = déplacer,
molette = zoom, ZQSD / WASD / flèches = se déplacer (Maj = rapide). Dans
les vues liées au train, glisser à la souris oriente le regard.

## GitHub Pages

GitHub Pages publie les fichiers du dépôt tels quels : la page racine
détecte qu'elle ne peut pas exécuter le code source et redirige vers
`play/`, version compilée du jeu qui lit les modèles dans `public/assets/`.
Après toute modification du code : `npm run build:pages`, puis commit du
dossier `play/`.

## Jeu principal (menu : Jouer)

Jeu de gestion de lignes ferroviaires, jouable au doigt sur téléphone. Chaque
ligne relie une station de production (mine, puits, scierie, gare…) à une
station de livraison ; une voie par train, de vrais modèles 3D qui chargent
sous un portique, roulent, déchargent et reviennent.

- touchez la bulle verte d'une station de livraison pour encaisser ;
- touchez le cercle d'une station de chargement pour accélérer le chargement ;
- améliorez les stations (la recette double tous les 10 niveaux de la
  livraison, le bâtiment et le stock grandissent), les locomotives, ajoutez
  des trains (jusqu'à 4 par ligne), ouvrez de nouvelles lignes ;
- recrutez un chef de gare : encaissement automatique, recettes multipliées,
  100 % des gains pendant l'absence (40 % sans lui, 3 h au plus) ;
- bonus ×2 gratuit pendant 5 minutes, disponible toutes les 30 minutes (pas
  de publicité, pas d'achat) ;
- quêtes en trois phases par région ; trois régions (Vallée de la Loue au
  printemps, Hauts Plateaux enneigés, La grande métropole), chacune avec sa
  caisse et ses lignes ; terminer une région ouvre la suivante.

Équilibrage vérifié par un joueur automatique dans `tests/idle.test.js`
(chaque région se termine entre 30 min et 3 h de jeu actif). Code :
`src/idle/` (`IdleGame.js` = règles pures et testées, `IdleWorld.js` = monde
3D, `IdleUI.js` = interface, `regions.js` = contenu).

## Mode « Aiguilleur » (menu : Défi Aiguilleur)

Jeu de gestion rapide sur une carte où trois lignes se croisent : touchez le
bouton au-dessus d'un train pour l'arrêter ou le relancer et éviter les
collisions ; chaque train arrivé à destination et chaque arrêt en gare
rapportent de l'argent ; améliorez la gare (abri → maison de gare → grande
gare), augmentez la fréquence, équipez le passage à niveau de barrières ou
construisez un pont routier, ouvrez une troisième ligne, installez la
signalisation automatique. Progression sauvegardée, gains pendant l'absence.
Code : `src/arcade/`.

## Ce qui fonctionne (vérifié)

- **Niveau de référence** (4,7 km de ligne électrifiée à voie unique) : trois
  gares dont une avec voie d'évitement, viaduc courbe en maçonnerie de
  11 arches au-dessus d'une vallée et d'un ruisseau, pont métallique à
  treillis sur une rivière, tunnel avec têtes maçonnées et revêtement
  intérieur, tranchées et remblais, passage à niveau à barrières, trois
  villages (maisons, église, château sur un éperon), fermes, silo, champs
  en parcelles, haies, forêts, vergers, peupliers, routes et circulation,
  montagnes enneigées à l'horizon.
- **Voie** : tracé à raccordements progressifs (clothoïdes), profil en long
  à raccordements paraboliques, dévers en courbe ; rails à profil Vignole
  extrudés, ballast, traverses instanciées, traverses longues aux
  aiguillages ; continuité géométrique vérifiée par les tests.
- **Trains** : automotrice régionale 3 caisses et train de fret
  (2 locomotives + 5 wagons) en vraie géométrie (caisse profilée, cabine
  avec pupitre, fenêtres, portes, phares, pantographe, bogies, essieux,
  roues à boudin). Bogies posés sur la voie, caisse sur la corde des
  pivots, roues qui tournent selon la distance, portes louvoyantes-
  coulissantes animées en gare, pantographe levé, feux selon le sens.
- **Exploitation** : dynamique (traction limitée par puissance et
  adhérence, résistance, pentes, jerk limité), conducteur automatique
  (limites de vitesse, vitesse en courbe, courbes de freinage, arrêt précis
  à moins de 20 cm), poste d'aiguillage (itinéraires, aiguilles positionnées
  puis verrouillées et vérifiées avant le passage, cantons), signaux,
  croisements en gare, rebroussements aux terminus.
- **Soleil, lune, ombres** : position astronomique selon latitude, date et
  heure ; ombres dynamiques calées sur la grille des texels ; cycle
  jour/nuit ; éclairage indirect par carte d'environnement du ciel.
- **Ciel et météo** : diffusion atmosphérique, nuages procéduraux animés,
  étoiles, lune, brouillard ; 12 états météo selon le climat et la
  saison, pluie et neige en particules, sol mouillé, neige accumulée, vent
  dans les arbres, orages avec tonnerre retardé ; l'adhérence baisse.
- **Saisons** : couleurs et densité des feuillages, floraison des
  fruitiers, arbres nus en hiver (ombres comprises), herbe, cultures,
  neige, date et durée du jour.
- **Économie, missions, progression** : recettes voyageurs/marchandises,
  demande horaire, coûts, achat de trains, missions bronze/argent/or,
  expérience.
- **Modes** : carrière, construction libre (budget illimité), défis.
- **Sauvegardes** : automatique et manuelle, somme de contrôle, copie de
  secours en cas de corruption, profil (paramètres, progression, droits).
- **Extensions** : catalogue de 10 packs avec prix ; **aucun achat
  simulé** — sans fournisseur de paiement sécurisé configuré, l'achat est
  désactivé (voir `src/game/Store.js`).
- **Interface** : menu principal, 60 niveaux, carte du monde, fiche de
  niveau avec tracé réel, collection avec visionneuse 3D, paramètres
  graphiques, HUD (trains, missions, caméras, temps, météo, saisons).
- **Caméras** : libre, aérienne, cabine, latérale, face, arrière,
  rapprochée (bogies), suivi ; anti-collision terrain/bâtiments ; dans le
  tunnel, les vues restent sous la voûte.
- **Son** : synthèse temps réel spatialisée (roulement, moteurs, freins,
  avertisseur, carillon, portes, vent, pluie, tonnerre, oiseaux) ; annonces
  en gare par synthèse vocale du navigateur.

## Modèles 3D et textures

Chaque objet occupe un emplacement remplaçable par un fichier **GLB / GLTF /
OBJ** réel (manifeste ou glisser-déposer dans le jeu), avec textures PBR ;
à défaut, un **modèle provisoire procédural** est utilisé.
15 modèles réels fournis sont intégrés (automotrice, locomotives électrique,
diesel et à vapeur, rame grande vitesse, voitures, wagons, module de voie) ;
crédits et licences dans **[CREDITS.md](CREDITS.md)**, détails dans
**[docs/ASSETS.md](docs/ASSETS.md)**.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — modules et flux de données
- [docs/ASSETS.md](docs/ASSETS.md) — intégration de modèles et textures
- [docs/ROADMAP.md](docs/ROADMAP.md) — état d'avancement et étapes suivantes
