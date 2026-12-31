# MVT r5 — retour visuel sur les deux opérations demandées

- Actualiser MVT : même protocole r4, panneau d'attente thématique avec roue.
- Import automatique Gmail dans Gérer les fichiers : panneau bloquant et
  roue pendant la lecture/écriture du réglage, fermeture dès la fin réelle,
  message distinct d'activation, de désactivation ou d'erreur.
- Respect de la réduction des animations, aucun délai arbitraire, aucun
  nouveau déclencheur d'import, aucune modification du réglage en production.
- Le formulaire reste désactivé pendant l'écriture et son état réel est
  relu ensuite ; les écritures échouées ne sont pas déclarées réussies.

Recettes : 9 opérations Gmail simulées sur 320/375/1280 px (succès,
échec, clics et clavier bloqués, relâchement après réponse, une requête
par action), tests Gmail moniteur/bulk/notifications. Vraies transitions
r4→r5 et r5→génération future, cache chiffré intact, plusieurs onglets,
ancienne génération protégée, hors ligne, déploiement incohérent refusé,
brouillon PAR protégé. Pas de test physique du téléphone.
