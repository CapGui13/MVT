# MVT r6 — restauration exacte de la refonte Classic V15 validée

La r5 contient les correctifs de zoom, de reprise, d'actualisation et de
retour visuel du réglage Gmail. La republication accidentelle d'un index
ancien avait supprimé la refonte de Classic V15. Cette version réinsère
les quatre blocs graphiques d'origine, issus du commit publié
`ee1f68548c794693da46952ac74ed33bae3d6bc2` (index SHA-256
`9dd45ec998a605fde33603fe20c86ea23adbe87da26d4f9fa05d74404f1cfa32`).

- Bloc thème : `0fafa68cbef8c134887c9596110e374b41443eb0d41dbdf0072d68be0c2c4ff0`
- CSS Classic V15 : `67058ce68470b8a0f3831a93ec498ff5ecc85e1a66d911294977b2f207cc5a37`
- Retour tactile : `c5c619502dde457256425316bb74945965190815526b42bdfe8373690ea2260a`
- Adaptateur de fondu des tours et marqueur camp : `33012830f553e89c28cffa107f89da21a740d43e27c98235682773c30d347871`

Projection inverse : retrait des quatre blocs, rétablissement du thème et
du retour tactile antérieurs, puis remplacement des deux identifiants de
version, reproduit **octet pour octet l'index r5**. Les seules différences
fonctionnelles sont les améliorations visuelles déjà validées. La préférence
Classic/FFB/FFB Dark de chaque appareil reste conservée ; la refonte V15
s'applique seulement au thème Classic. Aucun fichier privé ni données de
séance de démonstration ne sont inclus.
