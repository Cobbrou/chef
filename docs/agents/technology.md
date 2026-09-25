# Technologies et frontières runtime

À lire pour amorcer le monorepo ou modifier le daemon, le protocole, les contrats TypeScript, la persistance, les processus, les agents ou la journalisation. Voir [Architecture](architecture.md) pour la propriété des modules et la [spec](https://github.com/Romariin/chef-new/issues/1) pour l'ordre des parcours. Ne pas transformer les technologies des phases ultérieures en dépendances de la première tranche.

## Stack retenue

| Besoin                | Choix                                                                                                                    | Frontière                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Langage et outillage  | TypeScript strict, Bun workspaces/scripts/tests, Turborepo, Oxlint (oxslop, @shadcn/lint), Oxfmt                         | Bun n'est pas imposé au daemon PTY.                                                                                                 |
| Desktop et packaging  | Electron, electron-vite, `@electron/packager`                                                                            | Main/preload et renderer isolés.                                                                                                    |
| Renderer              | React, Vite, TanStack Router, Tailwind CSS v4, shadcn/ui sur Base UI, Central Icons, Zustand                             | Navigation typée, état UI transitoire et Feature-Sliced Design ; suivre [UI](ui.md) et [Architecture](architecture.md).             |
| Agencement et édition | `react-resizable-panels`, xterm.js, Monaco Diff Editor                                                                   | Panneaux/onglets, émulation terminal, revue de diff ; aucun accès système direct.                                                   |
| Cœur                  | Effect et Effect Schema                                                                                                  | Services, Layers, erreurs typées, Scope/Fiber/Stream et décodage aux frontières. Partir d'une version stable, pas d'une RC imposée. |
| Daemon et terminal    | Node.js, `node-pty`                                                                                                      | Le daemon conserve les PTY et Runs après fermeture de la fenêtre.                                                                   |
| Données locales       | SQLite, `@effect/sql` et client SQLite Node                                                                              | Métadonnées et historique nécessaires à la reprise ; Drizzle seulement si un besoin réel apparaît.                                  |
| Journalisation        | evlog                                                                                                                    | Un seul adaptateur d'observabilité depuis le cœur Effect.                                                                           |
| Outils locaux         | CLI `git`, `gh` pour GitHub et `glab` pour GitLab                                                                        | Réutiliser l'authentification installée, sans SDK ni secrets de forge recopiés.                                                     |
| Vérification          | Bun test pour les vrais cas limites isolés, Playwright pour Electron ; Storybook/Vitest avec Chromium pour le package UI | Le runner Vitest est limité aux stories UI ; voir [Testing](testing.md).                                                            |
| Catalogue UI          | Storybook React/Vite dans le workspace UI, addon Vitest avec le fournisseur Playwright                                   | Node ≥ 22.12 et Bun ≥ 1.3.14 ; dépendances de développement, sans service externe.                                                  |

## Développement et packaging desktop

`electron-vite` pilote le serveur Vite, le rechargement du renderer et le redémarrage main/preload. Les bundles sont dans `apps/desktop/dist/`. Le main utilise `ELECTRON_RENDERER_URL` uniquement hors application packagée ; en production, il charge le renderer local. Les modules natifs optionnels de `ws` restent externes pour préserver leur chargement facultatif.

Le script de développement transmet `--ozone-platform-hint=auto` avant le démarrage d'Electron 37 : la session Linux choisit Wayland ou X11, au lieu d'exiger XWayland sur une session Wayland native. Une session graphique valide reste nécessaire (`XDG_SESSION_TYPE`, socket Wayland ou serveur X11) ; définir artificiellement `DISPLAY=:0` ne crée pas de serveur. Cette option sera à réévaluer lors d'une mise à jour : [Electron 38 sélectionne Wayland automatiquement](https://www.electronjs.org/blog/electron-38-0#removed-electron_ozone_platform_hint-environment-variable).

Le packaging appelle directement `@electron/packager` depuis `apps/desktop/tooling/package.mjs` et produit une application pour la plateforme et l'architecture hôtes. Seuls les bundles desktop entrent dans l'ASAR ; le daemon ESM et ses dépendances natives restent dans les ressources, hors ASAR. Le daemon utilise toujours Node système : `better-sqlite3` doit correspondre à son ABI, pas à celle d'Electron. Le script vérifie le chargement du binding avec Node avant de le copier. Une distribution vers une autre version majeure de Node exige un binding compatible.

Les tests Electron lancent le paquet copié dans un répertoire temporaire hors du dépôt : aucun accès implicite au `node_modules` du workspace ne doit masquer une dépendance manquante.

## Projects et Repositories locaux

Un Project est un groupe nommé de zéro ou plusieurs Repositories ; un Repository représente un dépôt Git logique avec un checkout local. Le [glossaire](../../CONTEXT.md) fait autorité. « Nouveau projet » crée seulement un groupe vide, sans `git init` ni création distante. Local et Git créent atomiquement un Project et son premier Repository ; le tiroir d’un Project permet ensuite de le renommer et d’y rattacher d’autres dépôts.

Local utilise le sélecteur de dossier natif d’Electron ou un chemin absolu. Le daemon valide avec le Git installé un checkout existant, y compris sans premier commit. Un chemin absent, non Git, situé dans les métadonnées ou un dépôt nu est refusé avant insertion. Aucun compte ni accès réseau n’est nécessaire ; une forge reconnue dans le remote peut fournir son icône sans requête de métadonnées.

Git parcourt les dépôts accessibles au compte déjà authentifié avec `gh` ou `glab`, y compris sur un hôte configuré, puis clone le dépôt choisi ; le mode URL Git utilise directement `git clone`. Le dossier de destination est réservé exclusivement : ne jamais réutiliser ni supprimer un dossier préexistant. Les URL contenant identifiants HTTP, mot de passe, query ou fragment sont refusées ; l’authentification reste celle du CLI. Les métadonnées facultatives après un clone de forge fournissent propriétaire et avatar ; leur indisponibilité ne bloque pas le dépôt local.

La fermeture du tiroir ou la déconnexion du desktop n’annule pas un clone. L’arrêt du daemon, lui, interrompt les groupes de processus de clonage et attend la fin des requêtes et du nettoyage des dossiers réservés dans son Scope, avant de fermer SQLite ou de libérer son verrou. Une requête interrompue ne peut pas commencer son enregistrement après cette annulation.

L’identité canonique repose sur le répertoire Git commun. Sous-dossiers, liens symboliques et autres worktrees du même dépôt sont dédupliqués **dans un Project** ; le même dépôt peut être rattaché à plusieurs Projects sans déplacement. La migration SQLite transforme chaque ancien Project avec chemin en Project avec un Repository, sans changer son UUID, son nom, son chemin ou la dernière destination conservée. Les noms historiques restent lisibles sans nouvelle contrainte rétroactive.

Le protocole transporte `snapshot`, `create-project`, `rename-project`, `attach-repository` et `select-project` dans `{ id, command }`. Chaque mutation diffuse le snapshot autoritaire via `snapshot-changed`. La création répond `project-created` avec son propre `projectId` et le snapshot : ne jamais déduire l’identité créée de la préférence globale `lastProjectId`. Seule la sélection issue de la route actualise cette préférence ; fermer un tiroir pendant un clone ne permet pas à sa réponse tardive de changer l’écran ou la destination sauvegardée.

Les routes `#/`, `#/projects/<id>` et `#/settings` possèdent l’écran actif ; la préférence du daemon initialise seulement un lancement sans route explicite vers un Project ou la liste. Un identifiant invalide affiche un retour vers la liste sans interpréter l’URL comme un chemin. Réglages appelle `tools` pour afficher l’état et la version de `git`, `gh`, `glab`, `codex`, `claude` et `opencode` ; cette disponibilité ne lance, n’installe et n’orchestre aucun harness.

## Contrats et effets

- Le domaine définit Machine, Project (groupe nommé de dépôts), Repository (dépôt Git logique), Thread (checkout local ou worktree d’un Repository), Session (panneau) et Run (exécution). Un sous-agent est un Run lié à un parent, non une deuxième implémentation du moteur.
- Définir une source de vérité pour les schémas de données traversant protocole et stockage. Déduire les types TypeScript d'Effect Schema ; valider les commandes entrantes, événements et données persistées à leur frontière. Ne pas confondre enregistrement SQL, modèle métier et projection exposée à l'UI.
- Le daemon est l'autorité sur les Runs, terminaux et données durables. Effect gère les erreurs explicites et le cycle de vie des ressources ; fermer une Session UI n'autorise pas à tuer silencieusement un Run. Annulation et nettoyage doivent atteindre les enfants et les processus concernés.
- Adapter chaque harness CLI au même contrat de lancement, capacités, flux d'événements et arrêt. L'orchestrateur du daemon contrôle la création de sous-agents, leurs permissions et la concurrence ; les messages normalisés évitent que le renderer dépende du format de Codex, Claude ou OpenCode.
- Les événements utiles à la reprise sont persistés avant ou avec leur publication ; un flux live seul n'est pas un historique. La fermeture du desktop laisse le daemon vivant ; un redémarrage du daemon restaure les métadonnées, mais ne ressuscite pas l'état interne d'un shell mort.
- Composer un événement structuré par opération avec evlog plutôt que journaliser chaque étape par plusieurs systèmes. Ne pas enregistrer tokens, sorties brutes sensibles, prompts privés ou chemins complets sans nécessité diagnostique. Conserver les erreurs internes séparées des messages utilisateur.

## Portée des dépendances

Chef adopte TanStack Router pour naviguer dans le renderer, sans imposer TanStack Start ou Query. Le routeur valide déjà les paramètres d'URL ; nuqs reste une option si un besoin d'état URL avancé apparaît et si son adaptateur expérimental répond au parcours Electron. SQLite/Effect Schema restent les choix de stockage et de validation ; ajouter d'autres bibliothèques seulement en réponse à un besoin réel.
