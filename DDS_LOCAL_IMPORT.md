# Import manuel MVT : double mort et PAR sur l'appareil

Base : MVT main 975b30e (#31). Aucun changement de disposition, couleurs, calcul des mouvements, publication atomique, ni import Gmail automatique.
- PBN déjà enrichi : lecture immédiate et conservation des octets, comme avant.
- DUP, DLM et PBN brut/incomplet : validation stricte des 52 cartes, numérotation, DGE ou checksum, donneur/vulnérabilité, puis DDS WebAssembly dans un Worker dédié. Progression par nombre réel de donnes. Le résultat est le même PBN enrichi qu'avant, validé par le parseur MVT avant application.
- Aucune requête au dépôt privé pour calculer : ni job GitHub Actions, ni polling, ni service distant, ni envoi automatique des cartes. Les actifs statiques doivent être disponibles au premier chargement. L'accès arbitre déjà établi et la publication finale restent inchangés. Le mode arbitre exige toujours la validation du token à l'ouverture, l'app n'est donc pas annoncée entièrement hors ligne.
- En cas d'échec ou d'arrêt, Worker libéré, aucun résultat partiel, message explicite ; pas de repli silencieux vers l'ancien envoi privé. Un Worker seulement même sur desktop pour maîtriser la mémoire. L'ancien workflow serveur reste disponible pour les anciennes versions déjà installées et les traitements automatiques distincts.

## Provenance
DDS officiel (Apache-2.0), actifs versionnés repris **sans modification** depuis CapGui13/play, commit 2d2d09e (PR #41), compilé sur upstream DDS 70e33a4bb63214cda40b7471a214c5ea07b47662, Emscripten 5.0.7. Reproduction : script et extension source dans [PLAY tests/dds-build](https://github.com/CapGui13/play/tree/2d2d09e/tests/dds-build). Licence DDS dans dds/DDS_LICENSE.txt. Le port DealerPar (déjà utilisé par PLAY) est repris sans modification ; MVT reproduit en plus le tri stable de DealerParBin (SA, pique, cœur, carreau, trèfle), car le premier sacrifice à score égal est affiché.

## Recette
- Comparaison intégrale avec Python/endplay 0.5.12 : 40 donnes synthétiques PBN, 1 DUP, 1 DLM et 40 DUP locales de l'utilisateur (non incluses dans ce dépôt). 82/82 PBN strictement identiques, dont 1640 cellules DD, scores, contrats PAR et leur ordre, donneurs et vulnérabilités. Temps du Worker/solveur observé dans Node : 15,61 s pour les 40 synthétiques, 17,14 s pour les 40 DUP privées ; valeurs sur une seule machine, non garanties sur téléphone physique.
- 10 entrées invalides rejetées avant DDS. Recette du vrai bouton Importer via Chromium 390×844, UA iPhone, requêtes externes bloquées/simulées : 40 donnes exactes et affichées, relecture PBN enrichi sans Worker, fichier DUP invalide sans ligne partielle ; scénario entier 19,55 s. Nouvelle WASM forcée à HTTP 404 : retour d'erreur propre, aucun envoi distant, 0 erreur JS.
- Garde de session : quatre retours Worker (succès, erreur, réponse incohérente, abandon) testés, terminaison systématique. Tests existants de saisie, notes, publication atomique et import automatique conservés. Une vérification oracle synthétique rejoint le workflow de tests déjà existant, sans nouveau workflow.
- Aucun test iPhone/Safari physique ; effectuer un import DUP/DLM après publication, noter le délai et la conservation des valeurs.

Commande locale : `node tests/local-dds-import.cjs` (Python endplay requis). Pour le navigateur, `PW_EXECUTABLE=/path/chromium node tests/local-dds-browser.cjs` ; `MVT_TEST_DLM=1` pour DLM, `MVT_TEST_FAIL_WASM=1` pour le repli propre. Le fichier privé reste uniquement une fixture externe optionnelle.
