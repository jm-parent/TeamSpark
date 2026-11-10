#!/usr/bin/env bash
# Crée ou met à jour les Container Apps Sparks d'un environnement (idempotent).
#
#   infra/provision.sh dev            # teamspark-sparks-dev, -studio-dev, -sparkgen-dev, -wake-dev
#   infra/provision.sh prod           # crée teamspark-sparks et teamspark-wake ; ne touche pas à Studio et Gen en production
#   CUTOVER=1 infra/provision.sh prod # bascule Studio et Gen de prod derrière Sparks (voir docs/release.md)
#
# Variables requises : SESSION_SECRET, GITHUB_CLIENT_ID et GITHUB_CLIENT_SECRET (pour Sparks), ces deux
# dernières venant de l'application OAuth GitHub propre à l'environnement (une application OAuth n'a qu'une URL de callback).
# WAKE_GITHUB_TOKEN : jeton GitHub (Copilot) que Wake utilise pour générer, dans les deux environnements ; stocké en secret de Container App.
# Optionnelle : HISTORY_URL, pour isoler l'historique de dev dans un autre container Blob.
# Prérequis : `az login` avec le droit de créer des apps et des attributions de rôles.
set -euo pipefail

# Sous WSL, az est le az.exe de Windows : ses lignes se terminent par CRLF, ce qui corromprait les valeurs lues.
az() { command az "$@" | tr -d '\r'; }

ENVIRONMENT="${1:?Usage: $0 dev|prod}"
RG=jeanmarie.parent_rg-00
CAE=teamspark-env
ACR=teamsparkacr
STORAGE=teamsparkstudio
FOUNDRY=teamspark-foundry

case "$ENVIRONMENT" in
  dev) SUFFIX=-dev ;;
  prod) SUFFIX= ;;
  *) echo "Environnement inconnu : $ENVIRONMENT" >&2; exit 1 ;;
esac
: "${SESSION_SECRET:?SESSION_SECRET requis (au moins 32 caractères aléatoires)}"
: "${WAKE_GITHUB_TOKEN:?WAKE_GITHUB_TOKEN requis (jeton GitHub avec accès Copilot)}"

SPARKS="teamspark-sparks$SUFFIX"
STUDIO="teamspark-studio$SUFFIX"
GEN="teamspark-sparkgen$SUFFIX"
WAKE="teamspark-wake$SUFFIX"
# Consommation StoryBoard : un conteneur par environnement, pour ne pas mêler dev et production.
USAGE_CONTAINER="sparkgen-usage$SUFFIX"
HISTORY_CONTAINER="sparkgen-history$SUFFIX"
DOMAIN=$(az containerapp env show -g "$RG" -n "$CAE" --query properties.defaultDomain -o tsv)
SPARKS_URL="https://$SPARKS.$DOMAIN"
exists() { az containerapp show -g "$RG" -n "$1" >/dev/null 2>&1; }

# Crée l'app avec une image publique et l'identité système, lui donne AcrPull ; l'image réelle arrive par le déploiement.
ensure_app() { # nom cpu mémoire min max
  exists "$1" && return
  echo "Création de $1"
  az containerapp create -g "$RG" -n "$1" --environment "$CAE" \
    --image mcr.microsoft.com/k8se/quickstart:latest --target-port 80 --ingress internal \
    --cpu "$2" --memory "$3" --min-replicas "$4" --max-replicas "$5" --system-assigned -o none
  local principal
  principal=$(az containerapp show -g "$RG" -n "$1" --query identity.principalId -o tsv)
  az role assignment create --assignee-object-id "$principal" --assignee-principal-type ServicePrincipal \
    --role AcrPull --scope "$(az acr show -n "$ACR" --query id -o tsv)" -o none
  az containerapp registry set -g "$RG" -n "$1" --server "$ACR.azurecr.io" --identity system -o none
}

grant() { # nom rôle scope
  local principal
  principal=$(az containerapp show -g "$RG" -n "$1" --query identity.principalId -o tsv)
  az role assignment create --assignee-object-id "$principal" --assignee-principal-type ServicePrincipal \
    --role "$2" --scope "$3" -o none 2>/dev/null || true
}

prod_env() { # variable lue sur Studio de production (données partagées entre dev et prod)
  az containerapp show -g "$RG" -n teamspark-studio \
    --query "properties.template.containers[0].env[?name=='$1'].value | [0]" -o tsv
}

configure_sparks() {
  : "${GITHUB_CLIENT_ID:?GITHUB_CLIENT_ID requis}" "${GITHUB_CLIENT_SECRET:?GITHUB_CLIENT_SECRET requis}"
  az containerapp ingress update -g "$RG" -n "$SPARKS" --type external --target-port 3000 -o none
  az containerapp secret set -g "$RG" -n "$SPARKS" \
    --secrets "session-secret=$SESSION_SECRET" "github-client-secret=$GITHUB_CLIENT_SECRET" -o none
  az containerapp update -g "$RG" -n "$SPARKS" --set-env-vars \
    PORT=3000 "PUBLIC_URL=$SPARKS_URL" "GITHUB_CLIENT_ID=$GITHUB_CLIENT_ID" \
    GITHUB_CLIENT_SECRET=secretref:github-client-secret SESSION_SECRET=secretref:session-secret \
    "STUDIO_URL=https://$STUDIO.internal.$DOMAIN" "GEN_URL=https://$GEN.internal.$DOMAIN" -o none
}

configure_studio() {
  az containerapp ingress update -g "$RG" -n "$STUDIO" --type internal --target-port 3001 -o none
  az containerapp secret set -g "$RG" -n "$STUDIO" --secrets "session-secret=$SESSION_SECRET" -o none
  # Données partagées avec la production : mêmes Blob, même allowlist Foundry, mêmes administrateurs.
  az containerapp update -g "$RG" -n "$STUDIO" --set-env-vars \
    PORT=3001 SESSION_SECRET=secretref:session-secret "PUBLIC_URL=$SPARKS_URL" \
    "STUDIO_MODEL=$(prod_env STUDIO_MODEL)" "FOUNDRY_ENDPOINT=$(prod_env FOUNDRY_ENDPOINT)" \
    "STUDIO_ADMINS=$(prod_env STUDIO_ADMINS)" "FOUNDRY_ALLOWLIST_URL=$(prod_env FOUNDRY_ALLOWLIST_URL)" \
    "STUDIO_HISTORY_URL=${HISTORY_URL:-$(prod_env STUDIO_HISTORY_URL)}" -o none
  # Plus d'identifiants OAuth dans Studio : seul Sparks se connecte à GitHub.
  az containerapp update -g "$RG" -n "$STUDIO" --remove-env-vars GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET -o none 2>/dev/null || true
  az containerapp secret remove -g "$RG" -n "$STUDIO" --secret-names github-client-secret -o none 2>/dev/null || true
}

configure_gen() {
  az containerapp ingress update -g "$RG" -n "$GEN" --type internal --target-port 3002 -o none
  az containerapp secret set -g "$RG" -n "$GEN" --secrets "session-secret=$SESSION_SECRET" -o none
  az containerapp update -g "$RG" -n "$GEN" --set-env-vars \
    SPARKGEN_PORT=3002 NODE_ENV=production SESSION_SECRET=secretref:session-secret \
    "SPARKGEN_USAGE_URL=https://$STORAGE.blob.core.windows.net/$USAGE_CONTAINER" \
    "SPARKGEN_HISTORY_URL=https://$STORAGE.blob.core.windows.net/$HISTORY_CONTAINER" \
    "STUDIO_ADMINS=$(prod_env STUDIO_ADMINS)" -o none
  az containerapp update -g "$RG" -n "$GEN" --remove-env-vars GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET PUBLIC_URL -o none 2>/dev/null || true
  az containerapp secret remove -g "$RG" -n "$GEN" --secret-names github-client-secret -o none 2>/dev/null || true
}

configure_wake() {
  az containerapp ingress update -g "$RG" -n "$WAKE" --type internal --target-port 3003 -o none
  az containerapp secret set -g "$RG" -n "$WAKE" --secrets "wake-github-token=$WAKE_GITHUB_TOKEN" "session-secret=$SESSION_SECRET" -o none
  # Même secret de session que Sparks (la session est scellée par le gateway) ; administrateurs pour la page Statistiques.
  az containerapp update -g "$RG" -n "$WAKE" --set-env-vars \
    WAKE_PORT=3003 WAKE_GITHUB_TOKEN=secretref:wake-github-token SESSION_SECRET=secretref:session-secret \
    "STUDIO_ADMINS=$(prod_env STUDIO_ADMINS)" -o none
  # Sparks relaie /wake vers Wake ; l'accès passe par la session du gateway.
  az containerapp update -g "$RG" -n "$SPARKS" --set-env-vars "WAKE_URL=https://$WAKE.internal.$DOMAIN" -o none
}

ensure_app "$SPARKS" 0.25 0.5Gi 0 1
configure_sparks

# Wake est nouveau en production : pas de bascule à faire, il est créé dans les deux environnements.
# Un job dure jusqu'à 25 min et tient en mémoire : une réplique minimale évite de l'interrompre.
  # Wake dev : min 0 (cold start), historique sur partage Azure Files. Prod : min 1 jusqu'à la mise en place du volume.
  ensure_app "$WAKE" 2 4Gi 1 1
  configure_wake
  if [ "$ENVIRONMENT" = dev ]; then
    az containerapp update -g "$RG" -n "$WAKE" --min-replicas 0 -o none
  fi

if [ "$ENVIRONMENT" = dev ] || [ "${CUTOVER:-0}" = 1 ]; then
  if [ "$ENVIRONMENT" = dev ]; then
    ensure_app "$STUDIO" 1 2Gi 0 1
    ensure_app "$GEN" 1 2Gi 0 1
    grant "$STUDIO" "Storage Blob Data Contributor" "$(az storage account show -n "$STORAGE" --query id -o tsv)"
    grant "$STUDIO" "Cognitive Services OpenAI User" "$(az resource list --name "$FOUNDRY" --query '[0].id' -o tsv)"
  fi
  configure_studio
  configure_gen
  # Consommation StoryBoard (archive de jobs) : écriture par identité managée, pas de clé.
  grant "$GEN" "Storage Blob Data Contributor" "$(az storage account show -n "$STORAGE" --query id -o tsv)"
  az storage container create --account-name "$STORAGE" --name "$USAGE_CONTAINER" --auth-mode login -o none
  az storage container create --account-name "$STORAGE" --name "$HISTORY_CONTAINER" --auth-mode login -o none
else
  echo "Production : Studio et Gen inchangés (CUTOVER=1 pour les basculer derrière Sparks)."
fi

cat <<EOF

Environnement $ENVIRONMENT prêt.
  Sparks : $SPARKS_URL
  Callback de l'application OAuth GitHub : $SPARKS_URL/auth/callback
  Variable à créer dans l'environnement GitHub : SPARKS_URL=$SPARKS_URL
EOF
