# TeamSparkStudio : API + front + rendu vidéo, sur l'image de base commune (docker/base.Dockerfile).
# Build depuis la racine du dépôt :
#   docker build -f docker/base.Dockerfile -t teamspark-base docker
#   docker build -f apps/studio/Dockerfile -t teamspark-studio .
ARG BASE_IMAGE=teamspark-base
FROM ${BASE_IMAGE}

# Spécifique à Studio : conversion des documents (LibreOffice, Poppler : pdftotext et pdftoppm) et dézippage.
ENV DEBIAN_FRONTEND=noninteractive
# LibreOffice 7.4 (bookworm) plante sur certains .pptx ; la version des backports les convertit.
RUN echo "deb http://deb.debian.org/debian bookworm-backports main" > /etc/apt/sources.list.d/backports.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends -t bookworm-backports libreoffice-impress \
 && apt-get install -y --no-install-recommends unzip poppler-utils \
 && rm -rf /var/lib/apt/lists/*

# HOME=/root pour les étapes root : l'image de base fixe HOME pour l'utilisateur `sparks`, dont le cache npm ne doit pas appartenir à root.
COPY package.json package-lock.json ./
COPY apps/teamspark/package.json apps/teamspark/
COPY apps/studio/package.json apps/studio/
COPY apps/extension/package.json apps/extension/
COPY apps/sparkgen/package.json apps/sparkgen/
COPY apps/sparks/package.json apps/sparks/
COPY packages/auth/package.json packages/auth/
COPY packages/ui/package.json packages/ui/
COPY vendor vendor
RUN HOME=/root npm ci

COPY packages packages
COPY apps/teamspark/scripts apps/teamspark/scripts
COPY apps/studio apps/studio
COPY apps/extension apps/extension
ARG GIT_SHA=dev
RUN HOME=/root npm run studio:build && HOME=/root npm run extension:build

USER sparks
ENV NODE_ENV=production \
    PORT=3001 \
    STUDIO_JOBS_DIR=/data/jobs \
    STUDIO_SKILLS_DIR=/home/sparks/.agents/skills \
    GIT_CLONE_PROTECTION_ACTIVE=0

# Mêmes skills qu'en local : spark-gen, /brag et les skills Hyperframes (déjà dans l'image de base). Épingler les versions via les dépôts si besoin.
RUN npx --yes skills add https://github.com/jm-parent/Spark-Skills --skill spark-gen -g -y --copy -a '*'
RUN npx --yes skills add https://github.com/latent-spaces/brag --skill brag -g -y --copy -a '*'
RUN test -f "$STUDIO_SKILLS_DIR/spark-gen/SKILL.md" && test -f "$STUDIO_SKILLS_DIR/brag/SKILL.md" && test -f "$STUDIO_SKILLS_DIR/hyperframes/SKILL.md"

EXPOSE 3001
CMD ["node", "apps/studio/server/index.mjs"]
