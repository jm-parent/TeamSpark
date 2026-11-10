# Image de base commune à Studio et Gen : Chrome headless, ffmpeg, CLI Hyperframes épinglé et ses skills, moteur raea.
# Les apps n'ajoutent que leur code (et, pour Studio, LibreOffice et ses skills).
# Build local :  docker build -f docker/base.Dockerfile -t teamspark-base docker
# En CI : .github/workflows/base-image.yml la construit dans ACR, sous un tag dérivé du hash de ce fichier.
# Trixie (glibc 2.41) : raea demande glibc 2.38 au minimum, bookworm (2.36) ne suffit pas.
FROM node:24-trixie-slim

ENV DEBIAN_FRONTEND=noninteractive
# Chrome headless shell est téléchargé par `hyperframes browser ensure` ; on n'installe que ses bibliothèques système.
# mesa-vulkan-drivers : sans pilote Vulkan, raea ne trouve aucun GPU ; lavapipe assure le rendu sur CPU.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
    ffmpeg git ca-certificates curl fontconfig libfontconfig1 fonts-liberation fonts-noto-color-emoji \
    libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libxkbcommon0 libxcomposite1 \
    libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libpango-1.0-0 libcairo2 libxshmfence1 libx11-6 libxcb1 libxext6 \
    mesa-vulkan-drivers \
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

# raea (CLI de rendu TSX) : installeur officiel, version épinglée, sans skills (les agents lisent `raea guide`).
ARG RAEA_VERSION=0.1.0-canary.2
RUN curl -fsSL https://raea.io/install -o /tmp/raea-install.sh \
 && RAEA_VERSION=${RAEA_VERSION} RAEA_NO_SKILLS=1 sh /tmp/raea-install.sh \
 && rm /tmp/raea-install.sh \
 && test -x "$HOME/.raea/bin/raea"
ENV PATH=/home/sparks/.local/bin:$PATH

# Les images dérivées installent leurs dépendances en root, puis repassent sous `sparks`.
USER root
WORKDIR /app
