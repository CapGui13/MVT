# Classic V15 — 31/12/2026

Base publique d45d81903a0583022864472e36aa551b0b7209ba, retour arrière
possible par nouveau commit rétablissant l'ancien index et reconstruisant
le shell avec une nouvelle version. L'aperçu Sites reste privé et
indépendant. Aucun fichier de séance, dépôt virtuel, compte fictif, restriction
réseau, ni adaptation Gmail/GitHub de l'aperçu n'est transposé.

Le thème Classic applique le fond noir, les accents NS #52CA6E / EO
#D9575D, les gris de boutons et de progression, la correction Guéridon,
les contrastes et les chiffres tabulaires de la V15. Le fondu visuel de
150 ms ne change ni le rendu synchrone ni les données. Le retour tactile
Classic ne réduit pas la taille des commandes. FFB et FFB Dark gardent
leurs règles, leurs commandes et leur retour visuel antérieur. Les
préférences de thème existantes ne sont pas remplacées.

Tests Chromium 131 : 108 confrontations réelles sur les 3 thèmes, 4
largeurs (320/375/390/1280), 3 mouvements et 3 tours : identités des
donnes, contrats, état, commandes et sens ; FFB et FFB Dark mêmes
géométries et couleurs mesurées ; Classic conforme aux couleurs
approuvées, Guéridon non coupé, navigation sans déplacement des blocs et
animation réservée à Classic. Réouverture et préférence vérifiées.
Tests notes, mobile, intégrité, tournoi cache, import DUP local, DDS
entames (180 positions/2340 scores) et analyse détaillée, conflits
d'édition, Gmail simple et groupé : réussis avec fixtures synthétiques ;
aucun appel réel aux dépôts privés. Ancien test session-persistent : même
échec à la première navigation offline sur base et candidat lorsque le
client initial n'est pas encore contrôlé ; la recette de migration réelle
attend le contrôle du service worker, puis vérifie la fermeture/réouverture,
la conservation des données IDB et de la préférence FFB Dark, le cache
autre application, zéro téléchargement des fichiers inchangés et la lecture
offline après migration. Recette de synchronisation 3 séances et test
génération atomique du SW réussis. L'ancien test session-rename ne dispose
pas de navigator dans son VM sur base et candidat ; aucun code de
renommage modifié. Oracle Python endplay non installé dans ce conteneur,
tests WASM et résultats détaillés de référence inchangés.
Pas de test physique iPhone. Seuls actifs publics modifiés : index.html
et le SW généré par automation/build-static-shell.cjs (19 actifs validés).
