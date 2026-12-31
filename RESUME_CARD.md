# MVT — carte Reprendre toujours cohérente

## Diagnostic précis du 31/12/2026

Audité sur main `4613627bc4a665c99cec612c1534e74cdd14e525` (r3, empreinte SHA256 d'index `2ac30b5899b1b7d7496fb7ffaf89978400f1a16218cd476e9f22e179a5bdfbaa`).

Reproduction avec l'interface et une séance synthétique : lancer un vrai mouvement, jouer jusqu'au tour 2, recharger, changer Classic/FFB/FFB Dark, cliquer Reprendre (la reprise valide fonctionne). Cliquer ensuite « Quitter le tournoi ». La sauvegarde `bridge_state` est supprimée par `reset()`, mais `_initTournoiInner()` ne réinitialisait jamais l'ancienne carte si `loadState()` ne retournait plus rien. Le clic suivant, après un changement de thème notamment, ne faisait rien : `resumeTournoi()` retournait silencieusement. Même symptôme si expiration de 24 h, données invalides ou suppression depuis un autre onglet. Le changement de thème seul ne supprime pas la sauvegarde.

## Correction ciblée

Rassembler le rendu de la carte dans `refreshResumeCard()` appelée par l'actualisation d'accès/tournoi (même pendant l'inventaire), par la suppression explicite de la sauvegarde, et lors d'un changement `bridge_state` dans un autre onglet. Lors d'un clic devenu obsolète, masquer la carte et afficher un message explicite. Le contrôle d'authentification, les limites d'expiration, la validation des mouvements, l'état sauvegardé, le cache et le rendu des donnes restent inchangés. « Quitter le tournoi » continue à supprimer la sauvegarde, conformément au comportement existant ; aucune modification d'interface graphique.

## Recette

`tests/resume-card-browser.cjs` : Chromium, contrôles réels, viewport 320 (UA iPhone iOS 12.5), 375 et 1280, trois thèmes, mode réglages Enregistrer/Fermer, mouvement lancé sur une séance synthétique, sauvegarde tour 2 et reprise exacte après rechargement. Fin/expiration/JSON invalide/suppression de l'autre onglet ne laissent jamais de bouton inactif. Zéro écriture réseau (fausses données/test d'accès uniquement) ; zéro erreur JavaScript. Le mode référence `MVT_EXPECT_STALE_RESUME=1` permet de constater l'ancien défaut sur la référence exacte en passant `MVT_RESUME_ROOT`.

Tests complémentaires : `session-offline-preload.cjs` (1 696 configurations, 18 240 positions), `session-integrity45.cjs`, `session-read-race78.cjs`, `tournament-cache.cjs` réussis. Une régression antérieure au correctif existe déjà dans `notes-regression.cjs` (ligne 310, ancienne attente du retour tactile après retour graphique) et dans `session-rename.cjs` (VM de test sans `navigator`), reproduite sur la référence intacte. Aucune séance privée consultée ou modifiée. Recette sur appareil iPhone physique non effectuée.
