import { Effect, Option, Schema } from "effect";

export const supportedOpenCode = { minimum: [1, 19, 0], below: [1, 20, 0] } as const;

export const supportedOpenCodeRange = ">=1.19.0 <1.20.0";

export function openCodeVersion(text: string | null): string | null {
  return text?.trim().match(/^v?(\d+\.\d+\.\d+\S*)/)?.[1] ?? null;
}

export function supportsOpenCodeVersion(text: string | null): boolean {
  const parts = openCodeVersion(text)?.match(/^(\d+)\.(\d+)\.(\d+)(-)?/);

  if (!parts) return false;

  const version = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const compare = (bound: readonly number[]) =>
    version.reduce((order, part, index) => order || part - bound[index]!, 0);

  // SAFETY: a prerelease of the lower bound (1.19.0-beta) predates the API this adapter was pinned to.
  const atLeast =
    compare(supportedOpenCode.minimum) > 0 ||
    (compare(supportedOpenCode.minimum) === 0 && !parts[4]);

  return atLeast && compare(supportedOpenCode.below) < 0;
}

const Tokens = Schema.Struct({
  input: Schema.Number,
  output: Schema.Number,
  reasoning: Schema.optional(Schema.Number),
  cache: Schema.optional(Schema.Struct({ read: Schema.Number, write: Schema.Number })),
});

export type OpenCodeTokens = typeof Tokens.Type;

export const OpenCodeError = Schema.Struct({
  name: Schema.String,
  data: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) })),
});

export type OpenCodeError = typeof OpenCodeError.Type;

export const OpenCodeMessage = Schema.Struct({
  id: Schema.String,
  sessionID: Schema.String,
  role: Schema.String,
  modelID: Schema.optional(Schema.String),
  providerID: Schema.optional(Schema.String),
  cost: Schema.optional(Schema.Number),
  tokens: Schema.optional(Tokens),
  error: Schema.optional(OpenCodeError),
  structured: Schema.optional(Schema.Unknown),
  finish: Schema.optional(Schema.String),
  time: Schema.optional(Schema.Struct({ completed: Schema.optional(Schema.Number) })),
});

export type OpenCodeMessage = typeof OpenCodeMessage.Type;

// SAFETY: tool inputs come from the model, so a field of an unexpected type is dropped instead of failing the whole event.
const lenientText = Schema.optional(
  Schema.String.pipe(Schema.catchDecoding(() => Effect.succeedNone)),
);

export const OpenCodeToolInput = Schema.Struct({
  command: lenientText,
  filePath: lenientText,
  path: lenientText,
  pattern: lenientText,
  query: lenientText,
});

export type OpenCodeToolInput = typeof OpenCodeToolInput.Type;

export const OpenCodeToolState = Schema.Struct({
  status: Schema.Literals(["pending", "running", "completed", "error"]),
  input: Schema.optional(OpenCodeToolInput),
  error: Schema.optional(Schema.String),
});

export const OpenCodePart = Schema.Struct({
  id: Schema.String,
  sessionID: Schema.String,
  messageID: Schema.String,
  type: Schema.String,
  text: Schema.optional(Schema.String),
  synthetic: Schema.optional(Schema.Boolean),
  ignored: Schema.optional(Schema.Boolean),
  callID: Schema.optional(Schema.String),
  tool: Schema.optional(Schema.String),
  state: Schema.optional(OpenCodeToolState),
});

export type OpenCodePart = typeof OpenCodePart.Type;

export const OpenCodePermissionMetadata = Schema.Struct({
  command: lenientText,
  filepath: lenientText,
  parentDir: lenientText,
  url: lenientText,
  files: Schema.optional(Schema.Unknown),
});

export const OpenCodePermission = Schema.Struct({
  id: Schema.String,
  sessionID: Schema.String,
  permission: Schema.String,
  patterns: Schema.Array(Schema.String),
  metadata: OpenCodePermissionMetadata,
  tool: Schema.optional(Schema.Struct({ messageID: Schema.String, callID: Schema.String })),
});

export type OpenCodePermission = typeof OpenCodePermission.Type;

const event = <Type extends string, Fields extends Schema.Struct.Fields>(
  type: Type,
  properties: Fields,
) => Schema.Struct({ type: Schema.Literal(type), properties: Schema.Struct(properties) });

export const OpenCodeEvent = Schema.Union([
  event("server.connected", {}),
  event("server.heartbeat", {}),
  event("server.instance.disposed", {}),
  event("message.updated", { sessionID: Schema.String, info: OpenCodeMessage }),
  event("message.part.updated", { sessionID: Schema.String, part: OpenCodePart }),
  event("message.part.delta", {
    sessionID: Schema.String,
    messageID: Schema.String,
    partID: Schema.String,
    field: Schema.String,
    delta: Schema.String,
  }),
  event("session.status", {
    sessionID: Schema.String,
    status: Schema.Struct({
      type: Schema.String,
      attempt: Schema.optional(Schema.Number),
      message: Schema.optional(Schema.String),
    }),
  }),
  event("session.idle", { sessionID: Schema.String }),
  event("session.error", {
    sessionID: Schema.optional(Schema.String),
    error: Schema.optional(OpenCodeError),
  }),
  event("permission.asked", OpenCodePermission.fields),
  event("permission.replied", { sessionID: Schema.String, requestID: Schema.String }),
  event("question.asked", { id: Schema.String, sessionID: Schema.String }),
]);

export type OpenCodeEvent = typeof OpenCodeEvent.Type;

const knownEventTypes = new Set<string>(
  OpenCodeEvent.members.map((member) => member.fields.type.literal),
);

const Envelope = Schema.Struct({ type: Schema.String });

const decodeEnvelope = Schema.decodeUnknownOption(Schema.fromJsonString(Envelope));
const decodeEvent = Schema.decodeUnknownOption(Schema.fromJsonString(OpenCodeEvent));

export type DecodedEvent =
  | { readonly kind: "event"; readonly event: OpenCodeEvent }
  | { readonly kind: "ignored"; readonly type: string }
  | { readonly kind: "invalid"; readonly type: string | null };

// SAFETY: unknown event types are skipped so a newer server's additions never fail a turn, but a known type that no longer decodes means the pinned API drifted.
export function decodeOpenCodeEvent(data: string): DecodedEvent {
  const envelope = decodeEnvelope(data);

  if (Option.isNone(envelope)) return { kind: "invalid", type: null };
  if (!knownEventTypes.has(envelope.value.type))
    return { kind: "ignored", type: envelope.value.type };

  return Option.match(decodeEvent(data), {
    onNone: () => ({ kind: "invalid", type: envelope.value.type }),
    onSome: (decoded) => ({ kind: "event", event: decoded }),
  });
}

export const OpenCodeHealth = Schema.Struct({ healthy: Schema.Boolean, version: Schema.String });

export const OpenCodeSessionInfo = Schema.Struct({ id: Schema.String });

export const OpenCodeSessionStatuses = Schema.Record(
  Schema.String,
  Schema.Struct({ type: Schema.String }),
);

export const OpenCodeMessages = Schema.Array(Schema.Struct({ info: OpenCodeMessage }));

export const OpenCodeModel = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  status: Schema.optional(Schema.String),
  capabilities: Schema.optional(Schema.Struct({ reasoning: Schema.optional(Schema.Boolean) })),
});

export const OpenCodeProvider = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  source: Schema.optional(Schema.String),
  models: Schema.Record(Schema.String, OpenCodeModel),
});

export const OpenCodeProviders = Schema.Struct({
  all: Schema.Array(OpenCodeProvider),
  default: Schema.Record(Schema.String, Schema.String),
  connected: Schema.Array(Schema.String),
});

export type OpenCodeProviders = typeof OpenCodeProviders.Type;

export const OpenCodeConfig = Schema.Struct({ model: Schema.optional(Schema.String) });
