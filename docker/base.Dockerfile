# Image de base commune à Studio et Gen : Chrome headless, ffmpeg, CLI Hyperframes épinglé et ses skills.
# Les apps n'ajoutent que leur code (et, pour Studio, LibreOffice et ses skills).
# Build local :  docker build -f docker/base.Dockerfile -t teamspark-base docker
# En CI : .github/workflows/base-image.yml la construit dans ACR, sous un tag dérivé du hash de ce fichier.
FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
# Chrome headless shell est téléchargé par `hyperframes browser ensure` ; on n'installe que ses bibliothèques système.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
    ffmpeg git ca-certificates fontconfig fonts-liberation fonts-noto-color-emoji \
    libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 \
    libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libxshmfence1 libx11-6 libxcb1 libxext6 \
 && rm -rf /var/lib/apt/lists/*

# CLI Hyperframes préinstallé et épinglé : les jobs l'appellent directement, sans décalage de version entre init, check et render.
ARG HYPERFRAMES_VERSION=0.8.152
RUN npm install -g hyperframes@${HYPERFRAMES_VERSION}

# Les jobs tournent sous un utilisateur sans droits ; HOME porte les skills et le cache Chrome.
RUN useradd --create-home --uid 10001 sparks && mkdir -p /data/jobs && chown -R sparks /data
USER sparks
ENV HOME=/home/sparks \
    HYPERFRAMES_NO_UPDATE_CHECK=1 \
    HYPERFRAMES_NO_TELEMETRY=1 \
    PRODUCER_LOW_MEMORY_MODE=1

RUN hyperframes skills update
RUN timeout 300 hyperframes browser ensure
RUN hyperframes doctor || true
RUN test -f "$HOME/.agents/skills/hyperframes/SKILL.md"

# Les images dérivées installent leurs dépendances en root, puis repassent sous `sparks`.
USER root
WORKDIR /app
