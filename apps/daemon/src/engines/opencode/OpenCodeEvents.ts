import type { RunUsage, ToolActivity, ToolOperation } from "@chef/domain";
import { Match } from "effect";

import type { AgentApprovalAction, AgentApprovalRequest } from "../../agents";
import type { EngineEvent } from "../Engine";
import { advanceTool } from "../ToolStates";
import type {
  OpenCodeError,
  OpenCodeEvent,
  OpenCodeMessage,
  OpenCodePart,
  OpenCodePermission,
  OpenCodeToolInput,
} from "./OpenCodeProtocol";

export type ToolKind =
  | "read"
  | "edit"
  | "delete"
  | "move"
  | "search"
  | "execute"
  | "think"
  | "fetch"
  | "other";

const toolKinds: Readonly<Record<string, ToolKind>> = {
  bash: "execute",
  read: "read",
  edit: "edit",
  write: "edit",
  apply_patch: "edit",
  grep: "search",
  glob: "search",
  list: "search",
  lsp: "search",
  webfetch: "fetch",
  websearch: "fetch",
  task: "think",
  todowrite: "think",
  skill: "read",
};

export function toolKind(tool: string): ToolKind {
  return Object.hasOwn(toolKinds, tool) ? toolKinds[tool]! : "other";
}

export type TurnEnd =
  | { readonly status: "completed"; readonly structuredOutput: unknown }
  | { readonly status: "interrupted"; readonly message: string }
  | { readonly status: "failed"; readonly message: string };

export type OpenCodeOutput =
  | Extract<EngineEvent, { readonly type: "message.delta" | "reasoning.delta" | "tool.updated" }>
  | { readonly type: "permission.asked"; readonly permission: OpenCodePermission }
  | { readonly type: "question.asked"; readonly requestId: string }
  | { readonly type: "notice"; readonly level: "info" | "warning"; readonly text: string }
  | { readonly type: "turn.ended"; readonly end: TurnEnd };

interface StreamedPart {
  readonly kind: "text" | "reasoning";
  emitted: number;
}

export interface OpenCodeTurnState {
  readonly sessionID: string;
  readonly roles: Map<string, string>;
  readonly parts: Map<string, StreamedPart>;
  readonly tools: Map<string, ToolActivity>;
  readonly messages: Map<string, OpenCodeMessage>;
  running: boolean;
  busy: boolean;
  aborted: boolean;
  failure: { readonly message: string; readonly recoverable: boolean } | null;
  structuredOutput: unknown;
}

export const initialOpenCodeTurn = (sessionID: string): OpenCodeTurnState => ({
  sessionID,
  roles: new Map(),
  parts: new Map(),
  tools: new Map(),
  messages: new Map(),
  running: false,
  busy: false,
  aborted: false,
  failure: null,
  structuredOutput: undefined,
});

export function beginOpenCodeTurn(state: OpenCodeTurnState): void {
  state.running = true;
  state.busy = false;
  state.aborted = false;
  state.failure = null;
  state.structuredOutput = undefined;
}

export function errorMessage(error: OpenCodeError | undefined): string {
  const message = error?.data?.message?.trim();

  if (error?.name === "ProviderAuthError")
    return `OpenCode isn't signed in to this model's provider${message ? `: ${message}` : "."} Run \`opencode auth login\`, then try again.`;

  return message || (error ? `OpenCode failed with ${error.name}.` : "OpenCode failed.");
}

const isAbort = (error: OpenCodeError | undefined) => error?.name === "MessageAbortedError";

export function endOfTurn(state: OpenCodeTurnState): TurnEnd {
  if (state.aborted) return { status: "interrupted", message: "OpenCode stopped this turn." };
  if (state.failure) return { status: "failed", message: state.failure.message };

  return { status: "completed", structuredOutput: state.structuredOutput };
}

const end = (state: OpenCodeTurnState): OpenCodeOutput[] => {
  state.running = false;

  return [{ type: "turn.ended", end: endOfTurn(state) }];
};

function clip(value: string | undefined, limit: number): string | undefined {
  if (value === undefined) return undefined;

  let length = Math.min(value.length, limit);
  const code = value.charCodeAt(length - 1);

  if (length < value.length && code >= 0xd800 && code <= 0xdbff) length--;

  return value.slice(0, length);
}

const operations: Readonly<
  Record<ToolKind, (input: OpenCodeToolInput, path: string | undefined) => ToolOperation>
> = {
  execute: (input) => ({ command: clip(input.command, 1024) }),
  read: (_, path) => (path === undefined ? {} : { path }),
  edit: (_, path) => (path === undefined ? {} : { path }),
  search: (input, path) => ({ path, pattern: clip(input.pattern ?? input.query, 512) }),
  delete: () => ({}),
  move: () => ({}),
  think: () => ({}),
  fetch: () => ({}),
  other: () => ({}),
};

export function toolOperation(tool: string, input: OpenCodeToolInput | undefined): ToolOperation {
  return input ? operations[toolKind(tool)](input, clip(input.filePath ?? input.path, 1024)) : {};
}

const toolStatus = {
  pending: "pending",
  running: "running",
  completed: "completed",
  error: "failed",
} as const satisfies Record<string, ToolActivity["status"]>;

function mapPart(state: OpenCodeTurnState, part: OpenCodePart): OpenCodeOutput[] {
  if (state.roles.get(part.messageID) === "user") return [];

  if (part.type === "step-start") {
    // SAFETY: a session.error that OpenCode recovers from (context overflow, then compaction) is followed by a new step; only an error that ends the loop fails the turn.
    if (state.failure?.recoverable) state.failure = null;

    return [];
  }

  if (part.type === "text" || part.type === "reasoning") {
    const streamed = state.parts.get(part.id) ?? { kind: part.type, emitted: 0 };
    const text = part.text ?? "";

    state.parts.set(part.id, streamed);

    if (part.synthetic || part.ignored || text.length <= streamed.emitted) return [];

    const missing = text.slice(streamed.emitted);

    streamed.emitted = text.length;

    return [{ type: part.type === "text" ? "message.delta" : "reasoning.delta", text: missing }];
  }

  if (part.type === "tool" && part.tool && part.state) {
    const callId = part.callID || part.id;
    const activity = advanceTool(state.tools.get(callId), {
      callId,
      toolName: part.tool,
      status: toolStatus[part.state.status],
      operation: toolOperation(part.tool, part.state.input),
    });

    if (!activity) return [];

    state.tools.set(callId, activity);

    return [{ type: "tool.updated", activity }];
  }

  return [];
}

function mapMessage(state: OpenCodeTurnState, info: OpenCodeMessage): OpenCodeOutput[] {
  state.roles.set(info.id, info.role);

  if (info.role !== "assistant") return [];

  state.messages.set(info.id, info);

  if (info.structured !== undefined) state.structuredOutput = info.structured;

  if (isAbort(info.error)) state.aborted = true;
  else if (info.error) state.failure = { message: errorMessage(info.error), recoverable: false };

  return [];
}

const forSession = (state: OpenCodeTurnState, sessionID: string | undefined) =>
  sessionID === state.sessionID;

const retryNotice = (attempt: number | undefined, message: string | undefined): OpenCodeOutput => ({
  type: "notice",
  level: "warning",
  text: `OpenCode is retrying${attempt ? ` (attempt ${attempt})` : ""}: ${message ?? "the provider failed"}`,
});

export function mapOpenCodeEvent(state: OpenCodeTurnState, event: OpenCodeEvent): OpenCodeOutput[] {
  return Match.value(event).pipe(
    Match.discriminatorsExhaustive("type")({
      "server.connected": () => [],
      "server.heartbeat": () => [],
      "permission.replied": () => [],
      "message.updated": ({ properties }) =>
        forSession(state, properties.sessionID) ? mapMessage(state, properties.info) : [],
      "message.part.updated": ({ properties }) =>
        forSession(state, properties.part.sessionID) ? mapPart(state, properties.part) : [],
      "message.part.delta": ({
        properties: { sessionID, messageID, partID, field, delta },
      }): OpenCodeOutput[] => {
        const streamed = state.parts.get(partID);

        if (
          !forSession(state, sessionID) ||
          field !== "text" ||
          !streamed ||
          state.roles.get(messageID) === "user"
        )
          return [];

        streamed.emitted += delta.length;

        return [
          { type: streamed.kind === "text" ? "message.delta" : "reasoning.delta", text: delta },
        ];
      },
      "session.status": ({ properties: { sessionID, status } }) => {
        if (!forSession(state, sessionID)) return [];
        if (status.type === "busy") state.busy = true;

        return status.type === "retry" ? [retryNotice(status.attempt, status.message)] : [];
      },
      "session.idle": ({ properties }) =>
        forSession(state, properties.sessionID) && state.running ? end(state) : [],
      "session.error": ({ properties: { sessionID, error } }) => {
        if (!forSession(state, sessionID)) return [];
        if (isAbort(error)) state.aborted = true;
        else state.failure = { message: errorMessage(error), recoverable: true };

        // SAFETY: OpenCode reports a prompt it rejects before the loop starts (unknown agent or model) without ever going busy or idle.
        return state.running && !state.busy ? end(state) : [];
      },
      "permission.asked": ({ properties }): OpenCodeOutput[] =>
        forSession(state, properties.sessionID)
          ? [{ type: "permission.asked", permission: properties }]
          : [],
      "question.asked": ({ properties }): OpenCodeOutput[] =>
        forSession(state, properties.sessionID)
          ? [{ type: "question.asked", requestId: properties.id }]
          : [],
      "server.instance.disposed": () => {
        if (!state.running) return [];

        state.failure = {
          message: "OpenCode closed this project while the turn was running.",
          recoverable: false,
        };

        return end(state);
      },
    }),
  );
}

export type OpenCodeApproval = Omit<AgentApprovalRequest, "signal">;

type ApprovalShape = (
  metadata: OpenCodePermission["metadata"],
  pattern: string,
) => { readonly input: Readonly<Record<string, string>>; readonly action?: AgentApprovalAction };

const approvalShapes: Readonly<Record<string, ApprovalShape>> = {
  bash: ({ command = "" }, pattern) => {
    const shown = command || pattern;

    return {
      input: { command: shown },
      action: shown ? { kind: "command", command: shown } : undefined,
    };
  },
  edit: ({ filepath, files }, pattern) => {
    const path = filepath ?? pattern;

    return {
      input: { file_path: path },
      action: files === undefined && path.startsWith("/") ? { kind: "file-edit", path } : undefined,
    };
  },
  external_directory: ({ filepath, parentDir, command }, pattern) => {
    const input: Record<string, string> = { file_path: filepath ?? parentDir ?? pattern };

    if (command !== undefined) input.command = command;

    return { input };
  },
  webfetch: ({ url }, pattern) => ({ input: { url: url ?? pattern } }),
};

// SAFETY: only a single-file edit or a plain command may become a remembered rule; external directories, multi-file patches and other permissions always ask again.
export function approvalRequest(permission: OpenCodePermission): OpenCodeApproval {
  const pattern = permission.patterns.join(" ");
  const shape = Object.hasOwn(approvalShapes, permission.permission)
    ? approvalShapes[permission.permission]!(permission.metadata, pattern)
    : { input: { pattern } };

  return {
    toolName: permission.permission,
    input: JSON.stringify(shape.input),
    callId: permission.tool?.callID,
    action: shape.action,
  };
}

const amount = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? value : 0;

export function sessionUsage(
  messages: ReadonlyArray<OpenCodeMessage>,
  turn: { readonly complete: boolean; readonly durationMs: number },
): RunUsage {
  const models = new Map<string, RunUsage["models"][number]>();
  let costUsd = 0;

  for (const message of messages) {
    if (message.role !== "assistant" || !message.modelID) continue;

    const model = message.providerID ? `${message.providerID}/${message.modelID}` : message.modelID;
    const tokens = message.tokens;
    const previous = models.get(model);
    const cost = amount(message.cost);

    costUsd += cost;
    models.set(model, {
      model,
      costUsd: (previous?.costUsd ?? 0) + cost,
      inputTokens: (previous?.inputTokens ?? 0) + amount(tokens?.input),
      // SAFETY: providers bill reasoning as output; OpenCode counts it apart, Claude inside output, so Chef adds it back for one meaning.
      outputTokens:
        (previous?.outputTokens ?? 0) + amount(tokens?.output) + amount(tokens?.reasoning),
      cacheReadTokens: (previous?.cacheReadTokens ?? 0) + amount(tokens?.cache?.read),
      cacheWriteTokens: (previous?.cacheWriteTokens ?? 0) + amount(tokens?.cache?.write),
    });
  }

  return {
    complete: turn.complete,
    costUsd,
    durationMs: amount(turn.durationMs),
    apiDurationMs: null,
    models: [...models.values()],
  };
}
