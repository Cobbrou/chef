# RFC 0003 : app mobile

- Statut : brouillon, design. Un POC existe sur la [PR #128](https://github.com/Romariin/chef/pull/128).
- RFC liées :
  - [RFC 0001, environnements distants](https://github.com/Romariin/chef/pull/126) : daemon headless par
    environnement, `hello`, scopes, pairing, `client-runtime`, flux d'activité, ntfy. Cette RFC-ci en est le client
    mobile et n'introduit pas de second protocole.
  - [RFC 0002, orchestrateur multi-moteurs](https://github.com/Romariin/chef/pull/127) : moteurs (Claude Code,
    Codex, OpenCode, OMP, Pi), capacités par moteur et events normalisés. Le mobile ne voit que le protocole
    neutre.
- Périmètre : nouveau workspace `apps/mobile`, package `packages/client-runtime` (prévu à l'étape 5 de la RFC
  0001), et les besoins protocole/daemon propres au mobile.
- Hors périmètre : `docs/agents/*.md` (figés).

---

## 1. Contexte

Le propriétaire veut lancer un Thread sur un VPS, partir du travail et suivre ou relire depuis son téléphone. La
RFC 0001 rend ça possible côté daemon : un daemon par environnement, joignable par Tailscale, avec un token par
appareil limité à `read` et `operate`. Il manque le client : quels écrans, quelle techno, ce qu'il faut en plus
dans le protocole, et dans quel ordre le livrer.

Le POC de la PR #128 a déjà validé le chemin de bout en bout : une app Expo se connecte en TCP à un vrai daemon
avec un token, fait le `hello`, liste les threads, suit un run Claude Code en direct, envoie un prompt de suivi,
refuse une approbation et se reconnecte après un redémarrage du daemon (§11).

## 2. Goals / Non-goals

### Goals

- **G1 : suivre.** Voir en un coup d'œil, sur tous les environnements, ce qui tourne, ce qui attend une réponse et
  ce qui s'est terminé pendant l'absence.
- **G2 : débloquer.** Répondre à une approbation ou à une question, arrêter un run, envoyer un prompt de suivi.
- **G3 : être prévenu.** Recevoir une notification quand un run finit, échoue ou attend, et ouvrir le bon Thread
  en un tap.
- **G4 : relire.** Lire le transcript et le diff d'un Thread, voir l'état de sa PR, demander une modification.
- **G5 : lancer.** Démarrer un Thread sur l'environnement et le moteur choisis, ou laisser `Auto` choisir.
- **G6 : appairer.** Ajouter un environnement en scannant un QR code, sans rien taper.
- **G7 : partager le code.** Réutiliser `@chef/protocol`, `@chef/domain` et `@chef/client-runtime` tels quels,
  sans fork du protocole pour le mobile.

### Non-goals (v1)

- **NG1 : pas de terminal.** Le token mobile n'a pas le scope `terminal` (RFC 0001, Q8). On n'affiche pas non
  plus le scrollback.
- **NG2 : pas d'administration.** Pas de création de Project, de gestion des comptes agent, de skills ni de
  login agent depuis le téléphone (scope `admin`).
- **NG3 : pas d'édition de code.** Pas d'éditeur ni de staging fin. Une demande de modification passe par un
  prompt.
- **NG4 : pas de relais cloud.** Connexion directe par Tailscale ou LAN, comme dans la RFC 0001 (NG5). Les
  notifications passent par ntfy (§9).
- **NG5 : pas d'exécution en arrière-plan.** Le téléphone ne garde pas de socket ouverte en arrière-plan. C'est
  ntfy qui réveille l'utilisateur.
- **NG6 : pas de tablette dédiée** en v1. L'iPad affiche l'app téléphone.

## 3. User stories

| #    | En tant que propriétaire, je veux…                                                              | Écran     | Commandes / events                                                      | Scope     |
| ---- | ----------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------- | --------- |
| US1  | voir depuis mon téléphone les threads qui tournent sur le VPS, et leur avancement               | 1, 2      | `snapshot`, `snapshot-changed`, `ThreadActivity`, `conversation`        | `read`    |
| US2  | être notifié quand un run se termine, échoue, ou attend une approbation ou une réponse          | 7         | `activity-feed`, notifier ntfy, deep link `chef://env/<id>/thread/<id>` | aucun     |
| US3  | répondre à une approbation ou à une question depuis la notification, en deux taps               | 4         | `approval-requested`, `respond-approval` (avec `answers`)               | `operate` |
| US4  | relire le diff d'un Thread et demander une modification sur une ligne                           | 3         | `workspace-changes`, `workspace-file-diff`, `send-message`              | `read`    |
| US5  | envoyer un prompt de suivi, ou arrêter un run qui part dans le mauvais sens                     | 2         | `send-message`, `cancel-run`                                            | `operate` |
| US6  | démarrer un nouveau Thread sur un environnement et un moteur choisis, ou laisser `Auto` choisir | 5         | `start-conversation`, `environment-load`, capacités moteurs (RFC 0002)  | `operate` |
| US7  | appairer mon téléphone avec un environnement en scannant un QR code, et pouvoir le révoquer     | 6         | `chef-daemon pair`, `pair-device`, `list-devices`, `revoke-device`      | `admin`\* |
| US8  | retrouver, après une nuit hors ligne, ce qui s'est passé sur chaque environnement               | 1         | `activity-feed { after }`, `snapshot { since }`                         | `read`    |
| US9  | écrire un brouillon dans le métro et le lancer quand l'environnement revient                    | Drafts, 5 | Drafts côté client (RFC 0001, étape 13), `start-conversation`           | `operate` |
| US10 | voir l'état de la PR d'un Thread (checks, mergeable) et ouvrir la PR sur GitHub                 | 3 (PR)    | `thread-pull-requests`                                                  | `read`    |
| US11 | continuer un Thread du Mac sur le VPS avant de partir                                           | 2 (menu)  | `export-thread-handoff` / `import-thread-handoff` (RFC 0001, étape 17)  | `operate` |

\* `pair-device` est appelé par le téléphone avec le secret à usage unique, avant d'avoir un token. Le
lancement de `chef-daemon pair` et la révocation se font côté desktop ou CLI, qui ont `admin`.

## 4. Architecture d'information et écrans

### 4.1 Navigation

```text
Tab bar
├── Threads            (inbox unifiée, tous environnements)
│   └── Thread         segments Chat | Changes | PR, menu « Continuer sur… », « Archiver »
│       └── Approval   feuille modale (aussi ouverte depuis une notification)
├── Environments       liste, état, routes, scopes
│   └── Pair           scan QR / coller un lien / saisie manuelle, puis confirmation
├── Drafts             brouillons locaux, file d'attente par environnement
└── Settings           notifications (ntfy), verrou biométrique, apparence, à propos
Modales globales : New thread (bouton +), Approval
Deep links : chef://env/<environmentId>/thread/<threadId>, chef://pair?env=<url>#<secret>
```

La clé d'un Thread côté client est `(environmentId, threadId)`, comme sur le desktop (RFC 0001, §3.1). La route
`/env/[environmentId]/thread/[threadId]` est la même que le deep link, ce qui évite une table de routage à part.

### 4.2 Écrans

Les maquettes sont des pages HTML/CSS statiques qui reprennent les tokens de `packages/ui` (neutres shadcn, primaire
indigo, police Outfit, thème sombre). La source est [`mockups.html`](./assets/0003-mobile/mockups.html), et
l'[aperçu complet](./assets/0003-mobile/overview.png) montre les sept écrans côte à côte.

| 1. Threads                                      | 2. Thread en direct                           | 3. Revue du diff                          | 4. Approbation                                       |
| ----------------------------------------------- | --------------------------------------------- | ----------------------------------------- | ---------------------------------------------------- |
| ![Threads](./assets/0003-mobile/s1-threads.png) | ![Thread](./assets/0003-mobile/s2-thread.png) | ![Diff](./assets/0003-mobile/s3-diff.png) | ![Approbation](./assets/0003-mobile/s4-approval.png) |

| 5. Nouveau thread                                         | 7. Notifications                                            |
| --------------------------------------------------------- | ----------------------------------------------------------- |
| ![Nouveau thread](./assets/0003-mobile/s5-new-thread.png) | ![Notifications](./assets/0003-mobile/s7-notifications.png) |

**6. Environnements et appairage** (liste, scan du QR, confirmation) :

![Environnements et appairage](./assets/0003-mobile/s6-pairing.png)

Les [états](./assets/0003-mobile/states.png) (vide, chargement, hors ligne, token refusé, run terminé, approbation
en attente, question) sont sur une planche à part. Le streaming est l'écran 2.

**1. Threads (inbox).** C'est l'écran d'accueil. Les filtres par environnement sont des puces avec un point d'état.
Les Threads sont groupés par **ce qu'ils demandent** plutôt que par Project :

- « Needs you » : `awaiting-approval` et questions en attente ;
- « Running » : `preparing` et `running`, avec une barre d'activité ;
- « Finished while you were away » : entrées du flux d'activité depuis la dernière ouverture ;
- le reste, par activité récente.

Chaque ligne montre le Project, l'environnement, le moteur, le diff (+/−) et l'état de la PR. Un environnement hors
ligne garde ses Threads visibles depuis le cache, grisés et marqués « cached ». On peut tirer pour rafraîchir, ce
qui relance les connexions. Le badge de l'onglet compte les Threads « Needs you ».

**2. Thread.** L'en-tête porte l'environnement, le moteur, le modèle, l'effort et le mode de workspace. Le segment
`Chat | Changes | PR` évite une navigation profonde. Dans le transcript :

- les messages assistant sont en Markdown, avec un curseur de streaming ;
- les outils sont sur une ligne mono avec un point d'état, et se déplient au tap ;
- les blocs de réflexion (`thinking-delta`) sont repliés par défaut ;
- le pied affiche la durée et le coût du run.

Le composer gère le texte, les pièces jointes (photo, capture) et la dictée système. Il propose `Stop` quand un
run est actif. Le menu `…` contient « Continuer sur… », « Archiver » et « Copier le lien ».

**3. Changes.** On voit la liste des fichiers avec +/−, puis le diff unifié par fichier, avec un défilement
horizontal pour les lignes longues. Un appui long sur une ligne ouvre le composer prérempli avec
`@fichier:ligne` (mention de fichier existante). « Request changes » envoie un prompt. L'onglet PR montre les
checks, l'état mergeable et un lien vers la forge. Les actions Git (commit, push, merge) demandent le scope `git`,
que le token mobile n'a pas par défaut. Elles sont donc masquées, et pas seulement désactivées (Q4).

**4. Approbation.** C'est une feuille modale au-dessus du Thread, ouverte aussi depuis la notification. Elle
montre l'outil, l'entrée formatée (commande, chemin, diff d'une écriture), le cwd et les drapeaux utiles. Les choix
sont `Deny`, `Always for <label>` (quand `alwaysAllow` est présent) et `Allow once`, qui est le bouton principal.
Pour une question (`questions[]`), on affiche les options en liste avec sélection simple ou multiple. Pour un plan
(`plan`), on affiche le Markdown avec « Approuver le plan ». Si le moteur n'applique pas d'approbations (Pi, RFC
0002 §5.5), le composer le signale avant le lancement.

**5. Nouveau thread.** On commence par le prompt, avec les mentions `@` servies par `search-files` sur
l'environnement cible. Ensuite :

- **environnement** : `Auto` en premier, qui affiche son choix et la raison (charge remontée par
  `environment-load`), puis chaque environnement avec son état. Un environnement hors ligne propose « queue as
  draft » ;
- **Project** : cherché par `remoteKey` sur l'environnement cible ;
- **moteur, modèle et effort**, lus dans le snapshot cible et filtrés par les capacités moteur de la RFC 0002 ;
- **workspace** : nouveau worktree par défaut ;
- **mode d'approbation**.

Le choix est figé au lancement (RFC 0001, §3.3).

**6. Environnements et appairage.** Pour chaque environnement : nom, état, latence, route active (LAN, tailnet,
https) et routes de secours, version du daemon et du protocole, scopes du token, puis « Oublier ».
L'appairage se fait par scan du QR de `chef-daemon pair`, par collage d'un lien `chef://pair`, ou par saisie
manuelle. Il se termine **toujours** par un écran de confirmation qui montre le nom de la machine, la plateforme
et l'URL renvoyés par le daemon, avec les scopes accordés (§7).

**7. Notifications.** Le titre porte l'événement, le corps le Thread, et le sous-titre l'environnement. Un tap
ouvre le deep link. Il n'y a ni transcript ni code dans la notification.

## 5. Choix technique

### 5.1 Options

| Option                                  | Pour                                                                                                                                                            | Contre                                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A. Expo / React Native + TypeScript** | Même langage et mêmes packages (`protocol`, `domain`, `client-runtime`), Keychain/Keystore, deep links et caméra natifs, Expo Go pour itérer, build web gratuit | Pas de DOM : les composants shadcn/Base UI, `@pierre/diffs` et le Markdown du desktop ne se réutilisent pas tels quels                           |
| B. PWA (renderer web responsive)        | Zéro app store, réutilise le renderer et Tailwind                                                                                                               | Push iOS limité, pas de Keychain (token en `localStorage`), sockets coupées en arrière-plan, pas de scan QR fiable, le renderer suppose Electron |
| C. Capacitor autour d'un renderer web   | Réutilise les composants web, accès natif par plugins                                                                                                           | UI web dans une webview (scroll, clavier, gestes), le renderer actuel est fortement couplé au desktop (panneaux, xterm)                          |
| D. Natif Swift + Kotlin                 | Meilleure intégration OS                                                                                                                                        | Deux codebases, aucun partage avec le protocole Effect Schema, coût hors de portée pour un projet solo                                           |
| E. Tauri mobile                         | Rust + web                                                                                                                                                      | Écosystème mobile jeune, pas de réutilisation TypeScript côté logique client                                                                     |

**Recommandation : A, Expo (SDK 58, React Native 0.88, React 19.3) avec expo-router.** T3 Code et Happy ont aussi
un client mobile React Native (voir le [benchmark de la RFC 0001](https://github.com/Romariin/chef/pull/126)). Le POC confirme les points qui comptaient :

- `@chef/protocol` et Effect Schema tournent tels quels côté client (décodage de toutes les réponses) ;
- React 19.3 est la version déjà hoistée par le monorepo, et Bun + Turborepo + Metro fonctionnent sans config
  spéciale ;
- le build web sert de banc de test automatisable (Playwright).

Effect suit la décision de la RFC 0002 : `client-runtime` et `apps/mobile` passent à Effect 4 en même temps que
`protocol` et `domain`, puisqu'ils consomment leurs schémas. Le POC est encore en Effect 3, comme `main`.

**(à vérifier)** : les performances d'Effect Schema sous Hermes sur un gros snapshot. Le POC n'a tourné que sur
le web. L'étape 12 de la RFC 0001 (snapshot sans images, abonnements) réduit de toute façon la taille.

### 5.2 Ce qui est partagé, ce qui ne l'est pas

| Couche                    | Desktop                                     | Mobile                                                                             | Partagé                           |
| ------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------- |
| Types et schémas          | `@chef/protocol`, `@chef/domain`            | idem                                                                               | oui, tel quel                     |
| Connexion, reconnexion    | `main` (aujourd'hui), puis `client-runtime` | `@chef/client-runtime`                                                             | oui (étape 5 de la RFC 0001)      |
| Transcript, fusion events | `pages/thread/model/use-conversation.ts`    | `@chef/client-runtime/transcript`                                                  | à converger vers le package       |
| État UI                   | Zustand                                     | Zustand (le POC utilise un store minimal à `useSyncExternalStore`)                 | conventions, pas le code          |
| Composants                | shadcn sur Base UI, Tailwind v4             | primitives RN, voir §5.3                                                           | tokens seulement                  |
| Diff, Markdown            | `@pierre/diffs`, `react-markdown`           | Markdown RN natif, diff maison ou composant DOM Expo (`"use dom"`) **(à évaluer)** | éventuellement via DOM components |
| Secrets                   | `safeStorage`                               | `expo-secure-store`                                                                | non                               |

Le package `client-runtime` reste pur : pas de Node, pas d'Electron, seulement `fetch`, `WebSocket` et les
timers, disponibles dans React Native, les navigateurs, Bun et Node 22. Le desktop l'utilisera dans `main` à
l'étape 5 de la RFC 0001, et le mobile dès maintenant.

### 5.3 Design system

Le desktop utilise Tailwind v4 et des tokens CSS en `oklch` (`packages/ui/src/styles/globals.css`). Trois
options côté mobile :

1. **Tokens partagés + `StyleSheet`** (ce que fait le POC) : on extrait les tokens en un module TypeScript
   généré depuis `globals.css` (oklch converti en hex sRGB), consommé par le mobile. Ça ne demande aucune
   dépendance, et le lint shadcn est désactivé pour `apps/mobile/**` puisqu'il cible des classes web.
2. **NativeWind + React Native Reusables** : on garde des `className` Tailwind et des composants façon shadcn
   (Button, Card, Sheet, Select…) sur React Native. La parité visuelle et mentale avec le desktop est
   meilleure. **(à vérifier)** : la maturité de NativeWind v5 avec Tailwind v4, et la compatibilité avec les
   règles `shadcn/*` d'oxlint.
3. Tamagui ou Unistyles : performants, mais un troisième système de style à apprendre.

**Recommandation :** l'option 1 pour le jalon M1, puis une évaluation de l'option 2 au jalon M2, quand il y aura
assez d'écrans pour que la parité de classes compte. Dans les deux cas, les **tokens viennent d'une seule
source** (`packages/ui`), exposée par un nouvel export `@chef/ui/tokens` sans dépendance React. Cela demande une
entrée dans `tooling/check-imports.mjs`. La police Outfit est chargée avec `expo-font`.

## 6. Exigences protocole et daemon

### 6.1 Ce que le mobile attend de la RFC 0001

| Besoin mobile                                         | Mécanisme                                                           | Étape RFC 0001 | État après le POC (#128)                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Savoir à qui on parle, refuser un daemon incompatible | `hello` → `protocolVersion`, `environmentId`, `capabilities`        | 1              | **fait** (minimal) : `hello`, refus de version majeure, `hello` obligatoire en TCP                                                    |
| Ne jamais donner terminal ni admin au téléphone       | scopes par commande, table exhaustive                               | 2              | **fait** : `commandScopes` exhaustif au typecheck, token TCP `read,operate` par défaut                                                |
| Afficher un nom d'environnement lisible               | `Machine.name`, `platform`, `rename-machine`                        | 3              | partiel : `hello.machine.name = os.hostname()`                                                                                        |
| Logique de connexion partagée                         | `packages/client-runtime`                                           | 5              | **amorcé** : `connection`, `links`, `transcript`                                                                                      |
| Lancer « le même repo » ailleurs, mode Auto           | `remoteKey`, `environment-load`                                     | 9              | à faire                                                                                                                               |
| Notifications et « pendant ton absence »              | `activity_feed`, `activity-feed { after }`, notifier ntfy, présence | 10             | à faire                                                                                                                               |
| Bande passante raisonnable en 4G                      | `subscribe`, `snapshot { since }`, `project-image`                  | 12             | à faire (le POC reçoit encore tout en broadcast)                                                                                      |
| Brouillons hors ligne, sélection propre à l'appareil  | Drafts et navigation côté client                                    | 13             | à faire (le mobile n'appelle jamais `select-thread`)                                                                                  |
| Joindre le daemon et s'authentifier par appareil      | `--listen`, `devices`, `pair-device`, tickets, `Origin`             | 14             | partiel : listener TCP, bearer, ticket WS à usage unique, vérification d'`Origin` ; **pas** de table `devices` ni d'échange de secret |
| « Continuer sur… » depuis le téléphone                | `export-thread-handoff` / `import-thread-handoff`                   | 17             | à faire                                                                                                                               |

Ordre minimal pour un mobile utilisable au quotidien : **1 → 2 → 3 → 5 → 14 → 12 → 10**. Les étapes 6 à 9 (SSH
géré, renderer multi-environnements) concernent le desktop et peuvent avancer en parallèle.

### 6.2 Ce que le mobile attend de la RFC 0002

- Les **capacités par moteur** dans le snapshot et dans `hello.capabilities.engines` : le composer (écran 5) ne
  propose que les moteurs installés et disponibles, avec leurs modèles et niveaux d'effort.
- Des **approbations normalisées** (`approval.requested` avec `requestId`, questions, plan), pour que l'écran 4
  reste identique quel que soit le moteur.
- `approvals.enforcement = "none"` (Pi) : un avertissement explicite au lancement et dans l'en-tête du Thread.
- Le **coût et l'usage** par run quand le moteur les remonte (Claude, Codex, OpenCode natif), affichés en pied de
  run.

### 6.3 Besoins nouveaux, propres au mobile

Ce sont des propositions à intégrer à la RFC 0001 si elles sont retenues.

1. **Replay compacté** : `conversation { threadId, after, compact: true }` renvoie les messages déjà
   concaténés (un `message` par `messageId` au lieu de centaines de `message-delta`) et omet les
   `thinking-delta`, sauf demande explicite. Le streaming live reste en deltas. Sur le thread du POC, 29 events
   pour une réponse d'une phrase : sur un vrai run, le replay brut coûte cher en 4G.
2. **Présence par appareil** : `presence { threadId | null }` envoyé au premier plan, pour que le notifier ntfy se
   taise sur le Thread qu'on regarde (déjà prévu au §8 de la RFC 0001, à rendre explicite dans le protocole).
3. **Diff paginé** : `workspace-file-diff` avec une limite d'octets et un curseur, pour ne pas charger un fichier
   généré de 5 Mo sur le téléphone.
4. **Origin des clients natifs** : React Native (iOS et Android) envoie un en-tête `Origin` dérivé de l'URL. Le POC
   accepte donc un `Origin` égal au `Host` en plus de la liste blanche. Ce n'est pas un affaiblissement, puisque
   l'authentification repose sur le token, pas sur un cookie. À inscrire dans la RFC 0001 §4.
5. **Ticket WebSocket comme chemin par défaut** : `POST /v1/ws-ticket` avec le bearer, puis `ws://…/?ticket=`
   (30 s, usage unique). C'est le seul chemin qui marche à l'identique sur le web, iOS et Android, et il permet de
   distinguer « token refusé » (401 sur le ticket) de « daemon injoignable ».

## 7. Sécurité

Le téléphone est l'appareil le plus exposé (perte, vol, apps tierces). Les règles :

- **Stockage** : token et registre des environnements dans `expo-secure-store` (Keychain iOS en
  `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, donc exclu des sauvegardes iCloud et non transférable, et Keystore
  Android). Rien dans `AsyncStorage`. Le cache de snapshot (§8) ne contient pas de secret, mais il contient des
  noms de fichiers et des extraits de transcript : on le stocke dans le répertoire privé de l'app, et on le purge
  à l'oubli d'un environnement.
- **Scopes** : le token mobile porte `read` + `operate` par défaut (RFC 0001, Q8). L'UI lit `hello.scopes` et
  **masque** les actions hors scope. Le daemon reste l'autorité : un client modifié est refusé commande par
  commande (vérifié par le test e2e du POC sur `create-project`).
- **Transport** : https (`tailscale serve`), ou http seulement vers loopback, une adresse tailnet (100.64/10,
  `*.ts.net`) ou une route LAN explicitement ajoutée. Un token appairé en https n'est jamais renvoyé en clair
  (RFC 0001 §4.2). Le token ne va jamais dans l'URL : il est échangé contre un ticket court.
- **Appairage** : le secret du QR est à usage unique (TTL 5 min) et dans le fragment. Il est échangé contre un
  token d'appareil de 256 bits, et un échange peut réduire les scopes, jamais les élargir. Comme un lien
  `chef://pair` peut venir de n'importe où, **l'app n'appaire jamais sans écran de confirmation** (nom,
  plateforme, URL, scopes). Sinon, un lien piégé pourrait faire envoyer des prompts et des pièces jointes vers
  le daemon d'un attaquant.
- **Révocation** : `list-devices` et `revoke-device` côté desktop/CLI (scope `admin`). Un appareil révoqué est
  déconnecté immédiatement. En cas de perte du téléphone, la procédure est documentée dans Settings du desktop.
- **Verrou local (optionnel)** : Face ID / empreinte (`expo-local-authentication`) pour ouvrir l'app, ou
  seulement pour les actions `operate` (approuver, lancer). Le contenu est flouté dans le sélecteur d'apps.
- **Notifications** : seulement un titre, le nom de l'environnement et le deep link. Pas de transcript, de
  commande ni de chemin. Les actions ntfy de type `http` (qui devraient embarquer un token) sont exclues : le tap
  ouvre l'app, qui répond avec son propre token.
- **Logs** : jamais de token, de prompt ni de sortie d'outil dans les logs du client (même règle que le daemon).

## 8. Hors ligne et reconnexion

Le modèle est celui de la RFC 0001 §5.2, que le POC implémente déjà en partie dans `EnvironmentConnection`.

- **Deux états par environnement** : `transport` (`connecting`, `connected`, `offline`, `incompatible`,
  `unauthorized`) et `data` (`fresh`, `syncing`, `stale`). L'UI affiche un point par environnement et un bandeau
  « cached » sur les données périmées.
- **Cache** : le dernier snapshot de chaque environnement et les derniers transcripts ouverts sont persistés
  (`expo-sqlite`), et lisibles hors ligne en lecture seule. À l'ouverture, l'app affiche le cache tout de suite,
  puis `snapshot { since: revision }` (étape 12) le rafraîchit.
- **Reconnexion** : backoff exponentiel à jitter plafonné à 5 min et remis à zéro après 10 s de connexion
  stable (fait dans le POC). Au retour au premier plan ou au retour du réseau, on retente immédiatement (fait
  dans le POC avec `AppState`). Après chaque reconnexion, on renvoie `hello`, puis `subscribe` (étape 12), et on
  rejoue chaque Thread ouvert depuis sa dernière séquence contiguë.
- **Ordre des events** : on fusionne par `sequence`. Un trou déclenche un replay depuis la dernière séquence
  contiguë, et un event live n'est jamais une source (fait dans le POC).
- **Arrière-plan** : iOS coupe la socket quelques secondes après le passage en arrière-plan. On ne lutte pas : on
  ferme proprement, et c'est ntfy qui prévient. À la réouverture, `activity-feed { after }` construit la section
  « Finished while you were away ».
- **Multi-routes** : on essaie la liste ordonnée des routes de l'environnement (LAN, tailnet, https) et on
  garde la première qui répond **avec le bon `environmentId`** (RFC 0001 §4.2).
- **Brouillons** : un prompt écrit hors ligne devient un Draft local, rattaché à un environnement cible. Il est
  proposé au lancement (pas envoyé automatiquement) quand l'environnement revient, l'app étant au premier plan.

## 9. Notifications via ntfy

```text
daemon (VPS)                          ntfy (ntfy.sh ou auto-hébergé)             téléphone
activity_feed ──► notifier ──POST──►  topic chef-<aléa 128 bits> ──APNs/FCM──►   app ntfy ou Chef
                  (sauf présence)      title, body, click=chef://env/…/thread/…  tap → deep link → Thread
```

- **Événements** : `awaiting-approval`, `asked-question`, `run-completed` et `run-failed` (RFC 0001 §8). Le
  notifier se tait si un appareil a signalé sa présence sur ce Thread.
- **Configuration par environnement** : URL du serveur ntfy, topic (aléatoire, il fait office de secret), et
  token d'accès ntfy si le serveur est protégé. Le tout est stocké par le daemon et jamais renvoyé en clair au
  client.
- **v1 : l'app ntfy officielle**, abonnée au topic. Le champ `click` porte le deep link `chef://…`, qui ouvre
  Chef. Ça ne demande aucun compte Apple ou Google côté Chef. Sur iOS, un serveur auto-hébergé doit configurer
  `upstream-base-url: https://ntfy.sh` pour des notifications instantanées. ntfy.sh ne reçoit alors qu'un
  identifiant de message, pas le contenu **(à vérifier dans la doc ntfy actuelle)**.
- **v2 : notifications natives dans Chef**, en s'abonnant au topic depuis l'app (UnifiedPush sur Android, ou un
  relais APNs). Cela demande un compte Apple Developer et un serveur qui détient la clé APNs : c'est le « relais
  minimal » que la RFC 0001 repousse (NG5).
- **Contenu** : titre du Thread, nom de l'environnement, type d'événement. Rien d'autre.

## 10. Jalons

Chaque jalon est une série de PR mergeables seules, dans l'ordre des étapes de la RFC 0001 dont il dépend.

| Jalon                           | Contenu                                                                                                                                                                                               | Dépend de (RFC 0001)    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| **M0 : POC** (fait, #128)       | Listener TCP + token + ticket, `hello`, scopes par commande, `client-runtime` minimal, app Expo : appairage manuel, threads multi-environnements, thread en direct, prompt de suivi, approbations     | -                       |
| **M1 : lecture fiable**         | `client-runtime` partagé avec le desktop, tokens `@chef/ui/tokens`, Markdown, cache persistant hors ligne, multi-routes, inbox groupée « Needs you / Running / Finished », écran Environments complet | 1, 2, 3, 5, 12          |
| **M2 : agir**                   | Feuille d'approbation complète (questions, plan, `always`), Stop, pièces jointes, composer « New thread » avec environnements, `Auto` et moteurs (RFC 0002), Drafts locaux                            | 9, 13, RFC 0002 étape 5 |
| **M3 : être prévenu**           | `activity-feed`, notifier ntfy, présence, deep links, badge « pendant ton absence »                                                                                                                   | 10                      |
| **M4 : relire**                 | Onglets Changes et PR, diff paginé, « Request changes » sur une ligne, « Continuer sur… »                                                                                                             | 17, §6.3                |
| **M5 : appairer et distribuer** | `chef-daemon pair` + QR (`expo-camera`), `pair-device`, devices et révocation, écran de confirmation, verrou biométrique, dev build puis TestFlight / APK interne                                     | 14                      |

M1 et M5 peuvent s'inverser si l'appairage manuel devient pénible : le POC fonctionne déjà avec un token unique
par daemon.

## 11. Résultats du POC (PR #128)

- **Daemon** : `CHEF_DAEMON_TCP=host:port` et `CHEF_DAEMON_TOKEN` (32 caractères minimum). Bearer à l'upgrade
  ou ticket WS à usage unique. `Origin` vérifié. `hello` obligatoire en TCP. Scopes `read,operate` par défaut.
  Sans `CHEF_DAEMON_TCP`, le comportement ne change pas.
- **Tests** : 12 tests Bun, dont un e2e qui lance le daemon buildé (mauvais token refusé, origine étrangère
  refusée, `hello`, liste des threads, commande `admin` refusée, `hello` obligatoire, ticket à usage unique,
  socket Unix toujours `admin`). `lint`, `typecheck` et `format:check` passent.
- **App** : export web Expo piloté par Playwright contre un vrai daemon et un vrai run Claude Code (Opus 5.5,
  effort medium). Le parcours appairage, liste, thread, prompt de suivi, approbation refusée, mauvais token,
  coupure et reconnexion fonctionne. Les captures sont dans
  [`docs/poc/mobile/`](https://github.com/Romariin/chef/tree/poc/mobile/docs/poc/mobile).
- **Constats utiles au design** : React Native envoie un `Origin` (§6.3.4), le replay brut est bavard (§6.3.1),
  et le ticket WS simplifie le diagnostic « token refusé » (§6.3.5).
- **Non testé** : iOS et Android réels (pas d'appareil depuis la box Linux), Effect Schema sous Hermes.

## 12. Questions ouvertes

1. **Distribution** : un compte Apple Developer (99 $/an) pour TestFlight et les notifications natives ? Sans
   lui, on reste sur Expo Go et des dev builds, avec l'app ntfy pour les notifications.
2. **Design system** : `StyleSheet` + tokens partagés, ou NativeWind + React Native Reusables dès M2 (§5.3) ?
3. **Navigation** : une tab bar à quatre onglets, ou une inbox unique avec les environnements dans un tiroir ?
   Les maquettes montrent la tab bar.
4. **Scope `git` sur mobile** : faut-il pouvoir merger une PR depuis le téléphone ? Si oui, ce serait un scope
   opt-in à l'appairage, jamais par défaut.
5. **Langue de l'UI** : anglais comme le desktop, ou français ? Les maquettes sont en anglais pour rester
   alignées sur le desktop.
6. **ntfy** : ntfy.sh (zéro hébergement, topic secret) ou une instance auto-hébergée sur le VPS ?
7. **Verrou biométrique** : à l'ouverture de l'app, ou seulement pour les actions `operate` ?
8. **Android** : une priorité égale à iOS, ou iOS d'abord ?
