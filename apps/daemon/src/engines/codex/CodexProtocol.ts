import { Schema } from "effect";

// SAFETY: mirrors `codex app-server generate-ts` of this pinned version; each schema reads only Chef's fields, so extra fields from newer servers still decode.

export const pinnedCodexVersion = "0.163.0";

export const RequestId = Schema.Union([Schema.String, Schema.Number]);

export type RequestId = typeof RequestId.Type;

export const Envelope = Schema.Struct({
  id: Schema.optional(RequestId),
  method: Schema.optional(Schema.String),
  params: Schema.optional(Schema.Json),
  result: Schema.optional(Schema.Json),
  error: Schema.optional(Schema.Struct({ code: Schema.Number, message: Schema.String })),
});

export type Envelope = typeof Envelope.Type;

export const GetAccountResponse = Schema.Struct({
  account: Schema.NullOr(
    Schema.Union([
      Schema.Struct({ type: Schema.Literal("apiKey") }),
      Schema.Struct({
        type: Schema.Literal("chatgpt"),
        email: Schema.NullOr(Schema.String),
        planType: Schema.String,
      }),
      Schema.Struct({
        type: Schema.Literal("amazonBedrock"),
        usesCodexManagedCredentials: Schema.Boolean,
      }),
    ]),
  ),
  requiresOpenaiAuth: Schema.Boolean,
});

export type GetAccountResponse = typeof GetAccountResponse.Type;

export const ConfigLayers = Schema.Struct({
  layers: Schema.NullOr(
    Schema.Array(
      Schema.Struct({
        name: Schema.Struct({ type: Schema.String }),
        config: Schema.Json,
        disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
});

export const ManagedProjects = Schema.Struct({
  projects: Schema.optional(
    Schema.Record(Schema.String, Schema.Struct({ trust_level: Schema.optional(Schema.String) })),
  ),
});

export const ThreadResponse = Schema.Struct({
  thread: Schema.Struct({ id: Schema.NonEmptyString }),
  model: Schema.String,
});

export const TurnStatus = Schema.Literals(["completed", "interrupted", "failed", "inProgress"]);

export const Turn = Schema.Struct({
  id: Schema.NonEmptyString,
  status: TurnStatus,
  error: Schema.NullOr(
    Schema.Struct({
      message: Schema.String,
      additionalDetails: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
  durationMs: Schema.optional(Schema.NullOr(Schema.Number)),
});

export type Turn = typeof Turn.Type;

export const TurnStartResponse = Schema.Struct({ turn: Turn });

export const TurnSteerResponse = Schema.Struct({ turnId: Schema.String });

export const TurnNotification = Schema.Struct({ threadId: Schema.String, turn: Turn });

export const DeltaNotification = Schema.Struct({
  threadId: Schema.String,
  turnId: Schema.String,
  itemId: Schema.String,
  delta: Schema.String,
});

export const ThreadItem = Schema.Struct({
  type: Schema.String,
  id: Schema.NonEmptyString,
  text: Schema.optional(Schema.String),
  phase: Schema.optional(Schema.NullOr(Schema.String)),
  status: Schema.optional(Schema.String),
  command: Schema.optional(Schema.String),
  changes: Schema.optional(Schema.Array(Schema.Struct({ path: Schema.String }))),
  server: Schema.optional(Schema.String),
  tool: Schema.optional(Schema.String),
  query: Schema.optional(Schema.String),
  path: Schema.optional(Schema.String),
  model: Schema.optional(Schema.NullOr(Schema.String)),
});

export type ThreadItem = typeof ThreadItem.Type;

export const ItemNotification = Schema.Struct({
  threadId: Schema.String,
  turnId: Schema.String,
  item: ThreadItem,
});

const TokenUsageBreakdown = Schema.Struct({
  totalTokens: Schema.Number,
  inputTokens: Schema.Number,
  cachedInputTokens: Schema.Number,
  cacheWriteInputTokens: Schema.optional(Schema.Number),
  outputTokens: Schema.Number,
  reasoningOutputTokens: Schema.Number,
});

export type TokenUsageBreakdown = typeof TokenUsageBreakdown.Type;

export const TokenUsageNotification = Schema.Struct({
  threadId: Schema.String,
  turnId: Schema.String,
  tokenUsage: Schema.Struct({ total: TokenUsageBreakdown }),
});

export const ErrorNotification = Schema.Struct({
  threadId: Schema.String,
  turnId: Schema.String,
  error: Schema.Struct({ message: Schema.String }),
  willRetry: Schema.Boolean,
});

export const ServerRequestResolved = Schema.Struct({
  threadId: Schema.String,
  requestId: RequestId,
});

const NetworkApprovalContext = Schema.Struct({ host: Schema.String, protocol: Schema.String });

export const CommandApprovalParams = Schema.Struct({
  kind: Schema.optional(Schema.String),
  threadId: Schema.String,
  turnId: Schema.String,
  itemId: Schema.String,
  reason: Schema.optional(Schema.NullOr(Schema.String)),
  command: Schema.optional(Schema.NullOr(Schema.String)),
  cwd: Schema.optional(Schema.NullOr(Schema.String)),
  networkApprovalContext: Schema.optional(Schema.NullOr(NetworkApprovalContext)),
});

export type CommandApprovalParams = typeof CommandApprovalParams.Type;

export const FileChangeApprovalParams = Schema.Struct({
  threadId: Schema.String,
  turnId: Schema.String,
  itemId: Schema.String,
  reason: Schema.optional(Schema.NullOr(Schema.String)),
  grantRoot: Schema.optional(Schema.NullOr(Schema.String)),
});

export type FileChangeApprovalParams = typeof FileChangeApprovalParams.Type;

export const UserInputParams = Schema.Struct({
  threadId: Schema.String,
  turnId: Schema.String,
  itemId: Schema.String,
  questions: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      header: Schema.String,
      question: Schema.String,
      isSecret: Schema.Boolean,
      options: Schema.NullOr(
        Schema.Array(Schema.Struct({ label: Schema.String, description: Schema.String })),
      ),
    }),
  ),
});

export type UserInputParams = typeof UserInputParams.Type;

export const TurnScoped = Schema.Struct({ threadId: Schema.String, turnId: Schema.String });

export const ModelListResponse = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      model: Schema.String,
      displayName: Schema.String,
      description: Schema.String,
      hidden: Schema.Boolean,
      supportedReasoningEfforts: Schema.Array(Schema.Struct({ reasoningEffort: Schema.String })),
      isDefault: Schema.Boolean,
    }),
  ),
  nextCursor: Schema.NullOr(Schema.String),
});

const RateLimitWindow = Schema.Struct({
  usedPercent: Schema.Number,
  windowDurationMins: Schema.NullOr(Schema.Number),
  resetsAt: Schema.NullOr(Schema.Number),
});

const RateLimitSnapshot = Schema.Struct({
  limitId: Schema.NullOr(Schema.String),
  limitName: Schema.NullOr(Schema.String),
  primary: Schema.NullOr(RateLimitWindow),
  secondary: Schema.NullOr(RateLimitWindow),
  planType: Schema.NullOr(Schema.String),
});

export type RateLimitSnapshot = typeof RateLimitSnapshot.Type;

export const RateLimitsResponse = Schema.Struct({
  rateLimits: RateLimitSnapshot,
  rateLimitsByLimitId: Schema.NullOr(Schema.Record(Schema.String, RateLimitSnapshot)),
});

export type Json = Schema.Json;

export type NativeParams = Record<string, Json>;

export type ApprovalDecision = "accept" | "decline" | "cancel";
