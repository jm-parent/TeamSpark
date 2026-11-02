# Partage du graphe et du plan avec l'équipe

## Problème
Le plan de session est personnel et hors dépôt : l'équipe ne le voit pas. Le graphe graphify doit aussi être partagé pour que chacun parte de la même carte du code.

## Approche
- Partage du graphe par git (pas l'offre hébergée, qui envoie le code à un tiers).
- Seul `graphify-out/graph.json` est versionné. Le reste de `graphify-out/` reste local.
- Pilote de fusion `graph.json` (union des nœuds et arêtes) : fusion sans conflit entre branches.
- Hook pre-commit partagé dans `.githooks/` : reconstruit le graphe et l'ajoute au commit.
- Plan partagé dans ce dossier, mis à jour à chaque évolution (règle dans `.github/copilot-instructions.md`).

## Fichiers modifiés
- `.gitignore` : `graphify-out/*` puis `!graphify-out/graph.json`.
- `.gitattributes` : `graphify-out/graph.json merge=graphify linguist-generated=true -diff`.
- `.githooks/pre-commit` : rebuild et stage de `graph.json`.
- `.github/copilot-instructions.md` : règle de mise à jour du plan.
- `graphify-out/graph.json` : graphe initial.

## Mise en place par clone (non versionnée)
Le pilote de fusion vit dans la config git locale. Dans chaque clone :

```bash
git config core.hooksPath .githooks
git config merge.graphify.name "graphify graph.json union merge"
git config merge.graphify.driver "\"<python de graphify>\" -m graphify merge-driver %O %A %B"
```

`<python de graphify>` est le Python de l'environnement `uv tool` de graphifyy. Sous Windows, le shebang n'est pas lisible depuis `graphify.exe`.

Installer graphifyy : `uv tool install graphifyy` (version ≥ 0.9.86).

## Points de vigilance
- Relire les noms et chemins du graphe avant chaque commit initial (contrôle fait : aucun secret détecté).
- En CI, installer graphify ou définir `GRAPHIFY_SKIP_HOOK=1`.
- Après un `git pull`, relancer `graphify update .` (le hook ne se déclenche pas sur la fusion).
- `graphify extract . --code-only` mentionné dans la doc n'existe pas en 0.9.100 : `graphify update .` (sans LLM) est utilisé.

## Suivi
Les étapes sont suivies dans la session (todos `team-*`).
