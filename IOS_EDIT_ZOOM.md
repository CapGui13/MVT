# MVT — zoom automatique lors de la saisie iOS

Constat : les cases PAR en contenteditable étaient à 13 px sur mobile,
avec des spans de 12 à 14,5 px. Safari peut agrandir automatiquement la
page à la prise de focus d'un petit champ. Identifier iPhone/iPad/iPod
(y compris iPadOS en UA Macintosh avec écran tactile) avant le rendu ;
appliquer un seuil de 16 px aux champs éditables textuels, listes,
zones de texte et cellules PAR. Pas de modification du viewport, du
zoom volontaire, du code d'édition, du stockage ou des fonctions.
Les champs numéro déjà à 16 px et les gros caractères sont conservés.
Les champs plus grands peuvent conserver leur taille héritée.

Recette A/B Chromium 131, 15 combinaisons réelles de trois thèmes
et cinq formats (375 iPhone SE, 320 installé, iPad 768 avec UA Mac,
PC 1280, Android 390). Entrée réelle Gérer les fichiers, choix d'une
séance synthétique, modification PAR NS/EO puis note, validation locale.
iOS : 13 → 16 px avant et pendant le focus, notes 16 px ; aucune
nouvelle largeur hors écran. PC/Android : tailles et géométrie
strictement identiques. Balise viewport inchangée. Tests mobiles,
notes, sélection, stockage et cache tournoi réussis. Migration réelle
Classic V15 → correctif iOS : préférence FFB Dark, données existantes,
caches d'autres apps et relecture hors connexion conservés, aucune
requête de fichier inchangé. Pas de test physique du zoom Safari ;
le test navigateur vérifie la condition CSS qui le déclenche.
Seuls index.html et le SW régénéré sont modifiés en production.

## Réapplication du 31/12, r3
Le commit 195e5ce6 (19 h 49 Paris) a remplacé index.html et retiré
le correctif précédent ainsi que le thème Classic V15, sans régénérer
le manifeste du shell. Le correctif CSS est réappliqué à cet index,
sans rétablir les modifications graphiques retirées par ce commit. Le numéro de révision apparaît avec la date pour distinguer
les versions FFB V48. Shell r40 : empreintes recalculées sur cet index.
La migration est testée depuis la génération r39 réellement cohérente
et déjà mise en cache, sans perte de données privées ni de préférences.
