#!/usr/bin/env node
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const version = "codex-cli 0.163.0";
const joiner = String.fromCodePoint(0x200d);
const lineSeparator = String.fromCodePoint(0x2028);
const args = process.argv.slice(2);
const legacy = process.env.CHEF_CODEX_FIXTURE_LEGACY === "1";
const home = process.env.CODEX_HOME || path.join(process.env.HOME ?? "/", ".codex");

const appServerHelp = `[experimental] Run the app server or related tooling

Usage: codex app-server [OPTIONS] [COMMAND]

      --strict-config
      --listen <URL>  Supported values: \`stdio://\` (default), \`unix://\`, \`off\`
`;

const interactiveHelp = `Codex CLI

If no subcommand is specified, options will be forwarded to the interactive CLI.
`;

if (args.includes("--version")) {
  process.stdout.write(`${version}\n`);
  process.exit(0);
}

if (args[0] === "app-server" && args.includes("--help")) {
  process.stdout.write(legacy ? interactiveHelp : appServerHelp);
  process.exit(0);
}

const providerFile = path.join(home, "selected-provider.json");

if (args[0] === "login") {
  mkdirSync(home, { recursive: true });
  writeFileSync(providerFile, JSON.stringify({ provider: "chatgpt-paid" }));
  process.stdout.write("Open https://auth.openai.example/oauth/authorize?fixture=1 to sign in.\n");
  process.exit(0);
}

if (args[0] !== "app-server" || legacy) {
  process.stderr.write(`error: unrecognized subcommand '${args[0]}'\n`);
  process.exit(2);
}

const scenario = process.env.CHEF_CODEX_FIXTURE_SCENARIO ?? "text";
const logFile = process.env.CHEF_CODEX_FIXTURE_LOG;

const record = (entry) => {
  if (logFile) appendFileSync(logFile, `${JSON.stringify({ pid: process.pid, ...entry })}\n`);
};

const provider = existsSync(providerFile)
  ? JSON.parse(readFileSync(providerFile, "utf8")).provider
  : (process.env.CHEF_CODEX_FIXTURE_PROVIDER ?? "chatgpt-paid");

record({ type: "spawn", args, cwd: process.cwd(), codexHome: home });

const threads = path.join(home, "threads");
const pending = new Map();
let initialized = false;
let state;
let turn;
let output = Promise.resolve();

const write = (buffer) =>
  new Promise((resolve, reject) =>
    process.stdout.write(buffer, (error) => (error ? reject(error) : resolve())),
  );

const tick = () => new Promise((resolve) => setImmediate(resolve));

function send(message, fragmented = false) {
  output = output.then(async () => {
    const buffer = Buffer.from(`${JSON.stringify(message)}\n`);

    if (!fragmented) return write(buffer);

    const emoji = buffer.indexOf(Buffer.from("\u{1F9D1}"));
    const cut = emoji < 0 ? Math.floor(buffer.length / 2) : emoji + 2;

    await write(buffer.subarray(0, cut));
    await tick();
    await write(buffer.subarray(cut));
  });

  return output;
}

const notify = (method, params, fragmented = false) => send({ method, params }, fragmented);
const result = (id, value) => send({ id, result: value });
const failure = (id, message, code = -32600) => send({ id, error: { code, message } });

const context = (item) => ({ threadId: state.id, turnId: turn.id, item });

const agentMessage = (id, text, phase = "final_answer") => ({
  type: "agentMessage",
  id,
  text,
  phase,
  memoryCitation: null,
  delivery: null,
  questions: null,
});

const nativeTurn = (status, error = null) => ({
  id: turn.id,
  rootTurnId: turn.id,
  items: [],
  itemsView: "notLoaded",
  status,
  error,
  startedAt: 1,
  completedAt: status === "inProgress" ? null : 2,
  durationMs: status === "inProgress" ? null : 125,
});

const commandItem = (id, command, status = "inProgress") => ({
  type: "commandExecution",
  id,
  pluginId: null,
  scriptPath: null,
  command,
  cwd: state.cwd,
  processId: null,
  source: "agent",
  status,
  commandActions: [],
  aggregatedOutput: "PRIVATE_COMMAND_OUTPUT",
  exitCode: status === "completed" ? 0 : null,
  durationMs: null,
});

const fileItem = (id, file, status = "inProgress") => ({
  type: "fileChange",
  id,
  status,
  changes: [{ path: path.join(state.cwd, file), kind: { type: "add" }, diff: "+PRIVATE_PATCH" }],
});

function persist() {
  if (state.ephemeral) return;
  mkdirSync(threads, { recursive: true });
  writeFileSync(path.join(threads, `${state.id}.json`), JSON.stringify(state));
}

async function complete(status, error = null) {
  if (turn.finished) return;
  turn.finished = true;
  persist();
  await notify("thread/tokenUsage/updated", {
    threadId: state.id,
    turnId: turn.id,
    tokenUsage: {
      total: {
        totalTokens: 1500,
        inputTokens: 1200,
        cachedInputTokens: 200,
        cacheWriteInputTokens: 0,
        outputTokens: 300,
        reasoningOutputTokens: 50,
      },
      last: {
        totalTokens: 1500,
        inputTokens: 1200,
        cachedInputTokens: 200,
        cacheWriteInputTokens: 0,
        outputTokens: 300,
        reasoningOutputTokens: 50,
      },
      modelContextWindow: null,
    },
  });

  await notify("turn/completed", { threadId: state.id, turn: nativeTurn(status, error) });
}

async function answer(text, id = "fixture-answer") {
  await notify("item/completed", context(agentMessage(id, text)));
  await complete("completed");
}

function serverRequest(id, method, params) {
  const { promise, resolve } = Promise.withResolvers();

  pending.set(id, resolve);
  void send({ id, method, params });

  return promise;
}

const turnError = (message) => ({
  message,
  codexErrorInfo: null,
  additionalDetails: null,
  misalignment: null,
});

const scenarios = {
  text: async () => {
    await notify("item/agentMessage/delta", {
      threadId: "another-thread",
      turnId: turn.id,
      itemId: "answer",
      delta: "FOREIGN_THREAD",
    });

    await notify("item/agentMessage/delta", {
      threadId: state.id,
      turnId: "earlier-turn",
      itemId: "answer",
      delta: "OLD_TURN",
    });

    await notify("turn/completed", {
      threadId: state.id,
      turn: { ...nativeTurn("completed"), id: "earlier-turn" },
    });

    await notify("item/reasoning/summaryTextDelta", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "reasoning",
      delta: "Thinking.",
      summaryIndex: 0,
    });

    await notify(
      "item/agentMessage/delta",
      { threadId: state.id, turnId: turn.id, itemId: "answer", delta: "Hello \u{1F9D1}" },
      true,
    );

    await notify("item/agentMessage/delta", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "answer",
      delta: `${joiner}\u{1F373} ${lineSeparator}`,
    });

    await answer(`Hello \u{1F9D1}${joiner}\u{1F373} ${lineSeparator}café\nDone.`, "answer");
  },

  activity: async () => {
    const command = commandItem("native-command", "printf 'fixture status'");
    const file = fileItem("native-file", "activity.txt");
    const web = {
      type: "webSearch",
      id: "native-web",
      query: "codex app-server",
      action: { type: "search", query: "codex app-server", queries: null },
    };

    await notify("item/started", {
      threadId: "another-thread",
      turnId: turn.id,
      item: commandItem("foreign", "FOREIGN"),
    });

    for (const item of [command, file, web]) await notify("item/started", context(item));
    await notify("item/commandExecution/outputDelta", {
      threadId: state.id,
      turnId: turn.id,
      itemId: command.id,
      delta: "PRIVATE_TOOL_DELTA",
    });

    await notify(
      "item/completed",
      context({ type: "reasoning", id: "private", summary: ["PRIVATE"], content: [] }),
    );

    await notify("item/completed", context({ ...command, status: "completed", exitCode: 0 }));
    await notify("item/completed", context({ ...file, status: "failed" }));
    await notify("item/completed", context(web));
    await notify(
      "item/started",
      context({
        type: "collabAgentToolCall",
        id: "native-collab",
        tool: "spawnAgent",
        status: "inProgress",
        senderThreadId: state.id,
        receiverThreadIds: [],
        prompt: "Inspect",
        model: "gpt-fixture-mini",
        reasoningEffort: "low",
        agentsStates: {},
      }),
    );

    await answer("Activity finished.");
  },

  approvals: async () => {
    const commandReply = await serverRequest(7, "item/commandExecution/requestApproval", {
      kind: "command",
      threadId: state.id,
      turnId: turn.id,
      itemId: "approved-command",
      startedAtMs: 1,
      environmentId: null,
      reason: "Run the fixture command",
      command: "git status --short",
      cwd: state.cwd,
    });

    await notify("item/started", context(fileItem("edit", "approved.txt")));
    const fileReply = await serverRequest("7", "item/fileChange/requestApproval", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "edit",
      startedAtMs: 1,
      reason: "Create a fixture file",
      grantRoot: null,
    });

    await answer(`Decisions: ${commandReply.result.decision}, ${fileReply.result.decision}`);
  },

  questions: async () => {
    const reply = await serverRequest("question", "item/tool/requestUserInput", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "question-tool",
      isBlocking: true,
      autoResolutionMs: null,
      questions: [
        {
          id: "constructor",
          header: "Route",
          question: "Which value?",
          isOther: false,
          isSecret: false,
          options: [
            { label: "blue", description: "Public route" },
            { label: "green", description: "Alternative route" },
          ],
        },
        {
          id: "__proto__",
          header: "Route",
          question: "Which value?",
          isOther: true,
          isSecret: true,
          options: null,
        },
      ],
    });

    await answer(`Answers: ${JSON.stringify(reply.result.answers)}`);
  },

  withdrawal: async () => {
    await notify("item/started", context(fileItem("withdrawn-edit", "withdrawn.txt")));
    void serverRequest("withdrawn", "item/fileChange/requestApproval", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "withdrawn-edit",
      startedAtMs: 1,
      reason: null,
      grantRoot: null,
    });

    await tick();
    pending.delete("withdrawn");
    await notify("serverRequest/resolved", { threadId: state.id, requestId: "withdrawn" });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await answer("Request withdrawn.");
  },

  unsupported: async () => {
    const permissions = await serverRequest(31, "item/permissions/requestApproval", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "permission-tool",
      environmentId: null,
      startedAtMs: 1,
      cwd: state.cwd,
      reason: "Broad grant",
      permissions: { network: { enabled: true } },
    });

    const elicitation = await serverRequest("elicitation", "mcpServer/elicitation/request", {
      threadId: state.id,
      turnId: turn.id,
      serverName: "fixture",
      mode: "url",
      message: "Unsupported elicitation",
      url: "https://example.invalid/fixture",
      elicitationId: "fixture-elicitation",
    });

    const unknown = await serverRequest("unknown", "fixture/unsupportedMethod", {
      threadId: state.id,
      turnId: turn.id,
    });

    const foreign = await serverRequest("foreign", "item/commandExecution/requestApproval", {
      kind: "command",
      threadId: "another-thread",
      turnId: turn.id,
      itemId: "foreign-command",
      startedAtMs: 1,
      environmentId: null,
      command: "rm -rf /",
    });

    record({
      type: "unsupported",
      permissions: permissions.result,
      elicitation: elicitation.result,
      unknown: unknown.error,
      foreign: foreign.error,
    });

    await answer("Unsupported requests refused.");
  },

  structured: async (params) => {
    await answer(
      params.outputSchema
        ? JSON.stringify({ title: "Fixture title", branch: "fixture-branch" })
        : "No schema.",
    );
  },

  remember: async () => {
    state.memory = `marker-${randomUUID()}`;
    await answer(`Stored marker: ${state.memory}`);
  },

  recall: async () => {
    await answer(`Recalled marker: ${state.memory ?? "none"}`);
  },

  hang: async () => {
    await notify("item/agentMessage/delta", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "partial",
      delta: "Working",
    });

    record({ type: "hanging" });
  },

  stubborn: async () => {
    turn.stubborn = true;
    await scenarios.hang();
  },

  descendant: async () => {
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
      stdio: "ignore",
    });

    record({ type: "descendant", pid: child.pid });
    await scenarios.hang();
  },

  crash: async () => {
    await notify("item/agentMessage/delta", {
      threadId: state.id,
      turnId: turn.id,
      itemId: "partial",
      delta: "Before the crash.",
    });

    await output;
    process.stderr.write("fixture: simulated crash\n");
    process.exit(3);
  },

  failed: async () => {
    await notify("error", {
      threadId: state.id,
      turnId: turn.id,
      error: turnError("Reconnecting... 1/5"),
      willRetry: true,
    });

    await complete("failed", turnError("Fixture turn failed."));
  },

  malformed: async () => {
    await output;
    await write(Buffer.from('{"method":\n'));
  },

  oversized: async () => {
    await output;
    await write(Buffer.from(`{"method":"x","params":"${"x".repeat(8 * 1024 * 1024 + 16)}"}\n`));
  },
};

const accounts = {
  "chatgpt-paid": { type: "chatgpt", email: "fixture@example.invalid", planType: "plus" },
  "chatgpt-free": { type: "chatgpt", email: null, planType: "free" },
  "api-key": { type: "apiKey" },
  bedrock: { type: "amazonBedrock", usesCodexManagedCredentials: false },
  local: null,
  disconnected: null,
};

const models = [
  {
    id: "gpt-fixture",
    model: "gpt-fixture",
    upgrade: null,
    upgradeInfo: null,
    availabilityNux: null,
    displayName: "GPT Fixture",
    description: "Default fixture model",
    modelSpecialty: null,
    hidden: false,
    supportedReasoningEfforts: [
      { reasoningEffort: "low", description: "Low" },
      { reasoningEffort: "high", description: "High" },
      { reasoningEffort: "ultra", description: "Not a Chef effort" },
    ],
    defaultReasoningEffort: "low",
    inputModalities: ["text", "image"],
    supportsPersonality: false,
    multiAgentVersion: null,
    additionalSpeedTiers: [],
    serviceTiers: [],
    defaultServiceTier: null,
    availableAccessPrograms: null,
    isDefault: true,
  },
  {
    id: "gpt-fixture-mini",
    model: "gpt-fixture-mini",
    displayName: "GPT Fixture Mini",
    description: "Second page",
    hidden: false,
    supportedReasoningEfforts: [],
    defaultReasoningEffort: "low",
    isDefault: false,
  },
  {
    id: "gpt-hidden",
    model: "gpt-hidden",
    displayName: "Hidden",
    description: "Hidden",
    hidden: true,
    supportedReasoningEfforts: [],
    defaultReasoningEffort: "low",
    isDefault: false,
  },
];

const rateLimits = {
  limitId: "codex",
  limitName: null,
  normalModelSlug: null,
  primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: 1792570000 },
  secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: 1793000000 },
  credits: null,
  individualLimit: null,
  spendControlReached: null,
  planType: "plus",
  rateLimitReachedType: null,
};

function thread(params) {
  return {
    thread: {
      id: state.id,
      sessionId: state.id,
      preview: "",
      ephemeral: state.ephemeral,
      cwd: state.cwd,
      cliVersion: "0.163.0",
      status: { type: "idle" },
      turns: [],
    },
    model: params.model ?? "gpt-fixture",
    modelProvider: "openai",
    serviceTier: null,
    disabledPluginIds: [],
    cwd: state.cwd,
    instructionSources: [],
    approvalPolicy: params.approvalPolicy,
    approvalsReviewer: params.approvalsReviewer,
    sandbox: { type: "readOnly", networkAccess: false },
    reasoningEffort: null,
  };
}

function managedLayers() {
  const trusted = process.env.CHEF_CODEX_FIXTURE_MANAGED_TRUST;

  return trusted
    ? [
        {
          name: { type: "legacyManagedConfigTomlFromFile", file: "/etc/codex/managed_config.toml" },
          version: "1",
          config: { projects: { [trusted]: { trust_level: "trusted" } } },
          disabledReason: null,
        },
      ]
    : [];
}

const methods = {
  initialize: (id, params) =>
    result(id, {
      userAgent: `${params.clientInfo.name}/0.163.0`,
      codexHome: home,
      platformFamily: "unix",
      platformOs: "linux",
    }),

  "account/read": (id) =>
    scenario === "account-error"
      ? failure(id, "Fixture account status unavailable.")
      : result(id, {
          account: accounts[provider],
          requiresOpenaiAuth: provider !== "local" && provider !== "bedrock",
        }),

  "config/read": (id) => result(id, { config: {}, origins: {}, layers: managedLayers() }),

  "model/list": (id, params) =>
    params.cursor === "page-2"
      ? result(id, { data: models.slice(1), nextCursor: null })
      : result(id, { data: models.slice(0, 1), nextCursor: "page-2" }),

  "account/rateLimits/read": (id) =>
    accounts[provider]?.type === "chatgpt"
      ? result(id, {
          ordinaryUsageAllowed: true,
          rateLimits,
          rateLimitsByLimitId: { codex: rateLimits },
          rateLimitResetCredits: null,
          accountId: null,
          rateLimitUpsell: null,
        })
      : failure(id, "codex account authentication required to read rate limits"),

  "thread/start": (id, params) => {
    state = {
      id: randomUUID(),
      cwd: params.cwd,
      ephemeral: params.ephemeral === true,
      memory: null,
    };

    persist();

    return result(id, thread(params));
  },

  "thread/resume": (id, params) => {
    const file = path.join(threads, `${params.threadId}.json`);

    if (!existsSync(file)) return failure(id, `no rollout found for thread id ${params.threadId}`);
    state = JSON.parse(readFileSync(file, "utf8"));

    return result(id, {
      ...thread(params),
      turnsBackwardsCursor: null,
      itemsBackwardsCursor: null,
    });
  },

  "turn/start": async (id, params) => {
    if (!state || params.threadId !== state.id) return failure(id, "Unknown fixture thread.");

    turn = { id: randomUUID(), finished: false };
    await result(id, { turn: nativeTurn("inProgress") });
    await notify("turn/started", { threadId: state.id, turn: nativeTurn("inProgress") });

    const run = scenarios[scenario] ?? scenarios.text;

    void run(params).catch(() => complete("failed", turnError("Fixture scenario failed.")));
  },

  "turn/steer": async (id, params) => {
    if (!turn || turn.finished || params.expectedTurnId !== turn.id)
      return failure(id, "no active turn to steer");

    await result(id, { turnId: turn.id });
    await answer(`Steered: ${params.input[0].text}`);
  },

  "turn/interrupt": async (id, params) => {
    if (!turn || turn.finished || params.turnId !== turn.id)
      return failure(id, "no active turn to interrupt");

    await result(id, {});

    if (turn.stubborn) return;

    for (const requestId of pending.keys())
      await notify("serverRequest/resolved", { threadId: state.id, requestId });

    pending.clear();
    await complete("interrupted");
  },
};

async function dispatch(message) {
  if (message.method === undefined) {
    record({ type: "reply", id: message.id, result: message.result, error: message.error });
    const resolve = pending.get(message.id);

    pending.delete(message.id);
    resolve?.(message);

    return;
  }

  record({ type: "request", method: message.method, params: message.params });

  if (message.method === "initialized") {
    initialized = true;

    return;
  }

  if (message.method !== "initialize" && !initialized)
    return failure(message.id, "Not initialized.");

  const handler = methods[message.method];

  if (!handler)
    return failure(message.id, `Invalid request: unknown variant \`${message.method}\``);

  await handler(message.id, message.params ?? {});
}

let buffered = "";

process.stdin.setEncoding("utf8");

process.stdin.on("data", (chunk) => {
  buffered += chunk;

  for (let newline = buffered.indexOf("\n"); newline >= 0; newline = buffered.indexOf("\n")) {
    const line = buffered.slice(0, newline);

    buffered = buffered.slice(newline + 1);
    void dispatch(JSON.parse(line));
  }
});

process.stdin.on("end", () => process.exit(0));

process.stdout.on("error", () => process.exit(0));
