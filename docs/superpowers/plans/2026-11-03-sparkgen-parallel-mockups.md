# SparkGen : maquettes générées en parallèle

Date : 2026-11-03

## Objectif

Quand la création des maquettes est lancée (bouton de la timeline, ou régénération de toutes les maquettes), toutes les scènes sont générées en même temps au lieu d'une après l'autre.

## Décisions

- **Déclencheur** : `mode: 'mockups'` (route `POST /jobs/:id/mockups/regenerate`). Le changement est dans le worker, donc il vaut pour tous les appelants de ce mode. La régénération d'une seule scène (`mode: 'scene'`) ne change pas.
- **Concurrence bornée** : `MOCKUP_CONCURRENCY = 4` scènes à la fois (pool de 4 « voies » dans `produceMockups`). Borne la charge sur l'API et évite les limites de débit.
- **Une session SDK par appel simultané** : aujourd'hui une seule session et une seule variable `step` sont partagées. Deux appels en même temps mélangeraient les événements d'usage (libellés `scene-N`) et partageraient une conversation. `createSdkAsk` gère donc une pool : une session est prise pour chaque appel, puis rendue si l'appel réussit. Une session en échec ou en timeout est fermée (elle peut encore travailler). Les sessions libres sont réutilisées, donc un appel seul (plan, réparation du plan) garde la même conversation qu'avant.
- **Isolation des erreurs** : inchangée. Une scène en échec perd sa maquette (`html` supprimé) et émet un avertissement ; les autres continuent.
- **Écriture** : `saveMockups` reste synchrone, donc les écritures concurrentes ne s'entrelacent pas dans la boucle d'événements.
- **Délai du worker** : `WORKER_TIMEOUT_MS` (20 min) inchangé ; le parallèle ne fait que raccourcir la durée.

## Étapes

1. [x] `produceMockups` : pool de voies, `MOCKUP_CONCURRENCY`.
2. [x] `createSdkAsk` : pool de sessions, usage étiqueté par appel.
3. [x] Test : chevauchement réel (pic = `MOCKUP_CONCURRENCY`, avec 6 scènes).
4. [x] Commentaires `index.mjs` et `docs/architecture.md` mis à jour.
5. [ ] Vérification réelle avec le CLI Copilot (non couvert par les tests : la pool SDK n'est testée qu'à la syntaxe).

## Hors périmètre

- Génération de la vidéo (rendu) : inchangée.
- Limite de concurrence configurable par variable d'environnement : non ajoutée (constante suffisante).
