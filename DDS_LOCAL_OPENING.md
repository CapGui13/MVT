# Entames locales — fallback exact (MVT normal)

La version WASM validée pour le calcul local des PAR (#32) exporte déjà
`dds_web_solve_leads` : les 13 cartes physiques de la main d'entame sont
énumérées, avec leur nombre exact de levées à double-mort pour les défenseurs.
Aucune modification de moteur, de PBN, de données de séances ou de GitHub Actions.

Le visualiseur existant continue de donner la priorité au rapport authentifié
et validé J62/J75 dès sa disponibilité. En attendant (ou si absent), la donne
sélectionnée utilise un Worker local indépendant, sur un contrat et un
déclarant explicites. Le PAR est sélectionné pour une séance ordinaire ; en
compétition, une liste des contrats annoncés et déclarants concordant avec la
table DDS est proposée sans prétendre sélectionner le contrat de référence
J75. Dans les deux cas, les 13 cartes, les scores et le maximum sont vérifiés
contre la distribution et sa table DDS. La présentation réutilise exactement
les règles de conseil d'entame J62. Une saisie non reconnue, une table
incomplète ou une sortie incohérente ne produit aucun conseil approximatif.

Les répartitions de levées par couleur, variantes et témoins J62 ne sont pas
reconstitués : leur panneau le précise et permet de réessayer le rapport.
La recherche distante reprend après 30 s si le visualiseur privé reste ouvert, sans recalcul local du résultat en cache ; pas de recherche distante pour un import non publié, ni après fermeture.
Le calcul local est isolé et borné à 15 s, annulé lors d'un changement de
position, à la fermeture ou à la réception du rapport J62. Douze résultats
maximum en mémoire, avec identité de séance/version/jeton, donne, contrat et
déclarant ; rien de nouveau dans le stockage persistant. L'appareil n'envoie
aucune main au serveur de calcul. Premier lancement du WASM nécessite une
connexion si ses fichiers statiques ne sont pas déjà disponibles au navigateur.

## Vérification (30/12/2026)

- 9 distributions synthétiques (dont l'extrême 4 chicanes), toutes les 20
  positions, 180 positions / 2 340 scores de cartes identiques au DDS natif
  endplay 0.5.12. Contrôle de concordance avec DDS table, résultats tronqués
  et doublons rejetés. Aucun vrai fichier privé ni jeton dans le test.
- Chromium réel 390×844, visualiseur de tournoi, contexte authentifié
  synthétique, rapport 404 : résultat normal PAR en 265 et 440 ms (deux
  passes), passage à une autre donne et retour sans nouveau Worker, choix
  d'un contrat annoncé en compétition, texte explicite pour les levées par
  couleur non calculées. Deuxième passe avec rapport distant tardif et index
  synthétique déjà validé : le sélecteur local disparaît quand le résultat
  distant prend la priorité. Rapport J62 d'abord 404 puis disponible à la relance automatique (horloge sélectivement accélérée), J75 relancé, cache local conservé, fermeture et import local sans nouveau poll. Aucun pageerror, aucune écriture réseau.
- Tests existants lead-prefetch, notes-regression, performance36 et
  robustness39 verts. Pas de test physique iPhone.

Rejouer les tests depuis la racine :

```sh
MVT_OPENING_ORACLE=/tmp/openings.json node tests/local-opening-dds.cjs
python tests/local-opening-native.py /tmp/openings.json  # endplay 0.5.12
MVT_OPENING_ORACLE=/tmp/openings.json PW_EXECUTABLE=/path/to/chromium node tests/local-opening-browser.cjs
```

**Suite (31/12/2026)** : le nouveau Worker détaillé calcule désormais les levées par couleur et plans J62 frais dans le panneau Compétition lorsqu'un rapport manque. Voir [DDS_LOCAL_DETAIL.md](DDS_LOCAL_DETAIL.md). L'entame locale indépendante et la priorité du rapport publié sont conservées.
