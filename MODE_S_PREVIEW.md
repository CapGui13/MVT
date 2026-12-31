# MVT r9 — aperçu Mode S / Mode OG

GC souhaite retirer les indications historiques « FFB V48 » et
« Navigateur » de l'accueil, et utiliser cet emplacement pour
« Mode S », remplacé par « Mode OG » pendant l'aperçu. Le numéro
de version réellement chargé et l'actualisation MVT restent visibles.

## Fonctionnement

- Le bouton Mode S est accessible uniquement après la vérification
  normale d'un accès arbitre. Le clic recharge le même document dans
  un contexte de prévisualisation déclaré par l'URL.
- Le mode d'aperçu vérifie à nouveau l'identité et l'accès à MVT-Private
  **et** à MVT-S avec le token déjà saisi. Il lit ensuite exclusivement
  les données de MVT-S, applique les mêmes filtres de noms de séances,
  la même navigation, les mêmes options et les mêmes gardes d'édition
  qu'un véritable accès S. Aucun contenu de MVT-Private ne sert de repli.
- Mode OG quitte ce contexte et laisse la vérification normale
  déterminer les droits du token. Un vrai token S n'obtient aucun
  nouveau droit ni bouton de retour, y compris si l'URL d'aperçu est
  saisie manuellement. Ce n'est pas une nouvelle autorisation.
- La session de l'arbitre, le token, les préférences et la liste cache
  OG sont préservés ; l'aperçu dispose d'une mémoire temporaire du
  document. Pas de nouvelle garantie hors connexion, pas de réconciliation
  du cache chiffré ni de modification du token pendant l'aperçu. La
  préférence de diagnostic OG est également conservée. L'édition, les
  imports et toute requête d'écriture sont refusés. Les contrôles
  d'authentification existants restent en place.
- Si l'accès réel au dépôt MVT-S manque, l'aperçu l'indique sans
  invalider le token OG ; revenir via Mode OG. L'aperçu nécessite une
  connexion et n'utilise jamais les données ou la garantie offline OG.
  Le bouton de retour est présent même si un document d'aperçu est ouvert
  hors connexion. Le mode arbitre normal garde sa continuité offline.

## Vérification

Toutes les données de recette sont fictives, aucune séance privée
n'est lue ni écrite par les tests. Le test mode-s-preview-browser.cjs
exécute le basculement réel dans Chromium, aux tailles 320, 375 et 1280 :
mêmes noms présents dans les deux dépôts mais données différentes,
liste S filtrée, retour OG, token et état de tournée inchangés,
préférences, cache et version identiques. Il vérifie aussi le véritable
token S, l'URL saisie manuellement, la perte/reprise du réseau, le
démarrage hors connexion, deux refus d'accès et zéro écriture réseau.
Aucun événement pageerror.
  La même recette a été rejouée à 375 px avec un service worker actif (navigation contrôlée).

- notes-regression.cjs et robustness39.cjs verts, contrôles de version
  et d'absence des mentions historiques révisés sans changer les
  contrôles de safe area.
- Vraie migration r8 → r9 : fermeture/réouverture, trois séances
  en cache, même préférence FFB Dark, autre cache préservé, aucune
  lecture superflue, fonctionnement hors ligne normal (mode-s-preview-migration.cjs).
- update-ready-browser.cjs : quatre cas verts dont changement de
  génération et publication incomplète. Les tests de la liste d'accueil,
  synchronisation de séances et suppression atomique restent verts.
- 19 empreintes publiques générées après la dernière modification.
  Pas de test physique iPhone. Les droits du véritable token de GC ne
  sont pas présumés : l'application en vérifie réellement les accès.

## r10 — verrouillage des renommages

Le contrôle préalable des tests CI a révélé un ancien test VM de
renommage défaillant (navigator absent, y compris en r8). Le renommage
atomique, auparavant protégé au niveau de son écran, exige maintenant
aussi l'accès arbitre et le dépôt MVT-Private à la frontière de
publication, y compris lors de chaque requête. Le test fournit un
navigateur simulé et vérifie aussi le refus S/hors connexion, zéro appel.
Aucun autre changement fonctionnel. Recette de migration depuis r8
réexécutée jusqu'à r10.
