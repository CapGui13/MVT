# MVT — actualisation locale, sans publication de l'ancien index

Le bouton bleu « Mise à jour GitHub » relisait le HTML servi au téléphone
(y compris une ancienne génération servie par le SW) et l'envoyait en PUT
sur main. Le commit 195e5ce6 (31/12 19h49) avait ainsi remis un index
ancien sans son correctif de zoom ni sa génération de shell cohérente.
GC demande de retirer ce bouton ; suppression de l'interface et de la
fonction d'envoi d'index seul. Le code historique est conservé dans Git.
Les publications de séances et imports ne sont pas affectés.

Le bouton « Actualiser MVT » et le bandeau utilisent le même mécanisme :
- vérification des 19 ressources par empreinte avant activation ;
- activation explicite de la génération en attente uniquement après clic
  sur l'accueil et hors de toute saisie ou opération d'écriture ;
- si un seul client MVT existe, le worker en attente reçoit l'accord,
  active son shell et la page se recharge après controllerchange ;
- si d'autres onglets MVT sont ouverts, les autres onglets seuls doivent
  être fermés pour protéger leur travail ; aucune intervention sur les
  autres applications de la même origine ;
- conservation temporaire du shell précédent et des identifiants de ses
  clients : une ancienne page ne reçoit jamais les octets du nouveau shell
  avant sa navigation. Le cache antérieur est nettoyé à la prochaine MAJ
  (seule l'ancienne génération nécessaire est préservée).
- aucune activation forcée en cas d'échec de téléchargement ou empreinte.

r4 est la première version qui connaît ce protocole. Une dernière
fermeture/réouverture peut être nécessaire depuis une version plus ancienne,
puis « Actualiser MVT » suffit dans le cas habituel d'une seule fenêtre.
Tests : `one-click-update-browser.cjs` (vraie UI r4 → génération suivante,
plusieurs fenêtres, cache/session/thème, hors ligne, isolement des générations,
échec d'empreinte, brouillon PAR non abandonné) ; `one-click-initial-migration.cjs`
(r3 → r4, cache privé et relecture hors ligne) ; recette statique historique.
