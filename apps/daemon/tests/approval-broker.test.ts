/// <reference types="bun-types" />

import { afterEach, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { type ApprovalRule, defaultThreadLayout, type Thread } from "@chef/domain";

import type { AgentApprovalRequest } from "../src/agents";
import type { ApprovalScope } from "../src/approval-rules";
import { ApprovalBroker, type ApprovalRun } from "../src/conversations/ApprovalBroker";
import type { EventBody } from "../src/conversations/EventProjector";

interface TestRun extends ApprovalRun<TestRun> {
  children: Map<string, TestRun>;
}

let directory: string;
let workspace: string;

beforeEach(async () => {
  directory = await realpath(await mkdtemp(path.join(tmpdir(), "chef-approvals-")));
  workspace = path.join(directory, "repo");
  await mkdir(workspace);
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function thread(approvalMode: Thread["approvalMode"]): Thread {
  return {
    id: randomUUID(),
    projectId: randomUUID(),
    harnessId: "claude-code",
    agentAccountId: null,
    model: null,
    effort: null,
    fastMode: false,
    approvalMode,
    planMode: false,
    name: "Approvals",
    mode: "checkout",
    workspaces: [],
    layout: defaultThreadLayout,
    lastActivityAt: new Date(0).toISOString(),
    lastReadAt: null,
    archivedAt: null,
  };
}

function harness(approvalMode: Thread["approvalMode"]) {
  const rules = new Map<string, ApprovalRule[]>();
  const emitted: EventBody[] = [];
  const root: TestRun = {
    id: randomUUID(),
    thread: thread(approvalMode),
    controller: new AbortController(),
    approvals: new Map(),
    children: new Map(),
    ended: false,
  };

  const broker = new ApprovalBroker<TestRun>({
    database: {
      approvalRules: async (repositoryId) => rules.get(repositoryId) ?? [],
      addApprovalRule: async (repositoryId, rule) => {
        rules.set(repositoryId, [...(rules.get(repositoryId) ?? []), rule]);
      },
      setThreadPlanMode: async () => true,
    },
    run: (threadId) => (threadId === root.thread.id ? root : undefined),
    emit: async (_run, events) => {
      emitted.push(...events);
    },
    snapshotChanged: async () => {},
  });

  const requested = async (count = 1): Promise<string[]> => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const ids = emitted.flatMap((event) =>
        event.type === "approval-requested" ? [event.approvalId] : [],
      );

      if (ids.length >= count) return ids;
      await new Promise((resolve) => setTimeout(resolve, 1));
    }

    throw new Error("No approval was requested.");
  };

  return { root, broker, rules, emitted, requested };
}

function scope(): ApprovalScope {
  return {
    cwd: workspace,
    workspaces: [{ repositoryId: "repo", repositoryName: "Repo", workspacePath: workspace }],
  };
}

function request(overrides: Partial<AgentApprovalRequest> = {}): AgentApprovalRequest {
  return {
    toolName: "Bash",
    input: "git status",
    action: { kind: "command", command: "git status" },
    signal: new AbortController().signal,
    ...overrides,
  };
}

test("auto mode allows actions without asking", async () => {
  const { root, broker, emitted } = harness("auto");
  const approve = broker.permission(root, scope());

  expect(await approve(request())).toEqual({ decision: "allow" });
  expect(
    await approve(
      request({
        toolName: "Edit",
        action: { kind: "file-edit", path: path.join(workspace, "a.ts") },
      }),
    ),
  ).toEqual({ decision: "allow" });

  expect(emitted).toEqual([]);
});

test("auto mode still asks for questions and plans", async () => {
  const { root, broker, requested } = harness("auto");
  const approve = broker.permission(root, scope());
  const question = { question: "Which?", header: "Pick", options: [], multiSelect: false };

  const asked = approve(request({ toolName: "AskUserQuestion", questions: [question] }));
  const [questionId] = await requested();

  const planned = approve(request({ toolName: "ExitPlanMode", plan: "Do it" }));
  const [, planId] = await requested(2);

  await broker.respond(root.thread.id, questionId!, "allow", { "Which?": "This" });
  await broker.respond(root.thread.id, planId!, "deny");

  expect(await asked).toEqual({ decision: "allow", answers: { "Which?": "This" } });
  expect((await planned).decision).toBe("deny");
  expect(root.approvals.size).toBe(0);
});

test("respond resolves the pending approval and remembers an always allow", async () => {
  const { root, broker, rules, emitted, requested } = harness("ask");
  const approve = broker.permission(root, scope());

  const first = approve(request());
  const [approvalId] = await requested();

  expect(emitted[0]).toMatchObject({ type: "approval-requested", alwaysAllow: {} });

  await broker.respond(root.thread.id, approvalId!, "allow", undefined, "always");

  expect(await first).toEqual({ decision: "allow", answers: undefined });
  expect(rules.get("repo")).toHaveLength(1);
  expect(emitted).toContainEqual({ type: "approval-resolved", approvalId, decision: "allow" });
  expect(await approve(request())).toEqual({ decision: "allow" });

  await expect(broker.respond(root.thread.id, approvalId!, "allow")).rejects.toThrow(
    "can no longer be answered",
  );
});

test("an aborted run denies its pending approval", async () => {
  const { root, broker, requested } = harness("ask");
  const pending = broker.permission(root, scope())(request());

  await requested();
  root.controller.abort();

  expect(await pending).toEqual({
    decision: "deny",
    message: "This request was interrupted.",
    interrupt: true,
  });

  expect(await broker.permission(root, scope())(request())).toMatchObject({
    decision: "deny",
    interrupt: true,
  });
});
