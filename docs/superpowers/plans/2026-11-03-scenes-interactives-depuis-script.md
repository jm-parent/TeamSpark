# Scènes interactives détectées dans le script

Objectif : si le script décrit un choix pour le spectateur, ou une scène à deux sorties, le plan IA produit une scène `interactive` avec ses choix. Chaque choix pointe vers une scène du script quand le lien est explicite, sinon sa sortie reste vide (`cible: null`).

## Étapes

- [x] `prompts.mjs` : `buildPlanPrompt` explique le type `interactive`, les choix (2 à 4), la cible à reprendre du script ou `null`.
- [x] `prompts.mjs` : `buildImproveScriptPrompt` garde les choix explicites et nomme la scène d'arrivée de chaque option.
- [x] `worker.mjs` : `parsePlanReply` conserve `type` et `choix` ; une cible absente devient `null`.
- [x] Tests (`worker.test.mjs`) : plan avec scène interactive valide, cible absente → `null`, cible inconnue → nouvel essai, prompt de plan contient les règles.
- [x] Spec `2026-10-16-sparkgen-storyboard-design.md` : une phrase sur la détection depuis le script.

## Décisions

- Pas de nouvel endpoint ni de nouveau champ : on réutilise `type`, `choix[].libelle` et `choix[].cible` déjà validés par `storyboard.mjs`.
- Les liens ne sont jamais inventés : sans lien explicite dans le script, `cible: null`.
- Une cible inconnue passe par la validation existante et déclenche le nouvel essai avec les erreurs.
