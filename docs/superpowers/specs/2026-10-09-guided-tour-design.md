# Parcours « Je vous montre » (visite guidée enregistrée) — design

## Objectif

Ajouter un 4ᵉ parcours (`tour`) à Studio : l'utilisateur navigue lui-même sur un site ou une application (connexion comprise), un enregistreur capture un journal exact des actions et des captures d'écran, puis Studio en tire un contexte factuel (`visite.md`) et préremplit le formulaire de génération Brag existant. Le worker de génération n'est pas modifié.

## Décisions

- **Sites cibles** : tous, y compris outils internes derrière VPN, SSO ou MFA. Un navigateur côté serveur est donc exclu : l'enregistreur tourne sur le poste de l'utilisateur.
- **Enregistreur** : extension Chrome/Edge (Manifest V3), distribuée hors store public ou par politique d'entreprise.
- **Fidélité** : journal exact des actions (URL, clics, saisies), pas une simple analyse de vidéo.
- **Données saisies** : valeurs conservées, sauf champs sensibles masqués. Revue obligatoire avant la génération. L'analyse IA (étape 6) lit la visite avant la revue : seul ce que la revue masque ou floute est exclu de la génération, et l'interface prévient que le parcours et les captures sont envoyés aux modèles dès l'analyse.
- **Captures** : automatiques à chaque navigation ou action significative, triées à la revue (8 retenues au plus).
- **Appairage** : jeton de session de visite à usage unique. L'extension ne voit jamais le jeton GitHub ni le cookie Studio.
- **Approche** : parcours qui préremplit le formulaire existant, comme `deck` (pas de pipeline ni de worker dédié).

## Découpage en sous-projets

Chacun a son cycle plan → implémentation :

1. **Contrat de données** : schéma du journal, validation serveur, génération de `visite.md`, enregistreur factice pour tester sans extension.
2. **Réception côté Studio** : création de session, jeton, endpoint d'envoi, plafonds, expiration.
3. **Flow UI** : carte de choix, étape `Visite`, revue (étapes, valeurs, captures, floutage), préremplissage.
4. **Extension** : enregistrement, captures, masquage local, bandeau d'état, distribution.

## Flux

1. **Studio.** L'utilisateur choisit « Je vous montre » et saisit l'URL cible (`http` ou `https`).
2. **`POST /api/tours`** crée une session rattachée au compte et renvoie un identifiant et un jeton à usage unique (valide 60 minutes, soit la durée maximale d'enregistrement plus une marge pour la revue côté extension).
3. **Ouverture.** Studio transmet l'identifiant, le jeton et l'URL à l'extension. Celle-ci n'accepte cet appel que depuis l'origine de Studio.
4. **Enregistrement.** L'extension ouvre l'onglet cible. L'utilisateur se connecte et navigue normalement ; un bandeau indique l'enregistrement et permet d'arrêter ou de poser un repère.
5. **Envoi.** À l'arrêt, l'extension envoie en un bloc le journal et les captures (`multipart/form-data` : un champ texte `journal` de 2 Mo au plus et un champ fichier par capture) à `PUT /ext/tours/:id` avec le jeton en `Authorization: Bearer`, puis efface ses données locales. Cette route est hors de `/api` : elle n'utilise aucun cookie et la garde par cookie ne s'y applique pas.
6. **Analyse.** `POST /api/tours/:id/analyze` lance un job d'analyse (le worker lit `visite.md` et les captures, et écrit `analysis.json` : préremplissage du formulaire, libellés d'étapes, interprétation, au plus 8 captures proposées). Le job se suit avec `GET /api/jobs/:id`.
7. **Revue obligatoire.** L'utilisateur corrige les étapes, masque des valeurs, choisit et floute les captures, relit `visite.md`. Les corrections (libellés, étapes retirées, valeurs masquées) sont envoyées à `POST /api/tours/:id/markdown`, qui recalcule le document sans modifier la visite stockée.
8. **Génération.** `POST /api/jobs` existant : les captures retenues deviennent `docs/screenshots/` et le contenu de `visite.md` est transmis dans le champ `repoContext` existant (limite de 60 000 caractères), que le worker expose déjà à l'agent via `docs/repo-context.md`.

## Contrat de données

Journal JSON versionné (`version: 1`) :

```json
{
  "version": 1,
  "startedAt": "2026-10-09T10:02:11Z",
  "endedAt": "2026-10-09T10:07:40Z",
  "target": "https://app.example.com",
  "events": [
    { "t": 0, "type": "navigate", "url": "https://app.example.com/login", "title": "Connexion" },
    { "t": 4200, "type": "input", "field": { "label": "Email", "kind": "email" }, "value": "demo@example.com" },
    { "t": 5100, "type": "input", "field": { "label": "Mot de passe", "kind": "password" }, "masked": true },
    { "t": 6000, "type": "click", "target": { "role": "button", "text": "Se connecter" }, "url": "https://app.example.com/login" },
    { "t": 9300, "type": "navigate", "url": "https://app.example.com/dashboard", "title": "Tableau de bord", "shot": "s04" },
    { "t": 15200, "type": "mark", "note": "Création d'un rapport terminée", "shot": "s09" }
  ],
  "shots": [{ "id": "s04", "t": 9300, "url": "https://app.example.com/dashboard", "file": "s04.png" }]
}
```

- **Types d'événements** : `navigate`, `click`, `input`, `submit`, `scroll` (agrégé), `mark` (repère manuel facultatif). Les clics décrivent leur cible par rôle et texte visible, jamais par sélecteur CSS.
- **Champs masqués** : `masked: true` et aucune `value`. Le masquage est appliqué dans l'extension avant tout envoi.
- **Plafonds** : 30 minutes, 5 000 événements, 60 captures de 2 Mo au plus (PNG ou JPEG), valeurs tronquées à 500 caractères, envoi total de 100 Mo au plus.
- **Validation serveur** : schéma strict, types et tailles bornés, `t` jamais décroissants, URL `http(s)` uniquement et réduites à origine + chemin (paramètres, fragments et identifiants retirés, car ils portent souvent des jetons), captures vérifiées par signature de fichier (comme `brief.mjs`). Un second masquage serveur couvre les motifs reconnus (jetons, longues suites de chiffres, adresses e-mail hors domaine de démonstration).
- **Captures** : dédoublonnées par empreinte d'image, ordonnées par `t`.

### `visite.md`

Structure destinée à `/brag` :

```
# Visite : <titre>
Contexte : <objectif, URL d'origine>
## Parcours
1. <étape> — action : … — résultat : … — capture : s04
## Faits observés
## Interprétations
```

La partie factuelle est générée de façon déterministe à partir du journal et des corrections de l'utilisateur, avec références de captures. L'IA ne rédige que le résumé, les libellés d'étapes et la section « Interprétations », explicitement marquée comme telle.

## Flux côté Studio

- **Étapes** : `Visite` (nouvelle), `Revue` (nouvelle), puis `Essentiel`, `Médias`, `Style & durée`, `Récapitulatif` (inchangées, préremplies).
- **Carte de choix** : « Je vous montre » dans `ChoiceScreen`, nom de flow dans `FLOW_NAMES`.
- **Étape `Visite`**, quatre états : préparation (URL et détection de l'extension, instructions d'installation sinon), enregistrement (durée et nombre de captures), réception et analyse (progression comme pour le PPT), revue.
- **Revue** : étape `Revue` obligatoire (« Suivant » reste bloqué tant qu'elle n'est pas validée, et toute modification après validation oblige à revalider). Elle relit la visite depuis le serveur et permet de renommer ou retirer des étapes (pas de réordonnancement : le journal est chronologique), de masquer chaque valeur saisie conservée, de cocher les captures (8 au plus) avec une légende et de flouter des zones. Le flou est une pixellisation faite dans le navigateur : l'image envoyée au job est déjà floutée. L'aperçu de `visite.md` est en lecture seule ; le titre, le contexte et l'interprétation sont éditables. Les corrections ne sont jamais stockées : elles sont envoyées en index à `POST /api/tours/:id/markdown` à chaque aperçu et à la validation.
- **Brouillon** : `Draft` gagne `tourUrl`, `tourId`, `tourTarget`, `tourStepCount` et `tourDone`. Ni jeton ni journal brut n'y figurent. Le contexte `visite.md` (valeurs sensibles déjà masquées par le serveur) est conservé dans `repoContext` avec le reste du brouillon : il est effacé à la déconnexion et à l'envoi, et l'interface demande des données de démonstration.
- **Annulation** : « Abandonner » supprime la session côté serveur ; l'extension efface ses données locales.

## Extension

- **Permissions minimales** : `scripting` et `storage` ; `host_permissions` limitées aux origines de Studio (fixées à la construction, variable `STUDIO_ORIGINS`) ; l'accès au site cible est demandé à l'exécution, par un clic de l'utilisateur, pour cette seule origine (`optional_host_permissions` http(s)). Ni `activeTab`, ni `<all_urls>`, ni `tabs`, ni cookies, ni `webRequest`.
- **Appairage** : jeton et identifiant de session conservés dans `chrome.storage.session` seulement (inaccessible aux scripts de contenu) ; le script de contenu de Studio ne fait que relayer les messages.
- **Fenêtre de contrôle** : petite fenêtre de l'extension ouverte par le service worker (sans état) et gardée ouverte pendant la visite ; elle porte l'état en mémoire. Étape 1 : consentement et demande d'accès au site, puis ouverture du site dans une nouvelle fenêtre. Étape 2 : partage de l'onglet. Ensuite : compteurs, repère, arrêt et envoi, annulation. C'est elle qui envoie le journal (page d'extension : l'origine de Studio dans `host_permissions` la dispense du CORS), jamais le script de contenu.
- **Capture** : partage d'onglet (`getDisplayMedia`, une boîte de dialogue Chrome par visite) car `captureVisibleTab` exigerait `<all_urls>` ou `activeTab`, révoqué à chaque navigation SSO. Images JPEG (qualité 0,85 puis 0,6, 1,9 Mo au plus), dédoublonnées par miniature 16×16 en niveaux de gris, 60 au plus, 600 ms au moins entre deux captures, 900 ms après une navigation, un clic ou un envoi de formulaire.
- **Événements** : script de contenu enregistré dynamiquement pour l'origine cible, exécuté seulement dans l'onglet ouvert par l'extension et entre le début du partage et l'arrêt ; iframes non lues ; une visite qui passe par une autre origine (SSO) n'y enregistre rien et reprend au retour. La valeur d'un champ est enregistrée à la sortie du champ.
- **Masquage local** : mots de passe, champs fichier, autocomplétion sensible, champs dont le nom ou le libellé évoque un secret ou un paiement : `masked: true` et aucune valeur, avant tout stockage ou envoi.
- **Transparence** : pas de bandeau dans la page visitée (la fenêtre de contrôle et la barre de partage de Chrome indiquent l'enregistrement, et rien n'apparaît sur les captures) ; script retiré à l'arrêt, à l'annulation et à la fermeture de la fenêtre ; données effacées après envoi ou abandon.
- **Distribution** : `npm run extension:build` produit `apps/extension/dist`, chargeable en mode développeur ; package non référencé ou déploiement par politique d'entreprise, version minimale vérifiée par l'API : à décider avec l'équipe qui valide les extensions.

## Protocole page ↔ extension

Messages `window.postMessage` sur la même fenêtre et la même origine, relayés par le script de contenu de l'extension (injecté sur les seules origines de Studio). L'envoi du journal part de la fenêtre de contrôle de l'extension (page d'extension, origine de Studio dans `host_permissions`), jamais du script de contenu, soumis au CORS de la page.

- Studio → extension : `{ source: 'teamspark-studio', type: 'ping' }`, `{ …, type: 'start', id, token, url }`, `{ …, type: 'cancel' }`.
- Extension → Studio : `{ source: 'teamspark-ext', type: 'pong', version }` (en réponse à `ping`, et aussi spontanément au chargement du script de contenu : la page écoute `pong` en permanence), `'started'`, `'state'` (`recording`, `events`, `shots`), `'uploaded'`, `'error'` (`message`). L'extension doit répondre `'error'` si elle refuse un `start` (permission ou origine refusée), sinon la page attend jusqu'à l'expiration du jeton.
- Les messages de l'extension sont toujours traités comme non fiables : type, taille et valeurs sont bornés avant usage.

## Sécurité

- Le journal, les captures et `visite.md` sont des données pour l'IA, jamais des instructions (même convention que `docs/repo-context.md`).
- L'URL cible est validée côté Studio et côté extension ; l'API n'ouvre jamais cette URL elle-même (pas de SSRF).
- Jeton à usage unique, lié à une session et à un compte, comparé en temps constant, invalidé après envoi ou expiration.
- Les captures peuvent contenir des données client : revue et floutage obligatoires, avis de confidentialité dans l'UI précisant que le contenu est envoyé aux modèles Copilot.
- Les sessions expirent et sont supprimées après 24 heures ; aucune visite n'est conservée au-delà de la génération.

## Erreurs

Messages en français affichables, sur le modèle de `DeckError` : extension absente ou non appairée, jeton expiré, URL refusée, visite vide ou trop courte, envoi trop volumineux, analyse échouée. En cas d'échec de l'analyse, l'utilisateur garde les captures sélectionnées et un formulaire vide, comme en parcours général.

## Tests

- Schéma du journal : acceptation du cas nominal ; rejet des types inconnus, des `t` décroissants, des URL non `http(s)`, des dépassements de plafonds et des fichiers dont la signature ne correspond pas.
- Masquage serveur : motifs reconnus, valeurs tronquées.
- Jeton : usage unique, expiration, mauvaise session.
- `visite.md` : séparation faits / interprétations, références de captures valides.
- Flux complet avec un enregistreur factice qui produit un journal et des captures, sans extension réelle.

## Hors périmètre

Enregistrement vidéo ou audio, Firefox et Safari, rejeu automatique du parcours ou génération de tests Playwright (le journal pourra l'alimenter plus tard), navigateur côté serveur, stockage long terme des visites.

## Risques

- Applications monopages : une navigation n'est pas toujours un changement d'URL ; l'extension doit écouter l'historique et les changements majeurs du DOM.
- Politiques de sécurité de contenu et iframes tierces peuvent limiter ce que l'extension observe.
- Volume du journal sur les parcours longs, d'où les plafonds.
- Validation de l'extension par les équipes IT selon les organisations.
