import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { ToolActivity, ToolOperation } from "@chef/domain";
import { Data, Option, Schema } from "effect";

import type { EngineEvent } from "../Engine";
import { advanceTool, type ToolUpdate } from "../ToolStates";
import {
  appendToolInput,
  completedToolInput,
  emptyToolInput,
  type ToolInputBuffer,
} from "./ToolInput";

const ActivityInput = Schema.Struct({
  command: Schema.optional(Schema.Unknown),
  file_path: Schema.optional(Schema.Unknown),
  path: Schema.optional(Schema.Unknown),
  pattern: Schema.optional(Schema.Unknown),
});

type ActivityInput = typeof ActivityInput.Type;

export const decodeActivityInput = Schema.decodeUnknownOption(ActivityInput);
const decodeActivityText = Schema.decodeUnknownOption(Schema.String);
const decodeStreamActivityInput = Schema.decodeUnknownOption(Schema.fromJsonString(ActivityInput));
const isReplayedUserMessage = Schema.is(Schema.Struct({ isReplay: Schema.Literal(true) }));
const isDetachedToolResult = Schema.is(Schema.Struct({ detachedToolCall: Schema.Literal(true) }));

export function toolOperation(
  toolName: string,
  input: Option.Option<ActivityInput>,
): ToolOperation {
  if (Option.isNone(input)) return {};

  const text = (key: keyof ActivityInput, limit: number) => {
    const value = decodeActivityText(input.value[key]);

    if (Option.isNone(value)) return undefined;

    const field = value.value;
    let end = Math.min(field.length, limit);

    if (
      end < field.length &&
      field.charCodeAt(end - 1) >= 0xd800 &&
      field.charCodeAt(end - 1) <= 0xdbff &&
      field.charCodeAt(end) >= 0xdc00 &&
      field.charCodeAt(end) <= 0xdfff
    )
      end--;

    return field.slice(0, end);
  };

  if (toolName === "Bash") return { command: text("command", 1024) };
  if (toolName === "Read" || toolName === "Edit" || toolName === "Write")
    return { path: text("file_path", 1024) };

  if (toolName === "Grep" || toolName === "Glob")
    return { path: text("path", 1024), pattern: text("pattern", 512) };

  return {};
}

export type TurnOutcome = Data.TaggedEnum<{
  Completed: { readonly structuredOutput: unknown };
  Failed: { readonly error: Error };
}>;

export const TurnOutcome = Data.taggedEnum<TurnOutcome>();

export interface ClaudeTurnState {
  readonly cwd: string;
  readonly resume: string | null;
  readonly sessionId: string | undefined;
  readonly messageId: string | undefined;
  readonly streamed: ReadonlySet<string>;
  readonly streamedThinking: ReadonlySet<string>;
  readonly tools: ReadonlyMap<string, ToolActivity>;
  readonly toolInputs: ReadonlyMap<number, ToolInputBuffer<ActivityInput>>;
  readonly liveBackgroundTasks: ReadonlySet<string>;
  readonly callsSettledByTaskNotification: ReadonlySet<string>;
  readonly result: Option.Option<{ readonly structuredOutput: unknown }>;
  readonly turnEnded: boolean;
  readonly textEmitted: boolean;
}

export interface Mapped {
  readonly state: ClaudeTurnState;
  readonly events: ReadonlyArray<EngineEvent>;
  readonly outcome: Option.Option<TurnOutcome>;
}

export const initialTurnState = (context: {
  readonly cwd: string;
  readonly resume: string | null;
}): ClaudeTurnState => ({
  cwd: context.cwd,
  resume: context.resume,
  sessionId: undefined,
  messageId: undefined,
  streamed: new Set(),
  streamedThinking: new Set(),
  tools: new Map(),
  toolInputs: new Map(),
  liveBackgroundTasks: new Set(),
  callsSettledByTaskNotification: new Set(),
  result: Option.none(),
  turnEnded: false,
  textEmitted: false,
});

class Step {
  readonly events: EngineEvent[] = [];
  outcome: Option.Option<TurnOutcome> = Option.none();

  constructor(public state: ClaudeTurnState) {}

  update(change: Partial<ClaudeTurnState>) {
    this.state = { ...this.state, ...change };
  }

  tool(update: ToolUpdate) {
    const activity = advanceTool(this.state.tools.get(update.callId), update);

    if (!activity) return;
    this.update({ tools: new Map(this.state.tools).set(activity.callId, activity) });
    this.events.push({ type: "tool.updated", activity });
  }

  text(text: string) {
    if (!text) return;
    if (this.state.turnEnded && this.state.textEmitted)
      this.events.push({ type: "message.delta", text: "\n\n" });

    this.update({ turnEnded: false, textEmitted: true });
    this.events.push({ type: "message.delta", text });
  }

  revealInput(index: number) {
    const buffer = this.state.toolInputs.get(index);

    if (!buffer) return;
    const input = completedToolInput(buffer);
    const activity = this.state.tools.get(buffer.callId);

    if (Option.isSome(input) && activity)
      this.tool({
        callId: buffer.callId,
        toolName: activity.toolName,
        status: "running",
        operation: toolOperation(activity.toolName, input),
      });
  }

  done(): Mapped {
    return { state: this.state, events: this.events, outcome: this.outcome };
  }
}

const topLevel = (parent: string | null | undefined) => parent === null || parent === undefined;

const amount = (value: number | undefined): number | null =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? value : null;

function mapStreamEvent(
  step: Step,
  event: Extract<SDKMessage, { type: "stream_event" }>["event"],
): void {
  if (event.type === "message_start")
    step.update({ messageId: event.message.id, toolInputs: new Map() });

  if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
    const block = event.content_block;

    step.update({
      toolInputs: new Map(step.state.toolInputs).set(event.index, emptyToolInput(block.id)),
    });

    step.tool({
      callId: block.id,
      toolName: block.name,
      status: "pending",
      operation: toolOperation(block.name, decodeActivityInput(block.input)),
    });
  }

  if (event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
    const buffer = step.state.toolInputs.get(event.index);

    if (buffer && !buffer.oversized) {
      const appended = appendToolInput(buffer, event.delta.partial_json, decodeStreamActivityInput);

      step.update({ toolInputs: new Map(step.state.toolInputs).set(event.index, appended) });

      if (!appended.oversized) step.revealInput(event.index);
    }
  }

  if (event.type === "content_block_stop") {
    step.revealInput(event.index);

    const toolInputs = new Map(step.state.toolInputs);
    toolInputs.delete(event.index);
    step.update({ toolInputs });
  }

  if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
    const { messageId } = step.state;

    if (messageId && !step.state.streamed.has(messageId))
      step.update({ streamed: new Set(step.state.streamed).add(messageId) });

    step.text(event.delta.text);
  }

  if (event.type === "content_block_delta" && event.delta.type === "thinking_delta") {
    const { messageId } = step.state;

    if (messageId && !step.state.streamedThinking.has(messageId))
      step.update({ streamedThinking: new Set(step.state.streamedThinking).add(messageId) });

    step.events.push({ type: "reasoning.delta", text: event.delta.thinking });
  }
}

function mapSystem(step: Step, message: SDKMessage): void {
  if (message.type !== "system") return;

  if (message.subtype === "init" && step.state.sessionId !== message.session_id) {
    step.update({ sessionId: message.session_id });
    step.events.push({
      type: "session.ready",
      resumeToken: { engine: "claude-code", value: message.session_id, cwd: step.state.cwd },
    });
  }

  if (message.subtype === "background_tasks_changed")
    step.update({
      liveBackgroundTasks: new Set(
        message.tasks.filter((task) => !task.ambient).map((task) => task.task_id),
      ),
    });

  if (message.subtype === "task_started" && message.is_backgrounded && message.tool_use_id)
    step.update({
      callsSettledByTaskNotification: new Set(step.state.callsSettledByTaskNotification).add(
        message.tool_use_id,
      ),
    });

  if (
    message.subtype === "task_notification" &&
    message.tool_use_id &&
    step.state.callsSettledByTaskNotification.has(message.tool_use_id)
  ) {
    const settled = new Set(step.state.callsSettledByTaskNotification);
    settled.delete(message.tool_use_id);
    step.update({ callsSettledByTaskNotification: settled });

    const activity = step.state.tools.get(message.tool_use_id);

    if (activity)
      step.tool({
        callId: message.tool_use_id,
        toolName: activity.toolName,
        status: message.status === "completed" ? "completed" : "failed",
      });
  }
}

function mapResult(step: Step, message: Extract<SDKMessage, { type: "result" }>): void {
  step.events.push({
    type: "usage.reported",
    report: {
      complete: message.subtype === "success" && !message.is_error,
      costUsd: amount(message.total_cost_usd),
      durationMs: amount(message.duration_ms),
      apiDurationMs: amount(message.duration_api_ms),
      models: Object.entries(message.modelUsage ?? {}).map(([model, usage]) => ({
        model,
        costUsd: amount(usage.costUSD),
        inputTokens: amount(usage.inputTokens),
        outputTokens: amount(usage.outputTokens),
        cacheReadTokens: amount(usage.cacheReadInputTokens),
        cacheWriteTokens: amount(usage.cacheCreationInputTokens),
      })),
    },
    sessionId: message.session_id || step.state.sessionId || step.state.resume,
  });

  if (message.subtype !== "success") {
    step.outcome = Option.some(
      TurnOutcome.Failed({
        error: new Error(message.errors.join("\n") || "Claude Code could not complete this turn."),
      }),
    );

    return;
  }

  if (message.is_error) {
    step.outcome = Option.some(
      TurnOutcome.Failed({
        error: new Error(message.result || "Claude Code could not complete this turn."),
      }),
    );

    return;
  }

  step.update({
    result: Option.some({ structuredOutput: message.structured_output }),
    turnEnded: true,
  });

  // SAFETY: a background task wakes the CLI for a follow-up turn after this result, so the run only ends on a result with nothing left running.
  if (step.state.liveBackgroundTasks.size === 0)
    step.outcome = Option.some(
      TurnOutcome.Completed({ structuredOutput: message.structured_output }),
    );
}

export function mapClaudeMessage(state: ClaudeTurnState, message: SDKMessage): Mapped {
  const step = new Step(state);

  mapSystem(step, message);

  if (message.type === "stream_event" && topLevel(message.parent_tool_use_id))
    mapStreamEvent(step, message.event);
  else if (message.type === "assistant" && topLevel(message.parent_tool_use_id)) {
    for (const block of message.message.content) {
      if (block.type === "thinking" && !step.state.streamedThinking.has(message.message.id))
        step.events.push({ type: "reasoning.delta", text: block.thinking });

      if (block.type === "text" && !step.state.streamed.has(message.message.id))
        step.text(block.text);

      if (block.type === "tool_use")
        step.tool({
          callId: block.id,
          toolName: block.name,
          status: "running",
          operation: toolOperation(block.name, decodeActivityInput(block.input)),
        });
    }
  } else if (message.type === "tool_progress" && topLevel(message.parent_tool_use_id))
    step.tool({ callId: message.tool_use_id, toolName: message.tool_name, status: "running" });
  else if (
    message.type === "user" &&
    topLevel(message.parent_tool_use_id) &&
    !isReplayedUserMessage(message) &&
    Array.isArray(message.message.content) &&
    !isDetachedToolResult(message.tool_use_result)
  ) {
    for (const block of message.message.content) {
      if (
        block.type !== "tool_result" ||
        step.state.callsSettledByTaskNotification.has(block.tool_use_id)
      )
        continue;

      const activity = step.state.tools.get(block.tool_use_id);

      if (activity)
        step.tool({
          callId: block.tool_use_id,
          toolName: activity.toolName,
          status: block.is_error ? "failed" : "completed",
        });
    }
  } else if (message.type === "result") mapResult(step, message);

  return step.done();
}

export interface ToolPermission {
  readonly toolName: string;
  readonly input: unknown;
  readonly toolUseID: string;
  readonly agentID?: string;
}

export function mapToolPermission(state: ClaudeTurnState, permission: ToolPermission): Mapped {
  const step = new Step(state);

  if (!permission.agentID)
    step.tool({
      callId: permission.toolUseID,
      toolName: permission.toolName,
      status: "running",
      operation: toolOperation(permission.toolName, decodeActivityInput(permission.input)),
    });

  return step.done();
}

export const endOfMessages = (state: ClaudeTurnState, stderrTail: string): TurnOutcome =>
  Option.match(state.result, {
    onSome: ({ structuredOutput }) => TurnOutcome.Completed({ structuredOutput }),
    onNone: () =>
      TurnOutcome.Failed({
        error: new Error(
          stderrTail.trim() ||
            "Claude Code ended without completing this turn. Check authentication and try again.",
        ),
      }),
  });
