# TestFlow agent

Petit serveur local (127.0.0.1) qui exécute les tests Playwright `.ts` fournis dans TestFlow,
enregistre le parcours (pages, clics, captures) et l'envoie à Studio comme une visite guidée.

## Installation

```powershell
cd apps/studio/agent
npm install
npx playwright install chromium
```

## Lancement

```powershell
npm start
```

Variables d'environnement :

- `AGENT_PORT` : port d'écoute (défaut `5199`).
- `STUDIO_ORIGINS` : origines autorisées à appeler l'agent, séparées par des virgules.
  Défaut : `http://localhost:5170,http://localhost:5173`. En production, ajoutez l'origine de Studio.

## Sécurité

- L'agent n'écoute que sur `127.0.0.1` et refuse les `Host` qui ne sont pas locaux (anti DNS-rebinding).
- Seules les origines listées dans `STUDIO_ORIGINS` peuvent appeler l'agent.
- **Les fichiers `.ts` sont exécutés sur votre machine** avec vos droits. Ne lancez que des tests que vous avez écrits ou relus.
- Les valeurs saisies pendant le test ne sont pas transmises à Studio.

## Limites

20 fichiers, 200 Ko par fichier, 1 Mo au total, 120 s par test, un test à la fois, arrêt au premier échec.
Une page de connexion met le run en pause : connectez-vous dans la fenêtre ouverte, puis cliquez sur « Continuer ».
