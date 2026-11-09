# Environnements et mise en production

Deux environnements Azure et un seul artefact : l'image construite en dev est celle qui part en production, sans reconstruction.

```mermaid
flowchart LR
  pr["Pull request"] -->|"ci.yml : tests + builds<br/>preview du portail (SWA)"| main["Merge sur main"]
  main -->|"deploy-dev.yml : build des images<br/>tag = sha du commit"| dev["Dev<br/>teamspark-*-dev"]
  dev -->|"validation manuelle en dev"| rel["GitHub Release vX.Y.Z"]
  rel -->|"release.yml : approbation 'production'<br/>promotion des mêmes images"| prod["Production<br/>teamspark-*"]
  rel -->|"build + SWA"| portal["Portail TeamSpark"]
```

| | Dev | Production |
|---|---|---|
| Container Apps | `teamspark-sparks-dev`, `teamspark-studio-dev`, `teamspark-sparkgen-dev`, `teamspark-wake-dev` | `teamspark-sparks`, `teamspark-studio`, `teamspark-sparkgen`, `teamspark-wake` |
| Déclencheur | chaque merge sur `main` | publication d'une GitHub Release `vX.Y.Z` |
| Validation | aucune (la PR a passé la CI) | approbation manuelle (environnement GitHub `production`) |
| Image | construite dans ACR, tag = sha | la même, promue (aucun build) |
| Portail | preview par pull request | build et déploiement SWA à la release |
| Application OAuth GitHub | propre à dev (callback `https://teamspark-sparks-dev.<domaine>/auth/callback`) | celle de prod |
| Données | partagées avec la prod : mêmes Blob (historique, statistiques, succès), même allowlist Foundry, mêmes administrateurs | |

Les données de dev étant celles de la production, les tests en dev écrivent dans l'historique et les statistiques réels. Pour isoler l'historique, définir `HISTORY_URL` (un autre container Blob) en lançant `infra/provision.sh dev`.

## Au quotidien

1. Ouvrir une pull request : `ci.yml` exécute les tests et les builds. Protéger `main` en exigeant ce contrôle, car `deploy-dev.yml` suppose un `main` vert.
2. Merger : `deploy-dev.yml` construit et déploie en dev uniquement les apps touchées (filtres dans `.github/filters.yml`). Un test de fumée vérifie ensuite `<sparks dev>/healthz`, `/studio/`, `/gen/` ou `/wake/` (401 sans session, comme Gen).
3. Tester en dev sur `https://teamspark-sparks-dev.<domaine>`.
4. Quand le dev est bon, publier la release (le commit ciblé doit être sur `main`) :

   ```sh
   gh release create v1.4.0 --target main --generate-notes
   ```

5. Approuver le déploiement dans l'onglet Actions (« Review deployments »). Pour chaque app, `release.yml` retient la dernière image construite en dev à ce commit ou avant, et ne redéploie que si elle diffère de celle qui tourne en production. Studio et Gen restent donc déployables indépendamment.

Tout commit de `main` peut être publié. Si une app n'a pas changé depuis la release précédente, elle n'est pas redéployée, ce qui évite de redémarrer Gen (ses jobs en cours sont en mémoire).

## Retour arrière

Lancer à la main le workflow **Release** (`workflow_dispatch`) avec l'ancien tag. Les images de cette version existent toujours dans ACR : elles sont redéployées après approbation.

## Wake en production (première mise en service)

Wake n'a pas de bascule : `infra/provision.sh prod` (sans `CUTOVER`) crée `teamspark-wake` (interne, 2 vCPU, 4 Gio, une réplique minimale) et pose `WAKE_URL` sur Sparks. Il faut `SESSION_SECRET` (la valeur déjà en production, sinon les sessions tombent), `WAKE_GITHUB_TOKEN`, et les identifiants OAuth de production.

Ensuite, déployer Wake : `gh workflow run release.yml -f tag=vX.Y.Z` (tag déjà publié sur `main`). Seul Wake est redéployé si les autres images n'ont pas changé. L'approbation de l'environnement `production` est demandée dans l'onglet Actions.

## Mise en place (une fois)

1. **Environnements GitHub** `dev` (sans règle) et `production` (reviewers requis, si le plan GitHub du dépôt le permet : sinon l'API répond 422 et la prod se déploie sans approbation). L'environnement `Production` existant peut être réutilisé.

   ```sh
   gh api -X PUT repos/jm-parent/TeamSpark/environments/dev
   gh api -X PUT repos/jm-parent/TeamSpark/environments/production \
     -f "reviewers[][type]=User" -F "reviewers[][id]=$(gh api user --jq .id)"
   ```

2. **Identité Azure** : le login OIDC de `azure/login` se fait désormais sous l'environnement GitHub. Ajouter à l'application Entra utilisée (`AZURE_CLIENT_ID`) deux identifiants fédérés dont le sujet est `repo:jm-parent/TeamSpark:environment:dev` et `repo:jm-parent/TeamSpark:environment:production` (casse identique au nom de l'environnement). Les secrets `AZURE_*` et `AZURE_STATIC_WEB_APPS_API_TOKEN` restent des secrets du dépôt.
3. **Application OAuth GitHub de dev** : une application OAuth n'accepte qu'une URL de callback, donc dev ne peut pas réutiliser celle de production. La créer (Settings > Developer settings > OAuth Apps) avec le callback affiché par `provision.sh`.
4. **Créer l'infrastructure de dev** (`az login`, droits de création d'apps et d'attribution de rôles) :

   ```sh
   export SESSION_SECRET=$(openssl rand -hex 32)
   export GITHUB_CLIENT_ID=… GITHUB_CLIENT_SECRET=…   # application OAuth de dev
   infra/provision.sh dev
   ```

   Le script crée les quatre apps (ingress interne pour Studio, Gen et Wake, externe pour Sparks), donne `AcrPull` à leurs identités, `Storage Blob Data Contributor` et `Cognitive Services OpenAI User` à Studio, et copie la configuration Studio de production (modèle, Foundry, administrateurs, Blob). Wake reçoit `WAKE_GITHUB_TOKEN` (secret, obligatoire) : sans lui, les jobs échouent.
5. **Variable `SPARKS_URL`** dans chaque environnement GitHub (URL publique de Sparks, affichée par le script) : elle sert au test de fumée.
6. **Premier déploiement dev** : lancer **Deploy dev** à la main avec `all` coché, car les apps `-dev` n'ont pas encore d'image.
7. **Protection de branche** sur `main` : exiger le contrôle `CI / test`.

## Bascule unique de la production vers Sparks

La production actuelle (Studio et Gen en ingress public, chacun avec son OAuth) n'a pas encore le gateway. La bascule demande un court arrêt, à faire une fois après validation en dev :

1. Créer l'application OAuth de production de Sparks ou réutiliser celle de Studio, et mettre son callback à `https://teamspark-sparks.<domaine>/auth/callback`.
2. `infra/provision.sh prod` crée `teamspark-sparks` sans toucher à Studio et Gen. Variables : un `SESSION_SECRET` neuf, `GITHUB_CLIENT_ID` et `GITHUB_CLIENT_SECRET`.
3. Créer l'environnement/variable `SPARKS_URL` de `production`.
4. `CUTOVER=1 infra/provision.sh prod` passe Studio et Gen en ingress interne, retire leurs identifiants OAuth et règle `PUBLIC_URL` sur Sparks. Les anciennes URL publiques cessent de répondre et les images actuelles ne fonctionnent plus sans Sparks.
5. Publier immédiatement la première release : `release.yml` déploie Sparks et les nouvelles images de Studio et Gen. Sans cette étape, la production reste en panne.
6. Reconstruire l'extension de visite guidée avec `STUDIO_ORIGINS` = l'URL de Sparks, et la redistribuer.

## Fichiers

| Fichier | Rôle |
|---|---|
| `.github/workflows/ci.yml` | tests et builds sur chaque PR et chaque push sur `main` |
| `.github/workflows/deploy-dev.yml` | merge sur `main` → build et déploiement en dev |
| `.github/workflows/release.yml` | GitHub Release → promotion en production |
| `.github/workflows/deploy-app.yml` | déploiement d'une app dans un environnement (réutilisable) |
| `.github/workflows/azure-static-web-apps.yml` | preview du portail par pull request |
| `.github/filters.yml` | quelles apps chaque chemin modifié concerne |
| `infra/provision.sh` | création et configuration des Container Apps d'un environnement |
| `docker/base.Dockerfile` | image de base commune à Studio, Gen et Wake |
