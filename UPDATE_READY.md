# MVT r7 — bandeau des mises à jour effectivement disponibles

Reproduction r6, réel service worker et serveur synthétique : un nouveau
commit GitHub visible avant la fin Pages déclenchait le bandeau ; cliquer
acquittait ce SHA (`bridge_commit`) alors que le document r6 était encore
servi. Quand les nouveaux actifs arrivaient, le bandeau pouvait rester
masqué, car le SHA avait été enregistré à tort.

La référence est désormais le **worker MVT réellement en attente**, dont
les actifs ont tous été téléchargés et vérifiés. Observation de `updatefound`,
des transitions du worker et de `controllerchange`, y compris un worker
déjà prêt au démarrage. L'actualisation explicite vérifie le worker connu ;
les autres applications de la même origine ne sont pas concernées.
Aucun acquittement de commit GitHub, aucune requête API commits périodique.
Sans service worker, comparaison des identifiants du document public relu avec
ceux du document réellement chargé, sans exécuter son contenu. Le bouton
Actualiser MVT reste indépendant de la détection et fonctionne même si le
bandeau n'existe pas. Rien ne change aux protections des brouillons,
à l'activation atomique et au cache des générations précédentes.

`tests/update-ready-browser.cjs` : commit annoncé avant Pages, vrai worker
waiting, clic et rechargement, ressources incohérentes, repli sans worker ;
aucune requête GitHub inutile et aucun faux acquittement. Recette réelle
`one-click-update-browser.cjs` conservée ; oracle historique de notes mis
à jour sur ces seuls points (label rN déjà présent depuis r3, détection et
recharge asynchrones). Le contrôle de nombre de donnes/les autres pistes
d'audit n'ont pas été modifiés, comme demandé.
