# TeamSparkStudio : API + front + rendu vidéo (Chrome headless + ffmpeg) dans un seul conteneur.
# Build depuis la racine du dépôt :  docker build -f apps/studio/Dockerfile -t teamspark-studio .
FROM node:24-bookworm-slim

# Chrome headless shell est téléchargé par `hyperframes browser ensure` ; on n'installe que ses bibliothèques système.
ENV DEBIAN_FRONTEND=noninteractive
# LibreOffice 7.4 (bookworm) plante sur certains .pptx ; la version des backports les convertit.
RUN echo "deb http://deb.debian.org/debian bookworm-backports main" > /etc/apt/sources.list.d/backports.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends -t bookworm-backports libreoffice-impress \
 && apt-get install -y --no-install-recommends \
    ffmpeg git unzip ca-certificates fontconfig fonts-liberation fonts-noto-color-emoji poppler-utils \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 \
    libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libxshmfence1 libx11-6 libxcb1 libxext6 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# CLI Hyperframes préinstallé et épinglé : les jobs l'appellent directement (`hyperframes …`), sans téléchargement npx ni décalage de version entre init, check et render.
ARG HYPERFRAMES_VERSION=0.8.152
RUN npm install -g hyperframes@${HYPERFRAMES_VERSION}
COPY package.json package-lock.json ./
COPY apps/teamspark/package.json apps/teamspark/
COPY apps/studio/package.json apps/studio/
COPY apps/extension/package.json apps/extension/
RUN npm ci

COPY apps/teamspark/scripts apps/teamspark/scripts
COPY apps/studio apps/studio
COPY apps/extension apps/extension
ARG GIT_SHA=dev
RUN npm run studio:build && npm run extension:build

# Les jobs tournent sous un utilisateur sans droits ; HOME porte les skills et le cache Chrome.
RUN useradd --create-home --uid 10001 studio && mkdir -p /data/jobs && chown -R studio /data
USER studio
ENV HOME=/home/studio \
    NODE_ENV=production \
    PORT=3001 \
    STUDIO_JOBS_DIR=/data/jobs \
    STUDIO_SKILLS_DIR=/home/studio/.agents/skills \
    HYPERFRAMES_NO_UPDATE_CHECK=1 \
    HYPERFRAMES_NO_TELEMETRY=1 \
    PRODUCER_LOW_MEMORY_MODE=1 \
    GIT_CLONE_PROTECTION_ACTIVE=0

# Mêmes skills qu'en local : spark-gen, /brag et les skills Hyperframes. Épingler les versions via les dépôts si besoin.
RUN npx --yes skills add https://github.com/jm-parent/Spark-Skills --skill spark-gen -g -y --copy -a '*'
RUN npx --yes skills add https://github.com/latent-spaces/brag --skill brag -g -y --copy -a '*'
RUN hyperframes skills update
RUN timeout 300 hyperframes browser ensure
RUN hyperframes doctor || true
RUN test -f "$STUDIO_SKILLS_DIR/spark-gen/SKILL.md" && test -f "$STUDIO_SKILLS_DIR/brag/SKILL.md" && test -f "$STUDIO_SKILLS_DIR/hyperframes/SKILL.md"

EXPOSE 3001
CMD ["node", "apps/studio/server/index.mjs"]
