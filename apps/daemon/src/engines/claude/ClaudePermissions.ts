import type { CanUseTool, PermissionResult, Settings } from "@anthropic-ai/claude-agent-sdk";
import { ApprovalQuestion } from "@chef/domain";
import { Option, Schema } from "effect";

import type {
  AgentApprovalAction,
  AgentApprovalDecision,
  AgentApprovalRequest,
} from "../../agents";

const ApprovalTarget = Schema.Struct({
  command: Schema.optional(Schema.String),
  file_path: Schema.optional(Schema.String),
  notebook_path: Schema.optional(Schema.String),
});

const decodeApprovalTarget = Schema.decodeUnknownOption(ApprovalTarget);
const decodePlan = Schema.decodeUnknownOption(Schema.Struct({ plan: Schema.String }));
const chefAskTools: ReadonlySet<string> = new Set(["Bash", "Edit", "Write", "NotebookEdit"]);

type ToolInput = Parameters<CanUseTool>[1];

type Permission = Parameters<CanUseTool>[2];

export function claudeSettings(options: {
  readonly protectedDirectories: readonly string[] | undefined;
  readonly autoCompactWindow: number | null;
  readonly fastMode: boolean;
}): Settings {
  const settings: Settings = {
    permissions: {
      ask: [
        ...chefAskTools,
        "mcp__*",
        ...(options.protectedDirectories ?? []).map((directory) => {
          const normalized = directory
            .replaceAll("\\", "/")
            .replace(/^([a-z]):/i, (_match, drive: string) => `/${drive.toLowerCase()}`);

          return `Read(/${normalized}/**)`;
        }),
      ],
    },
  };

  if (options.autoCompactWindow !== null) settings.autoCompactWindow = options.autoCompactWindow;

  if (options.fastMode) settings.fastMode = true;

  return settings;
}

function approvalAction(
  toolName: string,
  target: typeof ApprovalTarget.Type,
): AgentApprovalAction | undefined {
  if (toolName === "Bash")
    return target.command === undefined ? undefined : { kind: "command", command: target.command };

  const path =
    toolName === "Edit" || toolName === "Write"
      ? target.file_path
      : toolName === "NotebookEdit"
        ? target.notebook_path
        : undefined;

  return path === undefined ? undefined : { kind: "file-edit", path };
}

export function approvalRequest(
  toolName: string,
  input: ToolInput,
  permission: Permission,
): AgentApprovalRequest {
  const askRule = permission.matchedAskRule;
  // SAFETY: only Chef's own whole-tool ask rules may be remembered; user ask rules, prompts forbidding standing approval and blocked paths always ask.
  const rememberable =
    (!askRule ||
      (askRule.source === "flagSettings" &&
        askRule.ruleContent === undefined &&
        chefAskTools.has(askRule.toolName))) &&
    !permission.suppressAlwaysAllowRule &&
    !permission.blockedPath;

  return {
    toolName,
    input: JSON.stringify(input),
    callId: permission.toolUseID,
    signal: permission.signal,
    questions:
      toolName === "AskUserQuestion"
        ? Schema.decodeUnknownSync(Schema.Array(ApprovalQuestion))(input.questions)
        : undefined,
    plan:
      toolName === "ExitPlanMode"
        ? Option.match(decodePlan(input), { onNone: () => "", onSome: ({ plan }) => plan })
        : undefined,
    action: rememberable
      ? Option.getOrUndefined(
          decodeApprovalTarget(input).pipe(
            Option.flatMapNullishOr((target) => approvalAction(toolName, target)),
          ),
        )
      : undefined,
  };
}

export const permissionResult = (
  request: AgentApprovalRequest,
  input: ToolInput,
  decision: AgentApprovalDecision,
): PermissionResult =>
  decision.decision === "allow"
    ? {
        behavior: "allow",
        updatedInput:
          request.toolName === "AskUserQuestion" ? { ...input, answers: decision.answers } : input,
        updatedPermissions:
          request.plan === undefined
            ? undefined
            : [{ type: "setMode", mode: "default", destination: "session" }],
      }
    : {
        behavior: "deny",
        message: decision.message ?? "The user denied this request.",
        interrupt: decision.interrupt,
      };
