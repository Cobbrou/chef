/// <reference types="bun-types" />

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, copyFile, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { AgentAccount } from "@chef/domain";
import { Cause, Duration, Effect, Exit, Option, Schema } from "effect";

import { acpDriver } from "../src/engines/acp/AcpDriver";
import { acpModelCatalog } from "../src/engines/acp/AcpModels";
import { acpPresets } from "../src/engines/acp/AcpPresets";
import { EngineProtocolError, type OpenSessionInput } from "../src/engines/Engine";
import { clearDetectionCache } from "../src/engines/EngineDetect";
import { EngineOptionUnsupported } from "../src/engines/EngineOptions";

const agent = fileURLToPath(new URL("./fixtures/fake-acp-agent.mjs", import.meta.url));

const driver = acpDriver(acpPresets.omp, {
  handshakeTimeout: Duration.seconds(5),
  sessionTimeout: Duration.seconds(5),
  probeReuse: Duration.zero,
});

const account: AgentAccount = {
  id: "00000000-0000-4000-8000-000000000001",
  harnessId: "omp",
  name: "OMP",
  enabled: true,
  configDirectory: null,
};

const decodeLogEntry = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      method: Schema.optional(Schema.String),
      params: Schema.optional(Schema.Unknown),
    }),
  ),
);

let directory: string;
let installed: string;
let logPath: string;

beforeEach(async () => {
  clearDetectionCache();
  directory = await realpath(await mkdtemp(path.join(tmpdir(), "chef-acp-models-")));
  logPath = path.join(directory, "agent.jsonl");
  installed = path.join(directory, "omp");
  await copyFile(agent, installed);
  await chmod(installed, 0o700);
});

afterEach(async () => {
  clearDetectionCache();
  await rm(directory, { recursive: true, force: true });
});

const environment = (flags: readonly string[]) => ({
  ...process.env,
  CHEF_TEST_ACP_LOG: logPath,
  CHEF_TEST_ACP_FLAGS: flags.join(" "),
});

async function sessionRequests() {
  const log = await readFile(logPath, "utf8");

  return log
    .trim()
    .split("\n")
    .map((line) => decodeLogEntry(line))
    .filter((entry) => entry.method?.startsWith("session/"));
}

async function probeAccount(flags: readonly string[]) {
  const env = environment(flags);
  const detected = await driver.accounts.detect(env, installed);
  const status = await driver.accounts.authStatus(account, env, detected);
  const models = await driver.accounts.models({
    executable: installed,
    environment: env,
    cwd: directory,
    signal: new AbortController().signal,
  });

  return { status, models };
}

const open = (flags: readonly string[], model: string | null, resume = false) => {
  const input: OpenSessionInput = {
    executable: installed,
    environment: environment(flags),
    launchArguments: [],
    workspace: { cwd: directory, additionalDirectories: [] },
    options: { model, effort: null, fastMode: false, autoCompactWindow: null },
    resume: resume ? Option.some({ engine: "omp", value: "fake-session-1" }) : Option.none(),
  };

  return Effect.runPromiseExit(Effect.scoped(driver.openSession(input)));
};

const failure = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined;

describe("ACP model catalog", () => {
  test("reads the model select of configOptions, flattening grouped options", () => {
    expect(
      acpModelCatalog({
        sessionId: "s",
        configOptions: [
          { id: "mode", category: "mode", type: "select", currentValue: "plan", options: [] },
          { id: "fast", category: "model_config", type: "boolean", currentValue: false },
          {
            id: "llm",
            name: "Model",
            category: "model",
            type: "select",
            currentValue: "b/two",
            options: [
              { value: "a/one", name: "One", description: "First" },
              { group: "b", name: "Provider B", options: [{ value: "b/two", name: "Two" }] },
              { value: "has space", name: "Not a model id" },
            ],
          },
        ],
      }),
    ).toEqual({
      models: [
        {
          id: "a/one",
          name: "One",
          description: "First",
          fastMode: false,
          reasoning: false,
          effortLevels: [],
        },
        {
          id: "b/two",
          name: "Two",
          description: "Provider B",
          fastMode: false,
          reasoning: false,
          effortLevels: [],
        },
      ],
      defaultModel: "b/two",
      selector: { method: "config-option", configId: "llm" },
    });
  });

  test("reads the unstable models state when no model config option exists", () => {
    const catalog = acpModelCatalog({
      sessionId: "s",
      configOptions: [
        { id: "mode", category: "mode", type: "select", currentValue: "x", options: [] },
      ],
      models: {
        currentModelId: "gone/model",
        availableModels: [{ modelId: "a/one", name: "One" }],
      },
    });

    expect(catalog?.models.map((model) => model.id)).toEqual(["a/one"]);
    expect(catalog?.defaultModel).toBeNull();
    expect(catalog?.selector).toEqual({ method: "set-model" });
  });

  test("is absent when the agent publishes no models", () => {
    expect(acpModelCatalog({ sessionId: "s" })).toBeNull();
    expect(
      acpModelCatalog({
        sessionId: "s",
        configOptions: [
          { id: "model", category: "model", type: "select", currentValue: "x", options: [] },
        ],
      }),
    ).toBeNull();
  });
});

describe("ACP account status and models", () => {
  test("an agent that opens a session with a model list is ready and lists it", async () => {
    for (const flag of ["--models-config", "--models-legacy"]) {
      const { status, models } = await probeAccount([flag]);

      expect(status).toMatchObject({ available: true, authentication: "ready", authKind: "other" });
      expect(status.message).toBe("Sign-in managed by OMP.");
      expect(models?.models.map((model) => model.id)).toEqual(["fake/alpha", "fake/beta"]);
      expect(models?.defaultModel).toBe("fake/alpha");
    }

    // SAFETY: the probe opens its session in a temporary directory, never in Chef's data or a Repository.
    const opened = (await sessionRequests()).filter((entry) => entry.method === "session/new");

    expect(opened.length).toBeGreaterThan(0);

    for (const entry of opened)
      expect(entry.params).toMatchObject({ cwd: expect.stringContaining("chef-acp-probe-") });
  });

  test("an agent that lists no models needs attention and reports no catalog", async () => {
    const { status, models } = await probeAccount([]);

    expect(status).toMatchObject({ available: true, authentication: "unknown" });
    expect(status.message).toMatch(/lists no models/);
    expect(models).toBeNull();
  });

  test("an agent that answers auth_required at session/new requires sign-in", async () => {
    const { status, models } = await probeAccount(["--auth-required"]);

    expect(status).toMatchObject({ available: true, authentication: "required" });
    expect(status.message).toMatch(/sign in/i);
    expect(models).toBeNull();
  });
});

describe("ACP model selection", () => {
  test("applies a chosen model through session/set_config_option", async () => {
    expect(Exit.isSuccess(await open(["--models-config"], "fake/beta"))).toBe(true);
    expect(
      (await sessionRequests()).map(({ method, params }) =>
        method === "session/set_config_option" ? { method, params } : { method },
      ),
    ).toEqual([
      { method: "session/new" },
      {
        method: "session/set_config_option",
        params: { sessionId: "fake-session-1", configId: "model", value: "fake/beta" },
      },
    ]);
  });

  test("applies a chosen model through session/set_model for the unstable models state", async () => {
    expect(Exit.isSuccess(await open(["--models-legacy"], "fake/beta"))).toBe(true);
    expect((await sessionRequests()).at(-1)).toEqual({
      method: "session/set_model",
      params: { sessionId: "fake-session-1", modelId: "fake/beta" },
    });
  });

  test("applies the model again when a session is resumed", async () => {
    expect(
      Exit.isSuccess(await open(["--models-config", "--load-session"], "fake/beta", true)),
    ).toBe(true);

    expect((await sessionRequests()).map((entry) => entry.method)).toEqual([
      "session/load",
      "session/set_config_option",
    ]);
  });

  test("keeps the agent's model without a request when it is already current or none is chosen", async () => {
    expect(Exit.isSuccess(await open(["--models-config"], "fake/alpha"))).toBe(true);
    expect(Exit.isSuccess(await open(["--models-config"], null))).toBe(true);
    expect((await sessionRequests()).map((entry) => entry.method)).toEqual([
      "session/new",
      "session/new",
    ]);
  });

  test("refuses a model the agent rejects or an agent without a model list", async () => {
    const rejected = failure(await open(["--models-config"], "fake/unknown"));

    expect(rejected).toBeInstanceOf(EngineProtocolError);
    expect(String(rejected)).toMatch(/couldn't switch to the model fake\/unknown.*Unknown model/);

    expect(failure(await open([], "fake/beta"))).toBeInstanceOf(EngineOptionUnsupported);
  });
});
