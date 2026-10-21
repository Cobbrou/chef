import {
  ActivityDay,
  Spending,
  attachmentByteLimit,
  attachmentCountLimit,
  WorkspaceEntry,
  MessageAttachment,
  MessageContext,
  Skill,
  SkillCatalog,
  SkillContent,
  SkillDescription,
  SkillDocument,
  SkillName,
  SkillsSource,
  SkillTarget,
  ConversationEvent,
  AgentAccount,
  CustomAcpAgentSummary,
  AgentAccountLogin,
  AgentAccountStatus,
  AgentAccountUsage,
  EffortLevel,
  EngineCapabilities,
  ApprovalMode,
  ForgeHost,
  ForgeHostname,
  ForgeItems,
  ForgeProvider,
  ForgeRepository,
  ForgeStatus,
  HarnessId,
  AgentAccountModels,
  AgentAccountSettings,
  ModelId,
  LocalTool,
  Machine,
  Project,
  ProjectId,
  ProjectImage,
  ProjectName,
  DiffSession,
  Draft,
  DraftId,
  Session,
  TerminalEvent,
  TerminalSession,
  Thread,
  UUID,
  ThreadActivity,
  ThreadId,
  ThreadLayout,
  PullRequest,
  PullRequestMergeMethod,
  RephraseSettings,
  WorkspacePullRequest,
  WorkspaceChanges,
  WorkspaceFileDiff,
  WorkspaceGitAction,
} from "@chef/domain";
import { Schema, Struct } from "effect";

export const SnapshotAgentAccount = Schema.Struct({
  ...AgentAccount.fields,
  capabilities: Schema.optional(EngineCapabilities),
  customAgent: Schema.optional(CustomAcpAgentSummary),
});

export type SnapshotAgentAccount = typeof SnapshotAgentAccount.Type;

export const Snapshot = Schema.Struct({
  machine: Machine,
  projects: Schema.Array(Project),
  agentAccounts: Schema.Array(SnapshotAgentAccount),
  threads: Schema.Array(Thread),
  sessions: Schema.Array(Session),
  drafts: Schema.Array(Draft),
  activity: Schema.Array(ThreadActivity),
  lastProjectId: Schema.NullOr(ProjectId),
  lastThreadId: Schema.NullOr(ThreadId),
  projectsDirectory: Schema.String,
  disabledForgeHosts: Schema.Array(ForgeHost),
  agentAccountSettings: Schema.Array(AgentAccountSettings),
  rephraseSettings: RephraseSettings,
});

export type Snapshot = typeof Snapshot.Type;

export const RepositorySource = Schema.Union([
  Schema.Struct({ type: Schema.Literal("local"), path: Schema.NonEmptyString }),
  Schema.Struct({
    type: Schema.Literal("clone"),
    provider: Schema.Union([Schema.Literal("git"), ForgeProvider]),
    url: Schema.NonEmptyString,
  }),
]);

export type RepositorySource = typeof RepositorySource.Type;

const RepositorySources = Schema.Array(RepositorySource).check(Schema.isMaxLength(20));

export const SnapshotCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("snapshot") }),
  Schema.Struct({
    type: Schema.Literal("create-agent-account"),
    harnessId: AgentAccount.fields.harnessId,
    name: AgentAccount.fields.name,
  }),
  // SAFETY: env values are plain strings here so a decode failure can't echo a secret; the daemon validates them with its own messages.
  Schema.Struct({
    type: Schema.Literal("create-custom-acp-agent"),
    name: AgentAccount.fields.name,
    command: Schema.String,
    args: Schema.Array(Schema.String),
    env: Schema.Record(Schema.String, Schema.String),
  }),
  // SAFETY: a null env value keeps the saved one, so the renderer never needs a saved secret back.
  Schema.Struct({
    type: Schema.Literal("update-custom-acp-agent"),
    agentAccountId: UUID,
    name: AgentAccount.fields.name,
    command: Schema.String,
    args: Schema.Array(Schema.String),
    env: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
  }),
  Schema.Struct({
    type: Schema.Literal("rename-agent-account"),
    agentAccountId: UUID,
    name: AgentAccount.fields.name,
  }),
  Schema.Struct({
    type: Schema.Literal("set-agent-account-enabled"),
    agentAccountId: UUID,
    enabled: AgentAccount.fields.enabled,
  }),
  Schema.Struct({
    type: Schema.Literal("remove-agent-account"),
    agentAccountId: UUID,
  }),
  Schema.Struct({
    type: Schema.Literal("rename-project"),
    projectId: ProjectId,
    name: ProjectName,
  }),
  Schema.Struct({
    type: Schema.Literal("attach-repositories"),
    projectId: ProjectId,
    sources: RepositorySources.check(Schema.isMinLength(1)),
  }),
  Schema.Struct({
    type: Schema.Literal("relocate-repository"),
    projectId: ProjectId,
    repositoryId: UUID,
    path: Schema.NonEmptyString,
  }),
  Schema.Struct({
    type: Schema.Literal("set-repository-base-branch"),
    projectId: ProjectId,
    repositoryId: UUID,
    branch: Schema.NullOr(Schema.NonEmptyString),
  }),
  Schema.Struct({
    type: Schema.Literal("set-project-image"),
    projectId: ProjectId,
    image: Schema.NullOr(ProjectImage),
  }),
  Schema.Struct({
    type: Schema.Literal("set-project-archived"),
    projectId: ProjectId,
    archived: Schema.Boolean,
  }),
  Schema.Struct({ type: Schema.Literal("delete-project"), projectId: ProjectId }),
  Schema.Struct({ type: Schema.Literal("select-project"), projectId: Schema.NullOr(ProjectId) }),
  Schema.Struct({ type: Schema.Literal("select-thread"), threadId: ThreadId }),
  Schema.Struct({
    type: Schema.Literal("rename-thread"),
    threadId: ThreadId,
    name: Thread.fields.name,
  }),
  Schema.Struct({
    type: Schema.Literal("set-thread-archived"),
    threadId: ThreadId,
    archived: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("prune-archived-threads"),
    olderThanHours: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)),
  }),
  Schema.Struct({
    type: Schema.Literal("set-thread-read"),
    threadId: ThreadId,
    read: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("set-thread-layout"),
    threadId: ThreadId,
    layout: ThreadLayout,
  }),
  Schema.Struct({
    type: Schema.Literal("open-diff"),
    threadId: ThreadId,
    repositoryId: UUID,
  }),
  Schema.Struct({
    type: Schema.Literal("select-diff-file"),
    sessionId: UUID,
    file: DiffSession.fields.file,
  }),
  Schema.Struct({
    type: Schema.Literal("set-forge-host-enabled"),
    host: ForgeHost,
    enabled: Schema.Boolean,
  }),
  Schema.Struct({
    type: Schema.Literal("set-agent-account-runtime"),
    agentAccountId: UUID,
    binaryPath: AgentAccountSettings.fields.binaryPath,
    launchArguments: AgentAccountSettings.fields.launchArguments,
    autoCompactWindow: AgentAccountSettings.fields.autoCompactWindow,
  }),
  Schema.Struct({
    type: Schema.Literal("set-agent-account-models"),
    agentAccountId: UUID,
    models: AgentAccountSettings.fields.models,
  }),
  Schema.Struct({
    type: Schema.Literal("set-agent-account-default"),
    agentAccountId: UUID,
    model: AgentAccountSettings.fields.defaultModel,
    effort: AgentAccountSettings.fields.defaultEffort,
  }),
  Schema.Struct({ type: Schema.Literal("set-rephrase-settings"), settings: RephraseSettings }),
  Schema.Struct({
    type: Schema.Literal("create-draft"),
    projectId: ProjectId,
    ...Struct.pick(Draft.fields, ["title", "body"]),
  }),
  Schema.Struct({
    type: Schema.Literal("update-draft"),
    draftId: DraftId,
    ...Struct.pick(Draft.fields, ["title", "body"]),
  }),
  Schema.Struct({ type: Schema.Literal("delete-draft"), draftId: DraftId }),
  Schema.Struct({
    type: Schema.Literal("set-agent-account-title-model"),
    agentAccountId: UUID,
    model: AgentAccountSettings.fields.titleModel,
  }),
]);

export type SnapshotCommand = typeof SnapshotCommand.Type;

export const CreateProjectCommand = Schema.Struct({
  type: Schema.Literal("create-project"),
  name: ProjectName,
  sources: RepositorySources,
});

export type CreateProjectCommand = typeof CreateProjectCommand.Type;

const ConversationPrompt = Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(16384));

export const PromptContext = Schema.Struct({
  mentions: MessageContext.fields.mentions,
  attachmentIds: Schema.Array(UUID).check(Schema.isMaxLength(attachmentCountLimit)),
});

export type PromptContext = typeof PromptContext.Type;

export const requestPayloadLimit = Math.ceil((attachmentByteLimit * 4) / 3) + 64 * 1024;

export const StartConversationCommand = Schema.Struct({
  type: Schema.Literal("start-conversation"),
  projectId: ProjectId,
  agentAccountId: UUID,
  model: Schema.NullOr(ModelId),
  effort: Schema.NullOr(EffortLevel),
  fastMode: Schema.Boolean,
  approvalMode: ApprovalMode,
  planMode: Schema.optional(Schema.Boolean),
  mode: Schema.Literals(["worktree", "checkout"]),
  prompt: ConversationPrompt,
  context: PromptContext,
  draftId: Schema.optional(DraftId),
  baseBranches: Schema.optional(
    Schema.Array(Schema.Struct({ repositoryId: UUID, branch: Schema.NonEmptyString })),
  ),
});

export type StartConversationCommand = typeof StartConversationCommand.Type;

export const SendMessageCommand = Schema.Struct({
  type: Schema.Literal("send-message"),
  threadId: UUID,
  prompt: ConversationPrompt,
  model: Schema.NullOr(ModelId),
  effort: Schema.NullOr(EffortLevel),
  fastMode: Schema.Boolean,
  approvalMode: ApprovalMode,
  planMode: Schema.optional(Schema.Boolean),
  context: PromptContext,
});

export type SendMessageCommand = typeof SendMessageCommand.Type;

export const ConversationCommand = Schema.Union([
  StartConversationCommand,
  SendMessageCommand,
  Schema.Struct({
    type: Schema.Literal("conversation"),
    threadId: UUID,
    after: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  }),
  Schema.Struct({ type: Schema.Literal("cancel-run"), threadId: UUID }),
  Schema.Struct({
    type: Schema.Literal("respond-approval"),
    threadId: UUID,
    approvalId: Schema.String,
    decision: Schema.Literals(["allow", "deny"]),
    answers: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    scope: Schema.optional(Schema.Literals(["once", "always"])),
  }),
  Schema.Struct({ type: Schema.Literal("agent-account-status"), agentAccountId: UUID }),
  Schema.Struct({ type: Schema.Literal("agent-account-usage"), agentAccountId: UUID }),
]);

export type ConversationCommand = typeof ConversationCommand.Type;

export const RephrasePromptCommand = Schema.Struct({
  type: Schema.Literal("rephrase-prompt"),
  rephraseId: UUID,
  agentAccountId: UUID,
  prompt: ConversationPrompt,
  context: PromptContext,
});

export type RephrasePromptCommand = typeof RephrasePromptCommand.Type;

export const ImproveDraftCommand = Schema.Struct({
  type: Schema.Literal("improve-draft"),
  requestId: UUID,
  projectId: ProjectId,
  agentAccountId: UUID,
  body: Draft.fields.body,
  selection: Schema.NullOr(Draft.fields.body),
  instruction: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(2000)),
});

export type ImproveDraftCommand = typeof ImproveDraftCommand.Type;

export const GenerateCommitMessageCommand = Schema.Struct({
  type: Schema.Literal("generate-commit-message"),
  requestId: UUID,
  threadId: UUID,
  repositoryId: UUID,
  draft: Schema.String.check(Schema.isMaxLength(65_536)),
});

export type GenerateCommitMessageCommand = typeof GenerateCommitMessageCommand.Type;

export const RephrasedMention = Schema.Struct({
  start: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  end: Schema.Int.check(Schema.isGreaterThan(0)),
  source: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});

export type RephrasedMention = typeof RephrasedMention.Type;

export const AgentAccountLoginCode = Schema.String.check(
  Schema.isPattern(/^[^\r\n]*\S[^\r\n]*$/),
  Schema.isMaxLength(4096),
);

export const AgentAccountLoginCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("start-agent-account-login"), agentAccountId: UUID }),
  Schema.Struct({
    type: Schema.Literal("start-new-agent-account-login"),
    harnessId: AgentAccount.fields.harnessId,
    name: AgentAccount.fields.name,
  }),
  Schema.Struct({
    type: Schema.Literal("submit-agent-account-login-code"),
    agentAccountId: UUID,
    code: AgentAccountLoginCode,
  }),
  Schema.Struct({
    type: Schema.Literal("cancel-agent-account-login"),
    agentAccountId: UUID,
  }),
]);

export type AgentAccountLoginCommand = typeof AgentAccountLoginCommand.Type;

export const ForgeQuery = Schema.Struct({
  provider: ForgeProvider,
  hostname: ForgeHostname,
  page: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});

export type ForgeQuery = typeof ForgeQuery.Type;

export const ForgePage = Schema.Struct({
  account: Schema.String,
  repositories: Schema.Array(ForgeRepository),
  nextPage: Schema.NullOr(Schema.Int),
});

export type ForgePage = typeof ForgePage.Type;

export const terminalInputLimit = 8192;

export const pullRequestDescriptionLimit = 8000;

const TerminalCursor = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const TerminalSize = {
  cols: Schema.Int.check(Schema.isBetween({ minimum: 2, maximum: 500 })),
  rows: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 300 })),
};

export const TerminalCommand = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("open-terminal"),
    threadId: UUID,
    repositoryId: Schema.optional(UUID),
    ...TerminalSize,
  }),
  Schema.Struct({
    type: Schema.Literal("attach-terminal"),
    sessionId: UUID,
    after: TerminalCursor,
    through: Schema.optional(TerminalCursor),
  }),
  Schema.Struct({
    type: Schema.Literal("terminal-input"),
    sessionId: UUID,
    data: Schema.String.check(Schema.isMaxLength(terminalInputLimit)),
  }),
  Schema.Struct({
    type: Schema.Literal("terminal-resize"),
    sessionId: UUID,
    ...TerminalSize,
  }),
  Schema.Struct({ type: Schema.Literal("terminate-terminal"), sessionId: UUID }),
]);

export type TerminalCommand = typeof TerminalCommand.Type;

export const TerminalReplay = Schema.Struct({
  session: TerminalSession,
  events: Schema.Array(TerminalEvent),
  cursor: TerminalCursor,
  watermark: TerminalCursor,
});

export type TerminalReplay = typeof TerminalReplay.Type;

const SkillRequest = { agentAccountId: UUID, target: SkillTarget };

export const SkillCommand = Schema.Union([
  Schema.Struct({ type: Schema.Literal("skill-catalog"), agentAccountId: UUID }),
  Schema.Struct({ type: Schema.Literal("read-skill"), ...SkillRequest, name: SkillName }),
  Schema.Struct({
    type: Schema.Literal("create-skill"),
    ...SkillRequest,
    name: SkillName,
    description: SkillDescription,
    content: SkillContent,
  }),
  Schema.Struct({
    type: Schema.Literal("update-skill"),
    ...SkillRequest,
    name: SkillName,
    description: SkillDescription,
    content: SkillContent,
  }),
  Schema.Struct({ type: Schema.Literal("delete-skill"), ...SkillRequest, name: SkillName }),
  Schema.Struct({ type: Schema.Literal("install-skill"), ...SkillRequest, source: SkillsSource }),
  Schema.Struct({
    type: Schema.Literal("update-skills"),
    ...SkillRequest,
    names: Schema.Array(SkillName).check(Schema.isMaxLength(200)),
  }),
  Schema.Struct({ type: Schema.Literal("remove-skill"), ...SkillRequest, name: SkillName }),
]);

export type SkillCommand = typeof SkillCommand.Type;

export const protocolVersion = 1;

export const CommandScope = Schema.Literals(["read", "operate", "git", "terminal", "admin"]);

export type CommandScope = typeof CommandScope.Type;

export const ClientKind = Schema.Literals(["desktop", "mobile", "cli"]);

export type ClientKind = typeof ClientKind.Type;

export const HelloCommand = Schema.Struct({
  type: Schema.Literal("hello"),
  protocolVersion: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  client: Schema.Struct({
    kind: ClientKind,
    version: Schema.String.check(Schema.isMaxLength(64)),
  }),
});

export type HelloCommand = typeof HelloCommand.Type;

export const EnvironmentMachine = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  platform: Schema.String,
});

export type EnvironmentMachine = typeof EnvironmentMachine.Type;

export const Capabilities = Schema.Record(
  Schema.String,
  Schema.Union([Schema.Boolean, Schema.Number]),
);

export type Capabilities = typeof Capabilities.Type;

export const Command = Schema.Union([
  HelloCommand,
  SnapshotCommand,
  SkillCommand,
  CreateProjectCommand,
  ConversationCommand,
  AgentAccountLoginCommand,
  Schema.Struct({ type: Schema.Literal("refresh-thread"), threadId: UUID }),
  Schema.Struct({ type: Schema.Literal("thread-pull-requests"), threadId: UUID }),
  Schema.Struct({
    type: Schema.Literal("create-pull-request"),
    threadId: UUID,
    repositoryId: UUID,
    title: Schema.String,
    body: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("update-pull-request"),
    threadId: UUID,
    repositoryId: UUID,
    number: Schema.Int,
    title: Schema.String,
    body: Schema.String,
    base: Schema.NonEmptyString,
  }),
  Schema.Struct({
    type: Schema.Literal("merge-pull-request"),
    threadId: UUID,
    repositoryId: UUID,
    number: Schema.Int,
    headCommit: Schema.NonEmptyString,
    method: PullRequestMergeMethod,
  }),
  Schema.Struct({
    type: Schema.Literal("pull-request-branches"),
    threadId: UUID,
    repositoryId: UUID,
    number: Schema.Int,
  }),
  Schema.Struct({
    type: Schema.Literal("workspace-changes"),
    threadId: UUID,
    repositoryId: UUID,
  }),
  Schema.Struct({
    type: Schema.Literal("workspace-git"),
    threadId: UUID,
    repositoryId: UUID,
    action: WorkspaceGitAction,
  }),
  Schema.Struct({
    type: Schema.Literal("repository-branches"),
    projectId: ProjectId,
    repositoryId: UUID,
  }),
  Schema.Struct({
    type: Schema.Literal("workspace-file-diff"),
    threadId: UUID,
    repositoryId: UUID,
    path: Schema.NonEmptyString,
    staged: Schema.Boolean,
  }),
  TerminalCommand,
  Schema.Struct({
    type: Schema.Literal("stage-attachment"),
    name: MessageAttachment.fields.name,
    mediaType: MessageAttachment.fields.mediaType,
    data: Schema.String.check(Schema.isMaxLength(Math.ceil((attachmentByteLimit * 4) / 3) + 4)),
  }),
  Schema.Struct({
    type: Schema.Literal("attachment-content"),
    threadId: UUID,
    attachmentId: UUID,
  }),
  Schema.Struct({
    type: Schema.Literal("search-files"),
    projectId: ProjectId,
    threadId: Schema.NullOr(UUID),
    query: Schema.String.check(Schema.isMaxLength(256)),
  }),
  Schema.Struct({
    type: Schema.Literal("list-skills"),
    projectId: ProjectId,
    threadId: Schema.NullOr(UUID),
    agentAccountId: UUID,
  }),
  RephrasePromptCommand,
  Schema.Struct({ type: Schema.Literal("cancel-rephrase"), rephraseId: UUID }),
  ImproveDraftCommand,
  Schema.Struct({ type: Schema.Literal("cancel-draft-improvement"), requestId: UUID }),
  GenerateCommitMessageCommand,
  Schema.Struct({ type: Schema.Literal("cancel-commit-message"), requestId: UUID }),
  Schema.Struct({ type: Schema.Literal("tools") }),
  Schema.Struct({ type: Schema.Literal("update-harness"), harness: HarnessId }),
  Schema.Struct({ type: Schema.Literal("agent-account-models"), agentAccountId: UUID }),
  Schema.Struct({ type: Schema.Literal("forge-repositories"), query: ForgeQuery }),
  Schema.Struct({ type: Schema.Literal("forge-status"), provider: ForgeProvider }),
  Schema.Struct({ type: Schema.Literal("activity"), projectId: Schema.NullOr(ProjectId) }),
  Schema.Struct({ type: Schema.Literal("spending") }),
  Schema.Struct({ type: Schema.Literal("forge-items") }),
]);

export type Command = typeof Command.Type;

export const Request = Schema.Struct({ id: Schema.String, command: Command });

export const commandScopes: { readonly [Type in Command["type"]]: CommandScope } = {
  hello: "read",
  snapshot: "read",
  conversation: "read",
  "agent-account-status": "read",
  "agent-account-usage": "read",
  "agent-account-models": "read",
  "thread-pull-requests": "read",
  "pull-request-branches": "read",
  "workspace-changes": "read",
  "workspace-file-diff": "read",
  "repository-branches": "read",
  "attachment-content": "read",
  "search-files": "read",
  "list-skills": "read",
  "skill-catalog": "read",
  "read-skill": "read",
  tools: "read",
  "forge-status": "read",
  "forge-repositories": "read",
  "forge-items": "read",
  activity: "read",
  spending: "read",
  "start-conversation": "operate",
  "send-message": "operate",
  "cancel-run": "operate",
  "respond-approval": "operate",
  "stage-attachment": "operate",
  "refresh-thread": "operate",
  "rename-thread": "operate",
  "set-thread-archived": "operate",
  "set-thread-read": "operate",
  "set-thread-layout": "operate",
  "open-diff": "operate",
  "select-diff-file": "operate",
  "select-project": "operate",
  "select-thread": "operate",
  "create-draft": "operate",
  "update-draft": "operate",
  "delete-draft": "operate",
  "rephrase-prompt": "operate",
  "cancel-rephrase": "operate",
  "improve-draft": "operate",
  "cancel-draft-improvement": "operate",
  "generate-commit-message": "operate",
  "cancel-commit-message": "operate",
  "workspace-git": "git",
  "create-pull-request": "git",
  "update-pull-request": "git",
  "merge-pull-request": "git",
  "open-terminal": "terminal",
  "attach-terminal": "terminal",
  "terminal-input": "terminal",
  "terminal-resize": "terminal",
  "terminate-terminal": "terminal",
  "create-project": "admin",
  "rename-project": "admin",
  "attach-repositories": "admin",
  "relocate-repository": "admin",
  "set-repository-base-branch": "admin",
  "set-project-image": "admin",
  "set-project-archived": "admin",
  "delete-project": "admin",
  "prune-archived-threads": "admin",
  "set-forge-host-enabled": "admin",
  "create-agent-account": "admin",
  "create-custom-acp-agent": "admin",
  "update-custom-acp-agent": "admin",
  "rename-agent-account": "admin",
  "set-agent-account-enabled": "admin",
  "remove-agent-account": "admin",
  "set-agent-account-runtime": "admin",
  "set-agent-account-models": "admin",
  "set-agent-account-default": "admin",
  "set-agent-account-title-model": "admin",
  "set-rephrase-settings": "admin",
  "start-agent-account-login": "admin",
  "start-new-agent-account-login": "admin",
  "submit-agent-account-login-code": "admin",
  "cancel-agent-account-login": "admin",
  "create-skill": "admin",
  "update-skill": "admin",
  "delete-skill": "admin",
  "install-skill": "admin",
  "update-skills": "admin",
  "remove-skill": "admin",
  "update-harness": "admin",
};

export const allCommandScopes: ReadonlyArray<CommandScope> = CommandScope.literals;

export type Request = typeof Request.Type;

export const RequestField = Schema.Literals([
  "name",
  "source",
  "branch",
  "repository",
  "prompt",
  "account",
  "project",
  "title",
  "body",
  "attachment",
  "context",
]);

export type RequestField = typeof RequestField.Type;

export const HelloReply = Schema.Struct({
  id: Schema.String,
  type: Schema.Literal("hello"),
  protocolVersion: Schema.Int,
  daemonVersion: Schema.String,
  environmentId: Schema.String,
  machine: EnvironmentMachine,
  capabilities: Capabilities,
  managed: Schema.Boolean,
  scopes: Schema.Array(CommandScope),
});

export type HelloReply = typeof HelloReply.Type;

export type DaemonEnvironment = Omit<HelloReply, "id" | "type">;

export const Response = Schema.Union([
  HelloReply,
  Schema.Struct({ id: Schema.String, type: Schema.Literal("snapshot"), snapshot: Snapshot }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("agent-account-created"),
    agentAccountId: UUID,
    snapshot: Snapshot,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("project-created"),
    snapshot: Snapshot,
    projectId: ProjectId,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("draft-created"),
    snapshot: Snapshot,
    draftId: DraftId,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("conversation-started"),
    snapshot: Snapshot,
    threadId: UUID,
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("conversation-ack") }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("agent-account-status"),
    status: AgentAccountStatus,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("agent-account-usage"),
    usage: AgentAccountUsage,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("agent-account-login"),
    login: AgentAccountLogin,
  }),
  Schema.Struct({ type: Schema.Literal("agent-account-login-changed"), login: AgentAccountLogin }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("conversation-state"),
    thread: Thread,
    events: Schema.Array(ConversationEvent),
    cursor: Schema.Int,
    watermark: Schema.Int,
  }),
  Schema.Struct({ type: Schema.Literal("conversation-event"), event: ConversationEvent }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("tools"),
    tools: Schema.Array(LocalTool),
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("agent-account-models"),
    models: AgentAccountModels,
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("forge-repositories"), page: ForgePage }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("forge-status"), status: ForgeStatus }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("thread-pull-requests"),
    threadId: UUID,
    pullRequests: Schema.Array(WorkspacePullRequest),
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("pull-request-created"),
    repositoryId: UUID,
    pullRequest: PullRequest,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("pull-request-updated"),
    repositoryId: UUID,
    pullRequest: PullRequest,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("pull-request-branches"),
    branches: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("workspace-changes"),
    changes: WorkspaceChanges,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("activity"),
    days: Schema.Array(ActivityDay),
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("spending"), spending: Spending }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("forge-items"), forgeItems: ForgeItems }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("repository-branches"),
    repositoryId: UUID,
    current: Schema.NullOr(Schema.String),
    defaultBranch: Schema.NullOr(Schema.String),
    branches: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("workspace-file-diff"),
    diff: WorkspaceFileDiff,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("attachment-staged"),
    attachment: MessageAttachment,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("attachment-content"),
    attachment: MessageAttachment,
    data: Schema.String,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("files"),
    files: Schema.Array(WorkspaceEntry).check(Schema.isMaxLength(50)),
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("skills"),
    skills: Schema.Array(Skill),
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("skill-catalog"),
    catalog: SkillCatalog,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("skill-document"),
    document: SkillDocument,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("prompt-rephrased"),
    prompt: Schema.String,
    mentions: Schema.Array(RephrasedMention),
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("rephrase-cancelled") }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("draft-improved"),
    markdown: Draft.fields.body,
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("draft-improvement-cancelled") }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("commit-message-generated"),
    message: Schema.String.check(Schema.isMaxLength(65_536)),
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("commit-message-cancelled") }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("error"),
    message: Schema.String,
    field: Schema.optional(RequestField),
    sourceIndex: Schema.optional(Schema.Int),
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("terminal-opened"),
    session: TerminalSession,
  }),
  Schema.Struct({
    id: Schema.String,
    type: Schema.Literal("terminal-replay"),
    replay: TerminalReplay,
  }),
  Schema.Struct({ id: Schema.String, type: Schema.Literal("terminal-ack") }),
  Schema.Struct({ type: Schema.Literal("terminal-event"), event: TerminalEvent }),
  Schema.Struct({ type: Schema.Literal("snapshot-changed"), snapshot: Snapshot }),
]);

export type Response = typeof Response.Type;

export type Reply = Exclude<
  Response,
  {
    type:
      | "snapshot-changed"
      | "terminal-event"
      | "conversation-event"
      | "agent-account-login-changed";
  }
>;

export type Push = Exclude<Response, Reply>;

export const pushScopes: { readonly [Type in Push["type"]]: CommandScope } = {
  "snapshot-changed": "read",
  "conversation-event": "read",
  "terminal-event": "terminal",
  "agent-account-login-changed": "admin",
};

export const decodeRequest = Schema.decodeUnknownSync(Request);
export const decodeResponse = Schema.decodeUnknownSync(Response);
export const decodeCommand = Schema.decodeUnknownSync(Command);

export const decodeHelloVersion = Schema.decodeUnknownOption(
  Schema.Struct({ id: Schema.String, type: Schema.Literal("hello"), protocolVersion: Schema.Int }),
);

export const compatibleProtocol = (version: number): boolean => version === protocolVersion;
