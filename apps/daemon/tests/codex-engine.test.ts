/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";
import { mkdir, readFile, rm, symlink } from "node:fs/promises";
import path from "node:path";

import type { AgentAccount } from "@chef/domain";
import { Cause, Effect, Exit, Option, Stream } from "effect";

import { runAgent } from "../src/agents";
import { codexAccounts } from "../src/engines/codex/CodexAccounts";
import { codexDriver } from "../src/engines/codex/CodexDriver";
import { incompatibleMessage } from "../src/engines/codex/CodexGuard";
import { unauthenticatedMessage } from "../src/engines/codex/CodexSession";
import {
  EngineProtocolError,
  EngineTurnFailed,
  EngineUnavailable,
  type EngineEvent,
  type EngineResponse,
  type EngineSession,
  type GenerationProgress,
  type OpenSessionInput,
} from "../src/engines/Engine";
import { clearDetectionCache } from "../src/engines/EngineDetect";
import { EngineCrashed } from "../src/engines/EngineProcess";
import { EngineRegistry } from "../src/engines/EngineRegistry";
import { processTable } from "../src/processes";
import { withControlledCodex, type ControlledCodex } from "./controlled-codex";

type ApprovalEvent = Extract<EngineEvent, { type: "approval.requested" }>;

const joiner = String.fromCodePoint(0x200d);
const lineSeparator = String.fromCodePoint(0x2028);

interface TurnOptions {
  readonly prompt?: string;
  readonly respond?: (event: ApprovalEvent) => Effect.Effect<EngineResponse, unknown> | undefined;
  readonly onEvent?: (event: EngineEvent, session: EngineSession) => Effect.Effect<void>;
}

const turn = (session: EngineSession, options: TurnOptions = {}) =>
  Effect.gen(function* () {
    const events: EngineEvent[] = [];

    yield* session.startTurn({ prompt: options.prompt ?? "Go" });

    const exit = yield* session.events.pipe(
      Stream.tap((event) =>
        Effect.gen(function* () {
          events.push(event);

          const response =
            event.type === "approval.requested" ? options.respond?.(event) : undefined;

          if (event.type === "approval.requested" && response)
            yield* Effect.forkDetach(session.respond(event.requestId, response));

          if (options.onEvent) yield* options.onEvent(event, session);
        }),
      ),
      Stream.runDrain,
      Effect.exit,
    );

    return { events, exit };
  });

const run = (input: OpenSessionInput, options: TurnOptions = {}) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const session = yield* codexDriver.openSession(input);
        const result = yield* turn(session, options);

        return { ...result, token: yield* session.resumeToken };
      }),
    ),
  );

const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined;

const turnCause = (exit: Exit.Exit<void, unknown>) => {
  const failure = failureOf(exit);

  return failure instanceof EngineTurnFailed ? failure.cause : failure;
};

const types = (events: readonly EngineEvent[]) => events.map((event) => event.type);

const texts = (events: readonly EngineEvent[]) =>
  events.flatMap((event) => (event.type === "message.delta" ? [event.text] : [])).join("");

const account = (configDirectory: string | null = null): AgentAccount => ({
  id: "6f1c5d8e-6d0b-4c1a-9a51-6d1f4c2b9e10",
  harnessId: "codex",
  name: "Codex",
  enabled: true,
  configDirectory,
});

const running = async (pid: number) =>
  (await processTable()).some((entry) => entry.pid === pid && !entry.state.startsWith("Z"));

async function detect(codex: ControlledCodex, extra: Record<string, string> = {}) {
  clearDetectionCache();

  return codexAccounts.detect(codex.environment("text", extra), codex.executable);
}

describe("Codex engine driver", () => {
  test("the registry resolves the Codex driver for codex accounts", async () => {
    expect(EngineRegistry.find("codex")).toBe(codexDriver);
    expect(await Effect.runPromise(EngineRegistry.get("codex"))).toBe(codexDriver);
  });

  test("detects the app-server contract and refuses a CLI without it", () =>
    withControlledCodex(async (codex) => {
      expect(await detect(codex)).toMatchObject({
        id: "codex",
        available: true,
        version: "codex-cli 0.163.0",
        message: null,
      });

      const legacy = await detect(codex, { CHEF_CODEX_FIXTURE_LEGACY: "1" });

      expect(legacy).toMatchObject({ available: false, message: incompatibleMessage });
      expect(legacy.executable).toBe(codex.executable);

      clearDetectionCache();

      expect(
        await codexAccounts.detect(codex.environment("text"), path.join(codex.directory, "none")),
      ).toMatchObject({ available: false, executable: null });
    }));

  test("reports native account states from account/read", () =>
    withControlledCodex(async (codex) => {
      const detected = await detect(codex);
      const states = [
        ["chatgpt-paid", "ready", "subscription", "fixture@example.invalid", "plus", null],
        ["chatgpt-free", "ready", "other", null, "free", "Billing unverified."],
        ["api-key", "ready", "api-key", null, null, "API key authentication; API billing applies."],
        ["bedrock", "ready", "other", null, null, "Billing unverified."],
        ["local", "ready", "other", null, null, "Billing unverified."],
        ["disconnected", "required", "unknown", null, null, expect.stringContaining("Sign in")],
      ] as const;

      for (const [
        provider,
        authentication,
        authKind,
        identity,
        subscriptionType,
        message,
      ] of states)
        expect(
          await codexAccounts.authStatus(
            account(),
            codex.environment("text", { CHEF_CODEX_FIXTURE_PROVIDER: provider }),
            detected,
          ),
        ).toEqual({
          agentAccountId: account().id,
          available: true,
          authentication,
          authKind,
          identity,
          subscriptionType,
          version: "codex-cli 0.163.0",
          message,
        });

      expect(
        await codexAccounts.authStatus(account(), codex.environment("account-error"), detected),
      ).toMatchObject({
        authentication: "unknown",
        authKind: "unknown",
        message: "Fixture account status unavailable.",
      });

      expect(
        await codexAccounts.authStatus(
          account(codex.directory),
          codex.environment("text", { CHEF_CODEX_FIXTURE_PROVIDER: "api-key" }),
          detected,
        ),
      ).toMatchObject({ authentication: "ready", authKind: "api-key" });

      const legacy = await detect(codex, { CHEF_CODEX_FIXTURE_LEGACY: "1" });

      expect(
        await codexAccounts.authStatus(account(), codex.environment("text"), legacy),
      ).toMatchObject({
        available: false,
        authentication: "unknown",
        message: incompatibleMessage,
      });
    }));

  test("signs in through codex login into the profile's CODEX_HOME", () =>
    withControlledCodex(async (codex) => {
      const profile = path.join(codex.directory, "profile");

      await mkdir(path.join(profile, "codex"), { recursive: true });

      const inherited = {
        ...codex.environment("text", { CHEF_CODEX_FIXTURE_PROVIDER: "disconnected" }),
        OPENAI_API_KEY: "sk-inherited",
      };

      const environment = await codexAccounts.profileEnvironment(profile, inherited);

      expect(environment).toMatchObject({ CODEX_HOME: path.join(profile, "codex") });
      expect(environment?.OPENAI_API_KEY).toBeUndefined();

      const detected = await detect(codex);
      const before = await codexAccounts.authStatus(account(profile), environment!, detected);

      expect(before).toMatchObject({ authentication: "required" });

      const target = codexAccounts.loginTarget(codex.executable, environment!);

      expect(target.arguments).toEqual(["login"]);
      expect(target.environment.CODEX_HOME).toBe(path.join(profile, "codex"));
      expect(
        Bun.spawnSync([target.executable, ...target.arguments], { env: target.environment })
          .exitCode,
      ).toBe(0);

      expect(
        await codexAccounts.authStatus(account(profile), environment!, detected),
      ).toMatchObject({
        authentication: "ready",
        authKind: "subscription",
        message: null,
      });

      await rm(path.join(profile, "codex"), { recursive: true });
      await symlink(codex.home, path.join(profile, "codex"));

      expect(await codexAccounts.profileEnvironment(profile, inherited)).toBeNull();
    }));

  test("lists models across pages with Chef's effort levels and reads quota windows", () =>
    withControlledCodex(async (codex) => {
      const probe = (provider: string) => ({
        executable: codex.executable,
        environment: codex.environment("text", { CHEF_CODEX_FIXTURE_PROVIDER: provider }),
        cwd: codex.directory,
        signal: new AbortController().signal,
      });

      expect(await codexAccounts.models(probe("chatgpt-paid"))).toEqual({
        defaultModel: "gpt-fixture",
        models: [
          {
            id: "gpt-fixture",
            name: "GPT Fixture",
            description: "Default fixture model",
            fastMode: false,
            reasoning: true,
            effortLevels: ["low", "high"],
          },
          {
            id: "gpt-fixture-mini",
            name: "GPT Fixture Mini",
            description: "Second page",
            fastMode: false,
            reasoning: false,
            effortLevels: [],
          },
        ],
      });

      expect(await codexAccounts.usage(probe("chatgpt-paid"))).toEqual({
        status: "available",
        subscriptionType: "plus",
        windows: [
          {
            id: "codex:primary",
            label: "5-hour",
            utilization: 42,
            resetsAt: new Date(1792570000 * 1000).toISOString(),
          },
          {
            id: "codex:secondary",
            label: "Weekly",
            utilization: 7,
            resetsAt: new Date(1793000000 * 1000).toISOString(),
          },
        ],
        message: null,
      });

      expect(await codexAccounts.usage(probe("api-key"))).toMatchObject({ status: "unavailable" });
    }));

  test("streams a turn as EngineEvents in wire order and keeps the thread id as resume token", () =>
    withControlledCodex(async (codex) => {
      const { events, exit, token } = await run(codex.session("text"));
      const threadId = Option.getOrThrow(token).value;

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(events).toEqual([
        { type: "session.ready", resumeToken: { engine: "codex", value: threadId } },
        { type: "turn.started" },
        { type: "generation.started", sessionId: threadId },
        { type: "reasoning.delta", text: "Thinking." },
        { type: "message.delta", text: "Hello \u{1F9D1}" },
        { type: "message.delta", text: `${joiner}\u{1F373} ${lineSeparator}` },
        { type: "message.delta", text: "café\nDone." },
        {
          type: "usage.reported",
          sessionId: threadId,
          report: {
            complete: true,
            costUsd: null,
            durationMs: 125,
            apiDurationMs: null,
            models: [
              {
                model: "gpt-fixture",
                costUsd: null,
                inputTokens: 1000,
                outputTokens: 300,
                cacheReadTokens: 200,
                cacheWriteTokens: 0,
              },
            ],
          },
        },
        { type: "turn.completed", structuredOutput: undefined },
      ]);

      const log = await codex.log();
      const spawned = log.find((entry) => entry.type === "spawn")!;
      const started = log.find((entry) => entry.method === "thread/start")!;
      const projects = spawned.args!.find((arg) => arg.startsWith("projects="))!;

      expect(spawned.args!.slice(0, 4)).toEqual([
        "app-server",
        "--listen",
        "stdio://",
        "--strict-config",
      ]);

      expect(projects).toContain(`${JSON.stringify(codex.workspace)}={trust_level="untrusted"}`);
      expect(spawned.cwd).not.toBe(codex.workspace);
      expect(started.params).toMatchObject({
        cwd: codex.workspace,
        approvalPolicy: "on-request",
        approvalsReviewer: "user",
        sandbox: "read-only",
        ephemeral: false,
        config: { "features.multi_agent": false, "agents.enabled": false },
      });

      expect(log.find((entry) => entry.method === "turn/start")!.params).toMatchObject({
        input: [{ type: "text", text: "Go", text_elements: [] }],
        sandboxPolicy: { type: "readOnly", networkAccess: false },
      });
    }));

  test("maps native tool items to tool activity and ignores private output", () =>
    withControlledCodex(async (codex) => {
      const { events } = await run(codex.session("activity"));

      expect(
        events.flatMap((event) => (event.type === "tool.updated" ? [event.activity] : [])),
      ).toEqual([
        {
          callId: "native-command",
          toolName: "commandExecution",
          status: "running",
          operation: { command: "printf 'fixture status'" },
        },
        {
          callId: "native-file",
          toolName: "fileChange",
          status: "running",
          operation: { path: path.join(codex.workspace, "activity.txt") },
        },
        {
          callId: "native-web",
          toolName: "webSearch",
          status: "running",
          operation: { pattern: "codex app-server" },
        },
        {
          callId: "native-command",
          toolName: "commandExecution",
          status: "completed",
          operation: { command: "printf 'fixture status'" },
        },
        {
          callId: "native-file",
          toolName: "fileChange",
          status: "failed",
          operation: { path: path.join(codex.workspace, "activity.txt") },
        },
        {
          callId: "native-web",
          toolName: "webSearch",
          status: "completed",
          operation: { pattern: "codex app-server" },
        },
        { callId: "native-collab", toolName: "spawnAgent", status: "running", operation: {} },
      ]);

      expect(JSON.stringify(events)).not.toContain("PRIVATE");
    }));

  test('round-trips approvals per JSON-RPC id, keeping 7 and "7" apart', () =>
    withControlledCodex(async (codex) => {
      const decisions: EngineResponse[] = [
        { decision: "allow" },
        { decision: "deny", message: "No." },
      ];

      const { events } = await run(codex.session("approvals"), {
        respond: () => Effect.succeed(decisions.shift()!),
      });

      const approvals = events.filter(
        (event): event is ApprovalEvent => event.type === "approval.requested",
      );

      expect(approvals.map(({ requestId }) => requestId)).toEqual(["number:7", "string:7"]);
      expect(
        approvals.map(({ request }) => [request.toolName, request.callId, request.action]),
      ).toEqual([
        [
          "commandExecution",
          "approved-command",
          { kind: "command", command: "git status --short" },
        ],
        [
          "fileChange",
          "edit",
          { kind: "file-edit", path: path.join(codex.workspace, "approved.txt") },
        ],
      ]);

      expect(JSON.parse(approvals[0]!.request.input)).toEqual({
        command: "git status --short",
        cwd: codex.workspace,
        reason: "Run the fixture command",
      });

      expect(texts(events)).toBe("Decisions: accept, decline");

      const replies = (await codex.log()).filter((entry) => entry.type === "reply");

      expect(replies.map(({ id, result }) => [id, result])).toEqual([
        [7, { decision: "accept" }],
        ["7", { decision: "decline" }],
      ]);
    }));

  test("a denied approval that interrupts answers cancel", () =>
    withControlledCodex(async (codex) => {
      await run(codex.session("approvals"), {
        respond: () => Effect.succeed({ decision: "deny", interrupt: true }),
      });

      const replies = (await codex.log()).filter((entry) => entry.type === "reply");

      expect(replies[0]?.result).toEqual({ decision: "cancel" });
    }));

  test("asks native questions with distinct labels and answers each native id", () =>
    withControlledCodex(async (codex) => {
      const { events } = await run(codex.session("questions"), {
        respond: (event) =>
          Effect.succeed({
            decision: "allow",
            answers: Object.fromEntries(
              (event.request.questions ?? []).map(({ question }, index) => [
                question,
                index === 0 ? "blue" : " secret-731 ",
              ]),
            ),
          }),
      });

      const approval = events.find(
        (event): event is ApprovalEvent => event.type === "approval.requested",
      )!;

      expect(approval.request.questions).toEqual([
        {
          question: "Route: Which value?",
          options: [
            { label: "blue", description: "Public route" },
            { label: "green", description: "Alternative route" },
          ],
          multiSelect: false,
        },
        { question: "Route: Which value? (2)", options: [], multiSelect: false },
      ]);

      const reply = (await codex.log()).find((entry) => entry.type === "reply")!;

      expect(reply.result).toEqual({
        answers: JSON.parse(
          '{"constructor":{"answers":["blue"]},"__proto__":{"answers":["secret-731"]}}',
        ),
      });

      expect(JSON.stringify(reply.result)).toBe(
        '{"answers":{"constructor":{"answers":["blue"]},"__proto__":{"answers":["secret-731"]}}}',
      );
    }));

  test("a withdrawn native request aborts its signal and is never answered", () =>
    withControlledCodex(async (codex) => {
      let aborted = false;
      const { exit } = await run(codex.session("withdrawal"), {
        respond: (event) =>
          Effect.callback<EngineResponse>((resume) => {
            const withdrawn = () => {
              aborted = true;
              resume(Effect.succeed({ decision: "allow" }));
            };

            if (event.request.signal.aborted) withdrawn();
            else event.request.signal.addEventListener("abort", withdrawn);
          }),
      });

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(aborted).toBe(true);
      expect((await codex.log()).filter((entry) => entry.type === "reply")).toEqual([]);
    }));

  test("refuses broad grants, elicitations, unknown and foreign server requests", () =>
    withControlledCodex(async (codex) => {
      const { events, exit } = await run(codex.session("unsupported"));

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(types(events)).not.toContain("approval.requested");
      expect((await codex.log()).find((entry) => entry.type === "unsupported")).toMatchObject({
        permissions: { permissions: {}, scope: "turn" },
        elicitation: { action: "decline", content: null, _meta: null },
        unknown: { code: -32601 },
        foreign: { code: -32602 },
      });
    }));

  test("interrupts a running turn through turn/interrupt and fails it with the reason", () =>
    withControlledCodex(async (codex) => {
      const reason = new Error("Stopped by the user.");
      const { events, exit } = await run(codex.session("hang"), {
        onEvent: (event, session) =>
          event.type === "message.delta" ? session.interrupt(reason) : Effect.void,
      });

      expect(texts(events)).toBe("Working");
      expect(turnCause(exit)).toBe(reason);
      expect((await codex.log()).some((entry) => entry.method === "turn/interrupt")).toBe(true);
    }));

  test(
    "kills a turn that ignores turn/interrupt",
    () =>
      withControlledCodex(async (codex) => {
        const reason = new Error("Stopped.");
        const { exit } = await run(codex.session("stubborn"), {
          onEvent: (event, session) =>
            event.type === "message.delta" ? session.interrupt(reason) : Effect.void,
        });

        expect(turnCause(exit)).toBe(reason);

        const pid = (await codex.log()).find((entry) => entry.type === "spawn")!.pid;

        expect(await running(pid)).toBe(false);
      }),
    20_000,
  );

  test("an interrupt before the turn starts fails it without starting native work", () =>
    withControlledCodex(async (codex) => {
      const reason = new Error("Cancelled early.");
      const outcome = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const session = yield* codexDriver.openSession(codex.session("text"));

            yield* session.interrupt(reason);

            return yield* turn(session);
          }),
        ),
      );

      expect(turnCause(outcome.exit)).toBe(reason);
      expect((await codex.log()).some((entry) => entry.method === "turn/start")).toBe(false);
    }));

  test("closing the session stops the app-server and its descendants", () =>
    withControlledCodex(async (codex) => {
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const session = yield* codexDriver.openSession(codex.session("descendant"));

            yield* session.startTurn({ prompt: "Go" });
            yield* session.events.pipe(
              Stream.takeUntil((event) => event.type === "message.delta"),
              Stream.runDrain,
            );
          }),
        ),
      );

      const log = await codex.log();
      const descendant = Number(log.find((entry) => entry.type === "descendant")!.pid);
      const server = log.find((entry) => entry.type === "spawn")!.pid;

      expect(await running(server)).toBe(false);
      expect(await running(descendant)).toBe(false);
    }));

  test("resumes a thread by its id and keeps its native memory", () =>
    withControlledCodex(async (codex) => {
      const first = await run(codex.session("remember"));
      const marker = texts(first.events).replace("Stored marker: ", "");
      const second = await run(codex.session("recall", { resume: first.token }));

      expect(texts(second.events)).toBe(`Recalled marker: ${marker}`);
      expect(second.token).toEqual(first.token);
      expect(
        (await codex.log()).find((entry) => entry.method === "thread/resume")!.params,
      ).toMatchObject({
        threadId: Option.getOrThrow(first.token).value,
        excludeTurns: true,
      });

      const missing = await Effect.runPromiseExit(
        Effect.scoped(
          codexDriver.openSession(
            codex.session("recall", {
              resume: Option.some({
                engine: "codex",
                value: "01a15d8d-0000-7000-8000-000000000000",
              }),
            }),
          ),
        ),
      );

      const failure = failureOf(missing);

      expect(failure).toBeInstanceOf(EngineProtocolError);
      expect(failure instanceof Error && failure.message).toStartWith(
        "Codex couldn't resume this conversation: no rollout found",
      );
    }));

  test("a crash mid-turn fails the turn with the exit code and stderr tail", () =>
    withControlledCodex(async (codex) => {
      const { events, exit } = await run(codex.session("crash"));
      const cause = turnCause(exit);

      expect(texts(events)).toBe("Before the crash.");
      expect(cause).toBeInstanceOf(EngineCrashed);
      expect(cause instanceof EngineCrashed && cause.exitCode).toBe(3);
      expect(cause instanceof Error && cause.message).toContain("fixture: simulated crash");
    }));

  test("a failed native turn reports Codex's error, not a retry notice", () =>
    withControlledCodex(async (codex) => {
      const cause = turnCause((await run(codex.session("failed"))).exit);

      expect(cause instanceof Error && cause.message).toBe("Fixture turn failed.");
    }));

  test("an unreadable or oversized line fails the turn as a protocol error", () =>
    withControlledCodex(async (codex) => {
      for (const scenario of ["malformed", "oversized"])
        expect(turnCause((await run(codex.session(scenario))).exit)).toBeInstanceOf(
          EngineProtocolError,
        );
    }));

  test("refuses to open a session without native authentication", () =>
    withControlledCodex(async (codex) => {
      const exit = await Effect.runPromiseExit(
        Effect.scoped(
          codexDriver.openSession(
            codex.session("text", {}, { CHEF_CODEX_FIXTURE_PROVIDER: "disconnected" }),
          ),
        ),
      );

      expect(failureOf(exit)).toEqual(new EngineUnavailable({ message: unauthenticatedMessage }));
    }));

  test("refuses a legacy managed config that trusts a guarded workspace", () =>
    withControlledCodex(async (codex) => {
      const exit = await Effect.runPromiseExit(
        Effect.scoped(
          codexDriver.openSession(
            codex.session("text", {}, { CHEF_CODEX_FIXTURE_MANAGED_TRUST: codex.workspace }),
          ),
        ),
      );

      expect(failureOf(exit)).toBeInstanceOf(EngineUnavailable);
      expect(String(failureOf(exit))).toContain("Legacy managed Codex configuration");
    }));

  test("runs several turns in one session, steers the running one and applies new options", () =>
    withControlledCodex(async (codex) => {
      const outcome = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const session = yield* codexDriver.openSession(codex.session("hang"));
            const first = yield* turn(session, {
              onEvent: (event, current) =>
                event.type === "message.delta" && event.text === "Working"
                  ? current.steer!({ prompt: "focus" }).pipe(Effect.orDie)
                  : Effect.void,
            });

            yield* session.setOptions!({ model: "gpt-fixture-mini", effort: "high" });

            const second = yield* turn(session, {
              onEvent: (event, current) =>
                event.type === "message.delta" ? current.interrupt("enough") : Effect.void,
            });

            return { first, second };
          }),
        ),
      );

      expect(Exit.isSuccess(outcome.first.exit)).toBe(true);
      expect(texts(outcome.first.events)).toBe("WorkingSteered: focus");
      expect(turnCause(outcome.second.exit)).toBe("enough");

      const starts = (await codex.log()).filter((entry) => entry.method === "turn/start");

      expect(starts.map((entry) => [entry.params!.model, entry.params!.effort])).toEqual([
        [undefined, undefined],
        ["gpt-fixture-mini", "high"],
      ]);
    }));

  test("generate() answers a structured request in an ephemeral, toolless thread", () =>
    withControlledCodex(async (codex) => {
      const progress: GenerationProgress[] = [];
      const schema = { type: "object", properties: { title: { type: "string" } } };
      const result = await Effect.runPromise(
        codexDriver.generate({
          kind: "title",
          executable: codex.executable,
          environment: codex.environment("structured"),
          launchArguments: [],
          workspace: { cwd: codex.workspace, additionalDirectories: [] },
          options: { model: null, effort: null, autoCompactWindow: null },
          prompt: "Name this.",
          systemPrompt: "You name things.",
          schema,
          tools: [],
          toolDenial: { message: "No tools." },
          progress: (event) => Effect.sync(() => progress.push(event)),
        }),
      );

      expect(result.structuredOutput).toEqual({ title: "Fixture title", branch: "fixture-branch" });
      expect(result.usage?.models[0]?.model).toBe("gpt-fixture");
      expect(progress.map((event) => event.type)).toEqual(["generation.started", "usage.reported"]);

      const log = await codex.log();

      expect(log.find((entry) => entry.method === "thread/start")!.params).toMatchObject({
        ephemeral: true,
        developerInstructions: "You name things.",
        config: { "features.shell_tool": false, web_search: "disabled" },
      });

      expect(log.find((entry) => entry.method === "turn/start")!.params!.outputSchema).toEqual(
        schema,
      );

      expect(
        await readFile(path.join(codex.home, "threads", `${result.sessionId}.json`)).catch(
          () => null,
        ),
      ).toBeNull();
    }));

  test("runAgent stops a Codex turn when its signal aborts", () =>
    withControlledCodex(async (codex) => {
      const controller = new AbortController();
      const reason = new Error("The run was stopped.");
      const outcome = await runAgent({
        harnessId: "codex",
        executable: codex.executable,
        environment: codex.environment("hang"),
        model: null,
        effort: null,
        fastMode: false,
        launchArguments: [],
        autoCompactWindow: null,
        prompt: "Go",
        cwd: codex.workspace,
        directories: [],
        resume: null,
        signal: controller.signal,
        onText: async () => controller.abort(reason),
        onApproval: async () => ({ decision: "deny" }),
      }).catch((cause: unknown) => cause);

      expect(outcome).toBe(reason);
      expect((await codex.log()).some((entry) => entry.method === "turn/interrupt")).toBe(true);
    }));

  test("runAgent drives a Codex thread through the registry", () =>
    withControlledCodex(async (codex) => {
      const sessions: string[] = [];
      let text = "";

      await runAgent({
        harnessId: "codex",
        executable: codex.executable,
        environment: codex.environment("text"),
        model: null,
        effort: null,
        fastMode: false,
        launchArguments: [],
        autoCompactWindow: null,
        prompt: "Go",
        cwd: codex.workspace,
        directories: [],
        resume: null,
        signal: new AbortController().signal,
        onSession: async (id) => {
          sessions.push(id);
        },
        onText: async (delta) => {
          text += delta;
        },
        onApproval: async () => ({ decision: "deny" }),
      });

      expect(text).toBe(`Hello \u{1F9D1}${joiner}\u{1F373} ${lineSeparator}café\nDone.`);
      expect(sessions).toHaveLength(1);
    }));
});
