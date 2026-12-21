import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";

import { AgentChangeConflict, type Database, type ThreadRunContext } from "@chef/database";
import {
  type AgentChange,
  type AgentMemoryFile,
  type Author,
  type Bot,
  botAvailableIn,
  defaultAgentName,
  defaultMissionName,
  type AgentReference,
  type AgentConversation,
  agentConversationResultLimit,
  type ThreadStatus,
  type MessageAttachment,
  messageContext,
  type Project,
  type Mission,
  type AgentChatActivity,
  type MissionActivity,
  type WaitingApproval,
  type MissionOrigin,
  nameList,
  type PendingHandOff,
  pullRequestWakeUpBatch,
  threadApprovalMode,
} from "@chef/domain";
import type {
  MessageDelivery,
  SendAgentMessageCommand,
  SendMessageCommand,
  StartMissionCommand,
} from "@chef/protocol";

import {
  AgentAccountError,
  AgentAccountManager,
  type ResolvedAgentAccount,
} from "../agents/accounts";
import { sameName } from "../agents/agent-manager";
import {
  deleteMemory,
  listMemory,
  saveMemory,
  undoFileChange,
  withoutRule,
} from "../agents/learning";
import type { LiveSessions } from "../agents/live-sessions";
import type { AgentImage, AgentMissionRequest, AgentModelRequest } from "../agents/request";
import { runEngineTurn } from "../agents/run";
import { unsupportedEngineOption, type RequestedEngineOptions } from "../engines/options";
import { EngineRegistry } from "../engines/registry";
import { makeGenerate } from "../generation/generation";
import { assertBranchAvailable, type BranchChoice } from "../missions/branches";
import type { MissionOwners } from "../missions/owners";
import { type AgentChat, agentChatDirectory } from "./agent-chat-run";
import { AgentMessenger } from "./agent-messages";
import { authorOf, botReference, participantOf, sameAgent } from "./agent-service";
import type { ApprovalAsk } from "./approvals/approval-broker";
import { AttachmentService } from "./attachment-service";
import { ThreadError } from "./errors";
import type { Coalescing } from "./event-projector";
import { decodeHeldRequest, encodeHeldRequest, type MessageCommand } from "./held-request";
import type { LiveRun, ThreadCallbacks } from "./live-run";
import { chosenModel, type MissionModel } from "./mission-model";
import {
  chefAuthor,
  MissionReports,
  reportDetail,
  reportedMissions,
  reportsPrompt,
  type ReportTiming,
  waitingDetail,
} from "./mission-reports";
import { chatMessages, PromptAssembler } from "./prompt-assembler";
import {
  type MissionStarter,
  type OwnerCaller,
  type OwnerRequest,
  RunService,
  WorkspaceBusyError,
} from "./run-service";

// SAFETY: at most this many conversations of one Mission run at once; edit conversations take one of them at a time.
const maxRunningConversations = 3;

const conversationOutcomes: Partial<Record<ThreadStatus, "done" | "failed" | "stopped">> = {
  completed: "done",
  failed: "failed",
  cancelled: "stopped",
};

// SAFETY: a Mission whose Project is gone has no scope; a Mission outside any Project has a null one.
function scopeOf(
  snapshot: Pick<Awaited<ReturnType<Database["snapshot"]>>, "missions" | "projects">,
  missionId: string,
): { mission: Mission; project: Project | null } | undefined {
  const mission = snapshot.missions.find((item) => item.id === missionId);
  const project =
    mission?.projectId === null
      ? null
      : snapshot.projects.find((item) => item.id === mission?.projectId);

  return mission && project !== undefined ? { mission, project } : undefined;
}

const shownName = (agent: AgentReference) => (agent.botId === null ? defaultAgentName : agent.name);

function conversationBrief(conversation: AgentConversation): string {
  return [
    `${shownName(conversation.creator)} handed you this conversation, "${conversation.title}". It runs in a thread of its own; when you finish, end with your result, which goes back to ${shownName(conversation.creator)}.`,
    conversation.access === "read"
      ? "This is a read conversation: read files and report back, but run no commands and change no files; Chef refuses them."
      : "",
    conversation.brief,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const resumedBrief =
  "This conversation was interrupted before it finished. Check the current state of the files before you go on, since part of the work may already be done, then finish the conversation and end with your result.";

function resultsPrompt(conversations: ReadonlyArray<AgentConversation>): string {
  return [
    `${conversations.length === 1 ? "A conversation you handed off has" : "Conversations you handed off have"} ended. Carry on with the work using ${conversations.length === 1 ? "its result" : "their results"}.`,
    ...conversations.map(
      (conversation) =>
        `## Conversation "${conversation.title}" by ${shownName(conversation.assignee)}: ${conversation.status}\n\n${conversation.result ?? "(No result.)"}`,
    ),
  ].join("\n\n");
}

function assertEngineOptions(
  account: ResolvedAgentAccount["account"],
  options: RequestedEngineOptions,
): void {
  const driver = EngineRegistry.find(account.harnessId);
  const unsupported = driver ? unsupportedEngineOption(driver, options) : null;

  if (unsupported) throw unsupported;
}

function accountOf(
  snapshot: Pick<Awaited<ReturnType<Database["snapshot"]>>, "agentAccounts">,
  bot: Bot | undefined,
): string {
  const accountId =
    bot?.agentAccountId ??
    snapshot.agentAccounts.find((account) => account.harnessId === bot?.harnessId)?.id;

  if (!bot || !accountId)
    throw new ThreadError(
      `${bot?.name ?? "This agent"}'s agent account is unavailable.`,
      "account",
    );

  return accountId;
}

const interruptedDetail =
  "Chef stopped while the mission was working, so its turn was interrupted. It resumes only when someone sends the mission a message.";

const reportKinds: Partial<Record<ThreadStatus, "done" | "failed">> = {
  completed: "done",
  failed: "failed",
  interrupted: "failed",
};

const you: Author = { type: "person", personId: null, name: null };

const wakeUpPromptLimit = 48_000;

function handOffPrompt(owner: Bot, { author, from, note }: PendingHandOff): string {
  const took = author.type === "bot" && author.botId === owner.id;
  const handedBy = author.type === "bot" ? author.name : author.type === "pi" ? "Pi" : "The user";

  return [
    `${took ? `You took over this mission${from ? ` from ${from.name}` : ""}, as the user asked.` : `${handedBy} handed this mission to you.`} You own it now: you answer in its conversation and carry on its work in the same workspaces.`,
    `${took ? "Your note" : `${handedBy}'s note`} on where the work stands:\n\n${note}`,
    "Read the conversation so far and check the workspaces before you go on, since part of the work may already be done.",
  ].join("\n\n");
}

function availableTo(bot: Bot, mission: Mission): Bot {
  if (!botAvailableIn(bot, mission.projectId))
    throw new ThreadError(
      `${bot.name} isn't available ${mission.projectId === null ? "outside Projects" : "in this mission's Project"}.`,
    );

  return bot;
}

const emptyChat = { threadId: null, events: [], cursor: 0, watermark: 0, more: false } as const;

const unrouted = ({ mentions, attachmentIds }: SendMessageCommand["context"]) => ({
  mentions,
  attachmentIds,
});

export class ThreadManager {
  private readonly attachments: AttachmentService;
  private readonly runs: RunService;
  private readonly prompts: PromptAssembler;
  private readonly messenger: AgentMessenger;
  private readonly scheduling = new Map<string, Promise<void>>();
  private readonly releasing = new Map<string, Promise<void>>();
  private readonly owners: Pick<MissionOwners, "record"> | undefined;
  private readonly reports: MissionReports;
  private readonly reporting = new Set<Promise<void>>();

  constructor(
    private readonly database: Database,
    private readonly dataDirectory: string,
    private readonly accounts: AgentAccountManager,
    private readonly callbacks: ThreadCallbacks,
    options: {
      readonly coalescing?: Coalescing;
      readonly sessions?: LiveSessions;
      readonly owners?: Pick<MissionOwners, "record">;
      readonly reportTiming?: ReportTiming;
    } = {},
  ) {
    this.owners = options.owners;
    this.reports = new MissionReports(
      database,
      (botId) => void this.reportsDue(botId),
      options.reportTiming,
    );

    this.attachments = new AttachmentService(database, dataDirectory);
    this.prompts = new PromptAssembler(database, dataDirectory);
    this.messenger = new AgentMessenger({
      database,
      prompts: this.prompts,
      callbacks,
      release: (threadId) => this.release(threadId),
      busy: (threadId) => this.runs.busy(threadId),
      closing: () => this.runs.closing,
    });

    this.runs = new RunService({
      database,
      dataDirectory,
      callbacks,
      generate: makeGenerate(database),
      attachments: this.attachments,
      prompts: this.prompts,
      runTurn: runEngineTurn,
      sessions: options.sessions,
      coalescing: options.coalescing,
      settled: (threadId, status, runId) => this.settled(threadId, status, runId),
      waiting: {
        after: this.reports.timing.waitingMs,
        report: (run, approvalId, ask) => this.waitingReport(run, approvalId, ask),
      },
      conversationStarted: (conversation) => this.conversationStarted(conversation),
      startMission: (from, request) => this.startFrom(from, request),
      changeOwner: (caller, request) => this.agentChangesOwner(caller, request),
      deliverable: (threadId) => this.release(threadId),
      agentMessages: this.messenger,
    });
  }

  async start(
    command: StartMissionCommand,
    {
      parentMissionId = null,
      createdBy = null,
      author,
      startedFrom = null,
    }: {
      parentMissionId?: string | null;
      createdBy?: string | null;
      author?: Author;
      startedFrom?: MissionOrigin | null;
    } = {},
  ): Promise<Mission> {
    const snapshot = await this.database.snapshot();
    const project =
      command.projectId === null
        ? null
        : snapshot.projects.find((item) => item.id === command.projectId);

    if (project === undefined) throw new ThreadError("This Project no longer exists.", "project");
    const repositories = project?.repositories ?? [];
    const ownerBotId = command.ownerBotId ?? null;
    const owner = ownerBotId === null ? null : snapshot.bots.find((bot) => bot.id === ownerBotId);

    if (owner === undefined || owner?.archivedAt)
      throw new ThreadError("This agent no longer exists. Choose another and try again.");

    if (owner && !botAvailableIn(owner, project?.id ?? null))
      throw new ThreadError(
        `${owner.name} isn't available ${project ? "in this Project" : "outside Projects"}.`,
        "project",
      );

    const agent = await this.accounts.resolve(command.agentAccountId);

    assertEngineOptions(agent.account, { effort: command.effort });

    const createdAt = new Date().toISOString();
    const mission: Mission = {
      id: randomUUID(),
      projectId: project?.id ?? null,
      name: defaultMissionName,
      mode: command.mode,
      harnessId: agent.account.harnessId,
      agentAccountId: agent.account.id,
      model: command.model,
      effort: command.effort,
      effortAuto: command.effortAuto ?? false,
      approvalMode: command.approvalMode,
      workspaces: [],
      lastActivityAt: createdAt,
      lastReadAt: createdAt,
      archivedAt: null,
      parentMissionId,
      createdBy,
      ownerBotId,
      startedFrom,
    };

    const requested = [
      ...(command.baseBranches ?? []).map((item) => ({
        ...item,
        kind: "base" as const,
      })),
      ...(command.existingBranches ?? []).map((item) => ({
        ...item,
        kind: "existing" as const,
      })),
    ];

    const branches = new Map<string, BranchChoice>(
      requested.map(({ repositoryId, kind, branch }) => [repositoryId, { kind, branch }] as const),
    );

    if (
      branches.size !== requested.length ||
      [...branches.keys()].some(
        (repositoryId) => !repositories.some((item) => item.id === repositoryId),
      )
    )
      throw new ThreadError("Choose one branch per Repository of this Project.", "repository");

    if (command.mode !== "worktree" && (command.existingBranches ?? []).length > 0)
      throw new ThreadError("Existing branches open in a new worktree.", "repository");

    for (const { repositoryId, branch } of command.existingBranches ?? [])
      await assertBranchAvailable(
        repositories.find((item) => item.id === repositoryId)!.repositoryPath,
        branch,
        AbortSignal.timeout(10000),
      );

    this.owners?.record(mission.id, createdBy);

    if (startedFrom === null) await this.messenger.userSpoke(author, ownerBotId);

    await this.runs.reserve(
      mission,
      project,
      agent,
      command.prompt,
      unrouted(command.context),
      true,
      branches,
      mission.id,
      { author },
    );

    return mission;
  }

  // SAFETY: an agent starts a Mission through the same path as the user, in a worktree; from a Mission it takes its parent's agent account and settings, from an agent chat the owner agent's, then the account defaults. The snapshot broadcast is what start-mission sends after it.
  private async startFrom(
    from: MissionStarter,
    { prompt, projectId, subMission, owner, ...requested }: AgentMissionRequest,
  ): Promise<Mission> {
    const snapshot = await this.database.snapshot();
    const parent = from.type === "mission" ? from.mission : null;
    const caller =
      from.type === "agent-chat" ? snapshot.bots.find((bot) => bot.id === from.botId) : undefined;

    if (from.type === "agent-chat" && !caller)
      throw new ThreadError("This agent no longer exists.");

    const parentAccountId = parent?.agentAccountId ?? null;

    if (parent && parentAccountId === null)
      throw new ThreadError("This Mission's agent account is unavailable.", "account");

    if (projectId === undefined && !parent)
      throw new ThreadError(
        "Choose the Project to run the Mission in: pass its projectId, or null to start it without a Project.",
        "project",
      );

    const target = projectId === undefined ? (parent?.projectId ?? null) : projectId;

    if (target !== null && !snapshot.projects.some((item) => item.id === target))
      throw new ThreadError(`There is no Project with id ${target}.`, "project");

    const ownerBot =
      owner === undefined
        ? (snapshot.bots.find((bot) => bot.id === (parent ? parent.ownerBotId : caller?.id)) ??
          null)
        : owner === null
          ? null
          : this.namedOwner(snapshot.bots, owner);

    const inherited =
      parent && parentAccountId !== null
        ? {
            agentAccountId: parentAccountId,
            model: parent.model,
            effort: parent.effort,
            effortAuto: parent.effortAuto ?? false,
            approvalMode: parent.approvalMode,
          }
        : {
            agentAccountId: accountOf(snapshot, ownerBot ?? caller),
            model: null,
            effort: null,
            effortAuto: false,
            approvalMode:
              ownerBot?.approvalMode === "ask"
                ? ("ask" as const)
                : threadApprovalMode(await this.database.threadSettings()),
          };

    const settings = { ...inherited, ...(await this.chosenModel(inherited, ownerBot, requested)) };

    const mission = await this.start(
      {
        type: "start-mission",
        projectId: target,
        ...settings,
        mode: "worktree",
        prompt,
        context: { mentions: [], attachmentIds: [] },
        ownerBotId: ownerBot?.id ?? null,
      },
      {
        parentMissionId: parent && subMission ? parent.id : null,
        createdBy: parent?.createdBy ?? null,
        startedFrom:
          from.type === "mission"
            ? { type: "mission", missionId: from.mission.id }
            : { type: "agent-chat", botId: from.botId },
      },
    );

    await this.callbacks.snapshotChanged();

    return mission;
  }

  private async chosenModel(
    base: Pick<Mission, "model"> & { readonly agentAccountId: string },
    owner: Bot | null,
    requested: AgentModelRequest,
  ) {
    if (requested.model === undefined && requested.effort === undefined) return undefined;

    const account = await this.accounts.resolve(base.agentAccountId).catch((cause: unknown) => {
      throw cause instanceof AgentAccountError ? new ThreadError(cause.message, "account") : cause;
    });

    return chosenModel(account, requested, base, owner?.model ?? account.defaultModel);
  }

  private namedOwner(bots: ReadonlyArray<Bot>, name: string): Bot {
    const named = bots.find((bot) => sameName(bot.name, name));

    if (named) return named;

    throw new ThreadError(
      `There is no agent named ${name}. Choose one of: ${bots.length ? nameList(bots.map((bot) => bot.name)) : "no agents yet"}, or null for no agent.`,
    );
  }

  async handOff(
    { missionId, ownerBotId }: { missionId: string; ownerBotId: string | null },
    author: Author = you,
  ): Promise<void> {
    if (this.runs.closing) throw new ThreadError("The local service is shutting down.");
    const snapshot = await this.database.snapshot();
    const mission = snapshot.missions.find((item) => item.id === missionId);

    if (!mission) throw new ThreadError("This Mission no longer exists.");
    if (mission.ownerBotId === ownerBotId) return;

    const owner = ownerBotId === null ? null : snapshot.bots.find((bot) => bot.id === ownerBotId);

    if (owner === undefined)
      throw new ThreadError("This agent no longer exists. Choose another and try again.");

    await this.changeOwner(mission, owner && availableTo(owner, mission), author, null);
  }

  private async agentChangesOwner(caller: OwnerCaller, request: OwnerRequest): Promise<string> {
    const snapshot = await this.database.snapshot();
    const mission = this.namedMission(snapshot.missions, request.mission ?? caller.missionId);
    const self = snapshot.bots.find((bot) => bot.id === caller.botId);
    const owner = snapshot.bots.find((bot) => bot.id === mission.ownerBotId);
    const here = caller.missionId === mission.id;

    if (request.type === "take-over") {
      if (!self)
        throw new ThreadError(
          "Only an agent can take over a mission, and you answer here as plain Pi.",
        );

      if (owner?.id === self.id) throw new ThreadError("You already own this mission.");

      await this.changeOwner(
        mission,
        availableTo(self, mission),
        authorOf(botReference(self)),
        request.note,
      );

      return `You own "${mission.name}" now${owner ? `, instead of ${owner.name}` : ""}. Your turn in it starts with your note ${this.runs.busy(mission.id) ? "once its current run ends" : "now"}; do the work there, not here.`;
    }

    const allowed = self ? owner?.id === self.id : !owner && here;

    if (!allowed)
      throw new ThreadError(
        owner
          ? `Only ${owner.name}, who owns this mission, can hand it off.`
          : "This mission has no agent, so only Pi answering in it can hand it off. If the user asked you to take it over, use take_over_mission.",
      );

    const target = this.namedOwner(snapshot.bots, request.agent);

    if (target.id === self?.id) throw new ThreadError("You already own this mission.");

    const available = availableTo(target, mission);

    if (!mission.agentAccountId && (request.model !== undefined || request.effort !== undefined))
      throw new ThreadError("This Mission's agent account is unavailable.", "account");

    const settings = mission.agentAccountId
      ? await this.chosenModel(
          { model: mission.model, agentAccountId: mission.agentAccountId },
          target,
          request,
        )
      : undefined;

    await this.changeOwner(
      mission,
      available,
      self ? authorOf(botReference(self)) : { type: "pi" },
      request.note,
      settings,
    );

    const busy = this.runs.busy(mission.id);

    const runs = settings
      ? [
          settings.model === null ? null : `on ${settings.model}`,
          settings.effortAuto
            ? "at auto effort"
            : settings.effort && `at ${settings.effort} effort`,
        ].filter((part) => part !== null)
      : [];

    return `${target.name} owns "${mission.name}" now and ${busy ? "takes over with your note once the mission's current run ends" : "has started on it with your note"}.${runs.length ? ` It runs ${runs.join(" ")} from now on.` : ""}${here ? " Stop working on this mission: end your turn with a short summary." : ""}`;
  }

  private namedMission(missions: ReadonlyArray<Mission>, reference: string | null): Mission {
    if (reference === null) throw new ThreadError("Name the mission, by its id or exact name.");

    const byId = missions.find((mission) => mission.id === reference);

    if (byId) return byId;

    const named = missions.filter(
      (mission) => mission.archivedAt === null && sameName(mission.name, reference),
    );

    if (named.length === 1) return named[0]!;

    throw new ThreadError(
      named.length === 0
        ? `There is no mission with the id or name ${reference}.`
        : `Several missions are named ${reference}. Name one by its id: ${nameList(named.map((mission) => mission.id))}.`,
    );
  }

  private async changeOwner(
    mission: Mission,
    owner: Bot | null,
    author: Author,
    note: string | null,
    settings?: MissionModel,
  ): Promise<void> {
    if (!mission.harnessId)
      throw new ThreadError(
        "This historical Mission contains terminal Sessions, not an agent conversation, so no agent can own it.",
      );

    const recorded = await this.database.changeMissionOwner({
      missionId: mission.id,
      from: mission.ownerBotId,
      to: owner?.id ?? null,
      author,
      note,
      handOff: owner !== null && note !== null,
      settings,
    });

    if (!recorded)
      throw new ThreadError(
        "This mission's owner changed in the meantime. Check who owns it now and try again.",
      );

    for (const { threadId, event } of recorded) this.callbacks.publish(event, threadId);
    await this.callbacks.snapshotChanged();
    await this.handOver(mission.id);
  }

  private async handOver(missionId: string): Promise<void> {
    if (this.runs.closing || this.runs.busy(missionId)) return;

    try {
      const pending = await this.database.pendingHandOff(missionId);

      if (!pending) return;

      await this.runs.claim(missionId, async () => {
        const snapshot = await this.database.snapshot();
        const scope = scopeOf(snapshot, missionId);

        if (!scope) throw new ThreadError("This Mission no longer exists.");
        const { mission, project } = scope;
        const owner = snapshot.bots.find((bot) => bot.id === mission.ownerBotId);

        if (!owner) throw new ThreadError("The agent this mission was handed to no longer exists.");
        if (!mission.agentAccountId)
          throw new ThreadError("This Mission's agent account is unavailable.", "account");

        await this.runs.reserve(
          mission,
          project,
          await this.accounts.resolve(mission.agentAccountId),
          handOffPrompt(owner, pending),
          { mentions: [], attachmentIds: [] },
          false,
          new Map(),
          missionId,
          { author: pending.author, handsOff: true },
        );

        await this.callbacks.snapshotChanged();
      });
    } catch (cause) {
      if (this.runs.busy(missionId) || this.runs.closing) return;
      this.callbacks.reportError(cause);
      await this.database
        .dropHandOff(missionId)
        .then((dropped) => (dropped ? this.callbacks.snapshotChanged() : undefined))
        .catch((failure) => this.callbacks.reportError(failure));
    }
  }

  async send(sent: SendMessageCommand, author?: Author): Promise<MessageDelivery> {
    const command = await this.routed(sent);
    const owner = (await this.database.snapshot()).missions.find(
      (mission) => mission.id === command.missionId,
    )?.ownerBotId;

    await this.messenger.userSpoke(author, owner ?? null);

    if (
      (author === undefined || author.type === "person") &&
      (await this.database.resetPullRequestWakeUps(command.missionId))
    )
      await this.callbacks.snapshotChanged();

    return this.dispatch(
      { threadId: command.threadId ?? command.missionId, missionId: command.missionId },
      command,
      author,
    );
  }

  async sendToAgent(
    command: SendAgentMessageCommand,
    author?: Author,
  ): Promise<{ threadId: string; delivery: MessageDelivery }> {
    if (this.runs.closing) throw new ThreadError("The local service is shutting down.");
    const { bot } = await this.chatAgent(command.botId);
    const existing = await this.database.agentChat(bot.id);
    const threadId = existing ?? (await this.database.openAgentChat(bot.id));

    if (!threadId) throw new ThreadError(`${bot.name} is archived, so its chat is read-only.`);
    if (!existing) await this.callbacks.snapshotChanged();
    await this.messenger.userSpoke(author, bot.id);

    return {
      threadId,
      delivery: await this.dispatch({ threadId, missionId: null }, command, author),
    };
  }

  private async dispatch(
    target: { readonly threadId: string; readonly missionId: string | null },
    command: MessageCommand,
    author?: Author,
  ): Promise<MessageDelivery> {
    const { threadId } = target;

    if (threadId === target.missionId) await this.handOver(threadId);

    if (!this.runs.busy(threadId) && !(await this.holds(threadId))) {
      const started = await this.begin(command, author).then(
        () => true,
        (cause: unknown) => {
          if (this.runs.busy(threadId)) return false;

          throw cause;
        },
      );

      if (started) return "started";
    }

    if (await this.steerMessage(command, author, undefined, !(await this.holds(threadId))))
      return "steered";

    await this.database.holdMessage(
      {
        id: randomUUID(),
        missionId: target.missionId,
        threadId,
        prompt: command.prompt,
        context: messageContext(
          command.context,
          await this.attachments.stagedMetadata(command.context.attachmentIds),
        ),
      },
      encodeHeldRequest({ command, author }),
    );

    await this.callbacks.snapshotChanged();
    this.release(threadId);

    return "held";
  }

  async agentChat(botId: string, before?: number) {
    if (!(await this.database.bot(botId))) throw new ThreadError("This agent no longer exists.");

    const threadId = await this.database.agentChat(botId);

    return threadId
      ? { botId, threadId, ...(await this.database.agentChatPage(threadId, before)) }
      : { botId, ...emptyChat };
  }

  private async memoryFolder(botId: string): Promise<string> {
    if (!(await this.database.bot(botId))) throw new ThreadError("This agent no longer exists.");

    return agentChatDirectory(this.dataDirectory, botId);
  }

  async agentMemory(botId: string): Promise<ReadonlyArray<AgentMemoryFile>> {
    return listMemory(await this.memoryFolder(botId));
  }

  async saveAgentMemory(
    botId: string,
    name: string,
    content: string,
  ): Promise<ReadonlyArray<AgentMemoryFile>> {
    const folder = await this.memoryFolder(botId);

    await saveMemory(folder, name, content);

    return listMemory(folder);
  }

  async deleteAgentMemory(botId: string, name: string): Promise<ReadonlyArray<AgentMemoryFile>> {
    const folder = await this.memoryFolder(botId);

    await deleteMemory(folder, name);

    return listMemory(folder);
  }

  async agentChange(changeId: string): Promise<AgentChange> {
    const change = await this.database.agentChange(changeId);

    if (!change) throw new ThreadError("This change no longer exists.");

    return change;
  }

  async undoAgentChange(changeId: string): Promise<AgentChange> {
    const change = await this.agentChange(changeId);

    if (change.undoneAt !== null) throw new ThreadError("This change was already undone.");
    const bot = await this.database.bot(change.botId);

    if (!bot) throw new ThreadError("This agent no longer exists.");

    let instructions = null;

    if (change.kind === "rule") {
      const after = withoutRule(bot.instructions, change);

      if (after === null)
        throw new ThreadError(
          "This rule is no longer in the instructions as the agent wrote it. Edit the instructions in Settings instead.",
        );

      instructions = { before: bot.instructions, after };
    } else await undoFileChange(agentChatDirectory(this.dataDirectory, bot.id), change);

    const recorded = await this.database
      .undoAgentChange(changeId, instructions)
      .catch((cause: unknown) => {
        if (cause instanceof AgentChangeConflict)
          throw new ThreadError("The instructions changed meanwhile. Try again.");

        throw cause;
      });

    if (!recorded) throw new ThreadError("This change was already undone.");

    this.callbacks.publish(recorded.event, recorded.threadId);

    if (instructions) await this.callbacks.snapshotChanged();

    return this.agentChange(changeId);
  }

  async deleteAgent(botId: string): Promise<void> {
    const threadId = await this.database.agentChat(botId);

    if (!(await this.database.setBotArchived(botId, true)))
      throw new ThreadError("This agent no longer exists.");

    if (threadId) await this.runs.stop(threadId);

    const deleted = await this.database.deleteBot(botId);

    if (!deleted) throw new ThreadError("This agent no longer exists.");

    if (deleted.chatThreadId) await this.runs.discardSessions(deleted.chatThreadId);
    await Promise.all(
      [
        agentChatDirectory(this.dataDirectory, botId),
        ...(deleted.chatThreadId
          ? [join(this.dataDirectory, "mission-mentions", deleted.chatThreadId)]
          : []),
        ...deleted.attachmentIds.map((id) => join(this.dataDirectory, "attachments", id)),
      ].map((path) => rm(path, { recursive: true, force: true })),
    );

    await this.callbacks.snapshotChanged();
  }

  private async chatAgent(botId: string): Promise<Omit<AgentChat, "threadId">> {
    const snapshot = await this.database.snapshot();
    const bot = await this.database.bot(botId);

    if (!bot) throw new ThreadError("This agent no longer exists.");
    if (bot.archivedAt !== null)
      throw new ThreadError(`${bot.name} is archived, so its chat is read-only.`);

    return { bot, account: await this.accounts.resolve(accountOf(snapshot, bot)) };
  }

  private async beginChat(
    botId: string,
    prompt: string,
    context: ThreadRunContext,
    author?: Author,
    releases?: string,
  ): Promise<void> {
    const { bot, account } = await this.chatAgent(botId);
    const threadId = await this.database.agentChat(bot.id);

    if (!threadId) throw new ThreadError(`${bot.name}'s chat no longer exists.`);

    return this.runs.claim(threadId, async () => {
      const snapshot = await this.database.snapshot();

      await this.runs.reserveChat(
        { threadId, bot, account },
        {
          others: snapshot.bots.filter((other) => other.id !== bot.id),
          projects: snapshot.projects.filter((project) => project.archivedAt === null),
          missions: snapshot.missions,
        },
        prompt,
        context,
        author,
        releases,
      );

      await this.callbacks.snapshotChanged();
    });
  }

  private async routed(command: SendMessageCommand): Promise<SendMessageCommand> {
    const conversation = await this.database.threadConversation(
      command.threadId ?? command.missionId,
    );

    return {
      ...command,
      context: conversation
        ? { ...unrouted(command.context), recipients: [participantOf(conversation.assignee)] }
        : unrouted(command.context),
    };
  }

  private async holds(threadId: string): Promise<boolean> {
    return (await this.database.heldRequests(threadId)).length > 0;
  }

  private release(threadId: string): void {
    const pass = (this.releasing.get(threadId) ?? Promise.resolve())
      .then(() => this.deliverHeld(threadId))
      .then(() => this.deliverReports(threadId))
      .then(() => this.deliverWakeUps(threadId))
      .catch((cause: unknown) => this.callbacks.reportError(cause));

    this.releasing.set(threadId, pass);
    void pass.then(() => {
      if (this.releasing.get(threadId) === pass) this.releasing.delete(threadId);
    });
  }

  private async deliverHeld(threadId: string): Promise<void> {
    for (const held of await this.database.heldRequests(threadId)) {
      if (this.runs.closing) return;
      const request = decodeHeldRequest(held.request);

      if (!request) {
        await this.drop(held.id, new ThreadError("A held message could no longer be read."));

        continue;
      }

      const { command, author } = request;

      if (!this.runs.busy(threadId)) {
        const outcome = await this.begin(command, author, held.id).then(
          () => "started" as const,
          async (cause: unknown) => {
            if (this.runs.closing) return "closing" as const;
            if (this.runs.busy(threadId)) return "busy" as const;
            await this.drop(held.id, cause);

            return "dropped" as const;
          },
        );

        if (outcome === "closing") return;
        if (outcome !== "busy") continue;
      }

      const steered = await this.steerMessage(command, author, held.id).catch(
        async (cause: unknown) => {
          await this.drop(held.id, cause);

          return true;
        },
      );

      if (!steered) return;
      await this.callbacks.snapshotChanged();
    }
  }

  private async steerMessage(
    command: MessageCommand,
    author: Author | undefined,
    heldId: string | undefined,
    deliver = true,
  ): Promise<boolean> {
    if (command.type === "send-agent-message") {
      const { bot } = await this.chatAgent(command.botId);
      const threadId = await this.database.agentChat(bot.id);

      if (!threadId) throw new ThreadError(`${bot.name}'s chat no longer exists.`);

      const skills = await this.runs.validate(null, null, command.prompt, command.context);

      if (!deliver) return false;

      return this.runs.steer(
        threadId,
        null,
        command.prompt,
        command.context,
        skills,
        author,
        heldId,
      );
    }

    const { mission, project } = await this.resolve(command);
    const skills = await this.runs.validate(mission, project, command.prompt, command.context);

    if (!deliver) return false;

    return this.runs.steer(
      command.threadId ?? mission.id,
      project,
      command.prompt,
      command.context,
      skills,
      author,
      heldId,
    );
  }

  private async drop(heldId: string, cause: unknown): Promise<void> {
    if (await this.database.releaseHeldMessage(heldId)) await this.callbacks.snapshotChanged();
    this.callbacks.reportError(cause);
  }

  private async resolve(command: SendMessageCommand): Promise<{
    mission: Mission;
    project: Project | null;
    agent: ResolvedAgentAccount;
  }> {
    const scope = scopeOf(await this.database.snapshot(), command.missionId);

    if (!scope) throw new ThreadError("This Mission no longer exists.");
    const { mission, project } = scope;
    await this.target(mission.id, command.threadId);

    if (!mission.harnessId)
      throw new ThreadError(
        "This historical Mission contains terminal Sessions, not an agent conversation. Start a new mission in its Project.",
        "account",
      );

    if (!mission.agentAccountId)
      throw new ThreadError("This Mission's agent account is unavailable.", "account");

    const agent = await this.accounts.resolve(mission.agentAccountId);

    if (agent.account.harnessId !== mission.harnessId)
      throw new ThreadError("This Mission's agent account association is invalid.", "account");

    assertEngineOptions(agent.account, { effort: command.effort });

    return {
      mission: {
        ...mission,
        model: command.model,
        effort: command.effort,
        effortAuto: command.effortAuto ?? false,
        approvalMode: command.approvalMode,
      },
      project,
      agent,
    };
  }

  private begin(command: MessageCommand, author?: Author, releases?: string): Promise<void> {
    if (command.type === "send-agent-message")
      return this.beginChat(command.botId, command.prompt, command.context, author, releases);

    const threadId = command.threadId ?? command.missionId;

    return this.runs.claim(threadId, async () => {
      const { mission, project, agent } = await this.resolve(command);

      await this.runs.reserve(
        mission,
        project,
        agent,
        command.prompt,
        command.context,
        false,
        new Map(),
        threadId,
        { author, releases },
      );

      await this.callbacks.snapshotChanged();
    });
  }

  // SAFETY: how a conversation ended is saved even while the daemon shuts down; held messages start the next turn only after it is, so the conversation's result is read from the turn that just ended.
  private settled(threadId: string, status: ThreadStatus, runId: string): void {
    const ending = this.ended(threadId, status).catch((cause: unknown) =>
      this.callbacks.reportError(cause),
    );

    this.whileOpen(this.reportRun(threadId, status, runId));

    if (!this.runs.closing)
      void ending.then(() => this.handOver(threadId)).then(() => this.release(threadId));
  }

  // SAFETY: a run ended: save how its conversation ended, deliver the results waiting for this thread and for the conversation's creator, and start what the freed workspace lease allows.
  private async ended(threadId: string, status: ThreadStatus): Promise<void> {
    const conversation = await this.database.threadConversation(threadId);
    const outcome = conversationOutcomes[status];

    if (
      conversation &&
      outcome &&
      (conversation.status === "running" || conversation.status === "awaiting-approval")
    ) {
      const result = outcome === "stopped" ? null : await this.conversationResult(conversation);

      if (await this.database.finishConversation(conversation.id, outcome, result))
        await this.callbacks.snapshotChanged();
    } else if (
      conversation &&
      outcome === "done" &&
      (conversation.status === "done" || conversation.status === "failed") &&
      (await this.database.conversationsStartedIn(conversation.threadId)).length > 0
    ) {
      // SAFETY: the finished conversation's own conversations reported back and it took another turn; that turn's answer is its result now, delivered again to its creator.
      if (
        await this.database.refreshConversationResult(
          conversation.id,
          await this.conversationResult(conversation),
        )
      )
        await this.callbacks.snapshotChanged();
    }

    const missionId = conversation?.missionId ?? (await this.database.threadMission(threadId));

    // SAFETY: this thread's results first, then those that waited on a busy thread or on the workspace lease this run may have freed.
    const creators = missionId
      ? (await this.database.undeliveredConversations({ missionId })).map(
          (waiting) => waiting.creatorThreadId,
        )
      : [];

    for (const creatorThreadId of new Set([threadId, ...creators]))
      await this.deliver(creatorThreadId);

    await this.messenger.answerAsks(threadId);

    if (missionId) this.schedule(missionId);
  }

  // SAFETY: a conversation's result waits while its thread runs or its own conversations are still out, so its creator hears the answer that includes their results.
  private async held(conversation: AgentConversation): Promise<boolean> {
    if (this.runs.busy(conversation.threadId)) return true;

    const [children, undelivered] = await Promise.all([
      this.database.conversationsStartedIn(conversation.threadId),
      this.database.undeliveredConversations({ creatorThreadId: conversation.threadId }),
    ]);

    return (
      undelivered.length > 0 ||
      children.some(
        (child) =>
          child.status === "running" ||
          child.status === "awaiting-approval" ||
          child.status === "ready",
      )
    );
  }

  // SAFETY: the result is what the assignee replied since the last prompt, whoever wrote that prompt (the creator's brief or the user).
  private async conversationResult(conversation: AgentConversation): Promise<string | null> {
    const { messages } = await this.prompts.chatLog(conversation.threadId);
    const last = messages.findLastIndex((message) => message.role === "user");
    const replies = messages.slice(last + 1).map((message) => message.text.trim());
    const text = replies.join("\n\n");

    return text
      ? text.length > agentConversationResultLimit
        ? `${text.slice(0, agentConversationResultLimit - 20)}\n\n(Result cut short.)`
        : text
      : null;
  }

  private conversationStarted(conversation: AgentConversation): void {
    void this.callbacks
      .snapshotChanged()
      .catch((cause: unknown) => this.callbacks.reportError(cause));

    this.schedule(conversation.missionId);
  }

  async restartConversation(missionId: string, conversationId: string): Promise<void> {
    if (this.runs.closing) throw new ThreadError("The local service is shutting down.");
    const conversation = await this.database.conversation(conversationId);

    if (!conversation || conversation.missionId !== missionId)
      throw new ThreadError("This conversation no longer exists.");

    if (this.runs.busy(conversation.threadId))
      throw new ThreadError(
        "This conversation has an active run. Wait for it to finish or stop it first.",
      );

    if (!(await this.database.restartConversation(missionId, conversationId)))
      throw new ThreadError("Only a stopped or failed conversation can be restarted.");

    await this.callbacks.snapshotChanged();
    this.schedule(missionId);
  }

  // SAFETY: at boot, ready conversations start, those the stopped daemon interrupted included, and results that never reached their creator are delivered.
  async recover(): Promise<void> {
    for (const missionId of await this.database.readyMissions()) this.schedule(missionId);

    for (const threadId of new Set(
      (await this.database.undeliveredConversations()).map(
        (conversation) => conversation.creatorThreadId,
      ),
    ))
      await this.deliver(threadId);

    for (const missionId of await this.database.pendingHandOffs()) await this.handOver(missionId);
    for (const threadId of await this.database.heldThreads()) this.release(threadId);

    await this.messenger.answerAsks();
    await this.reports.recover();

    for (const missionId of new Set(
      (await this.database.undeliveredWakeUps()).map((wakeUp) => wakeUp.missionId),
    ))
      this.release(missionId);
  }

  wakeUp(missionId: string): void {
    this.release(missionId);
  }

  private async deliverWakeUps(threadId: string): Promise<void> {
    if (this.runs.closing) return;
    if ((await this.database.threadMission(threadId)) !== threadId || (await this.holds(threadId)))
      return;

    let length = 0;
    const pending = (await this.database.undeliveredWakeUps(threadId))
      .slice(0, pullRequestWakeUpBatch)
      .filter((wakeUp, index) => {
        length += wakeUp.prompt.length;

        return index === 0 || length <= wakeUpPromptLimit;
      });

    if (pending.length === 0) return;
    await this.handOver(threadId);
    const scope = scopeOf(await this.database.snapshot(), threadId);

    if (!scope || scope.mission.archivedAt !== null) return;
    const { mission } = scope;
    const prompt = pending.map((wakeUp) => wakeUp.prompt).join("\n\n");
    const context: ThreadRunContext = {
      mentions: [],
      attachmentIds: [],
      pullRequests: pending.map((wakeUp) => wakeUp.wakeUp),
    };

    const command: SendMessageCommand = {
      type: "send-message",
      missionId: mission.id,
      threadId,
      prompt,
      model: mission.model,
      effort: mission.effort,
      effortAuto: mission.effortAuto,
      approvalMode: mission.approvalMode,
      context: { mentions: [], attachmentIds: [] },
    };

    if (!this.runs.busy(threadId)) {
      const started = await this.runs
        .claim(threadId, async () => {
          const resolved = await this.resolve(command);

          await this.runs.reserve(
            resolved.mission,
            resolved.project,
            resolved.agent,
            prompt,
            context,
            false,
            new Map(),
            threadId,
            { author: chefAuthor },
          );

          await this.callbacks.snapshotChanged();
        })
        .then(
          () => true,
          (cause: unknown) => {
            if (this.runs.busy(threadId)) return false;

            throw cause;
          },
        );

      if (started) return;
    }

    if (await this.runs.steer(threadId, scope.project, prompt, context, [], chefAuthor))
      await this.callbacks.snapshotChanged();
  }

  private whileOpen(work: Promise<void>): void {
    const tracked = work.catch((cause: unknown) => this.callbacks.reportError(cause));

    this.reporting.add(tracked);
    void tracked.then(() => this.reporting.delete(tracked));
  }

  private async reportRun(threadId: string, status: ThreadStatus, runId: string): Promise<void> {
    const kind = reportKinds[status];

    if (!kind) return;
    const missionId = await this.database.threadMission(threadId);

    if (!missionId) return;
    const mission = (await this.database.snapshot()).missions.find((item) => item.id === missionId);

    if (!mission?.ownerBotId || (await this.database.threadConversation(threadId))) return;
    const events = status === "interrupted" ? [] : await this.prompts.replay(threadId);
    const detail =
      status === "interrupted"
        ? interruptedDetail
        : status === "completed"
          ? chatMessages(events)
              .messages.filter((message) => message.runId === runId && message.role === "assistant")
              .at(-1)?.text
          : events.findLast(
              (event): event is Extract<typeof event, { type: "run-status" }> =>
                event.runId === runId && event.type === "run-status" && event.status === "failed",
            )?.message;

    await this.reports.report({ missionId, source: runId, kind, detail: reportDetail(detail) });
  }

  private waitingReport(run: LiveRun, approvalId: string, ask: ApprovalAsk): void {
    const mission = run.mission;

    if (!mission || this.runs.closing) return;
    this.whileOpen(
      this.reports.report({
        missionId: mission.id,
        source: approvalId,
        kind: "waiting",
        detail: waitingDetail(ask, this.reports.timing.waitingMs),
      }),
    );
  }

  private async reportsDue(botId: string): Promise<void> {
    try {
      if (this.runs.closing) return;
      const bot = await this.database.bot(botId);

      if (!bot || bot.archivedAt !== null) return;
      const existing = await this.database.agentChat(botId);
      const threadId = existing ?? (await this.database.openAgentChat(botId));

      if (!threadId) return;
      if (!existing) await this.callbacks.snapshotChanged();
      this.release(threadId);
    } catch (cause) {
      this.callbacks.reportError(cause);
    }
  }

  private async deliverReports(threadId: string): Promise<void> {
    if (this.runs.closing) return;
    const thread = await this.database.thread(threadId);
    const botId = thread?.missionId === null ? thread.botId : null;

    if (botId === null || botId === undefined || (await this.holds(threadId))) return;
    const reports = await this.reports.ready(botId);

    if (reports.length === 0) return;
    const prompt = reportsPrompt(reports);
    const context: ThreadRunContext = {
      mentions: [],
      attachmentIds: [],
      reports: reportedMissions(reports),
    };

    if (!this.runs.busy(threadId)) {
      const started = await this.beginChat(botId, prompt, context, chefAuthor).then(
        () => true,
        (cause: unknown) => {
          if (this.runs.busy(threadId)) return false;

          throw cause;
        },
      );

      if (started) return;
    }

    if (await this.runs.steer(threadId, null, prompt, context, [], chefAuthor))
      await this.callbacks.snapshotChanged();
  }

  // SAFETY: one scheduler pass per Mission at a time; claims are atomic in the database, so a pass never starts a conversation twice.
  private schedule(missionId: string): void {
    const pass = (this.scheduling.get(missionId) ?? Promise.resolve())
      .then(() => this.startReady(missionId))
      .catch((cause: unknown) => this.callbacks.reportError(cause));

    this.scheduling.set(missionId, pass);
    void pass.then(() => {
      if (this.scheduling.get(missionId) === pass) this.scheduling.delete(missionId);
    });
  }

  private async startReady(missionId: string): Promise<void> {
    while (!this.runs.closing) {
      const conversation = await this.database.claimConversation(
        missionId,
        this.runs.workspaceFree(missionId),
        maxRunningConversations,
      );

      if (!conversation || !(await this.startConversation(conversation))) return;
    }
  }

  // SAFETY: a conversation runs in its own thread as its assignee, with the Mission's saved settings; a resumed conversation continues its saved engine session.
  private async startConversation(conversation: AgentConversation): Promise<boolean> {
    try {
      const snapshot = await this.database.snapshot();
      const scope = scopeOf(snapshot, conversation.missionId);

      if (!scope) throw new ThreadError("This Mission no longer exists.");
      const { mission, project } = scope;

      if (!mission.agentAccountId)
        throw new ThreadError("This Mission's agent account is unavailable.", "account");

      if (
        conversation.assignee.botId !== null &&
        !snapshot.bots.some((bot) => bot.id === conversation.assignee.botId)
      )
        throw new ThreadError(`${conversation.assignee.name} no longer exists.`);

      const agent = await this.accounts.resolve(mission.agentAccountId);
      // SAFETY: resumed only when the conversation already started here (its brief, written by an agent, is in the thread); a message the user left before it started doesn't replace its brief.
      const resumed = (await this.prompts.chatLog(conversation.threadId)).messages.some(
        (message) => message.role === "user" && message.author.type !== "person",
      );

      await this.runs.claim(conversation.threadId, () =>
        this.runs.reserve(
          mission,
          project,
          agent,
          resumed ? resumedBrief : conversationBrief(conversation),
          {
            mentions: [],
            attachmentIds: [],
            recipients: [participantOf(conversation.assignee)],
          },
          false,
          new Map(),
          conversation.threadId,
          { conversation, author: authorOf(conversation.creator) },
        ),
      );

      await this.callbacks.snapshotChanged();

      return true;
    } catch (cause) {
      // SAFETY: the workspace or the conversation's thread is busy; the conversation waits, ready, until that run ends and schedules again.
      if (cause instanceof WorkspaceBusyError || this.runs.busy(conversation.threadId)) {
        await this.database.setConversationStatus(conversation.id, "ready");
        await this.callbacks.snapshotChanged();

        return false;
      }

      const message = cause instanceof Error ? cause.message : "The conversation couldn't start.";

      await this.database.finishConversation(
        conversation.id,
        "failed",
        `The conversation couldn't start: ${message}`,
      );

      await this.callbacks.snapshotChanged();
      await this.deliver(conversation.creatorThreadId);

      return true;
    }
  }

  // SAFETY: results reach the creator's thread as one message, saved with their delivered mark, and start the creator's turn; a busy creator gets them grouped into its next turn, and a creator that no longer exists gets them without a turn.
  private async deliver(threadId: string): Promise<void> {
    if (this.runs.closing || this.runs.busy(threadId)) return;
    const waiting: AgentConversation[] = [];

    for (const conversation of await this.database.undeliveredConversations({
      creatorThreadId: threadId,
    }))
      if (!(await this.held(conversation))) waiting.push(conversation);

    const creator = waiting[0]?.creator;

    if (!creator) return;

    // SAFETY: one delivery carries one assignee's results, so its message is authored by that agent.
    const assignee = waiting[0]!.assignee;
    const conversations = waiting.filter(
      (conversation) =>
        sameAgent(conversation.creator, creator) && sameAgent(conversation.assignee, assignee),
    );

    const author = authorOf(assignee);
    const snapshot = await this.database.snapshot();
    const scope = scopeOf(snapshot, conversations[0]!.missionId);

    if (!scope) return;
    const { mission, project } = scope;

    const prompt = resultsPrompt(conversations);
    const ids = conversations.map((conversation) => conversation.id);
    const present = creator.botId === null || snapshot.bots.some((bot) => bot.id === creator.botId);

    try {
      if (!present || !mission.agentAccountId) {
        await this.runs.post(mission, threadId, prompt, ids, author);
        await this.deliver(threadId);

        return;
      }

      const agent = await this.accounts.resolve(mission.agentAccountId);
      // SAFETY: results reaching a conversation's thread continue that conversation, with its access: a read conversation stays read-only.
      const owner = (await this.database.threadConversation(threadId)) ?? undefined;

      await this.runs.claim(threadId, () =>
        this.runs.reserve(
          mission,
          project,
          agent,
          prompt,
          {
            mentions: [],
            attachmentIds: [],
            recipients: [participantOf(creator)],
          },
          false,
          new Map(),
          threadId,
          { conversation: owner, delivers: ids, author },
        ),
      );

      await this.callbacks.snapshotChanged();
    } catch (cause) {
      // SAFETY: another run took the thread or the workspace first; the results go once that run ends.
      if (!(cause instanceof WorkspaceBusyError) && !this.runs.busy(threadId))
        this.callbacks.reportError(cause);
    }
  }

  async create(missionId: string): Promise<string> {
    if (this.runs.closing) throw new ThreadError("The local service is shutting down.");
    const mission = (await this.database.snapshot()).missions.find((item) => item.id === missionId);

    if (!mission) throw new ThreadError("This Mission no longer exists.");
    if (!mission.harnessId)
      throw new ThreadError(
        "This historical Mission contains terminal Sessions, not an agent conversation. Start a new mission in its Project.",
        "account",
      );

    return this.database.createThread(missionId);
  }

  async target(missionId: string | null, threadId?: string): Promise<string> {
    const id = threadId ?? missionId;

    if (missionId === null) {
      const thread = id === null ? null : await this.database.thread(id);

      if (id === null || thread?.missionId !== null)
        throw new ThreadError("This agent chat no longer exists.");

      return id;
    }

    if (id === null || (await this.database.threadMission(id)) !== missionId)
      throw new ThreadError("This conversation no longer belongs to the Mission.");

    return id;
  }

  async replay(missionId: string, threadId = missionId, after = 0) {
    const mission = (await this.database.snapshot()).missions.find((item) => item.id === missionId);

    if (!mission) throw new ThreadError("This Mission no longer exists.");
    await this.target(missionId, threadId);
    const replay = await this.database.threadReplay(threadId, after);

    return { mission, threadId, ...replay };
  }

  activity(): MissionActivity[] {
    return this.runs.activity();
  }

  chatActivity(): AgentChatActivity[] {
    return this.runs.chatActivity();
  }

  waitingApprovals(): WaitingApproval[] {
    return this.runs.waitingApprovals();
  }

  // SAFETY: thread ids are unique across Missions, so a run is found by its thread alone.
  // SAFETY: a conversation still waiting its turn has no run; stopping its thread stops the conversation.
  async cancel(threadId: string): Promise<void> {
    if (!this.runs.busy(threadId)) {
      const conversation = await this.database.threadConversation(threadId);

      if (
        conversation?.status === "ready" &&
        (await this.database.stopConversation(conversation.missionId, conversation.id))
      ) {
        await this.callbacks.snapshotChanged();

        return;
      }
    }

    return this.runs.cancel(threadId);
  }

  async rewind(missionId: string, threadId: string, messageId: string): Promise<void> {
    const mission = (await this.database.snapshot()).missions.find((item) => item.id === missionId);

    if (!mission) throw new ThreadError("This Mission no longer exists.");
    if (!mission.harnessId || !EngineRegistry.find(mission.harnessId)?.capabilities.session.rewind)
      throw new ThreadError("This Mission's harness doesn't support rewinding.");

    await this.runs.rewind(threadId, messageId);
  }

  async respond(
    threadId: string,
    approvalId: string,
    decision: "allow" | "deny",
    answers?: Readonly<Record<string, string>>,
    scope: "once" | "always" = "once",
  ): Promise<void> {
    return this.runs.respond(threadId, approvalId, decision, answers, scope);
  }

  async stageAttachment(input: {
    name: string;
    mediaType: string;
    data: string;
  }): Promise<MessageAttachment> {
    if (this.runs.closing) throw new ThreadError("The local service is shutting down.");

    return this.attachments.stageAttachment(input);
  }

  async attachmentContent(
    missionId: string | null,
    threadId: string | undefined,
    attachmentId: string,
  ): Promise<{ attachment: MessageAttachment; data: string }> {
    return this.attachments.attachmentContent(
      missionId === null
        ? { kind: "chat", threadId: await this.target(null, threadId) }
        : { kind: "mission", missionId },
      attachmentId,
    );
  }

  stagedAttachments(
    attachmentIds: ReadonlyArray<string>,
  ): Promise<{ images: AgentImage[]; others: MessageAttachment[] }> {
    return this.attachments.stagedAttachments(attachmentIds);
  }

  sweepAttachments(): Promise<void> {
    return this.attachments.sweepAttachments();
  }

  async close(): Promise<void> {
    this.reports.close();
    await this.runs.close();

    while (this.reporting.size > 0) await Promise.allSettled(this.reporting);
  }
}
