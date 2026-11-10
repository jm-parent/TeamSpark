# Audit des coûts Azure (dev + prod)

Date : 2026-11-10. Groupe : `jeanmarie.parent_rg-00` (abonnement Lyon - EN - Apps & Innovation - 00), région westeurope.
Périmètre : lecture seule. Aucune ressource modifiée.

## 1. Synthèse

- Coût réel des 30 derniers jours (11 oct. - 10 nov.) : **≈ 74 €**. Ce total est faussé à la baisse : Wake dev n'existe que depuis le 4 nov. et Wake prod depuis le 9 nov.
- Coût **récurrent estimé** avec la configuration actuelle (dernier rythme journalier × 30) : **≈ 170 €/mois**.
- Deux postes fixes pèsent à eux seuls environ 80 % du total :
  1. **Wake** (dev et prod) : 2 vCPU / 4 Gi en `min 1`, soit ≈ 56 €/mois chacun.
  2. **StoryBoard prod** (`teamspark-sparkgen`) : 1 vCPU / 2 Gi en `min 1`, soit ≈ 28 €/mois. Ce réglage n'est pas dans le dépôt.
- Troisième poste : **le registre `teamsparkacr`** (≈ 22 €/mois), dont 11 € de stockage d'images jamais purgées.

## 2. Inventaire mesuré

### Container Apps (environnement `teamspark-env`)

| Application | Ingress | min / max | vCPU / Mémoire | Créée le | Coût 30 j | Rythme (dernier jour plein) |
|---|---|---|---|---|---|---|
| teamspark-wake | interne | **1** / 1 | 2 / 4 Gi | 9 nov. | 1,79 € (2 j) | ≈ 1,9 €/j attendu |
| teamspark-wake-dev | interne | **1** / 1 | 2 / 4 Gi | 4 nov. | 11,18 € (7 j) | ≈ 1,9 €/j |
| teamspark-sparkgen | interne | **1** / 1 | 1 / 2 Gi | 16 oct. | 22,81 € | ≈ 0,93 €/j |
| teamspark-sparkgen-dev | interne | 0 / 1 | 1 / 2 Gi | 16 oct. | 3,91 € | actif seulement |
| teamspark-studio | interne | 0 / 1 | 1 / 2 Gi | 2 oct. | 4,03 € | actif seulement |
| teamspark-studio-dev | interne | 0 / 1 | 1 / 2 Gi | 16 oct. | 4,57 € | actif seulement |
| teamspark-sparks | externe | 0 / 1 | 0,25 / 0,5 Gi | 16 oct. | 0,38 € | négligeable |
| teamspark-sparks-dev | externe | 0 / 1 | 0,25 / 0,5 Gi | 16 oct. | 1,55 € | négligeable |

### Autres ressources

| Ressource | Configuration | Coût 30 j | Commentaire |
|---|---|---|---|
| teamsparkacr | **Basic**, rétention **désactivée** | **23,33 €** | Stockage 11,44 € · builds (vCPU de tâche) 7,41 € · SKU 4,47 €. 278 tags : sparkgen 118, studio 109, sparks 27, wake 20, base 4. |
| teamsparkstudio | StorageV2, Standard LRS, Hot | 0,05 € | Règles `sessions-7j` (active) et `drafts-31j` (active, sans jour affiché : à vérifier). |
| teamspark-foundry | AIServices S0, modèle `gpt-6-luna` (capacité 400) | 0,13 € | Coût au token, usage encore faible. |
| teamspark-logs | Log Analytics | 0,01 € | Négligeable. |
| teamspark (SWA portail) | Free | 0 € | Rien à faire. |
| teamspark-env | Environnement Container Apps | inclus | Pas de ligne de coût propre. |

## 3. Cohérence dépôt / réel

| Point | Dépôt (`infra/provision.sh`) | Réel | Écart |
|---|---|---|---|
| Wake dev | min 1 | min 1 | conforme |
| Wake prod | min 1 | min 1 | conforme (créée le 9 nov.) |
| Sparks prod | min 0 | min 0 | conforme, mais déjà déployée alors que `docs/release.md` la dit non basculée |
| StoryBoard dev | min 0 | min 0 | conforme |
| **StoryBoard prod** | **non géré** (créé hors script) | **min 1** | **écart : réglage non versionné, ≈ 28 €/mois** |
| Rétention ACR | non définie | désactivée | cf. levier 4 |

## 4. Points d'attention techniques

- **Wake ne peut pas passer à zéro sans précaution.** Les jobs sont stockés dans une `Map` en mémoire (`apps/wake/server/jobs.mjs`). Un scale-to-zero pendant un job le perdrait. Un job dure jusqu'à 25 min.
- **Politique de rétention ACR** : la règle native n'est pas utilisable sur Basic (statut `disabled`). Il faut une tâche de purge (`acr purge`). À valider sur Basic avant d'annoncer une économie.
- **Projection** : les chiffres mensuels reposent sur le rythme des derniers jours. Ils ne tiennent pas compte d'un changement de trafic.

## 5. Leviers classés

Économies estimées sur la base du rythme actuel (≈ 170 €/mois).

| # | Levier | Économie estimée | Risque | Décision |
|---|---|---|---|---|
| 1 | **StoryBoard prod `min 1` → 0** (aligner sur le dépôt) | **≈ 28 €/mois** | Premier appel lent (démarrage du conteneur). Risque faible, cohérent avec le dev. | À valider (vérifier qu'il n'est pas voulu) |
| 2 | **Wake dev : horaires de disponibilité** (min 1 en journée ouvrée, 0 le soir et le week-end) | **≈ 37 €/mois** | Cold start le matin. Jobs en cours à l'arrêt : planifier hors des heures de job. | À valider |
| 3 | Wake dev `min 0` complet | ≈ 56 €/mois | Jobs perdus si le conteneur s'arrête. Requiert la persistance des jobs. | Non recommandé sans persistance |
| 4 | **Purge ACR** : conserver les N derniers tags par dépôt + purge des non-taggés | **≈ 8 à 10 €/mois** | Rollback vers une ancienne image impossible au-delà de N. | À valider (N à choisir, ex. 5) |
| 5 | **Builds ACR** : ne construire que les apps modifiées, réutiliser le cache de la base | ≈ 3 €/mois | Faible. Vérifier les filtres de `deploy-app.yml` avant de conclure. | À confirmer après contrôle des filtres |
| 6 | Wake prod `min 1` | ≈ 56 €/mois | Dépend de l'usage réel de prod (non encore basculée). | À arbitrer après le cutover |
| 7 | SKU ACR Basic | 0 (pas moins cher) | Standard/Premium plus chers | Rien à faire |

**Première vague recommandée (leviers 1, 2, 4, 5) : ≈ 75 à 80 €/mois, soit environ 45 % du coût courant.**
Le levier 6 double l'économie si prod n'a pas besoin d'être disponible en permanence.

## 6. Ce qui reste à faire

- [ ] Valider chaque levier (aucune modification d'infra sans accord écrit).
- [ ] Vérifier pourquoi StoryBoard prod est en `min 1` (volontaire ou oubli).
- [ ] Vérifier la règle `drafts-31j` (pas de jour de suppression affiché).
- [ ] Vérifier les filtres de `deploy-app.yml` pour le levier 5.
- [ ] Mettre `provision.sh` à jour avec les réglages réellement appliqués en prod.
- [ ] Recalculer après une semaine d'application.

## 7. Méthode

- `az containerapp list`, `az acr show`, `az acr repository show-tags`, `az storage account management-policy show`, `az cognitiveservices account deployment list`, `az staticwebapp list`, lecture seule.
- Coût : API Cost Management (`ActualCost`) au scope du groupe de ressources, par ressource, par compteur et par jour.
- Limite : l'API au scope abonnement renvoie une erreur RBAC. Le scope groupe fonctionne. L'API est aussi limitée en débit (429).
