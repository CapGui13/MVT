# MVT r8 — simplifier le choix du tournoi

À la demande de GC (31 décembre au soir) : supprimer le compteur lorsque
la liste de tournois est non vide, supprimer le bouton « Rafraîchir la
liste », et rendre « Continuer sans donnes » nettement visible comme
bouton secondaire. Les commandes de paramètres, import Gmail, gestion
des fichiers et actualisation de l'application restent présentes.

L'inventaire est déjà synchronisé à l'ouverture, toutes les 30 secondes
pendant que l'écran est visible, au retour au premier plan et après les
opérations concernées. Aucun de ces déclencheurs n'est modifié. Le message
de liste vide, les statuts de chargement, hors connexion, d'erreur et la
commande Réessayer demeurent. Le compteur disparaît également après
suppression confirmée d'une séance. La nouvelle commande sans donnes
conserve le même gestionnaire de navigation et adopte un bouton visible,
contrasté, à hauteur tactile suffisante et neutre dans les trois thèmes.
Le bouton « Actualiser MVT » continue à contrôler et activer une nouvelle
génération, indépendamment de la liste de tournois.

## Recette
- home-simplify-browser.cjs : 320, 375, 1280 px, Classic, FFB et FFB Dark ;
  disparition du compteur et du bouton redondant, présence de l'actualisation
  de l'app, vrai clic sans donnes, liste vide, erreur et Réessayer,
  mise à jour lors du retour au premier plan, rechargement et intervalle
  réel de 30 secondes, zéro débordement et aucune écriture réseau.
- session-sync-browser.cjs : synchronisation et cache exacts, quatre
  lectures pour changements réels, hors connexion et limites API.
- update-ready-browser.cjs : attente effective du worker, rechargement,
  échec d'empreinte, repli sans worker. Le numéro synthétique de version
  suivant est désormais calculé à partir du document de départ.
- home-simplify-migration.cjs : vrai r7 → r8, fermeture/réouverture,
  préférences FFB Dark, caches privés et autres applications intacts,
  relecture hors ligne, aucune lecture inutile.
- notes-regression.cjs, session-delete-atomic.cjs (24 cas) et
  session-delete-browser.cjs (10 cas) : verts. Aucun test physique iPhone.
- Actifs du shell générés par build-static-shell.cjs (19 empreintes).
