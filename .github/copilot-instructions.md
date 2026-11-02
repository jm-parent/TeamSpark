# Instructions Copilot pour TeamSpark

## Plans de travail partagés
- Pour toute tâche planifiée, écrire le plan dans `docs/superpowers/plans/AAAA-MM-JJ-<sujet>.md` (date du jour, sujet en kebab-case).
- Mettre ce fichier à jour à chaque évolution du plan (nouvelle étape, décision, changement d'approche), pour que l'équipe voie le même état.
- Committer le plan avec le changement de code qu'il décrit.

## Graphe de code
- Le graphe `graphify-out/graph.json` est versionné. Il est reconstruit par le hook pre-commit (`.githooks/`).
- Après un `git pull`, lancer `graphify update .`.
