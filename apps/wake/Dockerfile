# TeamSpark Wake : API + front + moteur lemo-wake, sur l'image de base commune (docker/base.Dockerfile).
# Build depuis la racine du dépôt :
#   docker build -f docker/base.Dockerfile -t teamspark-base docker
#   docker build -f apps/wake/Dockerfile -t teamspark-wake .
# Le jeton GitHub n'est jamais dans l'image : le passer au lancement (WAKE_GITHUB_TOKEN).
# Image construite et vérifiée (API, front, Chrome, ffmpeg, uv) ; le rendu complet est validé en dev.
ARG BASE_IMAGE=teamspark-base
FROM ${BASE_IMAGE}

# npm ci exige les manifestes de tous les workspaces.
COPY package.json package-lock.json ./
COPY apps/teamspark/package.json apps/teamspark/
COPY apps/studio/package.json apps/studio/
COPY apps/extension/package.json apps/extension/
COPY apps/sparkgen/package.json apps/sparkgen/
COPY apps/sparks/package.json apps/sparks/
COPY apps/wake/package.json apps/wake/
COPY packages/auth/package.json packages/auth/
COPY packages/ui/package.json packages/ui/
COPY vendor vendor
RUN HOME=/root npm ci

COPY packages packages
COPY apps/wake apps/wake
ARG GIT_SHA=dev
RUN HOME=/root npm run wake:build

# Moteur lemo-wake : clone épinglé, dépendances du script de rendu.
# Commit lemo-wake épinglé (SHA complet) : la build est reproductible. Mettre à jour volontairement.
ARG LEMO_WAKE_REF=f070df8bdf891d792012aabc054582b16e04f759
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl python3 \
 && rm -rf /var/lib/apt/lists/* \
 && curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh
RUN git init -q /opt/lemo-wake \
 && cd /opt/lemo-wake \
 && git remote add origin https://github.com/lemomo-ai/lemo-wake \
 && git sparse-checkout set skills/wake \
 && git fetch -q --depth 1 origin "${LEMO_WAKE_REF}" \
 && git checkout -q FETCH_HEAD \
 && cd skills/wake/scripts && HOME=/root npm ci --omit=dev

# Chromium pour le rendu, installé dans un chemin lisible par `sparks`, exposé via CHROME (attendu par lemo-wake).
# wake-chrome : headless shell de Playwright (le Chromium complet plante au démarrage dans ce conteneur),
# avec --no-sandbox, acceptable parce que le conteneur est isolé. Ne pas réutiliser hors de ce conteneur.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN cd /opt/lemo-wake/skills/wake/scripts && HOME=/root ./node_modules/.bin/playwright-core install --with-deps chromium \
 && chmod -R a+rX /ms-playwright /opt/lemo-wake \
 && real="$(find /ms-playwright -type f -name chrome-headless-shell | head -n 1)" \
 && { [ -n "$real" ] || real="$(find /ms-playwright -type f -name chrome -path '*chrome-linux*' | head -n 1)"; } \
 && test -x "$real" \
 && printf '#!/bin/sh\nexec "%s" --no-sandbox --disable-gpu --disable-dev-shm-usage "$@"\n' "$real" > /usr/local/bin/wake-chrome \
 && chmod 755 /usr/local/bin/wake-chrome \
 && mkdir -p /data/wake-jobs /data/wake-models && chown sparks /data/wake-jobs /data/wake-models

# Skill motionmaxxing (vidéos maxxées) : clone épinglé par SHA, sans dépendance npm. Chrome (CHROME_PATH) et ffmpeg viennent de l'image de base.
# Exécuté en root : /opt n'est pas accessible en écriture à sparks. Lisible ensuite par tous (chmod a+rX).
ARG MOTIONMAXXING_REF=8c8ec0f2a6f6c9a0da15cd24f7b1298ab298368c
RUN git init -q /opt/motionmaxxing \
 && cd /opt/motionmaxxing \
 && git remote add origin https://github.com/Tejashmakwana/motionmaxxing \
 && git fetch -q --depth 1 origin "${MOTIONMAXXING_REF}" \
 && git checkout -q FETCH_HEAD \
 && chmod -R a+rX /opt/motionmaxxing \
 && test -f /opt/motionmaxxing/SKILL.md && test -f /opt/motionmaxxing/scripts/render.mjs

USER sparks
ENV NODE_ENV=production \
    WAKE_PORT=3003 \
    WAKE_JOBS_DIR=/data/wake-jobs \
    WAKE_SKILL_DIR=/opt/lemo-wake/skills/wake \
    WAKE_MOTION_DIR=/opt/motionmaxxing \
    LEMO_WAKE_MODELS=/data/wake-models \
    CHROME=/usr/local/bin/wake-chrome

# Modèles ONNX (~600 Mo) préchargés dans l'image : sha256 vérifié par models.py. --yes enregistre le consentement
# au build (choix de l'équipe) ; un volume monté sur /data masquerait ces fichiers, ne pas le faire.
RUN uv run --script "$WAKE_SKILL_DIR/scripts/models.py" fetch all --yes

# Dépendances PEP 723 mises en cache dans le home de sparks : les jobs n'ont pas besoin de PyPI. --help sort avant tout traitement.
RUN for s in depth encode inpaint livephoto measure new_project qa reset segment sheet; do \
      uv run --script "$WAKE_SKILL_DIR/scripts/$s.py" --help >/dev/null || exit 1; \
    done

RUN test -f "$WAKE_SKILL_DIR/SKILL.md" && test -f "$WAKE_SKILL_DIR/scripts/models.py"

EXPOSE 3003
CMD ["node", "apps/wake/server/index.mjs"]
