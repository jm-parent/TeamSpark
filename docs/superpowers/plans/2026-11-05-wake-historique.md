# Wake : sessions et historique

Objectif : comme Studio et Gen, lancer une génération Wake, quitter la page, puis la retrouver depuis un historique (« Rejoindre » si elle tourne, « Ouvrir » si elle est finie).

## Décisions

- Chaque job écrit `meta.json` dans son dossier (`WAKE_JOBS_DIR/{id}/`) : propriétaire, titre, style, consigne, modèle, statut, dates, étapes à la fin. Pas de Blob : Wake stocke déjà vidéos et statistiques sur disque.
- Au démarrage, les jobs sont rechargés depuis le disque ; un job resté « en cours » passe en échec (« interrompue par un redémarrage »).
- Propriétaire = compte de la session Sparks. Un job ne se lit (état, vidéo, source) que par son propriétaire.
- Rétention 7 jours après la fin (ou le lancement). Une entrée expirée ou supprimée perd ses fichiers mais garde `stats.json` (statistiques admin).
- Pas de brouillons : la demande porte sur les générations lancées.
- API : `GET /api/wake/history`, `PATCH /api/wake/history/:id` (titre 1 à 80 caractères), `DELETE /api/wake/history/:id` (409 pendant une génération).
- Front : entrée « Historique » dans le menu du compte ; ouvrir une entrée remet le parcours sur la génération (suivi ou résultat) et le panneau « Vos choix ».

## Étapes

- [x] Serveur : `jobs.mjs` (meta, rechargement, liste, renommage, suppression, purge) et routes.
- [x] Tests serveur.
- [x] Front : `HistoryView`, menu, reprise.
- [x] Documentation (`docs/architecture.md`).

## Limite connue

Le dossier des jobs n'a pas de volume persistant en Container App : un redéploiement vide l'historique (comme les statistiques). Passer à un stockage Blob si besoin.
