# RFC 0004 : Agents et Reviewer

- Statut : brouillon. Ce document décrit un design, il ne contient pas de code.
- Périmètre : `apps/daemon` (nouveau `ReviewService`, profils d'agents), `packages/domain`, `packages/protocol`, `packages/database`, `apps/desktop` (Settings, Thread workbench) et, plus tard, l'app mobile.
- RFC liées :
  - [RFC 0001, environnements distants](https://github.com/Romariin/chef/pull/126) : un daemon par environnement, scopes par commande, flux d'activité, ntfy, « Continuer sur… ».
  - [RFC 0002, orchestrateur multi-moteurs](https://github.com/Romariin/chef/pull/127) : `EngineDriver`, `EngineSession`, capacités, registre, Effect 4.
  - [RFC 0003, app mobile](https://github.com/Romariin/chef/pull/129).
- Inspiration fournie par le propriétaire : l'article « Nobody reads the PR anymore » de @0xluffy (Capy), [x.com/0xluffy/status/2109688881566318800](https://x.com/0xluffy/status/2109688881566318800).

> Méthode : l'état actuel s'appuie sur `main` au commit `62fb3e2`. La recherche sur les autres outils s'appuie sur leurs docs publiques et, quand c'est possible, sur leur code, lus le 21 oct. 2026. Un point non confirmé est marqué **(à vérifier)**.
>
> Les écrans sont décrits par des **maquettes haute fidélité** au §7, rendues depuis une source HTML versionnée dans `docs/rfcs/assets/0004-agents/`.

---

## 1. Contexte

### 1.1 La demande

Le propriétaire veut des **« Agents »** dans Chef, et surtout un **Reviewer**, branchés sur l'interface moteur de la RFC 0002 et sur l'UI de Chef. L'article de Capy pose le problème :

> « Asking Claude to review your code is a slot machine. Every review finds brand new bugs. Review again: more. Review a tenth time: it still finds something. »

Sa thèse, résumée (texte lu via [un miroir Nitter](https://nitter.cf/0xluffy), le post X n'étant pas lisible sans compte) :

1. **Des règles** : dire ce qui compte (correction, performance) et ce qu'on ignore (les nits). Ne pas brûler de tokens sur ce dont on se fiche.
2. **De la mémoire** : se souvenir des bugs passés pour ne pas refaire les mêmes erreurs.
3. **De vraies données** : laisser le reviewer suivre les chemins modifiés dans la base, la télémétrie, Sentry. Capy dit trouver « 15 % de bugs en plus » avec une seule source de données (chiffre de Capy, non vérifiable).
4. **De la vérification** : le reviewer tourne sur une machine où le repo est prêt (dépendances, services, tests). Quand il soupçonne un bug, il écrit une repro et la lance au lieu d'argumenter.
5. **Un critère de fin** : le code est prêt quand **chaque finding est vérifié ou écarté**, pas quand le modèle n'a plus rien à dire.

### 1.2 Ce que Chef a déjà

- **Des Threads** liés à un moteur, un compte, un modèle et un effort (`Thread`, `packages/domain/src/index.ts:326-345`), en mode `worktree` ou `checkout`.
- **Des runs enfants** via l'outil `delegate` : un Run peut déléguer une tâche à un enfant supervisé, en lecture seule par défaut (`readOnlyTools = Read, Grep, Glob`, au plus 2 enfants actifs, `conversations.ts:106-110` et `1383-1525`). Les enfants partagent la table `conversation_runs` via `parent_run_id` (`database:322-334`). C'est la preuve qu'on sait déjà injecter un outil MCP Chef dans une session Claude.
- **Des skills** utilisateur (`~/.claude/skills`) et de repo (`.claude/skills`), gérés dans Settings > Skills (`skills.ts`, `SkillsSettings.tsx`). C'est le modèle à reproduire pour les agents : un fichier par élément, deux portées.
- **Des PR GitHub** via `gh` (`pull-requests.ts`, 1 080 lignes) : statut, checks, création, merge. La page Pull requests liste aussi les PR où une relecture est demandée (`ForgeItemRelation = "review-requested"`, `domain:412`).
- **Un diff par Thread** : panneau Changes (`ThreadChanges.tsx`, `FileDiffViewer.tsx`), parmi les panes `chat | terminal | changes | pull-request` (`domain:229`).

Ce qui manque : aucune notion de **profil d'agent** réutilisable, aucune relecture, aucun objet « finding ».

---

## 2. Goals / Non-goals

### Goals

- **G1. Un profil d'agent est une donnée, pas du code.** Un fichier Markdown décrit rôle, instructions, moteur, modèle, effort, outils, permissions, déclencheurs et mémoire. Chef l'applique à n'importe quel moteur de la RFC 0002, dans la limite de ses capacités.
- **G2. Un Reviewer de premier plan, qui converge.** Ses findings suivent une machine d'états. Une relecture est finie quand chaque finding est **confirmé avec une repro**, **écarté avec une raison**, **non vérifiable avec une raison** ou **ignoré par l'utilisateur**.
- **G3. La vérification d'abord.** Le reviewer tourne dans l'environnement du Thread (RFC 0001), dans un worktree de relecture séparé, où il peut lancer les tests et ses repros.
- **G4. Multi-moteurs.** Le reviewer peut tourner sur un autre moteur ou un autre modèle que le coder (par exemple Claude Code code, Codex relit).
- **G5. Une boucle courte vers le coder.** « Envoyer au coder » transforme les findings confirmés en tour de correction dans le Thread, avec les repros comme critère de réussite.
- **G6. Un coût maîtrisé.** Effort `medium` par défaut, budget par relecture, aucune relecture automatique par défaut, respect des quotas du compte.
- **G7. Des PR petites**, cohérentes avec le plan de la RFC 0002.

### Non-goals (v1)

- **NG1.** Pas de VM cloud gérée par Chef. La « VM avec le repo prêt » de Capy, c'est **l'environnement du Thread** : la machine locale ou le VPS de la RFC 0001.
- **NG2.** Pas d'app GitHub ni de webhooks. Le déclenchement « sur PR » s'appuie sur le polling `gh` existant.
- **NG3.** Pas de publication automatique sur GitHub. Publier des findings est une action explicite.
- **NG4.** Pas d'apprentissage silencieux. La mémoire ne grossit que par des actions de l'utilisateur (ignorer avec une raison, confirmer un fix, « retiens ça »), et elle reste visible et éditable.
- **NG5.** Pas de « captain » qui orchestre plusieurs agents, ni de reviewers spécialisés en parallèle (sécurité, perf…). Le modèle de profil le permettra plus tard (Q10).
- **NG6.** Pas de vidéo ni de guide de PR (Polylane, guided review de Capy). Voir Q6.
- **NG7.** Pas de marketplace d'agents.

---

## 3. Ce que font les autres outils

Sources lues le 21 oct. 2026. Les chiffres annoncés par les éditeurs ne sont pas vérifiables et sont cités comme tels.

### 3.1 Relecture : outil par outil

- **Capy** ([docs Reviews](https://docs.capy.ai/review), [changelog](https://capy.ai/changelog)).
  - Déclencheurs : par repo Off, Once ou Every push ; manuel ; commentaire `@capy review <consigne>` (la consigne s'ajoute à la relecture) ; API. Un push pendant une relecture en relance une sur le nouveau head.
  - Lit le diff dans un **checkout réel au head exact** de la PR.
  - Finding = scénario d'échec, catégorie (Bug, Risk, Maintainability, Refactor), sévérité (High, Medium, Low), confiance, fichier et ligne. Deux niveaux de certitude : `confirmed` (le diff et le contexte tracé prouvent le défaut) et `investigate` (risque concret avec une cible de vérification). Plus des « notes » du type « ça a l'air faux mais c'est correct, parce que… ».
  - Triage Open, Resolved, Irrelevant. Re-relecture **incrémentale** : seul le code changé depuis le dernier head relu est en scope, les findings ouverts sont reportés, un « irrelevant » n'est **jamais** re-signalé, un « resolved » dont le fix ne tient pas revient comme nouveau finding.
  - Publication inline au-dessus d'un seuil (medium par défaut). Quand un thread Capy possède la PR, il trie lui-même et corrige les High avant de déclarer la PR prête.
  - Règles : `AGENTS.md` (section `## Reviews`), page « Review context » avec règles et fichiers par repo et chemin ([0.3.0](https://capy.ai/changelog/0.3.0)), filtres de PR par label, auteur, titre, branche de base et chemins ([0.4.0](https://capy.ai/changelog/0.4.0)).
  - « Memory » est une expérimentation ([0.3.0](https://capy.ai/changelog/0.3.0)). « Guided review » : chaque PR relue reçoit un guide (contexte, étapes, avant/après) ([0.4.4](https://capy.ai/changelog), [0.4.6](https://capy.ai/changelog)).
  - La vérification par repro en VM vient de l'article. La doc publique ne décrit pas le mécanisme **(à vérifier)**. Je n'ai pas trouvé de doc publique sur des « personas » ou agents spécialistes nommés : la doc parle de « Captains », de « subagents » et d'« Agent config » pour la relecture **(à vérifier)**.
- **Claude Code.**
  - `/code-review` (alias `/review`) dans la session ([docs](https://code.claude.com/docs/en/code-review-local)) : tourne en sous-agent d'arrière-plan, effort réglable (`low` = moins de faux positifs, au-delà = plus de couverture), `--fix`, `--comment`, `--max-findings`. Dans un hôte (le desktop d'Anthropic), les findings passent par un outil `ReportFindings` et sont ensuite marqués fixed, skipped ou no change needed.
  - Le service **Code Review** managé ([docs](https://code.claude.com/docs/en/code-review)) : « Find » par plusieurs agents en parallèle, **« Verify »** qui filtre les faux positifs contre le code, « Rank », « Post ». Il ne construit ni n'exécute le code. Il lit `REVIEW.md` **sur la branche de base, jamais depuis la PR**. Il ne bloque ni n'approuve jamais la PR. Niveaux Quick, Standard, Deep.
  - Subagents dans `.claude/agents/` (format repris au §4.2).
- **Codex.** `/review` passe par l'app-server `review/start`, avec les cibles `uncommittedChanges`, `baseBranch`, `commit` et `custom` ([tests `review.rs`](https://github.com/openai/codex/blob/f1affbac/codex-rs/app-server/tests/suite/v2/review.rs)). La rubrique ([`rubric.md`](https://github.com/openai/codex/blob/b48277327d427b92ace30c1ee9d4817f8fa836b7/codex-rs/prompts/templates/review/rubric.md)) est la plus stricte : un bug doit être introduit par le changement, discret, actionnable, sans hypothèse non dite, et ses effets sur le reste du code doivent être **prouvés**, pas supposés. Sortie JSON : findings avec priorité P0–P3 et `confidence_score`, plus un verdict `overall_correctness`. Les `AGENTS.md` applicables sont attribués aux findings. Pas d'exécution.
- **Cursor Bugbot** ([docs](https://cursor.com/docs/bugbot)). Règles dans `.cursor/BUGBOT.md` (racine, plus les fichiers trouvés en remontant depuis les chemins modifiés), règles d'équipe, plafond de 100 000 caractères et mode `verbose` qui liste les règles tronquées. **Learned rules** tirées des réactions, des réponses et des commentaires humains, candidates puis promues ou désactivées selon le signal ([blog](https://cursor.com/blog/bugbot-learning)), et `@cursor remember <fait>`. **Autofix** lance un agent cloud dans sa propre VM pour tester et corriger ([blog, fév. 2026](https://cursor.com/blog/bugbot-autofix), « plus de 35 % » des fixes mergés selon Cursor).
- **CodeRabbit** ([configuration](https://docs.coderabbit.ai/reference/configuration)). `.coderabbit.yaml` : `profile: quiet | chill | assertive`, `path_instructions`, `path_filters`. Lit `CLAUDE.md`, `AGENTS.md` et les fichiers de règles d'autres outils. **Learnings** issus des conversations, en portée repo ou org, avec un délai d'approbation optionnel ([docs](https://docs.coderabbit.ai/knowledge-base/learnings)).
- **Greptile** ([mémoire](https://www.greptile.com/docs/how-greptile-works/memory-and-learning)). Apprend des réactions, des réponses et des commentaires adressés ou non (comparaison premier et dernier commit), et coupe les catégories ignorées (« suppressed after 3 ignores »). Règles explicites et règles inférées.
- **Graphite Agent** ([personnalisation](https://graphite.com/docs/ai-review-customization)). Sépare **règles** et **exclusions**, filtre les PR (auteur, chemins, labels, branche), ignore les fichiers `linguist-generated`, et mesure chaque règle (taux d'acceptation, votes).
- **GitHub Copilot code review.** Architecture agentique avec appels d'outils pour le contexte ([changelog, mars 2026](https://github.blog/changelog/2026-03-05-copilot-code-review-now-runs-on-an-agentic-architecture/)), détections déterministes CodeQL et ESLint ([oct. 2025](https://github.blog/changelog/2025-10-28-new-public-preview-features-in-copilot-code-review-ai-reviews-that-see-the-full-picture/)), « Fix with Copilot » qui délègue à l'agent cloud ([mai 2026](https://github.blog/changelog/2026-05-19-easily-apply-copilot-code-review-feedback-with-copilot-cloud-agent/)). Règles : `copilot-instructions.md`, `*.instructions.md` par chemin, `AGENTS.md`.
- **OpenCode.** Commande `/review` (non commité, commit, branche, PR) avec un prompt intégré ([`review.txt`](https://github.com/anomalyco/opencode/blob/5c3891ec18487709a276459165f31f97bec0b869/packages/core/src/plugin/command/review.txt)) dont la règle principale est « Diffs alone are not enough » : lire les fichiers modifiés en entier. Agents en Markdown (§3.2).
- **Conductor** (source fermée). Bouton Review sur le diff du workspace ([0.22.0](https://www.conductor.build/changelog/0.22.0-code-review-and-historical-diffs)), « Code review preferences » par repo, modèle de relecture configurable ([0.22.6](https://www.conductor.build/changelog/0.22.6-conversation-summaries-codex-diffs-and-custom-review-models)). L'agent lit les commentaires laissés sur le diff et les traite.
- **T3 Code.** Aucun flux de relecture trouvé dans l'arbre de `pingdotgg/t3code@main` (recherche sur les chemins contenant « review ») **(à vérifier)**.
- **Polylane.** Chaque PR d'autofix porte une vidéo narrée de 2 à 3 minutes (contexte, preuve en prod, échec, cause, changement). Polylane annonce 85 % de PR mergées avec vidéo contre 74 % sans ([blog, 14 oct. 2026](https://polylane.com/blog/nobody-reads-pull-request-descriptions-so-we-made-videos/)).

### 3.2 Profils d'agents

- **Claude Code subagents** ([docs](https://code.claude.com/docs/en/sub-agents)) : Markdown avec frontmatter YAML dans `.claude/agents/` (projet, découvert en remontant depuis le cwd) et `~/.claude/agents/` (utilisateur). Seuls `name` et `description` sont requis. Autres champs : `tools`, `disallowedTools`, `model`, `permissionMode`, `maxTurns`, `skills`… Le corps est le prompt système. **Un champ inconnu est ignoré sans erreur**, ce qui permet d'ajouter nos champs dans le même fichier. Le SDK accepte aussi des définitions d'agents en option de `query()`.
- **OpenCode agents** ([docs](https://opencode.ai/docs/agents/)) : `.opencode/agents/<name>.md`, le nom de fichier donne l'id, `mode: primary | subagent | all`, permissions en règles ordonnées (la dernière qui correspond gagne, en v2).

### 3.3 Ce qu'on retient

| Pattern                                                                                   | Origine                                            | Pour Chef                                                                                                              |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Vérifier par l'exécution, pas par un deuxième avis                                        | Capy (article), Bugbot Autofix                     | Cœur du design : chaque finding passe par une repro ou une raison (§5.5). Claude Code et Codex s'arrêtent au filtrage. |
| Finding = scénario d'échec, catégorie, sévérité, fichier et ligne, avec un état de triage | Capy, Codex                                        | Modèle `Finding` et machine d'états (§5.4).                                                                            |
| Re-relecture incrémentale, findings reportés, « irrelevant » jamais re-signalé            | Capy                                               | Empreinte stable et mémoire des rejets (§5.4, §5.10).                                                                  |
| Règles lues sur la **branche de base**, jamais depuis la PR                               | Claude Code Code Review                            | Une PR ne peut pas désactiver sa propre relecture (§5.3).                                                              |
| Règles et **exclusions** séparées                                                         | Graphite, article Capy                             | Deux sections dans `.chef/review.md` : « Ce qui compte » et « À ignorer ».                                             |
| Rubrique stricte : bug introduit par le changement, actionnable, impact prouvé            | Codex                                              | Reprise dans le prompt intégré du Reviewer.                                                                            |
| Lire les fichiers entiers, pas seulement le diff                                          | OpenCode                                           | Idem dans le prompt intégré.                                                                                           |
| Format de profil compatible `.claude/agents`                                              | Claude Code, OpenCode                              | Un profil Chef reste lisible par Claude Code (§4.2).                                                                   |
| Mémoire **pilotée par l'utilisateur**, visible et éditable                                | CodeRabbit (délai d'approbation), Bugbot (édition) | Pas d'apprentissage silencieux (NG4).                                                                                  |
| Le fix part dans l'agent qui a écrit le code                                              | Capy, Bugbot, Copilot                              | « Envoyer au coder » dans le même Thread, pas un nouvel agent (§5.7).                                                  |
| Le reviewer ne bloque ni n'approuve                                                       | Claude Code Code Review                            | La publication GitHub est un `COMMENT`, jamais `APPROVE` ni `REQUEST_CHANGES` (§5.7).                                  |

Ce qu'on ne reprend pas :

- les relectures sur une infrastructure tierce (Claude Code Code Review, Bugbot), puisque Chef tourne chez l'utilisateur ;
- l'apprentissage à partir des réactions GitHub (Bugbot, Greptile), qui demande des webhooks (NG2) ;
- les modes de relecture natifs des moteurs (`review/start`, `/code-review`) comme moteur principal : leurs sorties diffèrent et ils n'ont pas de boucle de vérification. On pourra les brancher plus tard comme simple passe de scan (Q11).

---

## 4. Modèle de profil d'agent

### 4.1 Ce qu'est un agent

Un **agent** est un profil qui configure une session moteur : rôle, instructions, moteur, outils, permissions. Ce n'est **pas** un nouveau type de process. Un agent tourne toujours comme une `EngineSession` de la RFC 0002, ouverte avec les options du profil.

Deux usages en v1 :

- **Reviewer** (`role: reviewer`) : lancé par Chef sur un diff, il produit des findings. C'est le seul agent intégré.
- **Agent de Thread** (`role: worker`) : on choisit un profil en créant un Thread (par exemple « migrations-sql » ou « front-react »). Ses instructions et ses réglages remplacent les défauts du compte. Ça vient en fin de plan (étape 12, maquette au §7.7).

### 4.2 Format de fichier

Un fichier Markdown par agent, avec un frontmatter YAML. Les champs standard de Claude Code restent à la racine, pour qu'un même fichier serve aux deux. Les champs propres à Chef vont sous une clé `chef:`, que Claude Code ignore.

```markdown
---
name: reviewer
description: Relit les changements d'un Thread et vérifie chaque finding par une repro.
tools: Read, Grep, Glob, Bash
model: inherit
chef:
  role: reviewer
  engine: inherit # ou codex, claude-code, opencode, omp, pi
  account: inherit # ou l'id d'un compte agent
  effort: medium
  permissions:
    approvalMode: auto # auto | ask, appliqué par l'ApprovalBroker (RFC 0002 §5.5)
    writable: [review-worktree]
  mcp: [] # serveurs MCP nommés dans Settings, ex. [sentry, postgres-readonly]
  triggers: [manual] # manual | run-completed | pull-request
  budget:
    maxFindings: 8
    maxMinutes: 20
    maxCommandsPerFinding: 6
    commandTimeoutSeconds: 120
  memory: repository # off | repository
---

Instructions additionnelles du profil, en Markdown. Elles s'ajoutent au prompt intégré du
Reviewer, elles ne le remplacent pas.
```

Règles :

- `name` est l'identifiant (`[a-z0-9-]+`, unique par portée). Un nom qui contient `:` est refusé, comme dans Claude Code.
- `engine: inherit` et `model: inherit` reprennent le moteur, le compte et le modèle du Thread relu.
- `tools` accepte les noms Claude (`Read`, `Bash`, `Edit`…), traduits vers le vocabulaire `ToolKind` d'ACP de la RFC 0002 (`Read` → `read`, `Bash` → `execute`, `Edit`/`Write` → `edit`). Un fichier `.chef/agents` peut écrire directement les `ToolKind`.
- `permissionMode` de Claude, s'il est présent, est traduit : `plan` → lecture seule ; `acceptEdits`, `auto` et `bypassPermissions` → `approvalMode: auto` ; le reste → `ask`.
- Un fichier invalide n'est **pas** ignoré en silence : il apparaît dans Settings > Agents avec son erreur (champ et ligne).

### 4.3 Portées et résolution

Par ordre de priorité, pour un même `name` :

1. **Repo, Chef** : `<repo>/.chef/agents/*.md`, versionné avec le code.
2. **Repo, Claude** : `<repo>/.claude/agents/*.md`, importé **en lecture seule**. Seuls les champs standard sont lus : ces agents n'ont ni rôle reviewer ni déclencheur, ce sont des agents de Thread.
3. **Utilisateur** : `<data dir du daemon>/agents/*.md`, propre à l'environnement.
4. **Intégré** : le `reviewer` livré par Chef.

Comme pour les skills, les fichiers vivent **sur l'environnement** (RFC 0001) : c'est le daemon qui les lit, le client n'en reçoit qu'un résumé. Les agents de repo sont lus **sur la branche de base** du Thread (§5.3). La synchronisation des agents utilisateur entre environnements est une question ouverte (Q7).

Pour personnaliser le Reviewer d'un repo, on crée `.chef/agents/reviewer.md`. Le prompt intégré reste, les instructions s'ajoutent.

### 4.4 Application à un moteur

`AgentProfile` se traduit en `OpenSessionInput` de la RFC 0002 (§5.2) :

| Profil                 | `OpenSessionInput` / options                                        | Capacité requise (RFC 0002 §5.3)            |
| ---------------------- | ------------------------------------------------------------------- | ------------------------------------------- |
| instructions           | `systemPrompt` (prompt intégré + instructions du profil)            | —                                           |
| engine, account, model | choix du driver et de l'instance via `EngineRegistry`               | —                                           |
| effort                 | `options.effort`, validé contre `EngineModel.effortLevels`          | `options.effort`                            |
| tools                  | `allowedTools`                                                      | `tools.restrictTools`, sinon avertissement  |
| mcp                    | `mcpServers`, plus le serveur `chef-review` pour le Reviewer (§5.5) | `tools.mcpInjection`, sinon repli (§5.8)    |
| permissions            | règles de l'`ApprovalBroker` et chemins protégés                    | `approvals.enforcement = native` pour `ask` |

Si une capacité manque, le daemon **ne fait pas semblant**. Il renvoie une erreur typée (`EngineOptionUnsupported`) ou applique un repli documenté, et l'éditeur d'agent l'affiche (§7.6).

---

## 5. Le Reviewer

### 5.1 Déclencheurs

| Déclencheur          | Comment                                                                                                                                                                  | Défaut |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| **Manuel**           | Bouton « Relire » dans les panneaux Changes et PR. Commande `/review [consigne]` dans le composer : la consigne s'ajoute à la relecture, comme `@capy review focus on…`. | Actif  |
| **Fin de Run**       | Un Run du coder se termine en `completed` **et** le diff a changé depuis la dernière relecture. Les Runs `interrupted` ou `failed` ne déclenchent rien.                  | Off    |
| **Sur PR**           | Le polling `gh` existant voit une nouvelle PR du Thread ou un nouveau `headCommit`. Pas de webhook (NG2).                                                                | Off    |
| **Depuis le mobile** | La même commande `start-review` que le desktop, avec le scope `operate` (RFC 0001).                                                                                      | Actif  |

Règles communes :

- **Une relecture active par Thread et par repository.** Un nouveau head pendant une relecture automatique l'annule et en relance une, comme chez Capy.
- **Cache par arbre relu** : la clé est `(arbre relu, hash du profil, hash des règles)`. Relancer sur un arbre déjà relu rouvre le résultat existant. Seul « Relire quand même » force une nouvelle passe. C'est la première défense contre l'effet machine à sous : **la même entrée donne le même résultat**.
- Les déclencheurs automatiques passent par les garde-fous de coût (§5.9).

### 5.2 Ce que le Reviewer relit

- **L'arbre relu** : un **snapshot** du worktree du Thread, pris sans toucher au worktree ni à son index. On passe par un index temporaire (`GIT_INDEX_FILE=<tmp> git add -A`, `git write-tree`, `git commit-tree`), ce qui inclut les fichiers non suivis. Le snapshot est ancré par une ref `refs/chef/reviews/<reviewId>` pour échapper au garbage collect.
- **La base** : la branche de base du Thread (réglage de projet existant, `BaseBranchSetting.tsx`) ou la base de la PR.
- **Le diff** `base...snapshot`. Les fichiers générés et les lockfiles sont résumés par nom, sans être lus, comme dans les guides de Capy pour les grosses PR. On les repère via `.gitattributes` (`linguist-generated`) et la section « À ignorer » des règles.
- **Le contexte du Thread**, budgété à environ 8 KiB : la demande initiale, les messages utilisateur suivants et la dernière réponse du coder. Pas les logs d'outils. Le reviewer doit savoir **ce qui était voulu**, pour ne pas signaler un choix délibéré comme un bug (règle 8 de la rubrique Codex).
- **Les règles** (§5.3), lues sur la base.
- **La mémoire** (§5.10) : findings ouverts des relectures précédentes, rejets à ne pas refaire, motifs de bugs passés.
- **Des données réelles, en option** : les serveurs MCP listés dans le profil (`mcp: [sentry, postgres-readonly]`), configurés par l'utilisateur sur l'environnement, en lecture seule de préférence. Chef n'en fournit aucun en v1.

### 5.3 Fichier de règles

`<repo>/.chef/review.md`, en Markdown libre, avec quatre sections reconnues. Chef lit aussi `AGENTS.md` et `CLAUDE.md` (racine et dossiers des fichiers modifiés), comme Codex et Capy.

```markdown
# Review

## Ce qui compte

- Correction fonctionnelle, perte de données, sécurité, concurrence.
- Performance sur les chemins chauds : `apps/daemon/src/conversations.ts`, requêtes SQLite.
- Toute écriture en base hors de `packages/database`.

## À ignorer

- Nommage, style, ordre des imports, commentaires manquants.
- Fichiers générés et snapshots de tests.

## Sévérité

- `blocker` : perte de données, faille de sécurité, crash au démarrage.

## Vérification

- setup: `bun install --frozen-lockfile`
- test: `bun run --filter @chef/daemon test`
```

Règles de lecture :

- **Lu sur la branche de base**, jamais depuis le snapshot relu, comme le service Code Review de Claude. Une PR qui modifie `.chef/review.md` ne change donc pas sa propre relecture. Le changement s'applique après le merge.
- Plafond de 30 KiB pour l'ensemble des règles, avec un avertissement visible en cas de troncature, sur le modèle du mode `verbose` de Bugbot.
- La section « Vérification » donne les commandes de setup et de test. Sans elle, le reviewer les cherche lui-même (`package.json`, `Makefile`…), ce qui coûte plus cher.

### 5.4 Findings et machine d'états

```ts
// packages/domain, esquisse (Effect 4)
export const FindingSeverity = Schema.Literals(["blocker", "major", "minor"]);
export const FindingCategory = Schema.Literals([
  "correctness",
  "security",
  "performance",
  "data-loss",
  "concurrency",
  "rule",
]);
export const FindingState = Schema.Literals([
  "suspected",
  "verifying",
  "confirmed",
  "ruled-out",
  "unverifiable",
  "dismissed",
  "resolved",
]);

export const FindingEvidence = Schema.Struct({
  reproPath: Schema.NullOr(Schema.String), // fichier dans le worktree de relecture
  command: Schema.String,
  exitCode: Schema.Int,
  outputTail: Schema.String, // 4 KiB max
  expected: Schema.String, // ce qui aurait dû se passer
});

export const Finding = Schema.Struct({
  id: FindingId,
  reviewId: ReviewId,
  fingerprint: Schema.String, // stable d'une relecture à l'autre
  state: FindingState,
  severity: FindingSeverity,
  category: FindingCategory,
  title: Schema.String, // une phrase
  scenario: Schema.String, // entrées ou conditions qui déclenchent le bug
  location: Schema.Struct({ path: Schema.String, startLine: Schema.Int, endLine: Schema.Int }),
  rule: Schema.NullOr(Schema.String), // règle citée si category = "rule"
  evidence: Schema.NullOr(FindingEvidence),
  reason: Schema.NullOr(Schema.String), // pour ruled-out, unverifiable, dismissed
});
```

Il n'y a pas de catégorie « style » ni « nit » : ce qui n'entre dans aucune catégorie n'est pas un finding. Une violation d'une règle explicite du repo est classée `rule` et doit citer la règle.

**Machine d'états**

```
                report_finding
                      │
                      ▼
               ┌─────────────┐  start_verification  ┌─────────────┐
               │  suspected  │ ───────────────────▶ │  verifying  │
               └─────────────┘                      └─────────────┘
                      │                                    │
       budget épuisé  │            ┌───────────────────────┼───────────────────────┐
       avant vérif.   │            │ la repro échoue       │ la repro passe,       │ impossible à
                      ▼            ▼ comme prévu           ▼ ou bug réfuté         ▼ vérifier
             ┌──────────────┐ ┌─────────────┐      ┌─────────────┐       ┌──────────────┐
             │ unverifiable │ │  confirmed  │      │  ruled-out  │       │ unverifiable │
             └──────────────┘ └─────────────┘      └─────────────┘       └──────────────┘
                                     │
                      re-relecture : │ la repro passe désormais
                                     ▼
                              ┌─────────────┐
                              │  resolved   │
                              └─────────────┘

  Utilisateur « Ignorer » + raison : suspected | verifying | confirmed | unverifiable ──▶ dismissed
  Utilisateur « Rouvrir »          : dismissed | ruled-out ──▶ suspected
  Re-relecture, la repro d'un resolved échoue à nouveau ──▶ nouveau finding (comme Capy)
```

- **États terminaux pour une relecture** : `confirmed`, `ruled-out`, `unverifiable`, `dismissed` (et `resolved`). Une relecture est `completed` quand **tous** ses findings sont dans un de ces états. C'est le critère de fin de l'article.
- `unverifiable` **doit** porter une raison (« demande des données de prod », « budget épuisé », « pas de commande de test »). Il reste affiché, sous les confirmés. C'est l'équivalent honnête de l'« investigate » de Capy.
- `ruled-out` porte aussi sa raison et, si possible, la sortie de la repro qui passe. Les verdicts « ça a l'air faux mais c'est correct, parce que… » restent donc visibles, comme les « notes » de Capy.
- Transitions côté agent : uniquement par les outils MCP du §5.5. Transitions côté utilisateur : `dismiss`, `reopen`, `reverify` et « Envoyer au coder ». Le daemon refuse toute autre transition avec une erreur typée. La machine est une fonction pure, testable sans moteur.

**Empreinte et re-relecture.** `fingerprint = hash(catégorie, chemin, symbole englobant ou ancre de hunk normalisée, titre normalisé)`. En re-relecture, le reviewer reçoit la liste des findings ouverts et des rejets avec leur empreinte, et doit **réutiliser** un id existant plutôt que d'en créer un. Le daemon déduplique aussi par empreinte. Un finding `dismissed` ou `ruled-out` dont l'empreinte revient n'est **pas** recréé : il est seulement compté (« 1 finding déjà écarté ignoré »).

### 5.5 Boucle de vérification

**Où.** Dans l'environnement du Thread (local ou VPS, RFC 0001), dans un **worktree de relecture** :

- `git worktree add --detach <worktrees>/<repo>-review refs/chef/reviews/<reviewId>`, créé par la couche workspace existante (`threads.ts`).
- Séparé du worktree du coder : les repros et les tests ne salissent pas le travail en cours, et un coder qui écrit pendant la relecture ne fausse pas la vérification.
- Le worktree du coder et le checkout original sont **protégés** par la règle de chemins protégés de la RFC 0002 (§5.5), appliquée même en mode auto.
- Le setup (`setup:` des règles) tourne une fois par worktree. Pour éviter de réinstaller les dépendances à chaque relecture, on garde **un** worktree de relecture par repository et on le recale (`git checkout --detach <snapshot>`, puis `git clean` des seuls fichiers `.chef-review/`) au lieu de le recréer (Q3).
- Il est supprimé quand le dernier Thread actif du repository est archivé (RFC 0001, étape 18).

**Les outils.** Chef injecte un serveur MCP `chef-review`, sur le modèle de l'outil `delegate` existant :

| Outil                | Effet                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `list_findings`      | Findings ouverts et rejets connus pour ce repo (avec empreintes), plus la mémoire pertinente.                      |
| `report_finding`     | Crée ou met à jour un finding `suspected`. Refusé au-delà de `budget.maxFindings`.                                 |
| `start_verification` | `suspected` → `verifying`.                                                                                         |
| `record_evidence`    | Joint une repro : chemin, commande, code de sortie, sortie bornée.                                                 |
| `resolve_finding`    | `verifying` → `confirmed`, `ruled-out` ou `unverifiable`. Raison obligatoire, preuve obligatoire pour `confirmed`. |
| `complete_review`    | Résumé et verdict global. Refusé tant qu'un finding n'est pas terminal.                                            |

Les commandes elles-mêmes passent par les outils normaux du moteur (`execute`), donc par l'`ApprovalBroker`. Le profil par défaut autorise en `auto` les commandes dont le cwd est dans le worktree de relecture, et demande pour le reste.

**Les phases.**

1. **Scan, une seule passe.** Le reviewer lit le diff, les fichiers modifiés en entier et le contexte, puis déclare ses soupçons avec `report_finding`. Il n'y a **pas** de deuxième passe « cherche encore » : c'est la deuxième défense contre la machine à sous.
2. **Vérification, par sévérité décroissante.** Pour chaque soupçon, le reviewer écrit une repro (un test dans le framework du repo, sinon un script) sous `.chef-review/<findingId>/` dans le worktree de relecture, la lance, joint la preuve et tranche. Une repro « confirme » quand elle **échoue sur l'arbre relu** de la façon annoncée par le scénario.
3. **Clôture** : `complete_review`. Si le moteur s'arrête avant, Chef relance **un** tour de reprise court (« il reste N findings non tranchés »). Au-delà, les findings restants passent en `unverifiable` avec la raison « arrêt du reviewer ».

**Budget et conditions d'arrêt** (dans le profil, valeurs par défaut) :

- `maxFindings: 8` soupçons par relecture ;
- `maxMinutes: 20` de temps réel ;
- `maxCommandsPerFinding: 6` et `commandTimeoutSeconds: 120` ;
- en option, `maxCostUsd` si le moteur rapporte un coût (`usage.cost = "engine"`), sinon un plafond de tokens.

Quand un plafond est atteint, Chef interrompt la session (`interrupt`, RFC 0002) et passe les findings non tranchés en `unverifiable` avec la raison « budget ». La relecture se termine en `completed` avec `budgetExhausted: true`, qui reste un état propre et lisible.

**Repros conservées.** Une repro confirmée est copiée dans les données du daemon (au plus 64 KiB par finding), parce que le worktree de relecture est recalé à la relecture suivante et que « Envoyer au coder » en a besoin.

### 5.6 Sévérité et seuils

- `blocker` : à corriger avant merge (perte de données, sécurité, crash, régression certaine).
- `major` : bug réel dans un cas plausible, ou violation d'une règle explicite du repo.
- `minor` : bug réel mais rare ou sans conséquence grave.

On garde trois niveaux plutôt que les P0–P3 de Codex : le P3 (« nice to have ») correspond justement à ce qu'on veut exclure. Le **seuil de notification** (badge, ntfy, publication GitHub) est `major` par défaut, réglable par projet. Les `minor` restent visibles dans le panneau.

### 5.7 Sortie dans l'UI

- **Panneau Review** : un nouveau type de pane, `review`, à côté de `changes` et `pull-request`. Il liste les findings groupés par état, avec le statut de la relecture (moteur, durée, coût, budget consommé). Maquette au §7.1.
- **Dans le diff** : `FileDiffViewer` affiche un marqueur dans la gouttière sur les lignes d'un finding, qui ouvre sa carte. Les findings sont ancrés sur l'arbre relu. Si le fichier a changé depuis, le marqueur se place sur le hunk le plus proche et la carte le signale (« le code a changé depuis la relecture »).
- **Carte de finding** : titre, scénario, sévérité, catégorie, règle citée, preuve (commande, code de sortie, fin de sortie, lien vers la repro), raison pour les états terminaux.
- **Actions** :
  - **« Envoyer au coder »** sur un ou plusieurs findings `confirmed` : Chef envoie un message de suivi dans le Thread (`send-message`), rédigé à partir des findings et de leurs repros, avec une consigne explicite : « fais passer ces repros sans les modifier ». Si un Run est en cours, le message est mis en file (RFC 0002, `turns.queue`). À la fin de ce Run, une re-relecture ciblée vérifie ces findings, qu'il y ait ou non un déclencheur automatique.
  - **« Ignorer… »** avec une raison courte obligatoire : `dismissed`, et une entrée de mémoire est créée (§5.10).
  - **« Re-vérifier »** : relance la vérification de ce seul finding.
  - **« Relire à nouveau »** : relecture incrémentale, sur ce qui a changé depuis le dernier arbre relu, avec toute la branche comme contexte (comme Capy).
- **Transcript du reviewer** : accessible depuis le panneau (« Voir le raisonnement »), dans une vue de conversation **séparée**, pour ne pas polluer le chat du coder (§7.4).
- **Liste des Threads** : un badge sur la ligne (« 2 confirmés », ou « relu, rien à signaler »).
- **Flux d'activité** (RFC 0001, §5.5) : nouveaux kinds `review-completed` et `review-findings`, avec le deep link `chef://env/<env>/thread/<id>?pane=review`. Le notifier ntfy n'envoie que si au moins un finding est au-dessus du seuil.
- **GitHub, en option** : un bouton « Publier sur la PR ». Il poste une review GitHub (`gh api repos/{owner}/{repo}/pulls/{n}/reviews`, `event: COMMENT`, jamais `APPROVE` ni `REQUEST_CHANGES`) **au nom de l'utilisateur**, avec un commentaire inline par finding `confirmed` au-dessus du seuil et la repro dans un bloc `<details>`. Chef garde l'id du fil, pour le résoudre quand le finding passe en `resolved`. Pas de publication automatique en v1 (NG3). Confirmation au §7.5.

### 5.8 Multi-moteurs

- Le profil choisit son moteur, son compte et son modèle indépendamment du Thread. Par défaut, il hérite de ceux du Thread (`inherit`) avec un effort `medium` : un seul abonnement est consommé.
- **Regard croisé** : l'éditeur d'agent propose un autre moteur (« Claude Code code, Codex relit »), pour que le reviewer ne partage pas les angles morts du coder. Ce n'est pas le défaut, parce que tout le monde n'a pas deux abonnements (Q1).
- Ce que chaque moteur permet, d'après les capacités de la RFC 0002 :

| Moteur           | Outils `chef-review` (MCP)                         | Restriction d'outils | Approbations | Mode Reviewer                                                                                             |
| ---------------- | -------------------------------------------------- | -------------------- | ------------ | --------------------------------------------------------------------------------------------------------- |
| Claude Code      | Oui (déjà fait pour `delegate`)                    | Oui                  | Natives      | Complet                                                                                                   |
| Codex            | **(à vérifier)**, Q7 de la RFC 0002                | Partielle (sandbox)  | Natives      | Complet si MCP, sinon repli                                                                               |
| OpenCode (natif) | Oui, par la config MCP du serveur **(à vérifier)** | Oui (permissions)    | Natives      | Complet                                                                                                   |
| OMP (ACP)        | Oui (`session/new.mcpServers`)                     | Selon l'agent        | Natives      | Complet                                                                                                   |
| Pi (RPC)         | Non **(à vérifier)**                               | Non                  | Aucune       | **Repli**. Le worktree de relecture est la seule barrière, et l'UI le dit (« Pi exécute sans demander »). |

- **Repli sans MCP** : le reviewer termine par un bloc JSON structuré (findings, preuves, verdicts), sur le modèle de la sortie de Codex, que Chef valide par `Schema`. On perd le suivi d'état en direct, pas le résultat. Un finding `confirmed` sans preuve valide est rétrogradé en `unverifiable`.

### 5.9 Coût

- **Défauts prudents** : effort `medium`, déclencheurs automatiques désactivés, budget du §5.5.
- **Quotas** : avant une relecture **automatique**, Chef lit les fenêtres de quota du compte (`limits.updated`, RFC 0002). Si une fenêtre dépasse 80 % (réglable), la relecture est sautée et l'activité l'indique (« relecture sautée : quota à 86 % »). Une relecture manuelle passe toujours, avec un avertissement.
- **Pas de relecture inutile** : cache par arbre relu (§5.1), relectures incrémentales, Runs sans changement de diff ignorés.
- **Comptabilité** : une relecture est un Run comme un autre, marqué `kind = review`. Analytics la compte à part (« Relecture ») au lieu de la mêler aux tours du coder.

### 5.10 Mémoire

Une mémoire **par repository** (clé `remoteKey`, RFC 0001), stockée dans la base du daemon :

| Type          | Créée quand                                                                                    | Effet sur les relectures suivantes                                                 |
| ------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `ignore`      | L'utilisateur ignore un finding avec une raison.                                               | Ce motif n'est plus signalé (même empreinte, ou motif proche cité dans le prompt). |
| `bug-pattern` | Un finding `confirmed` passe en `resolved` après « Envoyer au coder ».                         | Le reviewer cherche ce motif en priorité sur les chemins proches.                  |
| `note`        | L'utilisateur écrit « Retiens : … » dans le panneau, ou `/review remember …` dans le composer. | Contexte ajouté tel quel.                                                          |

- Injection : au plus 4 KiB par relecture. D'abord les entrées dont le glob de chemin correspond aux fichiers modifiés, puis les plus récemment utilisées.
- Visible et éditable dans Settings > Agents > Reviewer > Mémoire (§7.6). Au plus 200 entrées par repo, les moins utilisées partent d'abord.
- **« Promouvoir en règle »** : une entrée peut devenir une ligne de `.chef/review.md`. Chef envoie la modification au coder du Thread courant, comme un changement de code ordinaire, et la règle est ensuite partagée par le repo.

---

## 6. Protocole et base

### 6.1 Protocole (`packages/protocol`)

Ajouts, sans changement des commandes existantes. Les scopes sont ceux de la RFC 0001 (étape 2).

| Commande                                                                       | Scope              | Effet                                                                         |
| ------------------------------------------------------------------------------ | ------------------ | ----------------------------------------------------------------------------- |
| `list-agents { projectId }`                                                    | `read`             | Profils résolus (§4.3), avec leur source et leurs erreurs de validation.      |
| `save-agent { name, content }`                                                 | `operate`          | Écrit un profil **utilisateur**. Les profils de repo s'éditent comme du code. |
| `start-review { threadId, repositoryId, agent?, instructions?, force? }`       | `operate`          | Démarre une relecture.                                                        |
| `cancel-review { reviewId }`                                                   | `operate`          | Interrompt la session. Les findings non tranchés passent en `unverifiable`.   |
| `update-finding { findingId, action: dismiss \| reopen \| reverify, reason? }` | `operate`          | Transitions utilisateur (§5.4).                                               |
| `send-findings { threadId, findingIds }`                                       | `operate`          | Message de suivi au coder (§5.7).                                             |
| `publish-findings { reviewId, findingIds }`                                    | `git`              | Review GitHub au nom de l'utilisateur.                                        |
| `review-memory { repositoryId }` / `delete-review-memory { id }`               | `read` / `operate` | Lecture et suppression de la mémoire.                                         |

Events, persistés dans `conversation_events` avec le `run_id` de la relecture et rejoués comme les autres (RFC 0001, §5) :

- `review-started { reviewId, agent, engine, model, effort, treeSha, base }` ;
- `finding-upserted { finding }` : un upsert d'entité, comme dans T3 Code (RFC 0002, §6.1), donc idempotent au replay ;
- `review-completed { reviewId, counts, budgetExhausted, summary }`.

Le `Snapshot` gagne `reviews` : la dernière relecture par Thread et par repository, avec ses compteurs, pour afficher les badges sans replay. C'est léger et compatible avec les abonnements de la RFC 0001 (étape 12).

### 6.2 Base (`packages/database`)

Une migration `user_version`, numérotée après celles des RFC 0001 et 0002 :

- `conversation_runs` : `ADD COLUMN kind TEXT NOT NULL DEFAULT 'turn'` (`turn | review`) et `ADD COLUMN agent_name TEXT`. L'index unique `conversation_active_run` est restreint à `kind = 'turn'`, pour qu'une relecture puisse tourner pendant un Run du coder.
- `threads` : `ADD COLUMN agent_name TEXT` (agent de Thread, étape 12).
- `reviews (id, thread_id, repository_id, run_id, agent_name, profile_hash, rules_hash, base_ref, tree_sha, status, budget_json, usage_json, created_at, completed_at)`, avec un index sur `(repository_id, tree_sha, profile_hash, rules_hash)` pour le cache.
- `review_findings (id, review_id, fingerprint, state, severity, category, title, scenario, path, start_line, end_line, rule, evidence_json, reason, github_comment_id, created_at, updated_at)`.
- `review_memory (id, repository_key, kind, text, path_glob, source_finding_id, created_at, last_used_at, uses)`.
- `review_settings (project_id PRIMARY KEY, triggers_json, notify_threshold, quota_guard)`.

Les profils d'agents ne sont **pas** en base : ce sont des fichiers (§4.3), mis en cache par le daemon selon `(chemin, mtime)`.

### 6.3 Côté daemon

```
apps/daemon/src
├─ agents/
│   ├─ AgentProfile.ts        schéma, parsing du frontmatter, import .claude/agents
│   ├─ AgentRegistry.ts       résolution des portées (§4.3), cache, erreurs
│   └─ applyProfile.ts        AgentProfile → OpenSessionInput (§4.4)
└─ review/
    ├─ ReviewService.ts       déclencheurs, cache, budget, cycle de vie
    ├─ ReviewWorkspace.ts     snapshot, worktree de relecture, setup
    ├─ FindingMachine.ts      machine d'états pure (§5.4)
    ├─ ReviewMcp.ts           serveur MCP chef-review (§5.5)
    ├─ ReviewPrompt.ts        prompt intégré, règles, mémoire, contexte du Thread
    └─ GitHubPublisher.ts     publication optionnelle (§5.7)
```

`ReviewService` consomme une `EngineSession` comme le `RunService` de la RFC 0002, avec le même `EventProjector` et le même `ApprovalBroker`. Il n'y a pas de deuxième orchestrateur.

---

## 7. Maquettes

> Maquettes haute fidélité, dans le thème sombre du desktop (tokens `.dark` de `packages/ui`, Outfit, Central Icons comme dans `apps/desktop`) et, pour le téléphone, dans le cadre des maquettes de la RFC 0003. Le desktop est rendu dans une fenêtre de 1440 px, en @2x. Source unique : [`assets/0004-agents/mockups.html`](assets/0004-agents/mockups.html). Planche d'ensemble : [`overview.png`](assets/0004-agents/overview.png).

### 7.1 Thread : panneau Review à côté du diff

![Thread « Fix pagination » : panneau Changes à gauche, panneau Review terminé à droite](assets/0004-agents/thread-review.png)

Le panneau Review est un pane `review` du workbench, avec le même en-tête d'onglets que Changes et Pull request. Le marqueur de gouttière sur la ligne 120 du diff ouvre le finding confirmé. Le compteur de l'onglet et le badge de la ligne du Thread dans la sidebar comptent les findings confirmés (§5.7, « 2 confirmés »).

États du panneau :

- **Aucune relecture** : texte court et bouton « Review ». Si un déclencheur automatique est actif, on l'indique (« relecture auto en fin de Run »).
- **Scan en cours** : la liste se remplit de soupçons, compteur « 3 soupçons », bouton « Cancel ».
- **Vérification en cours** : chaque finding montre son état (`suspected`, `verifying` avec la commande en cours, puis terminal), et la barre de budget avance.
- **Terminée** : groupes par état, résumé du reviewer en tête. « Reviewed, nothing to report » s'il n'y a aucun finding.
- **Périmée** : le worktree du coder a changé depuis l'arbre relu. Bandeau « The code changed since this review · [Review the changes] ».
- **Sautée** : « Automatic review skipped: quota at 86% · [Review anyway] ».
- **Échec** : erreur typée du moteur (RFC 0002) et bouton « Retry ».
- **Moteur en repli, Pi** (§5.8) : avertissement « Pi runs commands without asking », pas d'état en direct, les findings arrivent à la fin.
- **Moteur en repli, Codex** (§5.8) : « chef-review tools: not verified on Codex », comme dans Settings (§7.6). Le reviewer termine par le rapport JSON : pas d'état en direct, et les findings et leurs repros arrivent tous à la fin.

Les états en direct (scan, vérification) supposent les outils `chef-review` : la planche les montre sur Claude Code. Codex n'y apparaît que dans des états terminés et dans son repli.

![Les neuf états du panneau Review](assets/0004-agents/review-states.png)

### 7.2 Carte de finding

Une carte s'ouvre sur place dans la liste, comme un fichier dans Changes. La sévérité colore l'icône (Blocker rouge, Major ambre, Minor gris), l'état est écrit en toutes lettres.

![Carte de finding dans ses sept états](assets/0004-agents/finding-states.png)

Variantes : `ruled-out` montre la raison et la sortie de la repro qui passe ; `unverifiable` montre la raison et un bouton « Re-verify » ; `dismissed` montre qui l'a ignoré, la raison, l'entrée de mémoire créée et « Reopen » ; `resolved` montre la même repro, qui passe désormais.

### 7.3 Ignorer et « Retiens » : ce qui écrit la mémoire

![Panneau Review : saisie « Remember: », note enregistrée, raison d'Ignorer](assets/0004-agents/remember-dismiss.png)

- **« Retiens : … »** : un champ en bas du panneau, à la place de la barre de sélection quand aucun finding n'est coché. Un texte qui commence par « Remember: » devient une entrée `note`. La portée de chemins vaut par défaut les fichiers relus et se change avant d'enregistrer. Après l'enregistrement, une ligne le confirme sur place, avec « Undo » et un lien vers l'éditeur (§7.6). `/review remember …` dans le composer fait la même chose.
- **« Ignorer… »** ouvre un popover ancré au bouton, pour garder le finding sous les yeux. La raison est obligatoire : « Dismiss » reste désactivé tant que le champ est vide, et des puces courantes la remplissent en un clic. Le popover dit ce que l'action écrit : une entrée `ignore` dans la mémoire du repo, que les relectures suivantes respectent (§5.10).

### 7.4 Voir le raisonnement

![Transcript du reviewer ouvert comme pane, en lecture seule, à côté du panneau Review](assets/0004-agents/reviewer-reasoning.png)

« View reasoning » ouvre le transcript de la session du reviewer comme un pane du workbench, à côté du panneau Review, avec les mêmes composants que le chat (messages, groupes d'outils). Il est en lecture seule et n'a pas de composer : rien ne passe dans le chat du coder (§5.7). L'exemple tourne sur Codex, dont l'injection MCP n'est pas vérifiée (§5.8). Il se termine donc par le rapport JSON du repli, validé par Chef. Sur un moteur qui a les outils `chef-review`, `report_finding`, `record_evidence` et `resolve_finding` apparaissent comme des lignes d'outil dans la même liste.

### 7.5 Publier sur la PR

![Confirmation « Publish to PR » : où, sous quelle identité, quoi, ce qui n'est pas publié, irréversible](assets/0004-agents/publish-to-pr.png)

La publication est la seule action du Reviewer qui sort de Chef. Elle passe donc toujours par une confirmation, qui dit :

- **où** : le repo, la PR (numéro, titre, branches) et les lignes commentées ;
- **sous quelle identité** : le compte GitHub de l'utilisateur, connecté avec `gh` sur l'environnement du Thread, et le préfixe « Chef Review » de chaque commentaire (Q4) ;
- **quoi** : une review de type `COMMENT`, jamais `APPROVE` ni `REQUEST_CHANGES`, avec l'aperçu de chaque commentaire inline et la repro repliée dans `<details>`. Les findings sélectionnés sous le seuil sont listés comme non publiés ;
- **que c'est définitif** : Chef ne peut pas retirer le commentaire, seul GitHub le peut. Chef résout le fil quand le finding passe `resolved`.

![Autour de la confirmation : rien à publier, après publication](assets/0004-agents/publish-states.png)

Sans finding confirmé au-dessus du seuil dans la sélection, il n'y a pas de bouton « Publish to PR » (pas de bouton grisé) : la barre dit pourquoi. Après publication, la barre dit ce qui est parti, où et sous quel compte, avec un lien. Le finding publié porte un repère « On #134 ».

### 7.6 Settings > Agents

![Settings > Agents : agents du repo, fichier invalide, agents utilisateur](assets/0004-agents/settings-agents.png)

![Settings > Agents > reviewer : profil lu dans le fichier, réglages de relecture du projet, règles et mémoire](assets/0004-agents/settings-reviewer.png)

Un agent de repo s'édite dans son fichier (« Open file »). Le formulaire n'écrit que dans les profils utilisateur et dans `review_settings`. Chef ne réécrit jamais en silence un fichier versionné. La page suit le motif des pages Projects : une liste, puis une page par agent avec un lien de retour.

Pour Codex, la page reprend le §5.8 : les outils `chef-review` sont marqués « not verified », pas « supportés ». Une ligne explique le repli : les mêmes findings et repros, mais tous à la fin, sans état en direct.

![Settings > Agents > reviewer > Memory : entrées par type, source, usage, édition en place](assets/0004-agents/review-memory.png)

L'éditeur de mémoire (§5.10) liste les entrées du repo avec leur type, leur portée de chemins, leur origine (Thread et action qui les ont créées) et leur usage (« Used in 2 reviews », « Not used yet »). Une entrée s'édite en place (texte, type, portée). Le pied de liste donne le plafond (200 entrées) et le budget consommé par la dernière relecture (sur 4 KiB).

![« Promote to rule » : la ligne ajoutée à .chef/review.md et le Thread qui l'écrira](assets/0004-agents/promote-rule.png)

« Promote to rule » montre la modification exacte de `.chef/review.md` et le Thread qui la fera, par défaut le Thread courant. Chef l'envoie comme un message de suivi, mis en file si un Run tourne, et la règle s'applique une fois sur `main`. L'entrée de mémoire est gardée. On la retire une fois la règle mergée.

### 7.7 Nouveau Thread : choix de l'agent

![Composer de nouveau Thread, menu « Agent for this Thread » ouvert](assets/0004-agents/thread-agent.png)

Étape 12 du plan. Le composer de nouveau Thread gagne un contrôle « Agent », avant le modèle. Le menu liste les profils `worker` du projet avec leur source (`.chef`, `.claude`, `user`) et une ligne de description. « Default » reprend les réglages du compte. Choisir un profil remplit le moteur, le modèle, l'effort et les approbations du composer avec ses valeurs. Le Reviewer n'y figure pas, puisque ce n'est pas un agent de Thread. Le choix est enregistré dans `threads.agent_name`.

### 7.8 Mobile (RFC 0003)

| Review                                                            | Finding                                                                | Notification                                                                            |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| ![Segment Review du Thread](assets/0004-agents/mobile-review.png) | ![Finding confirmé et sa repro](assets/0004-agents/mobile-finding.png) | ![Notification ntfy des findings confirmés](assets/0004-agents/mobile-notification.png) |

En v1, le mobile n'affiche pas le diff complet. Il montre le finding, sa preuve et les actions (scope `operate`). La notification ntfy n'est envoyée que si au moins un finding dépasse le seuil ; elle ouvre `chef://env/<env>/thread/<id>?pane=review`.

---

## 8. Correspondance avec les RFC 0001, 0002 et 0003

| Besoin de la RFC 0004                                  | Fourni par                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| Ouvrir une session avec prompt, outils, MCP et options | RFC 0002, étapes 1 à 4 (`EngineSession`, `EngineProcess`)    |
| Capacités (`mcpInjection`, `restrictTools`, `effort`…) | RFC 0002, étape 6                                            |
| Chemins protégés appliqués même en auto                | RFC 0002, étape 8 (`ApprovalBroker`)                         |
| Quotas (`limits.updated`) pour le garde-fou de coût    | RFC 0002, étape 3, et PR #70                                 |
| Comptabilité par kind                                  | RFC 0002, étape 5 (`generation_usage`)                       |
| Reviewer sur Codex, OpenCode, OMP, Pi                  | RFC 0002, étapes 9 à 12                                      |
| Scopes des nouvelles commandes                         | RFC 0001, étape 2                                            |
| Worktree de relecture à jour avec la base              | RFC 0001, étape 7 (fetch avant worktree)                     |
| Flux d'activité, deep links, ntfy                      | RFC 0001, étape 10                                           |
| Nettoyage des worktrees de relecture                   | RFC 0001, étape 18 (archivage)                               |
| Relecture lancée depuis un autre environnement         | RFC 0001 : la relecture tourne sur l'environnement du Thread |
| Écran mobile des findings                              | RFC 0003, après son jalon « suivre un Thread »               |

« Continuer sur… » (RFC 0001, §3.5) emporte la branche et le contexte, pas les relectures : la cible relit à nouveau si besoin. Le bundle peut inclure la mémoire du repo plus tard (Q5).

Ce qui peut avancer **avant** la RFC 0002 : le format de profil et Settings > Agents en lecture (étapes 1 et 2 ci-dessous). Le Reviewer attend la fin de l'étape 4 de la RFC 0002. On ne le construit pas sur `runClaude`, qui va être découpé.

---

## 9. Plan de migration (une PR par étape)

Chaque étape passe la CI (lint, typecheck, format, tests daemon et e2e desktop) et ne change rien de visible tant que la fonction n'est pas branchée.

1. **Profils d'agents : domaine et parsing.** `AgentProfile` (Effect Schema), parsing du frontmatter, import de `.claude/agents`, traduction des noms d'outils, résolution des portées, erreurs par champ. Tests sur fixtures, pas d'UI. _Indépendant de la RFC 0002._
2. **Settings > Agents en lecture.** Commande `list-agents`, liste avec source et erreurs, « Ouvrir le fichier », profils utilisateur via `save-agent`. _Indépendant de la RFC 0002._
3. **Base et protocole de relecture.** Migration (`reviews`, `review_findings`, `kind` sur les Runs), events `review-started`, `finding-upserted`, `review-completed`, et `FindingMachine` pure avec des tests exhaustifs des transitions. Rien n'émet encore ces events.
4. **Reviewer v0 : scan seul, manuel, sur Claude Code.** `ReviewWorkspace` (snapshot, worktree de relecture), `ReviewPrompt` (règles lues sur la base, contexte du Thread), `ReviewMcp` avec `report_finding` et `complete_review`, bouton « Relire », panneau Review en lecture. _Après l'étape 4 de la RFC 0002._
5. **Vérification.** `start_verification`, `record_evidence`, `resolve_finding`, setup des règles, budget et conditions d'arrêt, tour de reprise, repros conservées, et refus de `complete_review` tant qu'un finding est ouvert.
6. **Actions et diff.** Marqueurs dans `FileDiffViewer`, carte de finding, `dismiss`, `reopen`, `reverify`, « Envoyer au coder », re-relecture incrémentale, empreintes, cache par arbre relu, état « périmée ».
7. **Déclencheurs automatiques et coût.** Fin de Run, sur PR (polling `gh`), garde quota, Analytics « Relecture », `review_settings`. Kinds `review-completed` et `review-findings` dans le flux d'activité et ntfy _(après l'étape 10 de la RFC 0001)_.
8. **Mémoire.** `review_memory`, injection budgétée, écran d'édition, `/review remember`, « Promouvoir en règle ».
9. **Reviewer multi-moteurs.** Repli JSON structuré pour les moteurs sans MCP, tests de contrat par moteur, avertissement Pi, choix du moteur dans l'éditeur. _Après les étapes 9 à 12 de la RFC 0002, moteur par moteur._
10. **Publication GitHub.** `publish-findings`, commentaires inline, résolution des fils quand un finding passe en `resolved`.
11. **Mobile.** Écran des findings et actions dans l'app de la RFC 0003.
12. **Agents de Thread.** Choix d'un profil `worker` dans le composer de nouveau Thread, `threads.agent_name`, application du profil à chaque tour.

Ordre : les étapes 1 et 2 avancent en parallèle de la RFC 0002. Puis 3 → 4 → 5 → 6 en séquence. Les étapes 7, 8 et 10 sont parallélisables après la 6. La 9 suit les adapters de la RFC 0002. La 12 peut venir dès la 2, puisqu'elle ne dépend que de l'étape 6 de la RFC 0002.

Le **premier jalon utile** est l'étape 6 : on lance une relecture à la main, elle vérifie ses findings, et on renvoie les confirmés au coder.

---

## 10. Stratégie de test

- **`FindingMachine`** : table de toutes les transitions, autorisées et refusées, plus une propriété : « une relecture n'est jamais `completed` avec un finding non terminal ».
- **Reviewer scripté** : le `FakeEngine` de la RFC 0002 joue un reviewer qui appelle les outils `chef-review`. On teste le budget (dépassement → `unverifiable`), le tour de reprise, l'annulation sur nouveau head et le cache par arbre relu, avec le `TestClock` d'Effect.
- **Repo fixture avec un bug connu** (un off-by-one) et sa suite de tests : relecture de bout en bout avec `FakeEngine`, puis smoke test opt-in avec de vrais moteurs (`CHEF_LIVE_ENGINES`), jamais en CI.
- **Snapshot** : le worktree et l'index du coder sont **inchangés** après la prise du snapshot, fichiers non suivis compris.
- **Règles** : une branche qui modifie `.chef/review.md` est relue avec les règles de la base.
- **Empreintes** : un finding ignoré ne revient pas en re-relecture ; un finding `resolved` dont la repro échoue à nouveau revient.
- **Protocole** : replay idempotent des `finding-upserted` et scopes des nouvelles commandes.
- **E2E desktop** : panneau Review avec un daemon qui rejoue une relecture enregistrée.

---

## 11. Questions ouvertes

1. **Moteur du Reviewer par défaut** : hériter du Thread (proposition, un seul abonnement consommé), ou regard croisé par défaut quand un deuxième moteur est connecté ?
2. **Relecture automatique en fin de Run** : désactivée par défaut (proposition), ou activée pour les Threads en mode worktree ?
3. **Dépendances du worktree de relecture** : un worktree réutilisé par repository (proposition), des `node_modules` partagés par lien, ou une installation à chaque relecture ? Sur un VPS, c'est surtout de l'espace disque.
4. **Identité sur GitHub** : publier au nom de l'utilisateur avec un préfixe « Chef Review » (proposition), ou ne rien publier en v1 ?
5. **Mémoire** : en base du daemon, par environnement (proposition), ou dans un fichier versionné (`.chef/review-memory.md`) pour la partager entre machines et avec l'équipe ?
6. **Guides et vidéos de PR** (Capy, Polylane) : un résumé « avant / après » pour chaque PR créée par Chef, plus tard ? La vidéo semble hors de portée pour l'instant.
7. **Profils utilisateur multi-environnements** : chaque daemon garde les siens (proposition, cohérent avec la RFC 0001), ou le desktop les pousse vers chaque environnement ?
8. **`.chef/agents` en plus de `.claude/agents`** : garder les deux (proposition, `.claude/agents` en lecture seule), ou n'utiliser que `.claude/agents` avec la clé `chef:` ?
9. **Sources de données** : quels MCP en premier (Sentry, base en lecture seule, logs) ? Où vivent leurs secrets sur un VPS, et comment garantir la lecture seule ?
10. **Reviewers spécialisés** (sécurité, perf) en parallèle, chacun avec son profil ? Le modèle le permet, mais le coût est multiplié. Proposition : v2.
11. **Modes natifs** : brancher `review/start` de Codex ou `/code-review` de Claude comme simple passe de scan, avant notre vérification ? À évaluer quand les adapters existeront.
12. **PR des autres** (page Pull requests, `review-requested`) : créer un Thread sur la branche de la PR, puis lancer le Reviewer ? Utile, mais hors du flux principal.
