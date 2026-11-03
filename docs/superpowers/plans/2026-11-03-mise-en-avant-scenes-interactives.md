# Mise en avant des scènes interactives par « Améliorer avec l'IA »

Objectif : quand le bouton « Améliorer avec l'IA » reçoit un script, il repère les scènes où le spectateur doit choisir (choix explicite, scène à deux sorties, question qui gagne à être posée) et les écrit au format interactif, avec un libellé et une scène d'arrivée par choix. Sans scène d'arrivée connue, l'option reste « sans suite ». Le sujet et l'intention du script ne changent pas.

## Étapes

- [x] `prompts.mjs` : `SCRIPT_FORMAT` décrit la ligne d'une scène interactive (« interactive : question. Choix : « libellé » → Scène M ; … »).
- [x] `prompts.mjs` : `buildImproveScriptPrompt` remplace « n'invente aucun choix » par une règle d'usage : proposer un choix seulement s'il apporte quelque chose, sans inventer de lien, avec « sans suite » quand la cible manque.
- [x] Tests (`worker.test.mjs`) : le prompt d'amélioration contient le format interactif, la règle d'usage et « sans suite ».
- [x] Spec `2026-10-16-sparkgen-storyboard-design.md` : une phrase sur la mise en avant par l'amélioration.

## Décisions

- Pas de changement d'interface : le bouton appelle déjà `/script/improve`, le levier est le prompt.
- « Si utile » est traduit en critère : une scène devient interactive seulement si le choix apporte au message. Le modèle ne doit pas transformer toutes les scènes.
- Les liens restent explicites : une scène d'arrivée absente du script s'écrit « sans suite », le planificateur met alors `cible: null`.
- `templates.ts` n'est pas modifié : les modèles restent des scripts linéaires.
