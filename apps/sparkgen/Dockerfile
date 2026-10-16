# TeamSpark SparkGen : API + front + rendu vidéo (Chrome headless + ffmpeg) dans un seul conteneur.
# Build depuis la racine du dépôt :  docker build -f apps/sparkgen/Dockerfile -t teamspark-sparkgen .
FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
# Chrome headless shell est téléchargé par `hyperframes browser ensure` ; on n'installe que ses bibliothèques système.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
    ffmpeg git ca-certificates fontconfig fonts-liberation fonts-noto-color-emoji \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 \
    libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libxshmfence1 libx11-6 libxcb1 libxext6 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# CLI Hyperframes préinstallé et épinglé : les jobs l'appellent directement, sans décalage de version entre check et render.
ARG HYPERFRAMES_VERSION=0.8.152
RUN npm install -g hyperframes@${HYPERFRAMES_VERSION}
# npm ci exige les manifestes de tous les workspaces (apps/*).
COPY package.json package-lock.json ./
COPY apps/teamspark/package.json apps/teamspark/
COPY apps/studio/package.json apps/studio/
COPY apps/extension/package.json apps/extension/
COPY apps/sparkgen/package.json apps/sparkgen/
RUN npm ci

COPY apps/sparkgen apps/sparkgen
RUN npm run sparkgen:build

# Les jobs tournent sous un utilisateur sans droits ; HOME porte les skills et le cache Chrome.
RUN useradd --create-home --uid 10001 sparkgen && mkdir -p /data/jobs && chown -R sparkgen /data
USER sparkgen
ENV HOME=/home/sparkgen \
    NODE_ENV=production \
    SPARKGEN_PORT=3002 \
    SPARKGEN_JOBS_DIR=/data/jobs \
    SPARKGEN_SKILLS_DIR=/home/sparkgen/.agents/skills \
    HYPERFRAMES_NO_UPDATE_CHECK=1 \
    HYPERFRAMES_NO_TELEMETRY=1 \
    PRODUCER_LOW_MEMORY_MODE=1

RUN hyperframes skills update
RUN timeout 300 hyperframes browser ensure
RUN hyperframes doctor || true
RUN test -f "$SPARKGEN_SKILLS_DIR/hyperframes/SKILL.md"

EXPOSE 3002
CMD ["node", "apps/sparkgen/server/index.mjs"]
