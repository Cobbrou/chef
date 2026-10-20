# RFC 0001 — Environnements distants (daemon headless, multi-environnements)

- Statut : brouillon, design uniquement (aucun code)
- Périmètre : `apps/daemon`, `apps/desktop/src/main`, `packages/protocol`, `packages/database`, `packages/domain`
- Hors périmètre : `docs/agents/*.md` (figés, non modifiés par ce travail)

> Note de méthode : tout ce qui est décrit dans « État actuel » vient de la lecture du code de cette branche.
> Je n'ai pas pu lire la spec initiale (issue #1 de `Romariin/chef`, ex-`chef-new`) pendant ce travail. Les rapprochements
> avec elle restent donc à faire. Quand un point est incertain, il est marqué **(à vérifier)**.

---

## 1. Contexte & besoin

Aujourd'hui, Chef est une app strictement locale. Chaque machine (le Mac à la maison, le Linux au travail) a son
propre daemon, sa propre base SQLite, ses propres worktrees et ses propres comptes agent. Rien n'est partagé
entre elles. Le propriétaire veut :

1. **Plusieurs environnements actifs en même temps**, par exemple Mac, Linux pro et un VPS, tous visibles depuis un
   même client.
2. **Choisir l'environnement d'un Thread** : il lance un Thread sur le VPS, ferme son laptop, le Run continue, puis il
   reprend la revue (transcript, diff, terminal, PR) depuis une autre machine.
3. **Plus tard, un client mobile** pour envoyer des prompts, démarrer des Threads, répondre aux approbations et suivre
   l'avancement.

### Goals

- G1 — Un daemon **headless et autonome**, lançable sans Electron sur macOS, Linux et un VPS, et supervisable
  (systemd/launchd/Docker).
- G2 — Un client desktop connecté à **N environnements en même temps**, avec une liste unifiée de Projects et
  de Threads, chacun marqué par son environnement.
- G3 — **Dispatch** : au démarrage d'une conversation, on choisit l'environnement qui va posséder le Thread.
- G4 — **Attache tardive** : un client qui se (re)connecte des heures après retrouve le transcript complet,
  l'état du Run, les approbations en attente et l'historique des terminaux.
- G5 — Une **sécurité** adaptée à un daemon joignable par le réseau : authentification par appareil, chiffrement,
  révocation.
- G6 — Un protocole réutilisable tel quel par un futur client mobile.

### Non-goals (v1)

- NG1 — **Pas de réplication de données** entre environnements : pas de CRDT, pas de SQLite synchronisé, pas de
  Project « partagé » entre deux daemons.
- NG2 — **Pas de migration de Thread** d'un environnement à un autre. La session SDK Claude et les worktrees sont
  locaux à une machine (voir §2.4).
- NG3 — **Pas de synchronisation des credentials** (Claude, `gh`, clés SSH). Chaque environnement s'authentifie de
  son côté.
- NG4 — Pas de multi-utilisateur ni de RBAC : il y a un seul propriétaire, avec plusieurs appareils.
- NG5 — Pas de relais cloud hébergé par Chef en v1 (voir §8 pour le mobile).

---

## 2. État actuel

### 2.1 Comment le desktop trouve et lance le daemon

Tout se passe dans `apps/desktop/src/main/index.ts` :

- `dataDirectory()` vaut `CHEF_DATA_DIR` s'il est défini, sinon `app.getPath("userData")` en mode packagé, sinon
  `<repo>/.chef-dev` en dev.
- `connectOnce()` ouvre un WebSocket `ws://localhost/` sur la **socket Unix** `<dataDir>/daemon.sock` (via
  `createConnection` de `node:net`, avec un `handshakeTimeout` de 1500 ms).
- `ensureConnected()` commence par appeler `stopStaleDaemon()`. En dev seulement, cette fonction compare le mtime de
  `daemon.lock` à celui de `daemon/dist/index.js` et envoie SIGTERM au PID du lock si le daemon écoute. Ensuite :
  `connectOnce()`, et en cas d'échec `startDaemon()` puis des retries toutes les 150 ms pendant 8 s.
- `startDaemon()` fait `spawn(CHEF_NODE_EXECUTABLE || "node", [daemonEntry()], { detached: true, stdio: "ignore",
  env: { ...process.env, CHEF_DATA_DIR } })` puis `unref()`. Le daemon tourne sur le **Node système** (hors ASAR) :
  `daemonEntry()` pointe vers `process.resourcesPath/dist/index.js` en mode packagé (copié par
  `apps/desktop/tooling/package.mjs`, `extraResource`).
- Le daemon **survit à la fermeture de la fenêtre**. C'est couvert par
  `apps/desktop/tests/bootstrap.e2e.ts` (« packaged local daemon survives desktop close and keeps machine
  identity »).
- Il n'y a **pas de boucle de reconnexion** dans main. Après une perte de connexion, `disconnect()` rejette les
  requêtes en attente et publie `chef:connection-changed`. La reconnexion n'a lieu qu'à la requête suivante, qui
  passe par `ensureConnected()`.
- `requestDaemon()` corrèle les réponses par `id` (`randomUUID()`), avec un timeout par type de commande (10 s par
  défaut, jusqu'à 200 s pour `update-harness`). En cas de timeout, la socket est terminée.
- Le renderer passe par le preload (`apps/desktop/src/preload/index.ts`, `window.chef.request`,
  `onSnapshotChange`, `onConversationEvent`, `onTerminalEvent`, `onAgentAccountLogin`, `onConnectionChange`).
  Le canal est **unique** : on suppose un seul daemon.
- `chef:choose-directory` ouvre un `dialog.showOpenDialog` natif **sur la machine cliente**. Ce chemin sert ensuite
  à `RepositorySource { type: "local", path }` (`RepositoryPicker.tsx`, `RelocateRepositoryDialog.tsx`).

Côté daemon (`apps/daemon/src/index.ts`, `start` / `serve`) :

- `dataDir` vaut `CHEF_DATA_DIR`, sinon `~/.chef`. `projectsDir` vaut `CHEF_PROJECTS_DIR`, sinon
  `~/.chef/projects`. Le desktop ne fixe que `CHEF_DATA_DIR`. Conséquence : un daemon lancé à la main sans
  variable utilise **un autre dataDir** que celui de l'app packagée.
- Le daemon applique `umask 077` et passe `dataDir` en `0700`. `acquireLock(daemon.lock)` (PID, `O_EXCL`) fait que
  si un autre daemon vivant tient le lock, le process **sort silencieusement**.
- `recoverSocket()` supprime une socket morte. Le daemon fait ensuite `listen(server, socketPath)` puis
  `chmod 0600`. **La seule authentification est donc la permission du fichier socket.** Il n'y a ni TCP, ni token,
  ni vérification d'`Origin`.
- Au démarrage, le daemon appelle `interruptTerminalSessions()` et `interruptConversationRuns()`. Les Runs et PTY
  qui étaient actifs au moment de l'arrêt sont marqués `interrupted`, avec le message « Send a follow-up to resume ».
- Les logs passent par evlog (`initLogger({ env: { service: "chef-daemon" } })`). Comme le desktop lance le daemon
  avec `stdio: "ignore"`, **ces logs sont perdus** quand c'est lui qui le lance.
- Le daemon s'arrête proprement sur SIGINT/SIGTERM (`Scope.close` : terminals, conversations, logins, etc.).

### 2.2 Protocole

`packages/protocol/src/index.ts`, schémas Effect, JSON texte sur WebSocket (les messages binaires sont refusés) :

- Requête : `Request = { id: string, command: Command }`. `Command` est l'union de `SnapshotCommand`,
  `SkillCommand`, `CreateProjectCommand`, `ConversationCommand`, `AgentAccountLoginCommand`, `TerminalCommand`
  et d'une trentaine de commandes ad hoc (`workspace-changes`, `create-pull-request`, `forge-items`,
  `stage-attachment`…).
- Réponses corrélées (`Reply`) : `snapshot`, `conversation-state`, `terminal-replay`, `error { message, field?,
  sourceIndex? }`, etc.
- **Push non corrélés** (sans `id`) : `snapshot-changed { snapshot }`, `conversation-event { event }`,
  `terminal-event { event }`, `agent-account-login-changed { login }`.
- **Il n'y a pas d'abonnement.** `broadcast()` envoie chaque push à **tous** les clients. Un client dont le
  `bufferedAmount` dépasse 8 MiB est terminé.
- `Snapshot` contient tout l'état « liste » : `machine`, `projects` (avec `image` en data-URL, jusqu'à 192 KiB
  chacune), `agentAccounts`, `threads`, `sessions`, `drafts`, `activity`, `lastProjectId/lastThreadId`,
  `projectsDirectory`, `disabledForgeHosts`, `agentAccountSettings`, `rephraseSettings`. Il est renvoyé **en
  entier** après chaque mutation, sans numéro de révision.
- Il n'y a **ni handshake, ni version de protocole, ni capacités**.
- `maxPayload = requestPayloadLimit` (≈ 20 MiB × 4/3 + 64 KiB, à cause des pièces jointes en base64).

Replay existant, déjà adapté à une attache tardive :

- Conversations : `ConversationEvent` porte `{ threadId, runId, sequence ≥ 1, createdAt }`. La commande
  `{ type: "conversation", threadId, after }` renvoie `conversation-state { thread, events (≤ 128), cursor,
  watermark }` (`Database.conversationReplay`). Le renderer (`pages/thread/model/use-conversation.ts`) pagine
  jusqu'au `watermark`, déduplique par `sequence`, met en tampon les events live hors ordre et rejoue à chaque
  `connected`.
- Terminaux : `attach-terminal { sessionId, after, through? }` renvoie `terminal-replay { session, events (≤ 256),
  cursor, watermark }` (`Database.terminalReplay`). Le renderer (`pages/thread/model/terminal-stream.ts`) vérifie
  aussi `executionId`.
- Ordre persistance/publication : `ConversationManager.emit()` fait `appendConversationEvent` **puis**
  `publish`, et `TerminalManager.persist()` fait `appendTerminalEvent` **puis** `publish`. Tout event publié est
  donc déjà durable.

### 2.3 Où vit l'état

Base `<dataDir>/chef.sqlite` (`0600`), ouverte par `openDatabase()` dans `packages/database/src/index.ts`. Les
migrations sont idempotentes (`CREATE TABLE IF NOT EXISTS`, `PRAGMA table_info`, `PRAGMA user_version` jusqu'à 4)
et tournent dans une transaction avec `foreign_key_check`. Tables :

| Table | Contenu |
| --- | --- |
| `machine` | singleton `{ id }`, UUID aléatoire créé au premier lancement |
| `projects`, `repositories` | `repository_path`, `git_directory` **absolus**, `remote_url`, `base_branch` |
| `threads`, `thread_workspaces` | `mode`, `harness_session_id`, `harness_session_cwd`, `layout_json`, `workspace_path` absolu |
| `conversation_runs`, `conversation_events` | `PRIMARY KEY (thread_id, sequence)`, un seul run racine actif par thread (index `conversation_active_run`) |
| `attachments` | métadonnées (les octets sont dans des fichiers) |
| `sessions`, `terminal_events`, `diff_sessions` | PTY et sortie complète, **sans rétention** (supprimée seulement avec le thread ou le project) |
| `agent_accounts`, `agent_account_settings`, `agent_account_models` | profils, `config_directory` absolu, `binary_path` |
| `navigation` | singleton `project_id`, `thread_id` (dernière sélection) |
| `drafts`, `rephrase_settings`, `rephrase_usage`, `approval_rules`, `disabled_forge_hosts` | réglages et données par daemon |

Fichiers sous `dataDir` : `daemon.sock`, `daemon.lock`, `worktrees/<threadId>/<repo>`,
`conversations/<threadId>` (cwd du SDK), `attachments/<id>/`, `thread-mentions/<threadId>/`,
`agent-accounts/<id>/{,anthropic/}`, plus des scratch dirs `rephrase/`, `draft-assistant/`, `commit-message/`.
Les clones vont dans `projectsDir/<projectFolderName>`.

### 2.4 Ce qui est lié à la machine

- **Chemins absolus** : `Repository.repositoryPath`, `ThreadWorkspace.workspacePath`, `AgentAccount.configDirectory`,
  `AgentAccountSettings.binaryPath`. Les vérifications `realpath(x) === x` (terminals, conversations,
  `refresh-thread`) rejettent tout chemin déplacé.
- **Worktrees** : `withWorktree()` (`apps/daemon/src/threads.ts`) fait `git worktree add` depuis la branche
  **locale** `refs/heads/<base>` (ou `HEAD`), sans `fetch` préalable. Sur un VPS, la branche de base peut donc être
  en retard sur `origin`.
- **Terminaux** : `TerminalManager.openTerminal()` lance `$SHELL -i` dans le workspace avec l'environnement
  **du process daemon**. `open-terminal` exige un `threadId` et un workspace : il n'existe pas de terminal « machine ».
- **Comptes agent** (`apps/daemon/src/agent-accounts.ts`) :
  - Compte par défaut (`config_directory IS NULL`) : il hérite de `process.env` du daemon (donc
    `~/.claude`, `ANTHROPIC_API_KEY`, etc.).
  - Comptes additionnels (Claude uniquement) : ils vivent dans `<dataDir>/agent-accounts/<id>`. `environment()`
    retire les variables listées dans `inheritedClaudeSources` et injecte `CLAUDE_CONFIG_DIR` et
    `ANTHROPIC_CONFIG_DIR`. `resolve()` exige `authKind === "subscription"`.
  - Le binaire est découvert par `discoverHarness()` (`harnesses.ts`) via `PATH` plus des répertoires usuels
    (`~/.local/bin`, `/opt/homebrew/bin`…).
  - **Le stockage des credentials par Claude Code lui-même** (Keychain macOS ou fichier sous le config dir) n'est
    pas géré par Chef **(à vérifier par OS)**.
- **Login agent** (`agent-account-login.ts`) : le daemon lance `claude auth login --claudeai`, capture la première URL
  `https://` de stdout/stderr, la pousse via `agent-account-login-changed`, puis reçoit le code via
  `submit-agent-account-login-code` (écrit sur stdin). **Ce flux ne dépend pas de la machine cliente**, il marche
  déjà à distance.
- **Session SDK** : `claude.ts` passe `cwd = <dataDir>/conversations/<threadId>`, `additionalDirectories` (les
  workspaces) et `resume = harness_session_id`. Le transcript natif du SDK vit dans le config dir Claude de **cette**
  machine. C'est la raison principale de NG2.
- **Forges** : `gh`, `glab`, `tea` et `fj` sont appelés en CLI avec leur propre auth (`tools.ts`, `pull-requests.ts`,
  `forge-items.ts`). En cas d'échec, Chef affiche « Sign in with gh auth login --hostname … », et `ForgesSettings.tsx`
  donne la commande à taper. Git tourne avec `GIT_TERMINAL_PROMPT=0` et `GH_PROMPT_DISABLED=1`
  (`projects.ts:gitEnvironment`), donc sans prompt interactif.
- **Approbations** : `approval-requested` est persisté, mais la promesse en attente vit en mémoire
  (`LiveRun.approvals`). Il n'y a **aucun timeout**, donc un Run peut attendre une approbation indéfiniment tant que
  le daemon vit. Si le daemon redémarre, le Run passe en `interrupted`.

### 2.5 L'entité `Machine` existante

`packages/domain/src/index.ts` : `Machine = Schema.Struct({ id: Schema.String })`. La table `machine` est un singleton
initialisé par `INSERT OR IGNORE … randomUUID()`. L'id est exposé dans `Snapshot.machine` et affiché dans
`pages/settings/ui/GeneralSettings.tsx` (« Chef runs on this computer. Your projects and threads stay here. »). **Il
n'y a ni nom, ni plateforme, ni version, et aucune référence `machine_id` dans les autres tables.** On a donc
l'amorce d'une identité d'environnement stable, mais rien de plus.

---

## 3. Architecture cible

### 3.1 Principe : fédération côté client, chaque daemon est souverain

```text
           ┌──────── Desktop (Mac) ────────┐        ┌─ Mobile (plus tard) ─┐
           │ renderer ─ preload ─ main      │        │  client protocole    │
           │            EnvironmentPool     │        └──────────┬───────────┘
           └───┬──────────────┬─────────────┘                   │
         unix socket     ssh -L / wss+token                wss+token
               │              │                                 │
        ┌──────▼─────┐  ┌─────▼──────┐  ┌──────────────┐        │
        │ daemon Mac │  │ daemon VPS │  │ daemon Linux │◄───────┘
        │ SQLite A   │  │ SQLite B   │  │ SQLite C     │
        └────────────┘  └────────────┘  └──────────────┘
```

- **Un Environnement est un daemon**, identifié par `machine.id`. Chaque daemon reste l'autorité unique sur ses
  Projects, Threads, Runs, Sessions et fichiers, comme aujourd'hui (« The daemon is authoritative and outlives the
  window »).
- **Le client agrège.** Le main desktop maintient un `EnvironmentPool` de N connexions. Il préfixe chaque push par
  `environmentId` et route chaque requête vers le bon daemon. Le renderer manipule des clés composites
  `(environmentId, threadId)`.
- **Pas de hub, pas de daemon « maître » en v1.** Ce choix évite un point de défaillance unique et tout protocole de
  réplication, et il laisse le code daemon quasi inchangé. En contrepartie, l'agrégation (liste unifiée, coûts
  cumulés) se fait côté client.
- **Le daemon local devient un environnement comme un autre** (transport `local`). Le comportement
  spawn-on-demand actuel est conservé pour lui seul.

### 3.2 Ownership

- **Project** : il appartient à un environnement. Ses Repositories sont des checkouts **sur ce disque**. Le « même
  repo » sur deux environnements donne deux Projects distincts. Le client peut les regrouper visuellement grâce à
  `remoteKey(remoteUrl)` (déjà dans `@chef/domain`), sans lien côté serveur.
- **Thread** : il appartient à l'environnement de son Project, qu'il ne quitte jamais (NG2). `threadId` est un UUID,
  donc pratiquement unique globalement, mais la clé client reste composite pour ne pas dépendre de cette propriété.
- **Run / Session** : ils appartiennent au daemon qui exécute le process. Le Run continue sans aucun client connecté,
  ce qui est déjà le cas en local.

### 3.3 Dispatcher un Thread

Aucune commande nouvelle n'est nécessaire côté daemon : **dispatcher = envoyer `start-conversation` au daemon
choisi**, avec un `projectId` de ce daemon. Le travail se fait côté client :

1. Le composer « New thread » affiche un sélecteur d'environnement, qui vaut par défaut celui du Project courant.
   Pour lancer « le même repo, mais sur le VPS », le client cherche dans le snapshot du VPS un Project dont un
   Repository a la même `remoteKey`.
2. Si aucun Project ne correspond, le client propose de le créer sur l'environnement cible via
   `create-project { sources: [{ type: "clone", url }] }`. Le clonage est fait par le daemon distant dans son
   `projectsDir`.
3. Les `agentAccountId`, `model` et `effort` sont choisis **dans le snapshot de l'environnement cible**, puisque les
   comptes sont propres à chaque environnement.
4. Les pièces jointes sont stagées sur le daemon cible (`stage-attachment` transporte déjà les octets en base64), ce
   qui marche à distance sans changement.
5. Un Draft est déjà rattaché au `projectId`, donc à un environnement. Pour « lancer un draft ailleurs », il suffit
   de copier son corps côté client (voir Q4).

Les commandes qui supposent un chemin client doivent être adaptées pour les environnements distants :
`RepositorySource { type: "local" }` et `relocate-repository` reçoivent un chemin **du daemon**, alors que le
dialog natif est celui du client. Pour un environnement non local, il faudra un sélecteur de chemin servi par le
daemon (nouvelle commande `list-directory`), ou n'autoriser que `clone`.

### 3.4 Ce qui est synchronisé et ce qui reste local

| État | Lieu physique | Source de vérité | Partagé entre environnements ? |
| --- | --- | --- | --- |
| Liste des environnements, transport, token d'appareil | client (`userData`, `safeStorage`) | client | non, propre à chaque appareil |
| Identité d'environnement (`machine.id`, futur `name`) | `machine` | daemon | non |
| Projects, Repositories (chemins absolus) | SQLite de l'environnement | daemon | non (regroupement client par `remoteKey`) |
| Threads, workspaces, layout (`layout_json`) | SQLite + `worktrees/` | daemon propriétaire | non |
| Runs, `conversation_events`, approbations en attente | SQLite + mémoire | daemon propriétaire | non |
| Sessions terminal et `terminal_events` | SQLite + PTY | daemon propriétaire | non |
| Attachments, thread-mentions | `dataDir` | daemon propriétaire | non |
| Drafts | SQLite | daemon (aujourd'hui) | non en v1 (Q4) |
| Sélection `navigation` (`lastProjectId/ThreadId`) | SQLite (aujourd'hui) | **à déplacer côté client** | non (propre à chaque appareil) |
| Comptes agent, settings, modèles | SQLite + `agent-accounts/` | daemon | non, jamais les tokens |
| Credentials Claude, `gh`/`glab`/`tea`/`fj`, clés SSH, helpers git | OS de l'environnement | OS de l'environnement | non (NG3) |
| Transcript natif SDK (`harness_session_id`) | config dir Claude | environnement | non (empêche la migration) |
| `approval_rules`, `rephrase_settings`, `disabled_forge_hosts` | SQLite | daemon | non (une synchro optionnelle de préférences pourra venir plus tard) |
| Thème, zoom, onglets UI | renderer | client | non |

Point d'attention : `select-project` et `select-thread` écrivent la sélection **dans le daemon**. Avec deux clients
connectés au même daemon (desktop et mobile), chacun écraserait la sélection de l'autre. Il faut donc déplacer la
sélection côté client, ou la scoper par appareil (étape 11).

---

## 4. Transport & sécurité

Menace principale : avec un daemon joignable par le réseau, quiconque atteint le port peut **exécuter du code
arbitraire** (`terminal-input`, Runs en `approvalMode: "auto"`, `workspace-git`) avec les droits de l'utilisateur et
ses credentials. Le niveau de sécurité attendu est donc celui d'un accès SSH.

| Option | Pour | Contre |
| --- | --- | --- |
| **A. TLS + bearer token** (daemon en `wss://` sur TCP) | Aucune dépendance, marche partout, compatible mobile | Certificats à gérer (auto-signé + pinning, ou ACME), port exposé à Internet, rate limiting et rotation à implémenter, **toute la surface d'auth est neuve** |
| **B. Tunnel SSH** (`ssh -N -L local.sock:~/.chef/daemon.sock host`) | Aucune surface nouvelle dans le daemon (il reste en socket Unix `0600`), réutilise `~/.ssh/config`, l'agent et les clés existantes, idéal pour un VPS | Il faut un sshd joignable (le Mac derrière une box n'est pas joignable sans NAT/port-forward), pas de solution pour le mobile, le cycle de vie du tunnel est à gérer dans main |
| **C. Overlay type Tailscale / WireGuard** | Traverse le NAT (Mac maison ↔ Linux pro ↔ téléphone), chiffrement et identité de nœud, `tailscale serve` peut terminer TLS avec un vrai certificat `*.ts.net` devant un daemon en `127.0.0.1` | Dépendance tierce (ou Headscale), l'identité tailnet seule est trop large (tout appareil du tailnet, y compris partagé), il faut quand même une auth applicative |
| **D. Device pairing** (code ou QR, token par appareil) | Révocation par appareil, bonne UX, indispensable pour le mobile, indépendant du réseau | Ne règle pas la joignabilité, un peu de crypto et de stockage (table `devices`) à écrire |

### Recommandation

1. **V1 : tunnel SSH (B) pour le desktop.** Le daemon distant ne change pas de modèle de sécurité. Le main desktop
   lance le `ssh` système (`-N -o ExitOnForwardFailure=yes -o BatchMode=yes -o ServerAliveInterval=15 -L
   <userData>/tunnels/<envId>.sock:<remote dataDir>/daemon.sock <host>`), puis se connecte à la socket locale avec
   le code `connectOnce()` existant. C'est le chemin le plus court vers le scénario VPS.
2. **V2 : listener TCP opt-in + pairing (D), toujours combinés.** Le daemon expose `--listen 127.0.0.1:<port>`
   (loopback par défaut, une autre adresse seulement si on la donne explicitement). Toute connexion TCP exige un
   **token d'appareil** (`Authorization: Bearer` à l'upgrade HTTP, comparé à un hash stocké en base) et un
   **`Origin` absent ou allow-listé**, ce qui protège contre le DNS rebinding depuis un navigateur. La socket Unix
   reste sans token, puisque la permission du fichier fait office de preuve.
3. **Réseau recommandé pour la V2 : Tailscale (C) avec `tailscale serve`** devant le loopback. On obtient TLS et la
   traversée de NAT sans gérer de certificat. Le daemon ne termine jamais TLS lui-même en v2. **Exposer le port
   brut sur Internet est déconseillé et non supporté.**
4. Pairing : `chef-daemon pair --name "iPhone"` affiche un code court à usage unique (TTL de 5 min). Le client
   l'échange via `pair-device` contre un token aléatoire de 256 bits, stocké côté desktop via
   `safeStorage`/Keychain. Il existe aussi `list-devices` et `revoke-device`, et un appareil révoqué est déconnecté
   immédiatement.

---

## 5. Reconnexion & replay

L'existant couvre déjà l'essentiel de G4 : les events sont durables avant d'être publiés, ils ont des séquences
denses par thread et par session, et le replay paginé passe par `after`/`watermark`. Il manque :

1. **Un handshake `hello`** (première commande obligatoire) :
   `{ protocolVersion, client: { kind, version } }` → `{ protocolVersion, daemonVersion, machine: { id, name,
   platform }, capabilities: [...] }`. Le client refuse une version majeure incompatible. Sans ce handshake, N
   daemons de versions différentes sont ingérables.
2. **Une reconnexion automatique avec backoff dans main**, pour chaque environnement (aujourd'hui elle n'a lieu qu'à
   la prochaine requête). Les états exposés au renderer sont `connecting`, `connected`, `offline` et `incompatible`,
   par environnement. `onConnectionChange` reçoit alors un `environmentId`.
3. **Un snapshot versionné** : on ajoute `revision` (entier monotone persistant, incrémenté à chaque mutation qui
   provoque un `snapshot-changed`). À la reconnexion, le client envoie `snapshot { since: revision }` et reçoit
   `unchanged` ou le snapshot complet. On ne fait pas de delta en v1. La part la plus coûteuse du snapshot
   (`projects[].image`) est sortie dans une commande `project-image` mise en cache par le client.
4. **Des abonnements** pour couper le broadcast global : `subscribe { threads: [...], terminals: [...] }`, idempotent
   et remplacé à chaque appel. Le daemon ne pousse `conversation-event` et `terminal-event` qu'aux sockets abonnées.
   `snapshot-changed` reste diffusé à tous. Les clients qui n'envoient pas `subscribe` (le desktop actuel, jusqu'à
   ce qu'il migre) gardent le broadcast complet, ce qui assure la compatibilité.
5. **Un flux d'activité persistant** pour le « reviens plus tard » et les notifications : une table
   `activity_feed (sequence PK, thread_id, kind, created_at)` avec `kind ∈ run-completed | run-failed |
   awaiting-approval | run-interrupted`, et une commande `activity-feed { after }`. C'est ce flux qui permet au
   desktop de marquer « 3 threads terminés sur le VPS » après une nuit hors ligne, sans rejouer chaque thread.
   `ThreadActivity` (en mémoire) reste la vue « live ».
6. **Une rétention du scrollback terminal** : `terminal_events` n'a aucune borne, et rejouer une longue session à
   distance coûte cher. On propose un plafond par session (par exemple les 2 dernières MiB). On ajoute `floor` à
   `TerminalReplay` : si `after < floor`, le daemon renvoie `cursor = floor` et le client affiche « historique
   tronqué ». Plus tard, on pourra sérialiser l'écran courant (xterm headless côté daemon) pour reprendre sans
   rejouer **(à évaluer)**.
7. **Des approbations accessibles à distance** : c'est déjà le cas, puisque `respond-approval` vient de n'importe
   quel client et que l'approbation n'a pas de timeout. On ajoute seulement l'event au flux d'activité (point 5)
   pour pouvoir notifier.

Règle à conserver : **un event live n'est jamais une source**. Le client applique les events par `sequence`
contiguë et recharge via `conversation` ou `attach-terminal` dès qu'il voit un trou, comme le font déjà
`use-conversation.ts` et `terminal-stream.ts`.

---

## 6. Credentials agent et auth git/forge sur un environnement distant

**Principe : les secrets restent sur l'environnement qui les utilise.** Le client ne voit que des statuts
(`AgentAccountStatus`, `ForgeStatus`), comme aujourd'hui. La règle « No SDK or secret in the renderer » s'étend
naturellement au cas distant.

- **Claude, sign-in abonnement** : le flux `start-agent-account-login` → URL poussée → `submit-agent-account-login-code`
  marche déjà sur un daemon distant. L'URL s'ouvre dans le navigateur **du client** (`setWindowOpenHandler` →
  `shell.openExternal`) et le code est collé dans l'UI. C'est ce qui rend l'onboarding d'un VPS faisable sans SSH
  interactif. À vérifier sur un Linux headless : il faut confirmer que `claude auth login --claudeai` imprime bien
  l'URL et attend le code sur stdin sans navigateur local **(à vérifier)**.
- **Claude, compte par défaut** : il hérite de l'environnement du process daemon. Sous systemd, on passe
  `ANTHROPIC_API_KEY` ou les variables du provider via `EnvironmentFile=` (en `0600`), jamais par le protocole. On
  documente que `resolve()` n'impose le mode abonnement **qu'aux comptes additionnels**.
- **Multi-comptes** : `agent-accounts/<id>` est propre à chaque environnement. Un même compte Claude peut être
  connecté sur plusieurs environnements, mais chaque login est indépendant. Les éventuelles limites de sessions
  concurrentes côté Anthropic restent à vérifier **(à vérifier)**.
- **Forges** (`gh`/`glab`/`tea`/`fj`) : l'auth CLI se fait sur l'environnement. En v1, on documente qu'il faut lancer
  `gh auth login` en SSH. En v2, on ajoute un **terminal d'environnement**, c'est-à-dire un `open-terminal` sans
  thread, avec cwd = `$HOME`, dans un nouveau type de session, pour que les messages « Sign in with gh auth login »
  deviennent actionnables depuis Chef. L'autre piste, `gh auth login --with-token` via le protocole, ferait transiter
  un secret par le client : elle est rejetée.
- **Push git** : le prompt est déjà désactivé (`GIT_TERMINAL_PROMPT=0`). Sur un VPS, on recommande
  `gh auth setup-git` (helper HTTPS) ou une clé SSH dédiée. On **déconseille l'agent forwarding** (`ssh -A`) : le
  Run survit au tunnel et perdrait l'accès en cours de route.
- **Fraîcheur des bases** : `withWorktree()` part de la branche locale. Sur un environnement distant, un `git fetch`
  (sur les branches suivies) avant `worktree add`, en option par Repository, évite de démarrer sur un `main` vieux
  de plusieurs semaines (Q6).
- **Garde-fou** : sur un environnement joignable à distance, on peut forcer `approvalMode: "ask"` par défaut (on
  ne change pas le schéma, seulement le défaut côté client) **(à discuter, Q7)**.

---

## 7. Packaging du daemon

État actuel : `apps/daemon` est bundlé par `bun build … --target=node` en `dist/index.js`, avec `better-sqlite3`,
`node-pty` et `@anthropic-ai/claude-agent-sdk` en externals. `tooling/native-modules.mjs` reconstruit les natifs pour
le Node courant. Le desktop embarque `dist` et `node_modules` dans `resources/`. Il n'y a ni CLI, ni service.

Proposition :

1. **CLI `chef-daemon`** (bin dans `apps/daemon/package.json`), avec ces sous-commandes :
   - `serve` (par défaut, au premier plan, logs evlog sur stdout) ;
   - `serve --data-dir --projects-dir --listen` (les options priment sur `CHEF_DATA_DIR` et `CHEF_PROJECTS_DIR`) ;
   - `status` (se connecte à la socket et affiche `hello`) ;
   - `pair` et `devices` (V2) ;
   - `install-service` et `uninstall-service`.
   Le comportement sans argument reste celui d'aujourd'hui, pour que le spawn par le desktop ne casse pas.
2. **Artefact autonome** : un tarball par cible (`linux-x64`, `linux-arm64`, `darwin-arm64`) avec `dist/`, les
   `node_modules` natifs déjà construits et un wrapper `bin/chef-daemon`. Le prérequis est **un Node système de la
   même ABI** que celle de la construction. Option à évaluer : embarquer un Node portable pour supprimer ce prérequis
   **(à évaluer)**. On produit l'artefact avec un nouveau script `bun run package:daemon`, qui réutilise la logique
   de copie des natifs de `apps/desktop/tooling/package.mjs`, à factoriser.
3. **systemd (Linux et VPS)** : une **unité utilisateur** `~/.config/systemd/user/chef-daemon.service`
   (`ExecStart=…/chef-daemon serve`, `Restart=on-failure`, `KillMode=control-group` pour que les PTY et SDK suivent,
   `EnvironmentFile=%h/.config/chef/daemon.env`) avec `loginctl enable-linger`, pour que le daemon survive à la
   déconnexion SSH. On ne fournit pas d'unité système root : le daemon doit tourner sous l'utilisateur qui possède
   les credentials.
4. **launchd (macOS)** : `~/Library/LaunchAgents/dev.chef.daemon.plist` (`KeepAlive`, `RunAtLoad`, logs dans
   `~/Library/Logs/Chef/`). Le **dataDir doit rester celui de l'app** (`~/Library/Application Support/Chef`),
   pour que le desktop retrouve le même daemon au lieu d'en lancer un second dans `~/.chef` (§2.1).
5. **Cohabitation avec le desktop** : si `hello` indique `managed: true` (lancé par un superviseur), le desktop ne
   spawn rien et ne tue jamais ce daemon (`stopStaleDaemon` est déjà réservé au dev).
6. **Docker** : possible, mais secondaire. Il faut que les CLI (`git`, `gh`, `claude`) soient dans l'image, que
   `HOME`, `dataDir` et `projectsDir` soient sur des volumes et qu'un PTY soit disponible. L'isolation est
   intéressante, mais l'image devient lourde et l'expérience terminal moins bonne (le shell est celui de l'image).
   C'est à garder pour un « environnement jetable » plus tard, pas comme cible v1.

---

## 8. Client mobile futur

Deux options :

- **Même protocole, connexion directe** au daemon via Tailscale + `wss` + token d'appareil (§4 V2). Tout est déjà
  typé (`@chef/protocol` et `@chef/domain` sont purs, sans I/O, donc réutilisables dans React Native). Les
  abonnements (§5.4), le snapshot sans images (§5.3) et `activity-feed` (§5.5) suffisent pour un client à faible
  bande passante. Limites : le téléphone doit faire partie du tailnet, et un OS mobile coupe les sockets en
  arrière-plan.
- **Relais** (service cloud qui maintient les connexions aux daemons et parle au mobile). Il permet les **push
  notifications** (APNs/FCM exigent un serveur) et la joignabilité hors tailnet. En contrepartie, il faut héberger
  un service, et le relais voit le trafic, sauf chiffrement de bout en bout.

**Recommandation : même protocole en direct pour le mobile v1**, avec rafraîchissement à l'ouverture de l'app via
`activity-feed { after }`. Les push notifications viendront par un **notifier minimal** : le daemon envoie lui-même
un webhook (ntfy, Pushover ou APNs via un petit service) sur les events `awaiting-approval` et `run-completed` du
flux d'activité. Ce n'est pas un relais complet. On ne reconsidère un relais que si le besoin hors tailnet devient
réel. Côté protocole, cela impose dès maintenant :

- que tout ce qui est « vue » soit servi par commande (pas de calcul côté renderer qui suppose le desktop) ;
- que le mobile ne reçoive jamais de chemin à ouvrir localement (`chooseDirectory` reste réservé au desktop) ;
- que le périmètre des commandes autorisées par appareil soit décidé : un appareil « mobile » sans
  `terminal-input` ? (Q8).

---

## 9. Plan de migration incrémental

Chaque étape correspond à une PR mergeable seule, qui laisse l'app locale fonctionnelle. Les étapes 1 à 6 suffisent
au scénario VPS par SSH.

1. **Handshake `hello` et version de protocole.** Ajoute `HelloCommand`/`HelloResponse` et `protocolVersion`.
   Le daemon accepte `hello` (les anciens clients sans `hello` restent acceptés). Main l'envoie après `open` et
   expose la version au renderer.
   Fichiers : `packages/protocol/src/index.ts`, `apps/daemon/src/index.ts`, `apps/desktop/src/main/index.ts`, test
   dans `apps/desktop/tests/bootstrap.e2e.ts`.
2. **Identité d'environnement.** `Machine` gagne `name` (par défaut `os.hostname()`) et `platform`, avec une
   migration `ALTER TABLE machine ADD COLUMN name` et une commande `rename-machine`. La page General affiche le nom
   et permet de l'éditer.
   Fichiers : `packages/domain/src/index.ts`, `packages/database/src/index.ts`, `packages/protocol/src/index.ts`,
   `apps/daemon/src/index.ts`, `apps/desktop/src/renderer/pages/settings/ui/GeneralSettings.tsx`.
3. **CLI daemon et configuration explicite.** Ajoute `serve` et `status`, ainsi que les options
   `--data-dir`/`--projects-dir` (les variables d'environnement restent supportées), avec l'affichage des chemins
   résolus au démarrage. Le comportement par défaut ne change pas.
   Fichiers : `apps/daemon/src/index.ts` (extraction de `start` en `src/cli.ts`), `apps/daemon/package.json` (`bin`).
4. **`EnvironmentPool` dans main, avec un seul environnement local.** Refactor sans changement visible : la connexion
   devient une classe par environnement, les IPC `chef:*` portent un `environmentId`, la reconnexion avec backoff
   est ajoutée et `onConnectionChange` est déclaré par environnement.
   Fichiers : `apps/desktop/src/main/index.ts` (→ `main/environments.ts`), `apps/desktop/src/preload/index.ts`,
   `apps/desktop/src/renderer/shared/api/index.ts`.
5. **Registre d'environnements et transport SSH.** Ajoute `userData/environments.json` (`{ id, label, transport:
   local | ssh { host, remoteSocket } }`), le gestionnaire de tunnel `ssh -N -L` (démarrage, surveillance, nettoyage
   de la socket locale) et une page Settings > Environments (ajout, test via `hello`, suppression). Le renderer
   n'affiche encore que l'environnement actif, qu'on peut changer.
   Fichiers : `apps/desktop/src/main/environments.ts`, `main/ssh-tunnel.ts`, preload,
   `renderer/pages/settings/ui/EnvironmentsSettings.tsx` (+ route).
6. **Packaging autonome et services.** Ajoute `bun run package:daemon` (tarball par cible), les templates systemd et
   launchd, `chef-daemon install-service` et `managed: true` dans `hello` (le desktop ne spawn pas un daemon géré).
   Fichiers : `apps/daemon/tooling/package.mjs` (nouveau), `apps/daemon/packaging/*`, `package.json` racine,
   `apps/desktop/src/main/environments.ts`.
7. **Renderer multi-environnements (lecture).** Ajoute un store de snapshots par environnement, une sidebar groupée
   par environnement avec un badge par Thread et des routes de Thread préfixées par l'environnement
   (`/env/$environmentId/thread/$threadId`). Les vues Activity et Spending agrègent côté client.
   Fichiers : `renderer/shared/api`, `renderer/app/Layout.tsx`, `renderer/entities/*`, routes `renderer/app`.
8. **Dispatch.** Ajoute un sélecteur d'environnement dans le composer de nouveau Thread, la recherche d'un Project
   correspondant par `remoteKey` et un flux « cloner ce repo sur <env> » quand il manque. Les comptes et modèles
   viennent du snapshot cible.
   Fichiers : `renderer/pages/*` (composer), `renderer/features/manage-project/*`.
9. **Chemins côté daemon.** Ajoute une commande `list-directory { path }` (bornée à `$HOME` et `projectsDir`) et
   fait utiliser par `RepositoryPicker` et `RelocateRepositoryDialog` un navigateur servi par le daemon quand
   l'environnement n'est pas `local`.
   Fichiers : `packages/protocol`, `apps/daemon/src/index.ts` (+ `projects.ts`), les deux composants cités.
10. **Abonnements et snapshot allégé.** Ajoute `subscribe`, `snapshot { since }` avec `revision`, et la commande
    `project-image`. Le broadcast reste complet pour les clients non abonnés.
    Fichiers : `packages/protocol`, `packages/database` (révision), `apps/daemon/src/index.ts` (`broadcast`),
    `renderer/pages/thread/model/*`.
11. **Sélection par appareil.** `select-project` et `select-thread` deviennent client-side. La table `navigation` est
    conservée en lecture pour la migration, puis abandonnée.
    Fichiers : `apps/daemon/src/index.ts`, `packages/database`, `renderer/shared/api`, `Layout.tsx`.
12. **Flux d'activité persistant.** Ajoute la table `activity_feed`, la commande `activity-feed { after }` et un
    badge « terminé ou en attente pendant votre absence » par environnement.
    Fichiers : `packages/database`, `apps/daemon/src/conversations.ts` (émission), `packages/protocol`, renderer.
13. **Listener TCP et pairing (V2).** Ajoute `--listen`, la table `devices` (hash du token, nom, `last_seen_at`),
    les commandes `chef-daemon pair`, `pair-device`, `list-devices` et `revoke-device`, la vérification d'`Origin`
    et le transport `direct` côté desktop (token dans `safeStorage`).
    Fichiers : `apps/daemon/src/index.ts` (upgrade HTTP), `apps/daemon/src/devices.ts` (nouveau),
    `packages/database`, `packages/protocol`, `apps/desktop/src/main/environments.ts`.
14. **Rétention du scrollback terminal.** Ajoute un plafond par session, `floor` dans `TerminalReplay` et l'UI
    « historique tronqué ».
    Fichiers : `packages/database` (`appendTerminalEvent`, `terminalReplay`), `packages/protocol`,
    `renderer/pages/thread/model/terminal-stream.ts`.
15. **Terminal d'environnement.** Ajoute un nouveau type de session sans thread (cwd `$HOME`) pour lancer
    `gh auth login`, `claude update`, etc., depuis Settings.
    Fichiers : `packages/domain` (`Session`), `packages/database` (`sessions.thread_id` nullable ou nouvelle table),
    `apps/daemon/src/terminals.ts`, renderer Settings.
16. **Fetch avant worktree (optionnel).** Ajoute un réglage par Repository « fetch base before new thread », utilisé
    dans `withWorktree()`/`projectBaseBranch()`.
    Fichiers : `apps/daemon/src/threads.ts`, `apps/daemon/src/conversations.ts`, `packages/database`, réglages
    Project.

Chaque PR suit `docs/agents/testing.md` (e2e Playwright pour le desktop, tests daemon dans `apps/daemon/tests`).
Pour les étapes 5 et 13, un test e2e avec deux daemons isolés (`CHEF_DATA_DIR` distincts) est nécessaire.

---

## 10. Questions ouvertes

1. **Spec #1** : la spec initiale prévoit-elle déjà une notion d'environnement ou de machine ? À relire avant de
   figer la terminologie (« Environment » ou « Machine » dans l'UI et le domaine).
2. **Un daemon par utilisateur ou par machine ?** On recommande un daemon par utilisateur OS (credentials de
   l'utilisateur, `umask 077`). Faut-il prévoir plusieurs daemons sur un même hôte (un `dataDir` par instance) ?
3. **Regroupement de Projects entre environnements** : `remoteKey` suffit-il, ou faut-il un identifiant de
   Project « logique » choisi par l'utilisateur ?
4. **Drafts** : faut-il les garder par environnement, ou les déplacer côté client pour les rédiger hors ligne et sur
   mobile, puis les dispatcher ? Cela touche `markDraftLaunched`.
5. **Handoff de Thread** : même sans migration (NG2), faut-il un « continuer sur un autre environnement » qui pousse
   la branche et démarre un nouveau Thread avec un résumé du transcript ?
6. **Fetch automatique** avant la création d'un worktree sur un environnement distant : faut-il l'activer par
   défaut ?
7. **Politique d'approbation à distance** : faut-il un défaut `ask`, une interdiction de `auto` sur un environnement
   TCP, ou laisser le choix libre ?
8. **Portée par appareil** : faut-il des tokens « lecture et prompts » sans `terminal-input` ni `workspace-git`
   (pour le mobile) ?
9. **Rétention** : quel plafond pour `terminal_events`, et faut-il aussi borner `conversation_events` (les
   `thinking-delta` sont volumineux) ?
10. **Version skew** : quelle politique quand le desktop est plus récent qu'un daemon distant ? Faut-il une mise à
    jour à distance (`chef-daemon self-update`) ou un simple avertissement ?
11. **Credentials Claude sur macOS** : un daemon lancé par launchd a-t-il accès au Keychain de la session ?
    **(à vérifier)**
12. **Docker** : faut-il un « environnement jetable par Thread » à terme ? Dans ce cas, l'ownership serait par Thread
    et non plus par daemon.
