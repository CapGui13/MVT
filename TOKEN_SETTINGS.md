# r12 — Paramètres sans token

Sur l’écran public, seul le champ Token GitHub et ses commandes restent présents. Apparence, orientation, diagnostic et installation ne se réaffichent qu’après validation de l’accès ; le bouton permanent Actualiser MVT est lui aussi masqué/désactivé sans accès valide. Les préférences précédentes ne sont pas effacées. Le bandeau automatique de nouvelle version et le retour Mode OG restent disponibles comme auparavant.

Recettes : tests/token-settings-browser.cjs (320,390,1280 px, fixtures uniquement), tests/mode-s-preview-browser.cjs, tests/update-ready-browser.cjs, tests/static-shell-generation-browser.cjs ; test exact r11→r12 via tests/one-click-update-browser.cjs avec MVT_UPDATE_BASE pointant sur le checkout r11 et MVT_UPDATE_NEXT sur r12.

## r13 — Version masquée sans token
Le numéro de version et la ligne de pied de page sont également masqués en accès public. Le retour Mode OG reste visible si l’aperçu S est refusé ou hors ligne, sans numéro de version. Les métadonnées et le bandeau de mise à jour automatique restent inchangés.
