# Wake en production

Date : 2026-11-09. Contexte : la release v1.3.0 est en production pour Sparks, Studio et SparkGen, mais pas pour Wake. Spec de Wake : `docs/superpowers/plans/2026-11-04-spark-wake.md`.

## Constats

- `.github/workflows/release.yml` n'a pas de job `wake` : rien ne déploie Wake en production.
- `infra/provision.sh prod` ne crée pas `teamspark-wake` : `ensure_app "$WAKE"` et `configure_wake` ne tournent qu'en dev.
- Sans `configure_wake`, Sparks de production n'a pas de `WAKE_URL` : son relais `/wake` tombe sur `localhost:3003` et échoue.
- `WAKE_GITHUB_TOKEN` n'est requis qu'en dev ; aucun secret de ce nom n'existe côté GitHub.
- `docs/release.md` dit que Wake n'a pas de production (lignes 16 et 65).

## Contraintes

- Ne pas basculer Studio ni Gen de production (pas de `CUTOVER`).
- `provision.sh prod` réécrit `SESSION_SECRET` : il faut passer la valeur actuelle de production, sinon toutes les sessions existantes tombent.
- Le jeton GitHub de Wake et les secrets OAuth ne sont jamais committés ; ils sont passés à l'exécution.
- Un événement `release` exécute le `release.yml` du commit tagué (v1.3.0 n'a pas le job `wake`). Le déploiement passe donc par `workflow_dispatch` sur `main` avec `tag=v1.3.0`, ou par une release v1.3.1.

## Tâches

### 1. Wake dans `infra/provision.sh` pour les deux environnements
- Rendre `WAKE_GITHUB_TOKEN` obligatoire aussi en prod (`: "${WAKE_GITHUB_TOKEN:?...}"` sans condition).
- Sortir `ensure_app "$WAKE" 2 4Gi 1 1` et `configure_wake` du bloc `dev || CUTOVER=1` : Wake est une app nouvelle, il n'y a rien à basculer.
- Mettre à jour l'en-tête d'usage (`prod` crée Sparks et Wake).
- Le bloc Studio/Gen ne change pas.
- Vérification : `bash -n infra/provision.sh`.

### 2. Job `wake` dans `.github/workflows/release.yml`
Ajouter après `sparkgen`, avec le même motif que les autres jobs :

```yaml
  wake:
    needs: prepare
    uses: ./.github/workflows/deploy-app.yml
    secrets: inherit
    with:
      app: wake
      environment: production
      sha: ${{ needs.prepare.outputs.sha }}
```

Vérification : parser le YAML, et vérifier que `deploy-app.yml` accepte `app: wake` (déjà vrai).

### 3. Documentation : `docs/release.md`
- Ligne 16 : ajouter `teamspark-wake` à la liste de production et retirer « Wake n'a pas encore de production ».
- Ligne 65 : décrire la création de Wake en prod et l'obligation de `WAKE_GITHUB_TOKEN`.
- Revoir la section des environnements si elle décrit Wake comme dev uniquement.

### 4. Plan de release v1.3.0
Cocher les étapes 2, 3 et 5 dans `docs/superpowers/plans/2026-11-09-release-v1-3-0.md`. Remplacer l'étape 6 par une note : déploiement lancé sans approbation, car l'environnement `production` n'a pas de reviewer.

### 5. Provisioning de production (opération, pas de commit)
Prérequis : `az login`, puis `bash infra/provision.sh prod` (Git Bash ou WSL) avec :
- `SESSION_SECRET` = valeur actuelle de production (lue dans le secret de Sparks prod) ;
- `WAKE_GITHUB_TOKEN` = jeton GitHub avec accès Copilot ;
- `GITHUB_CLIENT_ID` et `GITHUB_CLIENT_SECRET` = application OAuth de production.

Le script crée `teamspark-wake` (interne, 2 vCPU, 4 Gio, 1 réplique minimum) et pose `WAKE_URL` sur Sparks.

### 6. Déploiement de Wake en production
Après la tâche 5 (`deploy-app.yml` met à jour une app existante) :
- Option A : `gh workflow run release.yml -f tag=v1.3.0` sur `main`. Seul Wake est redéployé, car les autres images n'ont pas changé.
- Option B : publier une release v1.3.1 après merge.

### 7. Vérification
- `az containerapp show -g jeanmarie.parent_rg-00 -n teamspark-wake --query properties.provisioningState` vaut `Succeeded`, et l'image est celle attendue.
- `curl -s -o /dev/null -w "%{http_code}" <SPARKS_URL>/wake/` renvoie 401 sans session.
- `curl <SPARKS_URL>/healthz` renvoie 200.
- Test navigateur (Chrome) : connexion GitHub sur la production, ouverture de Wake, et un petit job de bout en bout.
- Logs : `az containerapp logs show` sur `teamspark-wake` si un job échoue.

### 8. Retour arrière
- Relancer `release.yml` avec l'ancien tag (les autres apps ne bougent pas).
- Retirer `WAKE_URL` de Sparks prod : `az containerapp update -n teamspark-sparks --remove-env-vars WAKE_URL`.

## Questions tranchées

1. Jeton `WAKE_GITHUB_TOKEN` de production : réutiliser celui de dev. Il est lu depuis le secret de l'app dev au provisioning, jamais écrit dans le dépôt ni dans le chat.
2. Reviewers sur l'environnement `production` : demandés, mais refusés par GitHub (HTTP 422, le plan de facturation du dépôt ne permet pas la règle « required reviewers »). Pas de porte d'approbation ; le déploiement prod reste une action manuelle (`gh workflow run`), à confirmer dans la session.
3. Chemin de déploiement : option A, `workflow_dispatch` sur `main` avec `tag=v1.3.0`. Pas de release v1.3.1.

## Exécution

Mode : dans la session, étape par étape.
