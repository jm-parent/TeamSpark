# TeamSpark SparkGen : API + front + rendu vidéo, sur l'image de base commune (docker/base.Dockerfile).
# Build depuis la racine du dépôt :
#   docker build -f docker/base.Dockerfile -t teamspark-base docker
#   docker build -f apps/sparkgen/Dockerfile -t teamspark-sparkgen .
ARG BASE_IMAGE=teamspark-base
FROM ${BASE_IMAGE}

# HOME=/root pour les étapes root : l'image de base fixe HOME pour l'utilisateur `sparks`, dont le cache npm ne doit pas appartenir à root.
# npm ci exige les manifestes de tous les workspaces.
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
COPY apps/sparkgen apps/sparkgen
# Version affichée en bas à droite : le SHA du commit déployé (voir deploy-app.yml).
ARG GIT_SHA=dev
RUN HOME=/root npm run sparkgen:build

# Chromium de Playwright, installé en root dans un chemin lisible par `sparks` (le rendu le lance sans SPARKGEN_CHROME_PATH).
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN HOME=/root npx playwright install --with-deps chromium && chmod -R a+rX /ms-playwright

USER sparks
ENV NODE_ENV=production \
    SPARKGEN_PORT=3002 \
    SPARKGEN_JOBS_DIR=/data/jobs \
    SPARKGEN_SKILLS_DIR=/home/sparks/.agents/skills

RUN npx --yes skills add https://github.com/latent-spaces/brag --skill brag -g -y --copy -a '*'
RUN test -f "$SPARKGEN_SKILLS_DIR/hyperframes/SKILL.md" && test -f "$SPARKGEN_SKILLS_DIR/brag/SKILL.md"

EXPOSE 3002
CMD ["node", "apps/sparkgen/server/index.mjs"]
