# État d'avancement et feuille de route

Légende : ✅ implémenté et vérifié · 🟡 implémenté partiellement · ⬜ non commencé.
« Vérifié » = couvert par un test automatique (`npm test`, `npm run test:e2e`)
ou contrôlé visuellement dans le navigateur.

## Ordre de développement demandé

| # | Étape | État | Remarques |
|---|---|---|---|
| 1 | Analyse du projet | ✅ | Dépôt vide au départ : choix de Three.js + Vite. |
| 2 | Architecture technique | ✅ | Modules indépendants, voir ARCHITECTURE.md. |
| 3 | Moteur graphique | ✅ | WebGL 2, PBR, ACES, ombres PCF douces, préréglages de qualité. |
| 4 | Caméra | ✅ | 8 modes, transitions, anti-collision terrain/bâtiments, tunnel. Les arbres ne sont pas des obstacles pour la caméra. |
| 5 | Terrain | ✅ | Relief réel, vallées, rivières, collines, montagnes, terrassements. |
| 6 | Soleil et ombres | ✅ | Position astronomique, ombres stables. Une seule cascade d'ombres (pas de CSM) : les objets lointains ne projettent pas d'ombre. |
| 7 | Ciel et météo | ✅ | 12 états, climats régionaux, conséquences visuelles et d'adhérence. Pas de traces de roues dans la neige. |
| 8 | Rails | ✅ | Clothoïdes, profil, dévers, aiguillages. Les lames d'aiguille ne sont pas modélisées séparément (rails superposés à l'aiguille). |
| 9 | Trains | ✅ | 8 matériels au catalogue ; 6 utilisés en jeu. |
| 10 | Circulation | ✅ | Enclenchements, cantons, signaux, croisements, rebroussements. |
| 11 | Infrastructures | ✅ | Gares, quais, viaduc, pont métallique, tunnel, caténaire, signaux, heurtoirs, passage à niveau. Pas encore de ponts béton, murs de soutènement, voies de triage. |
| 12 | Premier environnement complet | ✅ | « Villages français ». |
| 13 | Système de niveaux | ✅ | 60 fiches, chargement dynamique des définitions. 1 niveau jouable. |
| 14 | Missions | ✅ | 5 missions à 3 paliers + 2 défis. |
| 15 | Économie | ✅ | Recettes, coûts, achats, récompenses. Équilibrage à affiner en jeu long. |
| 16 | Saisons | ✅ | Matériaux réellement modifiés. |
| 17 | Sauvegardes | ✅ | Les positions exactes des trains ne sont pas sauvegardées : au chargement, les trains reprennent leur grille au départ (argent, missions, heure, saison, météo, trains achetés restaurés). |
| 18 | Extensions | 🟡 | Catalogue, prix, droits persistés, interface de paiement. Aucun fournisseur de paiement réel branché (volontairement) ; aucun pack n'est encore jouable. |
| 19 | Interface | ✅ | Menus, HUD, paramètres, collection, carte du monde schématique (sans tracé des côtes). |
| 20 | Autres environnements | ⬜ | 59 niveaux à construire un par un. |

## Fonctions non encore réalisées (honnêtement)

- **Pose libre de voies** en mode construction (outil de tracé interactif,
  coût, raccordement au réseau) : ⬜. Le mode « Construction libre » permet
  actuellement d'acheter des trains et de régler temps/météo/saison.
- **Personnages** (voyageurs à pied sur les quais) : ⬜ — les voyageurs sont
  simulés (demande, embarquement, revenus) mais pas affichés.
- **Conduite manuelle** du train par le joueur : le `Driver` dispose d'un
  mode manuel (traction/freinage) non encore relié à l'interface.
- **Sons réels** : les sons sont synthétisés ; des fichiers audio pourront
  remplacer chaque générateur.
- **Physique de collision** générale (moteur physique) : non utilisée ; la
  sécurité des circulations repose sur les enclenchements (aucun conflit
  possible entre trains, vérifié par test sur 2 h simulées).
- **Cascaded shadow maps**, réflexions en espace écran, éclairage global
  dynamique : ⬜.

## Modèles réels intégrés

15 modèles 3D réels sont intégrés (voir docs/ASSETS.md et CREDITS.md) ; le
TER et le train de fret du niveau de référence les utilisent. 11 d'entre
eux n'ont pas de licence indiquée : à vérifier avant diffusion publique.

## Prochaines étapes proposées

- Jeu principal : nouvelles régions (le contenu est dans `src/idle/regions.js`),
  animations de chargement (grue, wagons qui se remplissent), personnages
  « chefs de gare » illustrés, investisseurs / prestige, sons propres à
  chaque marchandise.

1. Modèles réels pour les bâtiments (gare, maisons), les arbres et les
   ouvrages (emplacements prêts).
2. Outil de pose de voies (droites/courbes raccordées, aiguillages) et de
   gares dans le mode construction.
3. Voyageurs animés sur les quais (navigation sur zones praticables).
4. Niveau 6 « Alpes » (climat alpin, rampes, neige, tunnel hélicoïdal)
   comme deuxième étalon.
5. Ombres en cascades et LOD des bâtiments.
