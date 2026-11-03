# Plan : Lightpanda comme alternative à Chrome dans les sessions IA

## Question
Peut-on remplacer Chrome par [Lightpanda](https://github.com/lightpanda-io/browser) pour les exécutions navigateur des sessions IA, et est-ce compliqué à mettre en place partout ?

## Réponse courte
- **Oui, partiellement.** Lightpanda convient à la lecture de pages, à l'extraction (markdown, liens, JSON-LD), à la recherche web et à la navigation scriptée sans rendu visuel.
- **Non** pour la mise en page fidèle : les positions CSS sont fausses (voir résultats), donc rendu vidéo HyperFrames, mesure des zones SparkGen, tests visuels, extension Chrome et TestFlow en mode headed restent sur Chrome.
- **Captures d'écran** : Lightpanda a un outil `screenshot` (image de la mise en page texte, pas un rendu Chrome). Utilisable pour un aperçu, pas pour valider un design.
- **Mise en place faisable mais pas transparente :** pas de binaire Windows natif. Il faut WSL ou Docker, puis une entrée MCP dans chaque outil IA (Copilot CLI, VS Code, etc.).

## Inventaire des usages Chrome dans TeamSpark

| Usage | Emplacement | Remplaçable par Lightpanda ? |
|---|---|---|
| Rendu vidéo HyperFrames (Studio et Gen) | `docker/base.Dockerfile` (`hyperframes browser ensure`) | Non, rendu pixel |
| Rendu SparkGen : `page.screenshot` par frame, mesure des zones de boutons | `apps/sparkgen/server/video.mjs` | Non (captures d'écran) |
| Tests e2e SparkGen (captures attachées, `getBoundingClientRect` pour la mise en page) | `apps/sparkgen/e2e/*.spec.ts`, `playwright.config.ts` | Non pour les captures et la mise en page |
| Image Chromium de SparkGen | `apps/sparkgen/Dockerfile` (`playwright install chromium`) | Non (dépend du point précédent) |
| TestFlow : Chromium `headless: false` sur le poste utilisateur | `apps/studio/agent/src/runs.mjs` | Non, parcours réel en mode affiché |
| Extension navigateur | `apps/extension/` | Non, nécessite Chrome |
| **Sessions IA** : outils navigateur (`openBrowserPage`, `readPage`, `screenshotPage`, `navigatePage`...) | Outils VS Code / Copilot | **Oui** pour lire, naviguer et extraire. `screenshotPage` : **partiel** (image de la mise en page texte, pas un rendu Chrome). |

## Ce que Lightpanda supporte (sources : README et docs officielles, recherche web)
- Parle le protocole CDP : Puppeteer se connecte via `browserWSEndpoint`, Playwright via `connectOverCDP` (validé).
- Serveur MCP intégré : `lightpanda mcp` (stdio) ou `lightpanda mcp --port 9223` (HTTP, une session par client). Outils : `goto`, `markdown`, `evaluate`, `links`, `fill`, `press`, `search`.
- JavaScript via V8, DOM, cookies, en-têtes, proxy, interception réseau, `--obey-robots`, bloqueur de pubs.
- Sortie texte : `--dump markdown` et `--dump structured_data`, plus `--dump png` (vérifié : image générée).
- Installation : Docker (`lightpanda/browser`, port 9222) ou binaire Linux/macOS. **Windows : WSL2 obligatoire**, WSL redirige `localhost:9222`.
- Télémétrie activée par défaut : désactiver avec `LIGHTPANDA_DISABLE_TELEMETRY=true`.
- Projet jeune (écrit en Zig, moteur propre et non Chromium) : les écarts de compatibilité sont probables. D'où la nécessité d'un test de fumée avant adoption.

## Mise en place par session IA (réalisée sur ce poste)
Installation une seule fois, puis configuration par outil :
1. **Installer Lightpanda dans WSL** (binaire `nightly` dans `~/.local/bin/lightpanda`). Vérifier : `lightpanda fetch --dump markdown https://example.com`.
2. **Copilot CLI** : entrée `lightpanda` dans `C:\Users\jeanmarie.parent\.copilot\mcp-config.json`. Commande : `wsl -d Ubuntu -- /home/jeanmarieparent/.local/bin/lightpanda mcp` (stdio).
3. **VS Code** : entrée `lightpanda` dans `C:\Users\jeanmarie.parent\AppData\Roaming\Code\User\mcp.json` (clé `servers`, et non `settings.json`).
4. **Claude Code** : hors périmètre retenu (Copilot CLI + VS Code uniquement).
5. **Ne pas** ajouter la config personnelle au `.mcp.json` du dépôt : le chemin WSL et la télémétrie sont propres à chaque poste.
6. Règle d'usage documentée dans `.github/copilot-instructions.md` : Lightpanda pour lire et extraire, Chrome pour tout ce qui nécessite des pixels ou la mise en page.

## Étapes d'exécution
1. Installer Lightpanda dans WSL et vérifier `fetch --dump markdown` : fait.
2. Test de faisabilité : Playwright et Puppeteer connectés à Lightpanda, `screenshot`, `getBoundingClientRect` : fait (CDP OK, mise en page KO).
3. Entrée MCP dans la config Copilot CLI, puis dans VS Code : fait.
4. Test de fumée : `goto` puis `markdown` via MCP stdio : fait au niveau transport. Chargement dans une session IA réelle : à vérifier après redémarrage.
5. Documenter la règle d'usage : fait dans `.github/copilot-instructions.md`.
6. Aucun changement dans `apps/` ni `docker/` : Chrome reste requis pour HyperFrames, Playwright et l'extension.

## Hypothèses et points ouverts
- Le dépôt impose de versionner les plans dans `docs/superpowers/plans/AAAA-MM-JJ-<sujet>.md`. Ce plan est commité avec la règle d'usage.
- Périmètre d'adoption (décidé) : Copilot CLI + VS Code.
- Transport (décidé) : stdio via WSL (simple, par session).
- Télémétrie (décidé) : laissée activée, comme choisi par l'utilisateur.

## Résultats des tests (exécutés)
- Installation WSL (Ubuntu 26.04, x86_64, glibc 2.43) : binaire `nightly` dans `~/.local/bin/lightpanda`, `version` OK.
- `fetch --dump markdown` : OK. `fetch --dump png` : OK, image générée.
- MCP stdio depuis Windows (`wsl ... lightpanda mcp`) : `initialize`, `tools/list` (23 outils dont `goto`, `markdown`, `screenshot`, `evaluate`), `goto` et `markdown` OK.
- CDP (`lightpanda serve`) : Playwright `connectOverCDP` OK (navigation, `title`, `evaluate`, `screenshot`). Puppeteer `connect` OK (navigation, `screenshot`).
- **Mise en page CSS : KO.** Tailles correctes, mais `gap`, `padding` et `position:absolute` ignorés (positions fausses de 23 à 400 px). Blocage pour la mesure des zones SparkGen : Chrome reste requis.
- Non vérifié : chargement du MCP dans une session Copilot ou VS Code réelle (nécessite un redémarrage de session).

## Risques
- Pas de rendu fidèle : toute tâche visuelle ou de mise en page reste sur Chrome.
- Écarts de compatibilité JavaScript : une page qui dépend de la mise en page échouera silencieusement.
- Maintenance : une installation WSL par poste, à mettre à jour (`nightly`).
- Projet jeune (Zig, moteur propre) : versions nightly qui changent.
