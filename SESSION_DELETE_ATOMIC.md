# MVT — suppression de séance atomique

## Motif et référence

Sur r6 main `5b2c6e42fd0d28a68547e6f036b81b83e3abf18f`, deux appels `DELETE` des contenus GitHub sont successifs : un PBN supprimé (200) suivi du JSON indisponible (503) laisse une séance sans PBN, encore sélectionnable. Cas reproduit exclusivement avec une fausse séance locale et une API GitHub simulée.

## Correction

- Une seule transaction contre une tête de branche immuable : vérifier le groupe exact annoncé et tous ses SHA, créer un arbre avec les suppressions, relire et comparer l'arbre réel (tous autres chemins/blobs/modes préservés), créer un commit parenté au head initial, relire la référence, puis déplacer `main` une seule fois sans forcer. Un fichier apparu, disparu ou modifié entre la liste et la confirmation fait refuser toute mutation. Un groupe déjà orphelin et confirmé explicitement est supprimable.
- Refuser un token non administrateur, une portée ou un accès modifié, un inventaire tronqué, un chemin hors groupe, un doublon/non-blob, un arbre inattendu et les conflits de branche. Un résultat PATCH ambigu est vérifié sur la référence : jamais de renvoi en aveugle. La liste est actualisée après échec.
- N'effacer le cache et le mouvement sauvegardé lié qu'après confirmation. Empêcher la résurrection par un ancien inventaire, retirer les métadonnées PBN, réconcilier fichiers et rapports dérivés chiffrés sur l'arbre confirmé. Une ancienne séance PBN orpheline n'affiche pas un JSON fantôme. Les autres séances, leurs rapports, le registre Gmail, les calculs de mouvements et le graphisme restent inchangés.
- Commandes de renommage et de mise à jour bloquées pendant cette transaction, suppression impossible à lancer deux fois. Pas de changement de la sémantique du bouton Quitter ni du contrôle de nombre de donnes.

## Validation

`node tests/session-delete-atomic.cjs` : 24 scénarios (succès, orphelin, versions changées/absentes, refus d'accès, arbre tronqué ou amputé, head changé avant PATCH, 409/422, réponse perdue avec/sans commit confirmé, 401/403/503) ; aucun `DELETE` ni PATCH forcé/répété. Tests historiques `tournament-cache.cjs`, `session-offline-preload.cjs` (1 696 configurations, 18 240 positions), `session-integrity45.cjs` verts.

`PW_EXECUTABLE=... node tests/session-delete-browser.cjs` : 10 parcours navigateur sur source candidate, service worker réel, toutes requêtes GitHub interceptées et simulées; succès, 422, 503, changement SHA, absence totale, 401, réponse PATCH perdue avec commit constaté, orphelin JSON, orphelin PBN avec ancienne sauvegarde/cache JSON, bouton Actualiser pendant suppression. Annulation de la confirmation = zéro écriture. Succès supprime les 2 fichiers, sauvegarde Reprendre et cache dérivé afférent, conserve une autre séance et son rapport; après fermeture/réouverture hors ligne, l'autre séance reste utilisable. Aucune erreur JavaScript. Pour les tests A/B, `MVT_DELETE_BROWSER_ROOT` accepte un checkout exact et `MVT_DELETE_SCENARIO` isole un cas. Le candidat testé a son propre manifeste de test seulement; reconstruire le véritable shell après intégration selon AGENTS.md.

Aucune séance privée réelle consultée, aucune suppression réelle effectuée, aucun déploiement. Limite : appareil iPhone physique non testé.
