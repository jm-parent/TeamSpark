# Sparks : gateway (connexion GitHub unique + proxy vers Studio et Gen) et accueil. Pas de Chrome ni ffmpeg.
# Build depuis la racine du dépôt :  docker build -f apps/sparks/Dockerfile -t teamspark-sparks .
FROM node:24-bookworm-slim

WORKDIR /app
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
RUN npm ci

COPY packages packages
COPY apps/sparks apps/sparks
RUN npm run sparks:build

USER node
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["node", "apps/sparks/server/index.mjs"]
