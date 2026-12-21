import type { ToolActivity, ToolOperation } from "@chef/domain";

export const toolIdentityLimit = 256;

export interface ToolUpdate {
  readonly callId: string;
  readonly toolName: string;
  readonly status: ToolActivity["status"];
  readonly operation?: ToolOperation;
  readonly input?: string | undefined;
  readonly output?: string | undefined;
}

const finished = (status: ToolActivity["status"]) => status === "completed" || status === "failed";

const sameActivity = (previous: ToolActivity, next: ToolActivity) =>
  previous.status === next.status &&
  previous.toolName === next.toolName &&
  previous.operation.command === next.operation.command &&
  previous.operation.path === next.operation.path &&
  previous.operation.pattern === next.operation.pattern &&
  previous.input === next.input &&
  previous.output === next.output;

// SAFETY: tools only move forward (pending → running → completed | failed), so a late or replayed update never resurrects a finished call or rewinds a running one.
export function advanceTool(
  previous: ToolActivity | undefined,
  update: ToolUpdate,
): ToolActivity | undefined {
  if (
    !update.callId ||
    update.callId.length > toolIdentityLimit ||
    !update.toolName ||
    update.toolName.length > toolIdentityLimit
  )
    return undefined;

  if (previous && (finished(previous.status) || update.status === "pending")) return undefined;

  const input = update.input ?? previous?.input;
  const output = update.output ?? previous?.output;
  const next: { -readonly [Key in keyof ToolActivity]: ToolActivity[Key] } = {
    callId: update.callId,
    toolName: previous?.toolName ?? update.toolName,
    status: update.status,
    operation: update.operation ?? previous?.operation ?? {},
  };

  if (input !== undefined) next.input = input;
  if (output !== undefined) next.output = output;

  return previous && sameActivity(previous, next) ? undefined : next;
}
