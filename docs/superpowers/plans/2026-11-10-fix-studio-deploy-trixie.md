# Fix : déploiement dev de Studio en échec (run 42844654069)

## Constat

- Run « Deploy dev » sur `main`, job `studio / deploy`, en échec à l'étape **Build image** (`az acr build` de `apps/studio/Dockerfile`).
- Logs confirmés une fois le run terminé. L'étape en cause est l'étape 4 du Dockerfile :

```
libreoffice-core : Depends: libabsl20220623 ... libboost-iostreams1.74.0 ... libicu72 ... libpoppler126 ... but it is not installable
E: Unable to correct problems, you have held broken packages.
```

## Cause

Le commit `637f3ec` (« base trixie ») a passé `docker/base.Dockerfile` de `node:24-bookworm-slim` à `node:24-trixie-slim`, nécessaire à raea (glibc 2.38 minimum).

`apps/studio/Dockerfile` n'a pas suivi. Il ajoutait encore la source `bookworm-backports` et installait `libreoffice-impress` avec `-t bookworm-backports`. Le paquet `~bpo12` dépend de bibliothèques bookworm (`libabsl20220623`, `libboost 1.74`, `libicu72`, `libpoppler126`) qui ne sont pas installables sur trixie. `apt-get` échoue, donc le build échoue.

## Correctif

`apps/studio/Dockerfile` :

- suppression de la source `bookworm-backports` et de `-t bookworm-backports` ;
- `libreoffice-impress` installé depuis les dépôts trixie, avec `unzip` et `poppler-utils` dans le même `apt-get install` ;
- commentaire mis à jour (la version trixie de LibreOffice remplace la version des backports).

`docker/base.Dockerfile` ne change pas (raea exige trixie).

## Validation

- `apt-get install --simulate` sur `node:24-trixie-slim` : exit 0, 171 paquets résolus.
- Installation réelle sur `node:24-trixie-slim` : exit 0 ; `soffice --version` → LibreOffice 25.2.3.2, `pdftoppm` 25.03.0, `unzip` OK.
- Non vérifié : conversion des `.pptx` précis qui faisaient planter LibreOffice 7.4 sous bookworm. À contrôler au prochain déploiement dev.
- Non vérifié localement : build complet de l'image Studio (dépend de l'image de base ACR, des skills GitHub et de `npm ci`). Vérifié par le prochain déploiement dev.

## Suivi

- Après merge sur `main`, relancer le déploiement dev de Studio et vérifier le smoke test `/studio/` → 200.
