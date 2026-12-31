# MVT — règles de maintenance
Consulter les décisions et recettes dans DDS_LOCAL_IMPORT.md, DDS_LOCAL_OPENING.md, DDS_LOCAL_DETAIL.md, GMAIL_LOCAL_IMPORT.md et SESSION_OFFLINE_CACHE.md.
- Ne pas modifier des séances privées ni déclencher une importation réelle pour une recette : utiliser des fixtures synthétiques ; ne jamais publier de données privées ou jetons.
- Préserver les calculs exacts DDS, la distinction entre témoins optimaux observés et garanties, la priorité des rapports authentifiés et la confidentialité de l'accès hors ligne.
- Conserver l'interface et les mouvements de la version normale sauf demande spécifique ; la refonte graphique est séparée.
- À chaque publication modifiant un actif public du shell, exécuter **après** les modifications `node automation/build-static-shell.cjs <identifiant-version-unique>`. Il vérifie et incorpore les empreintes des fichiers. Après cette génération, ne modifier aucun actif sans reconstruire avec un autre identifiant. Tester l'activation après fermeture/réouverture et la préservation des caches d'autres applications, puis vérifier les octets en production.
