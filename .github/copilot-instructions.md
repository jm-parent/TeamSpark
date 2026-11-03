# Instructions Copilot pour TeamSpark

## Plans de travail partagés
- Pour toute tâche planifiée, écrire le plan dans `docs/superpowers/plans/AAAA-MM-JJ-<sujet>.md` (date du jour, sujet en kebab-case).
- Mettre ce fichier à jour à chaque évolution du plan (nouvelle étape, décision, changement d'approche), pour que l'équipe voie le même état.
- Committer le plan avec le changement de code qu'il décrit.

## Navigateur : Chrome ou Lightpanda
- Pour lire une page, extraire son contenu (markdown, liens, données structurées) ou naviguer de façon scriptée, utiliser le serveur MCP `lightpanda` si disponible (`goto`, `markdown`, `links`, `evaluate`).
- Utiliser Chrome pour tout ce qui dépend de la mise en page ou des pixels : rendu vidéo HyperFrames, mesure des zones SparkGen (`getBoundingClientRect`), captures d'écran de validation, tests e2e, extension, parcours TestFlow.
- Le `screenshot` de Lightpanda rend la mise en page texte, pas un rendu Chrome : ne pas s'y fier pour valider un design.
- Mise en place Lightpanda : voir `docs/superpowers/plans/2026-11-03-lightpanda-browser-alternative.md`.

## Graphe de code
- Le graphe `graphify-out/graph.json` est versionné. Il est reconstruit par le hook pre-commit (`.githooks/`).
- Après un `git pull`, lancer `graphify update .`.
