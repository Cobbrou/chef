# RFC 0005 : sous-agents et tâches de fond

- Statut : brouillon. Ce document décrit un design, il ne contient pas de code (le correctif du bug est dans la PR #132).
- Périmètre : `apps/daemon` (adapters moteur, cycle de vie des Runs, notifier), `packages/domain`, `packages/protocol`, `packages/database`, `apps/desktop` (Thread) et l'app mobile.
- RFC liées : [0001, environnements distants](https://github.com/Romariin/chef/pull/126) (flux d'activité, ntfy, scopes), [0002, orchestrateur multi-moteurs](https://github.com/Romariin/chef/pull/127) (`EngineEvent`, `EngineSession`, plan de migration), [0003, mobile](https://github.com/Romariin/chef/pull/129), [0004, Agents et Reviewer](https://github.com/Romariin/chef/pull/130) (branche `docs/rfc-agents-reviewer`).
- Bug lié : « il me dit qu'il revient vers moi quand c'est fini, mais il plante et ne revient jamais ». Cause et correctif : **PR #132** (`fix/background-tasks`), résumés au §2.2.

> Méthode : l'état actuel s'appuie sur `main` au commit `62fb3e2`, et les références `fichier:ligne` pointent vers ce commit. Le comportement de Claude Code a été **reproduit** avec le vrai CLI (2.1.305, SDK `@anthropic-ai/claude-agent-sdk` 0.3.289, Opus 5.5 en medium). Pour les autres moteurs et les produits du benchmark, j'ai lu le **code source** des clones utilisés par la RFC 0002, épinglés sur le même commit. Un point non confirmé dans le code est marqué **(à vérifier)**.

---

## 1. Contexte

Un Thread Chef ne fait aujourd'hui qu'une chose à la fois, avec une exception : l'outil MCP `delegate` de Chef, qui lance des **runs enfants** supervisés (au plus 2 en parallèle, en lecture seule par défaut, `conversations.ts:106-110`, `1383-1540`) et que l'UI affiche dans le bandeau `RunningSubagents` (`ThreadConversation.tsx:807`).

Les moteurs, eux, savent faire beaucoup plus :

- **déléguer à des sous-agents**, en parallèle ou en série : `Task`/`Agent` dans Claude Code, `spawnAgent` dans Codex, l'outil `subagent` d'OpenCode, `task` dans OMP ;
- **lancer du travail en arrière-plan** : un `Bash` avec `run_in_background` (serveur de dev, build, tests longs), un sous-agent de fond, un `Monitor` qui surveille un fichier ou un log, un terminal « unified exec » chez Codex ;
- **revenir de lui-même** quand ce travail se termine, avec un nouveau tour de modèle.

Le propriétaire veut que Chef **montre et contrôle** tout ça : voir qui travaille, sur quoi, depuis combien de temps et pour combien, ouvrir la sortie ou le transcript d'un sous-agent, arrêter une seule tâche, et être prévenu (desktop et mobile) quand le travail de fond se termine.

---

## 2. État actuel

### 2.1 Ce que Chef sait déjà faire

| Brique                    | Où                                                                                              | Limite                                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Runs enfants « delegate » | `conversations.ts:1383-1540`, event `run-started {parentRunId, task, tools}` (`domain:868-873`) | Propres à Chef : bloquants, 2 au plus, sans fond. Le moteur ne peut pas les lancer en arrière-plan.                     |
| Bandeau des sous-agents   | `RunningSubagents.tsx`, `conversation-projection.ts:26` (`Delegation`)                          | Ne connaît que les délégations Chef. Pas de sortie, pas de stop unitaire, pas de coût par sous-agent.                   |
| Sous-agents natifs Claude | `claude.ts:255` : `disallowedTools: ["Task", "Agent"]`                                          | **Désactivés.** Les messages enfants (`parent_tool_use_id ≠ null`) sont filtrés (`claude.ts:411`, `473`, `492`, `497`). |
| Tâches de fond            | rien                                                                                            | Le `Bash` de fond était tué à la fin du tour (bug, §2.2).                                                               |
| Statut de Run             | `ConversationStatus` (`domain:533-541`), `ThreadActivity` (`domain:545-548`)                    | Pas d'état « le modèle a fini son tour, mais du travail tourne encore ».                                                |

### 2.2 Le bug « il ne revient jamais » (corrigé par la PR #132)

Reproduit avec le vrai CLI : le modèle lance `sleep 20 && echo BG_DONE` en fond et répond « started ». Le CLI émet alors un `result`, **garde le processus en vie**, puis à la fin de la tâche il émet `task_notification` et **relance tout seul un tour** sur la même session, qui se termine par un second `result` :

```
 3.2s result "started"                 ← fin du tour 1, la tâche tourne
22.5s system task_notification completed
22.5s system background_tasks_changed []
22.5s system init                      ← tour de reprise lancé par le CLI
24.7s result "BG_DONE"
```

Chef cassait cette séquence à trois endroits :

1. `claude.ts:543-545` : `break` au **premier** `result`.
2. `claude.ts:556-561` → `stop()` → `terminateTree` (`processes.ts:102`) : le CLI est lancé `detached` (`claude.ts:328-333`), donc on tue toute sa session de processus, **tâche de fond comprise**.
3. `claude.ts:390-395` : le prompt en chaîne met le SDK en « single turn ». Le SDK ferme alors le stdin du CLI dès le premier `result` (`Query.endRun()` → `transport.endInput()`). Même sans le `break`, un tour de reprise qui demande une approbation échoue : `Tool permission request failed: AbortError: Stream closed` (reproduit).

Le correctif (PR #132) passe en **entrée streaming** gardée ouverte, suit le **niveau** `background_tasks_changed` et ne termine le Run qu'au `result` d'un tour où plus rien ne tourne. Il garde aussi la ligne d'outil du `Bash` de fond « en cours » jusqu'à sa `task_notification`. C'est volontairement minimal. Il reste trois défauts, que cette RFC traite :

- le Thread est **bloqué** pendant l'attente : on ne peut pas envoyer de message sans faire Stop, qui tue tout (§5.3) ;
- l'UI n'affiche qu'une ligne d'outil « en cours », sans dire qu'on attend du travail de fond ;
- un redémarrage du daemon perd la tâche sans rien dire.

---

## 3. Goals / Non-goals

### Goals

- **G1** : un **modèle unique de « tâche »** (sous-agent, shell de fond, monitor, délégation Chef) dans le vocabulaire `EngineEvent` de la RFC 0002, avec des liens parent → enfant. Chaque adapter y mappe ce que son moteur expose, et déclare le reste comme non supporté via les capacités.
- **G2** : un **cycle de vie de Run** qui reste vivant tant que du travail de fond est en attente, avec un état visible (`waiting`), sans bloquer le Thread.
- **G3** : **réveil et notification** quand le travail de fond se termine : tour de reprise du moteur, entrée dans le flux d'activité, ntfy (RFC 0001 §8, RFC 0003 §9), sans spam.
- **G4** : des **contrôles** : arrêter une tâche, lire sa sortie, passer une tâche au premier plan ou en arrière-plan, ouvrir le transcript d'un sous-agent.
- **G5** : la **visibilité coût et quotas** par tâche, et des garde-fous qui respectent les limites du plan de l'utilisateur.
- **G6** : un modèle réutilisable par le Reviewer et les Agents de la RFC 0004.

### Non-goals (v1)

- **NG1** : pas d'orchestrateur multi-agents maison (planification, file de tâches, « agent teams »). Chef montre et contrôle ce que le moteur fait. La seule délégation propre à Chef reste `delegate`.
- **NG2** : pas d'envoi de message direct à un sous-agent (`sendInput` Codex, `session_message` ACP). On l'envisage plus tard (Q6).
- **NG3** : pas de survie des tâches de fond à un redémarrage du daemon. Elles sont tuées et **marquées perdues**, explicitement (§5.4).
- **NG4** : pas de streaming continu de la sortie des shells vers les clients. On lit la fin de la sortie à la demande (8 KiB), comme `/tasks` dans Claude Code.

---

## 4. Ce que font les moteurs et les produits

### 4.1 Ce que chaque moteur expose

|                              | Claude Code (SDK 0.3.289, CLI 2.1.305)                                                                  | Codex (`app-server`)                                                                                                    | OpenCode (`opencode serve`)                                                                | OMP (`omp acp`)                                                                                      | Pi (`--mode rpc`)                                  | ACP v1 générique                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Sous-agents**              | `Task`/`Agent`, premier plan ou fond, profondeur `spawn_depth`, types `.claude/agents`                  | Items `collabAgentToolCall` (`spawnAgent`, `wait`, `closeAgent`, `interruptAgent`, `listAgents`…) et `subAgentActivity` | Outil `subagent` → **session enfant** (`parentID`), option `background`                    | Outil `task`, jobs asynchrones (`AsyncJobManager`)                                                   | **Aucun** en natif (exemple d'extension seulement) | Rien en v1. RFD `subagents` en draft : `subagent_update` avec un `sessionId` enfant   |
| **Shells de fond**           | `Bash` `run_in_background`, `Monitor` (`local_bash`)                                                    | Terminaux « unified exec » (`processId`, `terminalInteraction`)                                                         | Outil `shell` avec `background: true`                                                      | Jobs asynchrones, contenu `terminal`                                                                 | Non **(à vérifier)**                               | Terminaux **hébergés par le client** (`terminal/create`, `output`, `kill`, `release`) |
| **Événements**               | `task_started`, `task_progress`, `task_updated`, `task_notification`, niveau `background_tasks_changed` | `item/started`, `item/completed`, `agentsStates` par thread enfant                                                      | Parties d'outil, puis messages `synthetic` (`metadata.source = subagent / shell`) à la fin | `tool_call_update` qui reste `in_progress` après la réponse, puis se règle sur `details.async.state` | —                                                  | `tool_call` / `tool_call_update` uniquement                                           |
| **Réveil après la fin**      | **Oui** : tour de reprise automatique, même processus (reproduit)                                       | Le parent attend avec `wait` **(réveil hors `wait` à vérifier)**                                                        | Oui : « You will be notified automatically when it finishes »                              | Livraison `async-result` en suivi **(à vérifier en ACP)**                                            | —                                                  | v2 draft : travail « foreground » relancé par l'agent, signalé par `state_update`     |
| **Arrêter une tâche**        | `stopTask(taskId)` (control `stop_task`), plus `perTaskStopAffordance`                                  | `closeAgent` / `interruptAgent` via le modèle, `turn/interrupt` **(stop unitaire côté client à vérifier)**              | Abort de la session enfant **(à vérifier)**                                                | `session/cancel` global, stop unitaire **(à vérifier)**                                              | —                                                  | Capacité `cancel` par sous-agent (RFD)                                                |
| **Lire la sortie**           | Control `get_task_output` (8 KiB de fin, pas encore de méthode publique sur `Query`), ou `output_file`  | `item/commandExecution/outputDelta`                                                                                     | Fichier de sortie du shell, messages de la session enfant                                  | Contenu `terminal` / texte                                                                           | —                                                  | `terminal/output` (c'est le client qui l'a)                                           |
| **Passer en arrière-plan**   | `backgroundTasks(toolUseId?)` (= Ctrl+B)                                                                | Non **(à vérifier)**                                                                                                    | Résultat `backgrounded` côté outil                                                         | `auto-background` interne                                                                            | —                                                  | —                                                                                     |
| **Usage par tâche**          | `usage {total_tokens, tool_uses, duration_ms}` sur progress et notification                             | `model`, `reasoningEffort` par spawn ; usage par thread enfant **(à vérifier)**                                         | Usage par message de la session enfant                                                     | `subagentCost` dans l'usage de session                                                               | —                                                  | `usage_update` de session                                                             |
| **Transcript du sous-agent** | Messages avec `parent_tool_use_id` dans le même flux                                                    | Thread enfant (`receiverThreadIds`) **(lecture à vérifier)**                                                            | Session enfant complète                                                                    | Non exposé en ACP v1                                                                                 | —                                                  | Session enfant (RFD)                                                                  |

Deux constats :

1. **Claude Code est de loin le plus complet**, et c'est le moteur par défaut. Son contrat d'événements est clair : des **bornes** (`task_started` / `task_notification`), un **niveau** (`background_tasks_changed`, à remplacer en bloc) et un **tour de réveil** sans prompt utilisateur. T3 Code note qu'un niveau vide peut **précéder** la `task_notification` correspondante, et que le réveil arrive « with no active provider turn » (`ClaudeAdapterV2.ts:3996-4012`). Notre modèle doit donc accepter des tours qui ne commencent pas par un prompt.
2. **ACP ne normalise pas encore les sous-agents** (RFD en draft). En revanche, sa v2 draft décrit exactement le cycle qu'on veut : le travail « foreground » peut reprendre **sans prompt** pour traiter un résultat de fond, et la fin d'une requête `session/prompt` n'est **pas** un signal `idle` (`prompt-lifecycle.mdx:116-146` et `302`). On s'aligne sur ce vocabulaire : `running`, `requires_action`, `idle`.

### 4.2 Comment les produits l'affichent

| Produit                       | Sous-agents                                                                                                                                                                                            | Tâches de fond                                                                                                                                                                                                                       | À retenir                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude Code** (CLI)         | Premier plan ou fond. Une approbation d'un sous-agent de fond remonte dans la session principale, **en nommant le sous-agent**                                                                         | `/tasks` liste les shells et sous-agents, avec détail, attache et stop. Ctrl+B passe une tâche en fond, Ctrl+X Ctrl+K arrête tous les sous-agents de fond                                                                            | Un seul endroit pour « ce qui tourne ». Chaque approbation dit qui demande.                                                              |
| **Codex** (CLI, IDE, app)     | `/subagents` pour basculer entre threads d'agents. Dans l'IDE, les sous-agents actifs sont **au-dessus du composer**, avec « stop all » et ouverture du thread ; listes « Active » et « Done »         | Résumé des processus « unified exec » dans la ligne de statut au-dessus du composer. Un panneau de tâches persistant est demandé (openai/codex#22099)                                                                                | Un bandeau au-dessus du composer, et un thread par sous-agent.                                                                           |
| **T3 Code**                   | `Subagent { origin: provider_native \| app_owned, childThreadId, status, progress, completionWake }` (`orchestrationV2.ts:698`)                                                                        | `pendingBackgroundTasks { kind: subagent \| command \| monitor \| background_task }` (`:816-844`), et `restartCancelledBackgroundWork` au redémarrage (`:499`)                                                                       | Le modèle le plus proche du nôtre, en Effect. On reprend la séparation sous-agent / travail de fond opaque et le rapport de redémarrage. |
| **OpenCode** (app)            | Une session enfant par sous-agent, ouverte comme un sous-thread                                                                                                                                        | `createSessionBackground` liste sous-agents et shells en cours, et les marque finis à l'arrivée du message `synthetic` (`background.ts`)                                                                                             | Un sous-agent est une conversation à part entière, pas un bloc d'outils dans le parent.                                                  |
| **Zed**                       | Threads parallèles dans la sidebar. Barre d'activité pour les sous-agents **qui attendent une permission** (zed#52460, zed#53428). Le rendu en sous-threads repliables est demandé (discussion #57481) | —                                                                                                                                                                                                                                    | Le cas le plus urgent à remonter, c'est le sous-agent bloqué sur une approbation.                                                        |
| **Conductor** (source fermée) | Workspaces parallèles                                                                                                                                                                                  | La 0.78 corrige des tâches de fond de sous-agents qui apparaissaient dans le transcript principal, et des tâches de fond **arrêtées quand le chat restait inactif**. Elle ajoute « stop agents while they wait on background tasks » | Le même bug que le nôtre, et les deux mêmes besoins : ne pas tuer à l'inactivité, et pouvoir arrêter pendant l'attente.                  |

Les liens épinglés sont dans la section [Sources](#sources).

---

## 5. Design

### 5.1 Modèle normalisé : la tâche

Une **tâche** est un travail lancé **pendant un Run**, qui a sa propre durée de vie. Elle se rattache à un appel d'outil du parent et, éventuellement, à une tâche parente.

```ts
// packages/domain — esquisse, noms indicatifs
export const TaskKind = Schema.Literals(["subagent", "shell", "monitor", "delegation", "other"]);
export const TaskStatus = Schema.Literals([
  "pending", //    annoncée, pas encore démarrée
  "running",
  "completed",
  "failed",
  "stopped", //    arrêtée par l'utilisateur ou le modèle
  "lost", //       processus disparu (redémarrage du daemon, crash du moteur)
]);

export const Task = Schema.Struct({
  taskId: TaskId, //                       id natif si le moteur en donne un (task_id Claude, thread Codex…)
  runId: RunId, //                         Run qui l'a lancée
  parentTaskId: Schema.NullOr(TaskId), //  sous-agent de sous-agent, ou shell lancé par un sous-agent
  callId: Schema.NullOr(Schema.String), // tool_use_id qui l'a lancée (lien vers la ligne d'outil)
  kind: TaskKind,
  origin: Schema.Literals(["engine", "chef"]), // natif moteur, ou `delegate` / Reviewer de Chef
  title: Schema.String, //                 description courte (≤ 200 car.)
  detail: Schema.NullOr(Schema.String), // commande (shell), prompt tronqué (sous-agent)
  agentType: Schema.NullOr(Schema.String), // ex. "Explore", "reviewer" (RFC 0004)
  model: Schema.NullOr(Schema.String), //  modèle remonté par le moteur (Codex `spawnAgent`) ; null pour Claude, l'UI affiche « — »
  background: Schema.Boolean, //           bloque le tour parent (false) ou non (true)
  ambient: Schema.Boolean, //              tâche d'entretien, exclue des indicateurs d'activité
  status: TaskStatus,
  progress: Schema.NullOr(Schema.String), // ligne de statut (summary Claude, progress T3)
  lastTool: Schema.NullOr(Schema.String),
  usage: Schema.NullOr(TaskUsage), //      {tokens, toolUses, durationMs, costUsd?}
  startedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
  outcome: Schema.NullOr(Schema.String), // résumé de fin (≤ 2 KiB), jamais la sortie complète
  controls: TaskControls, //               {stop, readOutput, background, transcript}, calculés par l'adapter
});
```

Choix :

- **Une seule entité** pour sous-agents, shells, monitors et délégations. L'UI les montre au même endroit (§6), et le cycle de vie du Run ne regarde que `background && !ambient && status ∈ {pending, running}`. T3 Code sépare `Subagent` et `PendingBackgroundTask`, mais ça vient de son graphe d'exécution, dont on n'a pas besoin.
- **`controls` est calculé par l'adapter**, tâche par tâche. Ce sont des capacités fines : un shell Claude se lit, pas un sous-agent Codex. L'UI n'affiche un bouton que si le contrôle existe, avec la même règle d'accesseurs que la RFC 0002 §5.3.
- **`model` vient uniquement de l'event moteur**, jamais du type d'agent. Les events `Task` / `task_*` de Claude (`task_started`, `task_progress`, `task_notification`) ne portent pas de modèle : seul `spawnAgent` de Codex en donne un (avec `reasoningEffort`). Le champ vaut donc `null` pour Claude, et l'UI affiche « — » (§6.5).
- **La délégation `delegate` de Chef devient une tâche `origin: "chef"`, `kind: "delegation"`.** `RunningSubagents` disparaît au profit du panneau commun. Le Reviewer de la RFC 0004 est lui aussi une tâche `origin: "chef"` (§5.8).

### 5.2 Événements moteur (vocabulaire RFC 0002)

On ajoute ces variantes à l'union `EngineEvent` de la RFC 0002 §5.2 :

```ts
| { type: "task.started";   task: TaskSnapshot }                      // borne d'ouverture
| { type: "task.progress";  taskId; progress?; lastTool?; usage? }     // rafraîchissement (throttlé à 1/s)
| { type: "task.updated";   taskId; patch: Partial<TaskSnapshot> }     // ex. passage en fond, renommage
| { type: "task.completed"; taskId; status: "completed" | "failed" | "stopped"; outcome?; usage? }
| { type: "task.output";    taskId; text; truncated: boolean }        // réponse à read-task-output (pas un flux)
| { type: "background.changed"; liveTaskIds: TaskId[] }               // NIVEAU, remplace l'ensemble
| { type: "session.state";  state: "running" | "requires_action" | "idle" } // calqué sur ACP v2 et Claude
| { type: "child.event";    taskId; event: EngineEvent }              // transcript d'un sous-agent (opt-in)
```

Côté protocole, on ajoute un `ConversationEvent` `task-upserted { task: Task }`. Il est persisté et rejoué comme les autres. `ConversationIdentity` gagne un `taskId?` optionnel : les approbations et questions venues d'un sous-agent le portent, pour que l'UI dise **qui** demande.

**Règle « bornes et niveau »**, reprise de T3 Code : `task.started` / `task.completed` sont les bornes, `background.changed` est le niveau. L'adapter **réconcilie** les deux : une tâche absente du niveau, sans `task.completed`, passe `completed` après 5 s de grâce. C'est ce qui couvre le cas « le niveau vide arrive avant la notification ».

**Mapping par moteur** :

| EngineEvent          | Claude                                                                                                                                            | Codex                                                                                                      | OpenCode                                                     | OMP                                          | Pi / ACP générique                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------ |
| `task.started`       | `system/task_started` (`task_type` → kind : `local_bash` → shell, `local_agent` → subagent, `monitor` → monitor) ; `background = is_backgrounded` | `item/started` `collabAgentToolCall` `spawnAgent` → subagent ; `commandExecution` avec `processId` → shell | Partie d'outil `subagent` ou `shell` avec `background: true` | `tool_call` dont `details.async` existe      | — (les appels d'outil restent de simples outils) |
| `task.progress`      | `task_progress` (`description`, `summary`, `last_tool_name`, `usage`)                                                                             | `subAgentActivity`, `agentsStates`                                                                         | Messages de la session enfant                                | `tool_call_update` intermédiaires            | —                                                |
| `task.updated`       | `task_updated` (`patch.is_backgrounded`, `status`)                                                                                                | —                                                                                                          | —                                                            | —                                            | —                                                |
| `task.completed`     | `task_notification` (`status`, `summary`, `usage`, `output_file`) ; `stopped` + `reason: worker_restart` → `lost`                                 | `item/completed` (`closeAgent`, fin du thread enfant), sortie du processus                                 | Message `synthetic` `metadata.source`                        | `details.async.state` `completed` / `failed` | —                                                |
| `background.changed` | `background_tasks_changed` (sans les `ambient`)                                                                                                   | Calculé par l'adapter                                                                                      | Calculé (`createSessionBackground`)                          | Calculé                                      | —                                                |
| `session.state`      | `session_state_changed` si émis, sinon déduit (`result` + niveau non vide → `running` en fond)                                                    | `thread/status`                                                                                            | `session.status`                                             | Déduit                                       | ACP v2 `state_update` quand il existera          |
| Tour de réveil       | `system/init` sans prompt → `turn.started { trigger: "background" }`                                                                              | **(à vérifier)**                                                                                           | Message `synthetic` qui relance la boucle                    | **(à vérifier)**                             | —                                                |

On étend la capacité `EngineCapabilities` de la RFC 0002 §5.3 :

```ts
tasks: {
  subagents: boolean; // le moteur peut déléguer nativement
  backgroundShells: boolean;
  wakeOnCompletion: boolean; // tour de reprise sans prompt
  stopTask: boolean;
  readOutput: boolean;
  moveToBackground: boolean;
  childTranscript: boolean;
}
```

Claude : tout à `true`. Codex : `subagents`, `backgroundShells`, `childTranscript` à `true`, le reste **à vérifier** à l'étape 9. OpenCode : `subagents`, `backgroundShells`, `wakeOnCompletion`. OMP : `subagents`, `backgroundShells`. Pi et ACP générique : tout à `false`.

### 5.3 Cycle de vie du Run

On ajoute un état **non terminal** `waiting` au Run (« tour fini, travail de fond en cours ») :

```
          prompt / réveil                result & aucun travail de fond
 queued ─────────────► running ──────────────────────────────────────► completed
                         │  ▲
       result & niveau   │  │ tour de réveil (moteur) ou message utilisateur
       non vide          ▼  │
                       waiting ── stop tout ──► stopped
                         │
                         └─ crash moteur / redémarrage daemon ─► interrupted (tâches → lost)
```

Règles :

1. **`waiting` ne bloque pas le Thread.** Le composer reste actif. Un message envoyé pendant `waiting` est **injecté dans la session vivante** : pour Claude, c'est un nouveau `SDKUserMessage` dans le flux streaming que la PR #132 garde ouvert. Il ouvre un tour dans le même Run, sans tuer les tâches. Ça demande une session Claude vivante par Thread (étape 5 de la RFC 0002, `EngineSession`). Avant cette étape, on garde le comportement de la PR #132 : le message passe en file d'attente et l'UI affiche « en attente du travail de fond ».
2. **Deux stops distincts.** « Arrêter le tour » interrompt le tour en cours (`interrupt`) sans tuer les tâches de fond, et le Run repasse en `waiting` si le niveau n'est pas vide. « Tout arrêter » fait `stopTask` sur chaque tâche puis termine la session, et le Run passe en `stopped`. Aujourd'hui, Stop = tout arrêter.
3. **Pas de timeout dur.** Un `npm run dev` peut tourner des heures, c'est voulu. Au bout de 30 minutes en `waiting`, puis toutes les 2 h, on émet un rappel `task-long-running` (§5.5). C'est un rappel, pas un kill. Le reaper de sessions inactives **ne ferme jamais** une session `waiting` (c'est le bug de Conductor 0.78).
4. **`runEndCeilingMs`** du SDK (600 s par défaut) : il borne seulement l'attente des tâches ambiantes à la fermeture. On le laisse tel quel.
5. **Le tour de réveil** apparaît dans le transcript comme un séparateur « ↻ Reprise après la fin de la tâche X » (§6.4), pas comme un message utilisateur.

### 5.4 Persistance

- Table `tasks` (projection), clé `(conversation_id, task_id)`. Colonnes : les champs de `Task`, plus `updated_at`. On l'alimente depuis `task-upserted`, on l'utilise pour l'hydratation et le mobile.
- Le transcript d'un sous-agent (`child.event`) n'est **pas** persisté par défaut. Le setting « Conserver les transcripts des sous-agents » est désactivé par défaut. Sans lui, on ne garde que `outcome` et `usage`.
- Au **démarrage du daemon**, chaque tâche `pending` ou `running` passe `lost`, et son Run passe `interrupted`. Une entrée d'activité « 2 tâches de fond perdues au redémarrage » est créée, avec une action « Relancer » qui renvoie la commande ou le prompt d'origine en nouveau message (sur le modèle de `restartCancelledBackgroundWork` de T3 Code).
- La sortie d'un shell n'est **jamais** copiée en base. On lit à la demande (§5.6).

### 5.5 Réveil et notifications

On réutilise le flux d'activité de la RFC 0001 §8 et ntfy, avec quatre nouveaux `kind` :

| kind                | Quand                                                                    | Desktop                           | ntfy (mobile)                  |
| ------------------- | ------------------------------------------------------------------------ | --------------------------------- | ------------------------------ |
| `run-waiting`       | Le Run passe en `waiting` (une fois par Run)                             | Badge sur le Thread, pas de toast | Non                            |
| `run-completed`     | Existant. Émis **à la fin du tour de réveil**, pas au premier `result`   | Toast si la fenêtre est inactive  | Oui (« Chef a fini : … »)      |
| `task-failed`       | Une tâche de fond `failed` ou `lost`                                     | Toast                             | Oui                            |
| `task-long-running` | Rappel à 30 min, puis toutes les 2 h                                     | Badge                             | Non (option)                   |
| `subtask-approval`  | Approbation ou question venue d'un sous-agent (`taskId` dans l'identité) | Comme les approbations actuelles  | Oui, avec le nom du sous-agent |

Anti-spam : **une seule notification de fin par Run**, et jamais une par tâche qui réussit. Les échecs sont regroupés sur une fenêtre de 10 s.

### 5.6 Contrôles

Commandes de protocole (ajoutées aux commandes du Thread) :

- `stop-task { conversationId, taskId }` → Claude `stopTask`, OpenCode abort de la session enfant, Chef `delegate` interruption du run enfant. Si `controls.stop = false`, la commande est refusée.
- `read-task-output { conversationId, taskId }` → `task.output` avec les 8 KiB de fin. Claude : control `get_task_output` s'il est exposé, sinon lecture de `output_file` (chemin donné par `task_notification` / `task_started`). La lecture est bornée aux dossiers temporaires du CLI.
- `background-task { conversationId, callId }` → Claude `backgroundTasks(toolUseId)`. C'est le bouton « Passer en arrière-plan » d'une ligne d'outil longue.
- `open-task-transcript` : côté client seulement. Il ouvre la vue sous-thread (§6.5) depuis la projection.

**Sous-agents natifs Claude** : on retire `"Task"` et `"Agent"` de `disallowedTools` derrière un setting par Thread et par Agent (RFC 0004), désactivé en v1 puis activé par défaut après l'étape 6. Le serveur MCP `delegate` reste disponible : c'est la délégation **vers un autre moteur**, que le natif ne sait pas faire.

### 5.7 Limites et coût

- **Affichage** : `usage.tokens` et `durationMs` par tâche, la somme sur le Run, et le coût en $ quand le moteur donne un coût (les moteurs remontent de l'USD, on n'en convertit pas) (Claude `total_cost_usd` au niveau du Run, OMP `subagentCost`). Sinon, une estimation au prorata des tokens, préfixée par « ≈ ».
- **Garde quota** (RFC 0004 §5.6) : au-delà de 80 % de la fenêtre du plan, Chef passe les nouveaux tours en `disallowedTools: ["Task", "Agent"]` et le signale dans le Thread. Les tâches en cours ne sont pas tuées.
- **Plafond** : au plus 4 tâches de fond vivantes par Thread (setting). Au-delà, on demande une approbation : « Lancer une 5ᵉ tâche de fond ? ». Les délégations Chef gardent leur limite de 2.
- **Profondeur** : on n'impose pas de limite propre à Chef. On s'appuie sur celle du moteur (Claude `spawn_depth`).

### 5.8 Liens avec la RFC 0004

- Le **Reviewer** est une tâche `origin: "chef"`, `kind: "subagent"`, `agentType: "reviewer"`, attachée au Run qu'il relit. Il apparaît dans le même panneau, avec le même stop et le même coût.
- Les **repros** du Reviewer (tests lancés pour vérifier un finding) sont des tâches `shell` enfants du Reviewer (`parentTaskId`).
- La relecture automatique se déclenche à `completed`, **pas** à `waiting` : on ne relit pas un Run dont le travail de fond tourne encore.
- Les **Agents** (profils) peuvent fixer `tasks.subagents` (on/off), le plafond de tâches et les types de sous-agents autorisés.

---

## 6. UI : maquettes

> Maquettes haute fidélité, dans le thème sombre du desktop (tokens `.dark` de `packages/ui`, Outfit, Central Icons comme dans `apps/desktop`, lignes d'activité d'agentui) et, pour le téléphone, dans le cadre des maquettes de la RFC 0003 (Lucide). Le desktop est rendu dans une fenêtre de 1440 px, en @2x. Source unique : [`assets/0005-subagents/mockups.html`](assets/0005-subagents/mockups.html). Planche d'ensemble : [`overview.png`](assets/0005-subagents/overview.png). Les lettres renvoient à la liste du §6.8.

### 6.1 Thread : tâches en cours et sous-agent ouvert

![Thread « Refactor auth middleware » : transcript avec les lignes d'outil lanceuses, bandeau In progress au-dessus du composer, sous-agent Explore dans le panneau de droite](assets/0005-subagents/thread-tasks.png)

- **A, bandeau « In progress »** : il remplace `RunningSubagents` au même endroit, au-dessus du composer. L'en-tête porte le nombre de tâches, les totaux (tokens, coût) et « Stop all ». Il liste toutes les tâches du Run, délégations Chef et Reviewer compris.
- **C, lignes d'outil lanceuses** : ce sont les lignes d'activité existantes (agentui), avec un badge « Background », la durée et, à droite, uniquement les contrôles que `controls` autorise (Open, Output, Stop, Background).
- **F, sous-thread** : « Open » ouvre la tâche comme un pane du workbench, à côté de Chat. Le pane contient le fil d'Ariane, le statut, l'usage, le modèle, le prompt, puis le transcript enfant en direct. Le modèle n'est jamais déduit du type d'agent : c'est celui que le moteur remonte dans l'event de la tâche (Codex : `model` et `reasoningEffort` de `spawnAgent`), sinon « — ». Les events de tâche Claude (`task_started`, `task_progress`, `task_notification`) n'en portent pas, donc un sous-agent Claude affiche « Model — ». Ce champ est `Task.model` (§5.1).

### 6.2 Bandeau et ligne de tâche (A, B)

![Six états du bandeau : vide, une tâche, replié, beaucoup de tâches, uniquement des tâches finies, Stop all en cours](assets/0005-subagents/tray-states.png)

![Ligne de tâche : sept statuts à gauche, types, origines et moteurs à droite](assets/0005-subagents/task-states.png)

- **Bandeau** :
  - au plus 4 lignes (les tâches en cours d'abord), puis « 3 more » ;
  - replié, il tient sur une ligne et garde « Stop all » ;
  - s'il ne reste que des tâches réussies, il se replie après 10 s et disparaît au message suivant ;
  - après un échec, il reste affiché jusqu'à « Clear ».
- **Ligne de tâche** :
  - le spinner n'apparaît que pendant l'exécution ;
  - l'état final est écrit en toutes lettres, et la couleur ne marque que `completed` (vert), `failed` (rouge) et `lost` (ambre) ;
  - un contrôle absent n'est pas affiché, même grisé (OMP, Codex sans stop unitaire, Pi et ACP qui n'ont pas de tâches) ;
  - « ≈ » préfixe un coût estimé ;
  - une tâche enfant (repro du Reviewer, sous-agent de sous-agent) est indentée sous son parent.

### 6.3 Thread en attente

![Thread en attente : indicateur de fin de transcript, puce dans l'en-tête du Thread, composer actif, sortie du build ouverte, toast d'échec venu d'un autre Thread](assets/0005-subagents/thread-waiting.png)

**D** apparaît à deux endroits : une ligne en fin de transcript (« Waiting on 1 background task · bun run build · 2m 10s ») et une puce dans l'en-tête du Thread. Le composer reste actif. Le badge **I** du Thread dans la sidebar passe au sablier.

### 6.4 États du Run (C, D, E)

![Six états du Run dans le pane Chat : running, waiting, tour de réveil, completed après réveil, interrupted avec tâches perdues, message en file d'attente](assets/0005-subagents/run-states.png)

- Les deux stops sont séparés : le bouton rond du composer est **« Stop turn »** (`interrupt`), et une infobulle précise que les tâches de fond continuent. **« Stop all »** est dans le bandeau.
- **E** est un séparateur, pas un message utilisateur. Il indique la tâche déclencheuse, son issue et sa durée.
- `interrupted` affiche dans le Thread la liste des tâches perdues, avec un « Relaunch » par tâche.
- Avant l'étape 5 de la RFC 0002, un message envoyé pendant `waiting` passe en file d'attente, et l'UI le dit.

### 6.5 Panneau latéral : sous-agent et sortie shell (F, G)

![Panneau latéral : sous-agent de fond avec ses tâches, sous-agent imbriqué à la profondeur 2, sous-agent terminé sans transcript, sortie d'un shell en cours, sortie d'un shell en échec, sous-agent Codex sans stop](assets/0005-subagents/side-panes.png)

- **Profondeur 2** : un fil d'Ariane (Thread › general-purpose › Explore). Le prompt indique quel agent l'a écrit.
- **Sans transcript conservé** (réglage par défaut) : le panneau garde le prompt, le résumé (`outcome`) et l'usage, et une ligne explique pourquoi le transcript n'est plus là.
- **G** :
  - c'est un instantané des 8 KiB de fin, lu à l'ouverture et sur « Refresh », jamais en flux (NG4) ;
  - on affiche l'âge de la lecture, et un avis de troncature quand la sortie dépasse 8 KiB ;
  - un shell terminé n'a ni Refresh, ni Stop.

### 6.6 Approbation attribuée, quota et plafond (H, K)

![Approbation demandée par le sous-agent Explore, approbation d'une 5e tâche de fond, garde quota au-dessus du composer, tour exécuté sous la garde](assets/0005-subagents/approvals-limits.png)

- **H** : la carte `ApprovalRequest` existante gagne une première ligne, « Requested by Explore · Map the API routes », avec un lien « Open » vers F. La ligne du bandeau passe à « Waiting for your approval », dans la couleur déjà utilisée pour les approbations dans la sidebar.
- **K**, deux cas :
  - **Plafond** : la 5ᵉ tâche est une approbation (« Launch » / « Deny »), sans « Always allow ».
  - **Garde quota** : une ligne s'affiche au-dessus du composer avant l'envoi, puis une note sur le tour concerné, dans le transcript.

### 6.7 Badges, activité et réglages (I, J, L)

![Badges de Thread dans la sidebar et toasts du desktop](assets/0005-subagents/activity-desktop.png)

![Settings > Agents : section Sub-agents and background tasks](assets/0005-subagents/settings-tasks.png)

- **I** : un seul glyphe par Thread, à l'endroit où la sidebar affiche déjà le spinner et les points d'approbation et de non-lu. Ordre de priorité : approbation, puis échec ou perte, puis attente avec le nombre de tâches de fond, puis exécution. L'attente devient ambre après le rappel de 30 min.
- **J** sur desktop :
  - des toasts pour les échecs (regroupés sur 10 s) et les tâches perdues (« Relaunch all ») ;
  - la fin d'un Run, seulement si la fenêtre est inactive.
- **L** : une section en tête de Settings > Agents, avec les valeurs par défaut de l'environnement :
  - sous-agents natifs ;
  - plafond de tâches de fond ;
  - conservation des transcripts ;
  - seuil de la garde quota ;
  - rappels, et leur envoi sur le téléphone.

  Chaque profil d'agent (RFC 0004) peut les surcharger.

**Mobile (RFC 0003)**

| Threads                                                                                                                    | Thread en attente                                                                     | Tâches                                                                               | Sous-agent                                                                | Notifications                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| ![Liste des Threads : approbation de sous-agent, tâches perdues, attente, échec](assets/0005-subagents/mobile-threads.png) | ![Thread en attente avec le bandeau compact](assets/0005-subagents/mobile-thread.png) | ![Feuille des tâches en cours avec Stop all](assets/0005-subagents/mobile-tasks.png) | ![Écran du sous-agent Explore](assets/0005-subagents/mobile-subagent.png) | ![Notifications ntfy : approbation de sous-agent, échec, fin de Run](assets/0005-subagents/mobile-notifications.png) |

- La liste des Threads de la RFC 0003 sert de flux d'activité (**J**) :
  - l'approbation d'un sous-agent et les tâches perdues (« Relaunch ») vont dans « Needs you » ;
  - un Run en attente va dans « Running », avec un sablier ;
  - un échec de tâche va dans « Finished while you were away ».
- Dans un Thread, le bandeau compact remplace l'indicateur D. Un tap ouvre une feuille avec les lignes de tâche et « Stop all ».
- Il y a trois notifications ntfy : l'approbation de sous-agent (nommé), l'échec de tâche et la fin de Run (une seule par Run).

### 6.8 Brief : écrans, états et données

**Éléments**

| #   | Élément                        | Où                                        | Données                                                                                                              |
| --- | ------------------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A   | Bandeau « En cours »           | Au-dessus du composer (desktop, mobile)   | nombre de tâches, liste (kind, titre, agentType, moteur si délégation, durée, tokens, statut), Tout arrêter, replier |
| B   | Ligne de tâche (dans A)        | A                                         | icône de kind, titre, progress / lastTool, durée en direct, tokens, ≈ coût, boutons selon `controls`                 |
| C   | Ligne d'outil « lanceuse »     | Transcript                                | outil, commande / description, badge fond, durée, Sortie / Ouvrir / Stop / → fond                                    |
| D   | Indicateur « Run en attente »  | Fin du transcript, en-tête du Thread      | nombre de tâches, la plus longue, durée                                                                              |
| E   | Séparateur de tour de réveil   | Transcript                                | tâche déclencheuse, statut, durée                                                                                    |
| F   | Sous-thread de sous-agent      | Panneau latéral (desktop), écran (mobile) | prompt, transcript enfant (si conservé), résumé, usage, statut, fil d'Ariane                                         |
| G   | Visionneuse de sortie          | Popover ou panneau                        | 8 KiB de fin, tronqué oui/non, rafraîchir, stop                                                                      |
| H   | Approbation attribuée          | Carte d'approbation existante             | nom et type du sous-agent demandeur, lien vers F                                                                     |
| I   | Badge de Thread                | Sidebar, liste mobile                     | `waiting` + nombre, `failed`                                                                                         |
| J   | Entrées du flux d'activité     | Inbox d'activité                          | run-waiting, task-failed, task-long-running, subtask-approval, tâches perdues + Relancer                             |
| K   | Avertissement quota ou plafond | Thread                                    | % du quota, sous-agents désactivés ; demande « 5ᵉ tâche »                                                            |
| L   | Réglages                       | Settings, Agent (RFC 0004)                | sous-agents natifs on/off, plafond, conserver les transcripts, rappels                                               |

**États à dessiner**

- Tâche : `pending`, `running` (premier plan / fond), `completed`, `failed`, `stopped`, `lost`, et « stop en cours ».
- Run : `running`, `waiting` (composer actif), réveil, `completed` après un réveil, `interrupted` avec des tâches perdues.
- Bandeau A : vide (caché), 1 tâche, beaucoup de tâches (scroll / « +3 »), replié, uniquement des tâches finies (auto-masquage après 10 s ?).
- Contrôles absents selon le moteur (Pi, ACP) : pas de bouton, pas de bouton grisé.
- Mobile : badge seul, bandeau compact, notification ntfy (fin / échec / approbation de sous-agent).
- Sous-agent imbriqué (profondeur 2) : indentation ou fil d'Ariane.

---

## 7. Protocole et base de données

- `packages/domain` : `Task`, `TaskKind`, `TaskStatus`, `TaskUsage`, `TaskControls`, et `RunStatus` étendu avec `waiting`. `ConversationIdentity.taskId?`.
- `packages/protocol` : l'événement `task-upserted`, les commandes `stop-task`, `read-task-output`, `background-task`, et une réponse `task-output`. Tout est versionné de façon additive : un client ancien ignore `task-upserted` et voit `waiting` comme `running`.
- `packages/database` : migration `tasks` (projection) et index `(conversation_id, status)`. Aucune donnée existante n'est migrée.
- Les runs enfants `delegate` existants restent lisibles. Ils sont **projetés** en tâches `delegation` à la lecture, pour ne pas réécrire l'historique.

---

## 8. Plan de livraison (une PR par étape)

Les numéros entre crochets renvoient aux étapes du plan de la RFC 0002 §8.

| #   | PR                                                                                                                  | Dépend de           | Taille |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------------------- | ------ |
| 0   | **Correctif du bug** (PR #132) : entrée streaming, attente du niveau de fond, pas de kill au premier `result`       | —                   | S      |
| 1   | Domaine et protocole : `Task`, `task-upserted`, `RunStatus.waiting`, `taskId` dans l'identité                       | RFC 0002 [1]        | S      |
| 2   | `EngineEvent` `task.*`, `background.changed`, `session.state` et capacité `tasks`                                   | RFC 0002 [2]        | S      |
| 3   | Adapter Claude : mapping des `task_*`, réconciliation bornes / niveau, tour de réveil → `turn.started{trigger}`     | RFC 0002 [3], #0    | M      |
| 4   | Run `waiting` côté daemon, activité `run-waiting`, `run-completed` à la fin réelle, rappels                         | #3                  | M      |
| 5   | Table `tasks`, hydratation, marquage `lost` au démarrage et « Relancer »                                            | #1, #4              | M      |
| 6   | UI desktop : bandeau A, lignes B et C, indicateurs D et E (maquettes d'Atelier)                                     | #4, #5              | M      |
| 7   | Contrôles `stop-task`, `read-task-output`, `background-task`, visionneuse G, « Arrêter le tour » / « Tout arrêter » | #6                  | M      |
| 8   | Session Claude vivante par Thread, et message injecté pendant `waiting`                                             | RFC 0002 [5], #4    | M      |
| 9   | Sous-agents natifs Claude derrière un setting, `child.event`, sous-thread F, approbations attribuées H              | #7                  | M      |
| 10  | `delegate` → tâches `origin: chef`, suppression de `RunningSubagents`                                               | #6                  | S      |
| 11  | Adapter Codex : `collabAgentToolCall`, unified exec ; vérifier les points marqués                                   | RFC 0002 [7], #3    | M      |
| 12  | Adapters OpenCode et OMP : sessions enfants, `synthetic`, `details.async`                                           | RFC 0002 [9–10], #3 | M      |
| 13  | Mobile : badge I, bandeau compact, ntfy (fin, échec, approbation de sous-agent)                                     | RFC 0003, #5        | M      |
| 14  | Coût et quotas K, plafond de tâches, réglages L, Reviewer comme tâche (RFC 0004)                                    | #9, RFC 0004        | M      |

L'ordre est choisi pour que **chaque PR soit utile seule** : après la #0, le bug est réglé ; après la #6, on voit ce qui tourne ; après la #8, on n'est plus bloqué pendant l'attente.

---

## 9. Tests

- **Fixtures du faux CLI** (`tests/fixtures/controlled-claude.mjs`, étendu dans la PR #132 avec `later`) : séquences `task_started` → `result` → `task_notification` → `init` → `result`. Variantes : niveau vide avant la notification, `failed`, `stopped` + `worker_restart`, approbation dans le tour de réveil, stop pendant `waiting`.
- **Réconciliation** : table de cas bornes / niveau, avec horloge `TestClock` d'Effect pour la grâce de 5 s et les rappels.
- **Redémarrage** : tâches en `running` en base → `lost`, Run `interrupted`, une seule entrée d'activité.
- **Protocole** : un client ancien qui reçoit `task-upserted` et `waiting` ne casse pas.
- **E2E manuel** avec le vrai CLI : `sleep 20 && echo DONE` en fond, réveil, notification ntfy.

---

## 10. Questions ouvertes

1. **Message pendant `waiting` avant l'étape 8** : file d'attente (proposé) ou « Arrêter le tour et envoyer » ?
2. **Sous-agents natifs Claude activés par défaut ?** Ils consomment le quota vite. Proposition : désactivés en v1, activés après l'étape 9, avec la garde à 80 %.
3. **Auto-masquage des tâches finies** dans le bandeau : 10 s, à la fin du Run, ou jamais ?
4. **Conserver les transcripts des sous-agents** : désactivé par défaut (proposé) ? Ça a un coût en stockage et en vie privée.
5. **Codex** : le parent se réveille-t-il sans `wait` quand un sous-agent finit ? Existe-t-il un stop unitaire côté client ? À vérifier à l'étape 11.
6. **Écrire à un sous-agent** (Codex `sendInput`, ACP `session_message`) : utile, ou hors sujet pour Chef ?
7. **Plafond de 4 tâches de fond** : la bonne valeur, et faut-il compter les monitors ?
8. **Survie au redémarrage** : un `npm run dev` lancé par l'agent pourrait être ré-adopté (PID + fichier de sortie). On le laisse en NG3 pour l'instant ?

---

## Sources

Code (commits épinglés) :

- T3 Code, modèle `Subagent` / `pendingBackgroundTasks` / `restartCancelledBackgroundWork` : [`packages/contracts/src/orchestrationV2.ts`](https://github.com/pingdotgg/t3code/blob/f9dd25914dbd5f061f2685965bcbe2db8cfb912e/packages/contracts/src/orchestrationV2.ts), adapter Claude (niveau vide avant notification, réveil sans tour actif) : [`apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`](https://github.com/pingdotgg/t3code/blob/f9dd25914dbd5f061f2685965bcbe2db8cfb912e/apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts)
- OpenCode, suivi des sous-agents et shells de fond : [`packages/app/src/session/requests/background.ts`](https://github.com/sst/opencode/blob/5c3891ec18487709a276459165f31f97bec0b869/packages/app/src/session/requests/background.ts)
- Oh My Pi, jobs asynchrones et `subagentCost` : [can1357/oh-my-pi@10b9b49](https://github.com/can1357/oh-my-pi/tree/10b9b493f424933af884ae434f0cb96cd74b48fd)
- Pi (pas de sous-agents natifs) : [badlogic/pi-mono@bdd9f03](https://github.com/badlogic/pi-mono/tree/bdd9f03)
- ACP, RFD sous-agents : [`docs/rfds/subagents.mdx`](https://github.com/zed-industries/agent-client-protocol/blob/7aeaf471c737c4cd3eb87caa89bf06040c822ed0/docs/rfds/subagents.mdx) ; cycle de vie v2 draft (foreground / background, `idle`) : [`docs/protocol/v2/draft/prompt-lifecycle.mdx`](https://github.com/zed-industries/agent-client-protocol/blob/7aeaf471c737c4cd3eb87caa89bf06040c822ed0/docs/protocol/v2/draft/prompt-lifecycle.mdx) ; terminaux client : [`docs/protocol/terminals.mdx`](https://github.com/zed-industries/agent-client-protocol/tree/7aeaf471c737c4cd3eb87caa89bf06040c822ed0/docs/protocol)
- Claude Agent SDK 0.3.289 (`sdk.d.ts` : `SDKTaskStartedMessage`, `SDKTaskNotificationMessage`, `SDKBackgroundTasksChangedMessage`, `Query.stopTask`, `Query.backgroundTasks`) : package npm [`@anthropic-ai/claude-agent-sdk`](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk), version épinglée dans `apps/daemon/package.json`.

Documentation et discussions produit :

- Claude Code, sous-agents et tâches de fond (`/tasks`, Ctrl+B) : <https://docs.anthropic.com/en/docs/claude-code/sub-agents>, <https://docs.anthropic.com/en/docs/claude-code/interactive-mode>
- Codex, sous-agents (`/subagents`, panneau IDE) : <https://developers.openai.com/codex/subagents> ; app-server : <https://github.com/openai/codex/tree/main/codex-rs/app-server> ; demande de panneau de tâches : <https://github.com/openai/codex/issues/22099>
- Zed, barre d'activité des sous-agents en attente de permission : <https://github.com/zed-industries/zed/pull/52460>, <https://github.com/zed-industries/zed/pull/53428> ; discussion sous-threads : <https://github.com/zed-industries/zed/discussions/57481>
- Conductor, changelog 0.78 (tâches de fond arrêtées à l'inactivité, stop pendant l'attente) : <https://conductor.build/changelog>
- Claude Code UI (siteboon/claudecodeui) : <https://github.com/siteboon/claudecodeui> (n'affiche pas de tâches de fond à ce jour **(à vérifier)**)
