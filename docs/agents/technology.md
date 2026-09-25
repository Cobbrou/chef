# Technologies et frontières runtime

À lire pour amorcer le monorepo ou modifier le daemon, le protocole, les contrats TypeScript, la persistance, les processus, les agents ou la journalisation. Voir [Architecture](architecture.md) pour la propriété des modules et la [spec](https://github.com/Romariin/chef-new/issues/1) pour l'ordre des parcours. Ne pas transformer les technologies des phases ultérieures en dépendances de la première tranche.

## Stack retenue

| Besoin | Choix | Frontière |
| --- | --- | --- |
| Langage et outillage | TypeScript strict, Bun workspaces/scripts/tests, Turborepo | Bun n'est pas imposé au daemon PTY. |
| Desktop et packaging | Electron, Electron Forge | Main/preload et renderer isolés. |
| Renderer | React, Vite, TanStack Router, Tailwind CSS v4, shadcn/ui sur Base UI, Zustand | Navigation typée, état UI transitoire et Feature-Sliced Design ; suivre [UI](ui.md) et [Architecture](architecture.md). |
| Agencement et édition | `react-resizable-panels`, xterm.js, Monaco Diff Editor | Panneaux/onglets, émulation terminal, revue de diff ; aucun accès système direct. |
| Cœur | Effect et Effect Schema | Services, Layers, erreurs typées, Scope/Fiber/Stream et décodage aux frontières. Partir d'une version stable, pas d'une RC imposée. |
| Daemon et terminal | Node.js, `node-pty` | Le daemon conserve les PTY et Runs après fermeture de la fenêtre. |
| Données locales | SQLite, `@effect/sql` et client SQLite Node | Métadonnées et historique nécessaires à la reprise ; Drizzle seulement si un besoin réel apparaît. |
| Journalisation | evlog | Un seul adaptateur d'observabilité depuis le cœur Effect. |
| Outils locaux | CLI `git`, puis `gh` pour GitHub ; `glab` plus tard pour GitLab | Réutiliser l'authentification installée, sans SDK ni secrets de forge recopiés. |
| Vérification | Bun test pour les vrais cas limites isolés, Playwright pour Electron ; Storybook/Vitest avec Chromium pour le package UI | Le runner Vitest est limité aux stories UI ; voir [Testing](testing.md). |
| Catalogue UI | Storybook React/Vite dans le workspace UI, addon Vitest avec le fournisseur Playwright | Node ≥ 22.12 et Bun ≥ 1.3.14 ; dépendances de développement, sans service externe. |

## Projects locaux

La page Projets importe le chemin absolu d’un checkout Git existant, y compris sans premier commit. Le daemon valide le dépôt avec le Git local avant toute insertion SQLite ; un chemin absent, non Git, situé dans les métadonnées ou un dépôt nu est refusé. Aucun compte ni accès réseau n’est nécessaire.

Le Project conserve un identifiant opaque, un nom et le chemin canonique du checkout importé. L’identité du dépôt repose sur le répertoire Git commun canonique : réimporter un sous-dossier, un lien symbolique ou un autre worktree du même dépôt retrouve le même Project, sans créer de Thread. SQLite conserve aussi la dernière destination Project ou liste.

Le protocole expose `snapshot`, `import-project` et `select-project` dans une enveloppe `{ id, command }`. Chaque mutation répond avec le snapshot autoritaire et diffuse `snapshot-changed` aux fenêtres connectées. Les routes `#/` et `#/projects/<id>` possèdent l’écran actif ; la préférence du daemon initialise seulement un lancement sans route explicite. Un identifiant invalide ou inconnu affiche un retour vers la liste sans interpréter l’URL comme un chemin local.

## Contrats et effets

- Le domaine définit Machine, Project (dépôt logique), Thread (checkout local ou worktree), Session (panneau) et Run (exécution). Un sous-agent est un Run lié à un parent, non une deuxième implémentation du moteur.
- Définir une source de vérité pour les schémas de données traversant protocole et stockage. Déduire les types TypeScript d'Effect Schema ; valider les commandes entrantes, événements et données persistées à leur frontière. Ne pas confondre enregistrement SQL, modèle métier et projection exposée à l'UI.
- Le daemon est l'autorité sur les Runs, terminaux et données durables. Effect gère les erreurs explicites et le cycle de vie des ressources ; fermer une Session UI n'autorise pas à tuer silencieusement un Run. Annulation et nettoyage doivent atteindre les enfants et les processus concernés.
- Adapter chaque harness CLI au même contrat de lancement, capacités, flux d'événements et arrêt. L'orchestrateur du daemon contrôle la création de sous-agents, leurs permissions et la concurrence ; les messages normalisés évitent que le renderer dépende du format de Codex, Claude ou OpenCode.
- Les événements utiles à la reprise sont persistés avant ou avec leur publication ; un flux live seul n'est pas un historique. La fermeture du desktop laisse le daemon vivant ; un redémarrage du daemon restaure les métadonnées, mais ne ressuscite pas l'état interne d'un shell mort.
- Composer un événement structuré par opération avec evlog plutôt que journaliser chaque étape par plusieurs systèmes. Ne pas enregistrer tokens, sorties brutes sensibles, prompts privés ou chemins complets sans nécessité diagnostique. Conserver les erreurs internes séparées des messages utilisateur.

## Portée des dépendances

Chef adopte TanStack Router pour naviguer dans le renderer, sans imposer TanStack Start ou Query. Le routeur valide déjà les paramètres d'URL ; nuqs reste une option si un besoin d'état URL avancé apparaît et si son adaptateur expérimental répond au parcours Electron. SQLite/Effect Schema restent les choix de stockage et de validation ; ajouter d'autres bibliothèques seulement en réponse à un besoin réel.
