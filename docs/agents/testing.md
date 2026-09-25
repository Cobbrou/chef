# Tests et vérification

À lire pour un changement de comportement, une régression ou un script de vérification. Utiliser le seam du propriétaire : stories pour les primitives UI, parcours Electron pour le produit.

## Seam principal : le parcours desktop réel

Le parcours accepté dans la [spec](https://github.com/Romariin/chef-new/issues/1) traverse Playwright → fenêtre Electron → protocole → vrai daemon → Git/PTY → SQLite de test. Créer un dépôt Git et une base temporaires par scénario ; ne toucher ni aux dépôts de l'utilisateur, ni à sa base durable, ni à ses comptes forge. Le premier scénario vérifie : import du Project, création du Thread/worktree et de sa branche, commande terminal et sortie, modification externe d'un fichier et diff visible, fermeture puis réouverture du desktop et restauration des vues. Vérifier aussi l'échec de création d'un worktree sans état partiellement enregistré lorsque ce chemin est implémenté.

Quand les agents arrivent, prolonger ce même seam pour un Run parent et un sous-agent, leurs événements et l'annulation des processus. Utiliser un harness contrôlé pour les tests automatisés lorsque les vrais CLI d'agents exigent réseau ou facturation ; garder l'orchestrateur, le protocole et le daemon réels. Vérifier séparément l'adaptateur d'un CLI réellement installé par un smoke test ciblé. Les tests de PR/CI ne doivent pas écrire dans un dépôt GitHub réel par défaut.

Les scénarios Projects couvrent le groupe vide puis renommé, plusieurs dépôts dans un même Project, la déduplication canonique par Project et le rattachement du même dépôt à un autre groupe sans déplacement. Vérifier le clone depuis un vrai remote local temporaire, le refus d’un dossier existant et le nettoyage du seul dossier réservé lors d’un échec. La migration part d’une vraie ancienne base SQLite et préserve UUID, nom historique, chemin et dernière destination après redémarrage du daemon. Des créations concurrentes répondent chacune avec leur propre identifiant sans remplacer la destination déjà sélectionnée.

Le scénario automatisé d’arrêt du daemon est limité à Linux, où il observe les groupes de processus avec `ps`. Il bloque un vrai `git clone` sur un serveur HTTP de boucle locale après réception de sa requête, sans réponse simulant un succès ni attente arbitraire. Après SIGTERM, la disparition du verrou exige l’absence de processus Git survivants et du dossier réservé. Le redémarrage doit retrouver zéro Project partiel et permettre un nouveau clone ; une simple déconnexion du client ne doit pas annuler l’opération. Ce scénario ne constitue pas une vérification sous Windows ou macOS.

Les chemins absents, dossiers non Git, dépôts nus et dossiers `.git` doivent afficher une erreur avec focus sur le champ ; un rafraîchissement confirme qu’aucun Project partiel n’a été enregistré. Parcourir sélection, retour/avance, rafraîchissement de la route, reprise sans route explicite et récupération d’un identifiant invalide. Réglages est vérifié avec un `PATH` isolé contenant ou non un vrai Git, sans faux exécutables.

Pour un smoke interactif isolé sous Xvfb, fournir aussi `XDG_SESSION_TYPE=x11` et `--ozone-platform=x11` à `bun run start` si la session hôte annonce Wayland. Utiliser un `CHEF_DATA_DIR` temporaire distinct ; inspecter les états vide, erreur, import réussi, détail et reconnexion dans la vraie fenêtre. Deux fenêtres reliées au même daemon doivent recevoir un import sans rafraîchir la seconde.

Le smoke natif choisit réellement un dossier puis annule un second choix pour vérifier la conservation du brouillon. Si le portail de la session hôte ne cible pas Xvfb, l’option Electron `--xdg-portal-required-version=999` force le sélecteur GTK/KDE ; adapter sa taille à l’affichage isolé plutôt que remplacer le dialogue par un mock. Vérifier aussi clavier/Escape/restitution du focus, zoom 200 %, mouvement réduit et fermeture d’un tiroir pendant un vrai clone suivie d’une autre navigation. Les smokes forge utilisent les CLI réels et des lectures/clones sans écriture distante ; ne pas exposer noms de dépôts privés ou jetons dans les captures, et signaler explicitement une authentification absente plutôt que simuler son succès.

## Seam UI : les stories du package partagé

Le [ticket UI initial](https://github.com/Romariin/chef-new/issues/19) retient Storybook React/Vite comme consommateur des exports publics de `@chef/ui`, avec les vrais composants Base UI et le CSS Tailwind partagé. Les fonctions `play` servent à la démonstration interactive et aux tests via l'addon Vitest en mode navigateur Playwright/Chromium. Il n'y a pas de seconde suite DOM simulée ni de daemon à lancer pour ce seam.

Tester une intention et son résultat visible : valeur sélectionnée, état pressé, contrôle désactivé, ouverture/fermeture et restitution du focus. Utiliser rôles et noms accessibles, avec un véritable état React dans les compositions contrôlées. Les stories sont isolées, sans réseau externe ni temporisations fixes ; ne pas tester les classes CSS, wrappers internes ou appels de mocks.

Les [instructions UI](../../packages/ui/README.md) donnent le lancement, l'installation de Chromium et les commandes ciblées. Avant de livrer : typecheck, stories concernées, build statique ouvert dans le navigateur et inspection clair/sombre, police, icônes et focus. Les tests verts ne prouvent pas la fidélité visuelle ; l'inventaire se vérifie à la livraison plutôt que par un test permanent comparant des fichiers sources.

## Choisir une preuve qui échouerait sur un vrai bug

- Affirmer les résultats visibles et durables : bonne branche, bon worktree, sortie terminal, diff, restauration après fermeture de l'interface, processus arrêté après annulation. Pas les classes, la forme des fichiers ou les détails internes d'Effect.
- Pour une règle isolée difficile à vérifier dans ce parcours, utiliser Bun test sur sa frontière publique. Pas de doublons de tests unitaires qui ne feraient qu'asserter des copies de champs ou le câblage des mocks.
- Les scénarios restent déterministes et indépendants : répertoires temporaires, état SQLite isolé, paramètres Git de test, nettoyage des processus et fichiers même en cas d'échec. Ni attentes temporelles fixes ni dépendance à des outils réseau externes pour les tests courants.
- Vérifier visuellement les changements d'UI dans l'application et contrôler clavier/focus, erreurs, état vide, reconnexion et redimensionnement selon le chemin touché. Lire traces et captures Playwright en cas d'échec avant d'ajouter des retries.
- Pour une navigation modifiée, traverser deux écrans, vérifier retour/avance, rafraîchissement sur une route de Thread et ouverture sans route explicite avec dernière destination restaurée. Une route invalide doit afficher un état récupérable, sans lire de chemin arbitraire.

## Contrôles d'architecture

À la création du renderer, installer Steiger et le plugin FSD sur **sa** racine pour vérifier les imports descendants et l'isolation des slices. Ajouter un contrôle d'import entre workspaces pour interdire renderer → database/daemon, packages → apps et les imports profonds hors `exports`. Les contrôles TypeScript, lint, formatage et build utilisent les scripts effectivement définis après bootstrap. Pour un changement uniquement documentaire, vérifier les pointeurs et la cohérence avec la spec publiée suffit : ne pas fabriquer une suite de tests applicatifs.
