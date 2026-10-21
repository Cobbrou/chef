import type { ApprovalQuestion } from "@chef/domain";
import { Option, Schema } from "effect";

import type { AgentApprovalDecision, AgentApprovalRequest } from "../../agents";
import { bounded } from "./CodexEvents";
import {
  CommandApprovalParams,
  FileChangeApprovalParams,
  UserInputParams,
  type ApprovalDecision,
  type Json,
} from "./CodexProtocol";

export const approvalMethods: ReadonlySet<string> = new Set([
  "item/commandExecution/requestApproval",
  "item/fileChange/requestApproval",
  "item/tool/requestUserInput",
]);

// SAFETY: Chef answers these without asking: no broad permission grant, no MCP elicitation.
export const automaticReplies = new Map<string, Json>([
  ["item/permissions/requestApproval", { permissions: {}, scope: "turn" }],
  ["mcpServer/elicitation/request", { action: "decline", content: null, _meta: null }],
]);

export type NativeApproval =
  | { readonly kind: "decision" }
  | { readonly kind: "questions"; readonly ids: ReadonlyMap<string, string> };

export interface MappedApproval {
  readonly request: Omit<AgentApprovalRequest, "signal">;
  readonly native: NativeApproval;
}

type Params = Json | undefined;

const decodeCommand = Schema.decodeUnknownOption(CommandApprovalParams);
const decodeFileChange = Schema.decodeUnknownOption(FileChangeApprovalParams);
const decodeQuestions = Schema.decodeUnknownOption(UserInputParams);

const optional = (value: string | null | undefined, maximum: number) =>
  value ? bounded(value, maximum) : undefined;

function questions(params: UserInputParams): MappedApproval {
  const ids = new Map<string, string>();
  const mapped: ApprovalQuestion[] = [];

  for (const question of params.questions) {
    const header = question.header.trim();
    const label = header ? `${header}: ${question.question}` : question.question;
    let text = label;

    // SAFETY: Chef keys answers by question text, so equal texts get distinct labels.
    for (let index = 2; ids.has(text); index++) text = `${label} (${index})`;
    ids.set(text, question.id);
    mapped.push({ question: text, options: question.options ?? [], multiSelect: false });
  }

  return {
    request: {
      toolName: "requestUserInput",
      callId: bounded(params.itemId, 256),
      input: JSON.stringify({ questions: mapped }),
      questions: mapped,
    },
    native: { kind: "questions", ids },
  };
}

function fileChange(
  change: FileChangeApprovalParams,
  changedPaths: (itemId: string) => readonly string[],
): MappedApproval {
  const paths = changedPaths(change.itemId);

  return {
    request: {
      toolName: "fileChange",
      callId: bounded(change.itemId, 256),
      input: JSON.stringify({
        paths: paths.slice(0, 32).map((path) => bounded(path, 1024)),
        reason: optional(change.reason, 1024),
        grantRoot: optional(change.grantRoot, 1024),
      }),
      // SAFETY: a standing file-edit rule covers one known file, never a root grant or a multi-file patch.
      action:
        paths.length === 1 && !change.grantRoot
          ? { kind: "file-edit", path: paths[0]! }
          : undefined,
    },
    native: { kind: "decision" },
  };
}

function command(params: CommandApprovalParams): MappedApproval {
  return {
    request: {
      toolName: "commandExecution",
      callId: bounded(params.itemId, 256),
      input: JSON.stringify({
        command: optional(params.command, 1024),
        cwd: optional(params.cwd, 1024),
        reason: optional(params.reason, 1024),
        networkApprovalContext: params.networkApprovalContext
          ? {
              host: bounded(params.networkApprovalContext.host, 256),
              protocol: bounded(params.networkApprovalContext.protocol, 64),
            }
          : undefined,
      }),
      // SAFETY: stdin for a running terminal and network grants are not commands a rule may remember.
      action:
        params.command && params.kind !== "writeStdin" && !params.networkApprovalContext
          ? { kind: "command", command: params.command }
          : undefined,
    },
    native: { kind: "decision" },
  };
}

const mappers = new Map<
  string,
  (
    params: Params,
    changedPaths: (itemId: string) => readonly string[],
  ) => Option.Option<MappedApproval>
>([
  ["item/commandExecution/requestApproval", (params) => Option.map(decodeCommand(params), command)],
  [
    "item/fileChange/requestApproval",
    (params, changedPaths) =>
      Option.map(decodeFileChange(params), (change) => fileChange(change, changedPaths)),
  ],
  ["item/tool/requestUserInput", (params) => Option.map(decodeQuestions(params), questions)],
]);

export function mapApproval(
  method: string,
  params: Params,
  changedPaths: (itemId: string) => readonly string[],
): Option.Option<MappedApproval> {
  return mappers.get(method)?.(params, changedPaths) ?? Option.none();
}

export function approvalReply(native: NativeApproval, decision: AgentApprovalDecision): Json {
  if (native.kind === "decision") {
    const answer: ApprovalDecision =
      decision.decision === "allow" ? "accept" : decision.interrupt ? "cancel" : "decline";

    return { decision: answer };
  }

  // SAFETY: a null-prototype map keeps native ids like `__proto__` as own keys.
  const answers: Record<string, { answers: string[] }> = Object.create(null);

  if (decision.decision === "allow" && !decision.interrupt)
    for (const [text, id] of native.ids) {
      const answer =
        decision.answers && Object.hasOwn(decision.answers, text)
          ? decision.answers[text]?.trim()
          : undefined;

      if (answer) answers[id] = { answers: [answer] };
    }

  return { answers };
}

export const closedApproval: AgentApprovalDecision = {
  decision: "deny",
  message: "This request was interrupted.",
  interrupt: true,
};
