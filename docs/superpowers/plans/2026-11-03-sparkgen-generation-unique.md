# SparkGen : generation unique

**Objectif :** proposer un seul bouton "Génération", qui choisit automatiquement le parcours HyperFrames.

**Decision :** reutiliser les moteurs existants. Une scene de type `interactive` selectionne le ZIP interactif (segments rendus par HyperFrames, lecteur HTML et manifeste). Sinon, le parcours HyperFrames avec agent de composition produit un MP4. Aucun nouveau moteur ni dependance. La question de validation n'a pas pu etre repondue ; cette option suit la demande et preserve les parcours existants.

**Contraintes :** conserver les telechargements existants, les vues Arbre/Liste/Chemins et le retour au storyboard. Ne jamais proposer une regeneration que l'API refuse apres succes. Afficher les erreurs de lancement et de suivi. Le gel du storyboard au lancement reste inchange.

## Implementation et verification

- [x] Ajouter des tests Playwright sur le vrai composant, avec API simulee pour eviter les appels IA : un bouton, bon POST selon le type des scenes, progression, telechargement, reprise apres erreur et anciens MP4 accessibles.
- [x] Executer les tests avant changement et constater l'absence du bouton attendu : 4 echecs, bouton attendu absent.
- [x] Modifier `apps/sparkgen/web/src/screens/VideoScreen.tsx` : charger l'etat interactif avec les autres etats, choisir le parcours via `scenes.some(s => s.type === 'interactive')`, unifier le lancement et conserver les sorties historiques.
- [x] Mettre a jour `apps/sparkgen/PRODUCT.md` avec les sorties et le moteur automatique.
- [x] Executer les tests cibles et `npm run sparkgen:build`.
- [x] Verifier l'ecran local dans le navigateur, puis relire le diff.

## Resultats

- Playwright : 4 tests passent, avec parcours lineaire/interactif, scenes interactives non initiales, erreurs de lancement, erreur de suivi temporaire, erreur moteur, reprise, resultat conserve apres rechargement et anciens telechargements MP4/ZIP. Les variantes d'erreur tournent en viewport mobile 390 x 844.
- Tests des moteurs existants : 17 tests passent (`interactive.test.mjs`, `hyperframes.test.mjs`, `hyperframes-render.test.mjs`).
- Type-check et build Vite passent ; `git diff --check` passe.
- Ecran local inspecte : bouton unique "Génération", sortie ZIP annoncee et retour separe. Aucun rendu reel avec IA n'a ete declenche ; l'API locale reste en mode mock.
- Relecture : les anciens ZIP lineaires restent aussi accessibles, et aucun bouton de regeneration n'est affiche apres succes.

Le plan reste avec les changements de code ; aucun commit n'est demande.
