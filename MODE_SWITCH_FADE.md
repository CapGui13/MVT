# MVT r11 — fondu Mode S / Mode OG

GC souhaite rendre la transition entre les deux modes plus naturelle.
Le basculement continue à recharger le document isolé (aucun changement
des droits, du token, des caches ou de la logique de tournoi).
Le fondu est exclusivement visuel :

- sortie : voile neutre aux couleurs du thème, fondu 120 ms ;
- arrivée : voile initial avant le premier affichage du contenu,
  aucun écran public intermédiaire ni liste OG/S non validée à l'écran ;
- indication discrète de chargement uniquement si l'attente de la liste
  dépasse 260 ms ;
- révélation 180 ms à réception de l'inventaire réel, ou à la fin
  du traitement d'accès/hors-ligne/erreur ;
- le paramètre URL transitoire est supprimé après le fondu (pas de
  fondu supplémentaire au rechargement normal). Réduction des animations
  respectée, interaction protégée durant le changement, sécurité de
  déblocage si le document ne peut pas terminer normalement.

Les refus d'accès montrent la vue d'erreur effective et le bouton
Mode OG reste utilisable. Aucun autre écran ou action n'est modifié.

## Recette
- mode-s-fade-browser.cjs : 8 basculements, 4 échecs d'accès, trois
  thèmes, 320/375/1280 px et animation réduite. Inventaire bloqué
  volontairement pour vérifier image par image le masquage de l'écran
  public ; 311 images de rendu échantillonnées, indicateur différé,
  aucune écriture réseau ni erreur JS.
- Recette complète S/OG r10 rejouée avec et sans service worker ;
  aucun changement du périmètre S/OG ni de la progression.
- Vraie migration r10→r11 : fermeture/réouverture, mêmes données
  hors ligne et caches d'autres applications intacts. Requête de mise
  à jour explicite de r10 vers r11 : rechargement et protection du mode
  édition, génération incomplète rejetée.
- notes-regression.cjs et recette CI import inchangées. Manifeste
  complet 19 actifs, pas de test physique iPhone.
