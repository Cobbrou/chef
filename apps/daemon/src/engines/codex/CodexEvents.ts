import type { RunUsage, ToolActivity, ToolOperation } from "@chef/domain";
import { Match, Option, Schema } from "effect";

import { EngineProtocolError, type EngineEvent } from "../Engine";
import { advanceTool, toolIdentityLimit } from "../ToolStates";
import {
  DeltaNotification,
  ErrorNotification,
  ItemNotification,
  TokenUsageNotification,
  TurnNotification,
  type Json,
  type ThreadItem,
  type TokenUsageBreakdown,
  type Turn,
} from "./CodexProtocol";

export type CodexOutcome =
  | { readonly kind: "completed"; readonly finalText: string | undefined }
  | { readonly kind: "interrupted" }
  | { readonly kind: "failed"; readonly message: string };

export interface CodexStep {
  readonly events: ReadonlyArray<EngineEvent>;
  readonly outcome?: CodexOutcome;
}

type Params = Json | undefined;

export interface CodexTurn {
  readonly threadId: string;
  turnId: string | undefined;
  readonly notification: (method: string, params: Params) => CodexStep | EngineProtocolError;
  readonly changedPaths: (itemId: string) => readonly string[];
  readonly current: (threadId: string, turnId: string) => boolean;
}

const nothing: CodexStep = { events: [] };

export function bounded(value: string, maximum: number): string {
  let end = Math.min(value.length, maximum);
  const high = value.charCodeAt(end - 1);

  // SAFETY: never split a surrogate pair at the bound.
  if (end < value.length && high >= 0xd800 && high <= 0xdbff) end--;

  return value.slice(0, end);
}

const toolItems: ReadonlySet<string> = new Set([
  "commandExecution",
  "fileChange",
  "mcpToolCall",
  "dynamicToolCall",
  "webSearch",
  "imageView",
  "collabAgentToolCall",
]);

const failedStatuses: ReadonlySet<string> = new Set(["failed", "declined", "interrupted"]);

function operation(item: ThreadItem): ToolOperation {
  if (item.type === "commandExecution" && item.command !== undefined)
    return { command: bounded(item.command, 1024) };

  if (item.type === "fileChange" && item.changes?.[0])
    return { path: bounded(item.changes[0].path, 1024) };

  if (item.type === "imageView" && item.path !== undefined)
    return { path: bounded(item.path, 1024) };

  if (item.type === "webSearch" && item.query !== undefined)
    return { pattern: bounded(item.query, 512) };

  return {};
}

// SAFETY: a collab call names its tool (spawnAgent, wait…); Chef has no task events yet, so it shows as a tool row.
const toolName = (item: ThreadItem) =>
  item.type === "collabAgentToolCall" && item.tool ? item.tool : item.type;

export function codexUsage(
  model: string,
  total: TokenUsageBreakdown | undefined,
  durationMs: number | null | undefined,
  complete: boolean,
): RunUsage {
  const cached = total ? Math.min(total.cachedInputTokens, total.inputTokens) : 0;

  return {
    complete,
    costUsd: null,
    durationMs:
      durationMs != null && Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : null,
    apiDurationMs: null,
    models: total
      ? [
          {
            model,
            costUsd: null,
            inputTokens: total.inputTokens - cached,
            outputTokens: total.outputTokens,
            cacheReadTokens: cached,
            cacheWriteTokens: total.cacheWriteInputTokens ?? null,
          },
        ]
      : [],
  };
}

const decodeTurn = Schema.decodeUnknownOption(TurnNotification);
const decodeDelta = Schema.decodeUnknownOption(DeltaNotification);
const decodeItem = Schema.decodeUnknownOption(ItemNotification);
const decodeUsage = Schema.decodeUnknownOption(TokenUsageNotification);
const decodeError = Schema.decodeUnknownOption(ErrorNotification);

const outcomeOf = (native: Turn, finalText: string | undefined, lastError: string | undefined) =>
  Match.value(native.status).pipe(
    Match.when("completed", (): CodexOutcome => ({ kind: "completed", finalText })),
    Match.when("interrupted", (): CodexOutcome => ({ kind: "interrupted" })),
    Match.orElse((): CodexOutcome => ({
      kind: "failed",
      message: bounded(native.error?.message ?? lastError ?? "Codex failed this turn.", 2048),
    })),
  );

export function makeCodexTurn(threadId: string, model: string, sessionId: string): CodexTurn {
  const texts = new Map<string, string>();
  const tools = new Map<string, ToolActivity>();
  const paths = new Map<string, readonly string[]>();
  let finalText: string | undefined;
  let finalPhase = false;
  let total: TokenUsageBreakdown | undefined;
  let lastError: string | undefined;

  const decoded =
    <A>(
      decode: (params: Params) => Option.Option<A>,
      method: string,
      use: (message: A) => CodexStep,
    ) =>
    (params: Params): CodexStep | EngineProtocolError =>
      Option.match(decode(params), {
        onNone: () =>
          new EngineProtocolError({
            message: `Codex sent a ${method} notification Chef couldn't read.`,
          }),
        onSome: use,
      });

  const delta = (method: string, event: "message.delta" | "reasoning.delta") =>
    decoded(decodeDelta, method, ({ threadId: nativeThread, turnId, itemId, delta: text }) => {
      if (!turn.current(nativeThread, turnId) || !text) return nothing;
      if (event === "message.delta") texts.set(itemId, (texts.get(itemId) ?? "") + text);

      return { events: [{ type: event, text }] };
    });

  const agentMessage = (item: ThreadItem): CodexStep => {
    const text = item.text ?? "";
    const streamed = texts.get(item.id) ?? "";
    const phase = item.phase === "final_answer";

    if (phase || !finalPhase) {
      finalText = text;
      finalPhase = phase;
    }

    texts.set(item.id, text);

    // SAFETY: only an extension of the stream is appended; a rewritten final text never duplicates what the user already saw.
    return text.length > streamed.length && text.startsWith(streamed)
      ? { events: [{ type: "message.delta", text: text.slice(streamed.length) }] }
      : nothing;
  };

  const item = (method: "item/started" | "item/completed") =>
    decoded(decodeItem, method, (message) => {
      const native = message.item;

      if (!turn.current(message.threadId, message.turnId)) return nothing;
      if (native.type === "fileChange" && native.changes)
        paths.set(
          native.id,
          native.changes.map((change) => change.path),
        );

      if (native.type === "agentMessage")
        return method === "item/completed" ? agentMessage(native) : nothing;

      if (!toolItems.has(native.type)) return nothing;

      const callId = bounded(native.id, toolIdentityLimit);
      const failed = native.status !== undefined && failedStatuses.has(native.status);
      const activity = advanceTool(tools.get(callId), {
        callId,
        toolName: bounded(toolName(native), toolIdentityLimit),
        status: method === "item/started" ? "running" : failed ? "failed" : "completed",
        operation: operation(native),
      });

      if (!activity) return nothing;
      tools.set(callId, activity);

      return { events: [{ type: "tool.updated", activity }] };
    });

  const handlers = new Map<string, (params: Params) => CodexStep | EngineProtocolError>([
    [
      "turn/started",
      decoded(decodeTurn, "turn/started", (message) => {
        if (message.threadId === threadId) turn.turnId ??= message.turn.id;

        return nothing;
      }),
    ],
    ["item/agentMessage/delta", delta("item/agentMessage/delta", "message.delta")],
    ["item/reasoning/textDelta", delta("item/reasoning/textDelta", "reasoning.delta")],
    [
      "item/reasoning/summaryTextDelta",
      delta("item/reasoning/summaryTextDelta", "reasoning.delta"),
    ],
    ["item/started", item("item/started")],
    ["item/completed", item("item/completed")],
    [
      "thread/tokenUsage/updated",
      decoded(decodeUsage, "thread/tokenUsage/updated", (message) => {
        if (message.threadId === threadId) total = message.tokenUsage.total;

        return nothing;
      }),
    ],
    [
      "error",
      decoded(decodeError, "error", (message) => {
        if (turn.current(message.threadId, message.turnId) && !message.willRetry)
          lastError = message.error.message;

        return nothing;
      }),
    ],
    [
      "turn/completed",
      decoded(decodeTurn, "turn/completed", ({ threadId: nativeThread, turn: native }) =>
        turn.current(nativeThread, native.id)
          ? {
              events: [
                {
                  type: "usage.reported",
                  report: codexUsage(
                    model,
                    total,
                    native.durationMs,
                    native.status === "completed",
                  ),
                  sessionId,
                },
              ],
              outcome: outcomeOf(native, finalText, lastError),
            }
          : nothing,
      ),
    ],
  ]);

  const turn: CodexTurn = {
    threadId,
    turnId: undefined,
    current: (nativeThread, nativeTurn) =>
      nativeThread === threadId && turn.turnId !== undefined && turn.turnId === nativeTurn,
    changedPaths: (itemId) => paths.get(itemId) ?? [],
    notification: (method, params) => handlers.get(method)?.(params) ?? nothing,
  };

  return turn;
}
