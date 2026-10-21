/// <reference types="bun-types" />

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, copyFile, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { AgentAccount, CustomAcpAgent } from "@chef/domain";
import { Cause, Effect, Exit, Option, Result, Stream } from "effect";

import {
  customAcpAgentDriver,
  customAcpDriver,
  validateCustomAcpAgent,
} from "../src/engines/acp/CustomAcpAgent";
import { EngineTurnFailed, type EngineEvent } from "../src/engines/Engine";
import { clearDetectionCache } from "../src/engines/EngineDetect";
import { EngineCrashed } from "../src/engines/EngineProcess";
import { EngineRegistry } from "../src/engines/EngineRegistry";

const agent = fileURLToPath(new URL("./fixtures/fake-acp-agent.mjs", import.meta.url));
const secret = "sk-test-0123456789abcdef";

let directory: string;
let installed: string;
let logPath: string;

beforeEach(async () => {
  clearDetectionCache();
  directory = await realpath(await mkdtemp(path.join(tmpdir(), "chef-custom-acp-")));
  logPath = path.join(directory, "agent.jsonl");
  installed = path.join(directory, "gemini");
  await copyFile(agent, installed);
  await chmod(installed, 0o700);
});

afterEach(async () => {
  clearDetectionCache();
  await rm(directory, { recursive: true, force: true });
});

const account: AgentAccount = {
  id: crypto.randomUUID(),
  harnessId: "custom-acp",
  name: "Gemini",
  enabled: true,
  configDirectory: null,
};

const definition = (overrides: Partial<CustomAcpAgent> = {}): CustomAcpAgent => ({
  command: installed,
  args: ["acp"],
  env: { FAKE_ACP_NO_VERSION: "1", FAKE_ACP_SECRET: secret },
  ...overrides,
});

// SAFETY: like AgentAccountManager, the custom env is merged over the daemon's environment.
const detect = (custom: CustomAcpAgent) =>
  customAcpAgentDriver(account, custom).accounts.detect(
    { ...process.env, CHEF_TEST_ACP_LOG: logPath, ...custom.env },
    null,
  );

const handshakes = async () =>
  (await readFile(logPath, "utf8").catch(() => ""))
    .split("\n")
    .filter((line) => line.includes('"method":"initialize"')).length;

describe("custom ACP agent definitions", () => {
  test("accept a command, arguments and env and trim the command", () => {
    expect(
      validateCustomAcpAgent({
        command: "  gemini ",
        args: ["--experimental-acp", ""],
        env: { GEMINI_API_KEY: secret, _private: "x" },
      }),
    ).toEqual(
      Result.succeed({
        command: "gemini",
        args: ["--experimental-acp", ""],
        env: { GEMINI_API_KEY: secret, _private: "x" },
      }),
    );
  });

  test("reject a blank command, bad or reserved env names and oversized input without quoting values", () => {
    const rejected = (input: Partial<Parameters<typeof validateCustomAcpAgent>[0]>) => {
      const result = validateCustomAcpAgent({ command: "gemini", args: [], env: {}, ...input });

      if (Result.isSuccess(result)) throw new Error("The definition was accepted.");

      return result.failure;
    };

    expect(rejected({ command: "   " })).toBe("Enter the command that starts the agent.");
    expect(rejected({ args: Array.from({ length: 65 }, () => "x") })).toMatch(/at most 64/);
    expect(rejected({ args: ["a\0b"] })).toMatch(/null character/);
    expect(rejected({ env: { "1KEY": secret } })).toMatch(/"1KEY" isn't a valid/);
    expect(rejected({ env: { "MY-KEY": secret } })).toMatch(/isn't a valid/);
    expect(rejected({ env: { PATH: "/bin" } })).toMatch(/Chef sets PATH/);
    expect(rejected({ env: { GIT_DIR: "/tmp" } })).toMatch(/GIT_ variables/);
    expect(rejected({ env: { CHEF_DATA_DIR: "/tmp" } })).toMatch(/reserved for Chef/);
    expect(rejected({ env: { KEY: `${secret}\0` } })).toBe(
      "The value of KEY can't contain a null character.",
    );

    expect(rejected({ env: { KEY: secret.repeat(2000) } })).toBe("The value of KEY is too long.");
  });
});

describe("custom ACP agent detection", () => {
  test("is routed through the shared custom-acp driver", () => {
    expect(EngineRegistry.find("custom-acp")).toBe(customAcpDriver);
  });

  test("accepts an agent without --version from its ACP handshake and names it after the account", async () => {
    expect(await detect(definition())).toEqual({
      id: "custom-acp",
      name: "Gemini",
      available: true,
      version: "fake-acp 1.0.0",
      message: null,
      executable: installed,
    });
  });

  test("keys the cached handshake by arguments and env, not only by binary", async () => {
    await detect(definition());
    await detect(definition());

    expect(await handshakes()).toBe(1);

    await detect(definition({ args: ["acp", "--load-session"] }));

    expect(await handshakes()).toBe(2);

    await detect(definition({ env: { ...definition().env, OTHER: "value" } }));

    expect(await handshakes()).toBe(3);

    const notAcp = await detect(definition({ args: ["serve"] }));

    expect(notAcp.available).toBe(false);
    expect(notAcp.message).toMatch(/Gemini didn't answer the ACP handshake.*exited with code 64/s);
  });

  test("reports a missing command and keeps env values out of a failed handshake", async () => {
    expect((await detect(definition({ command: path.join(directory, "nope") }))).message).toMatch(
      /Chef couldn.t find .*nope for Gemini\. Check the agent.s command/,
    );

    const leaked = await detect(definition({ args: ["acp", "--leak-env"] }));

    expect(leaked.available).toBe(false);
    expect(leaked.message).toContain("no ACP for [redacted]");
    expect(leaked.message).not.toContain(secret);
  });
});

describe("custom ACP agent sessions", () => {
  const run = (steps: readonly object[]) =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* customAcpDriver.openSession({
            executable: installed,
            environment: { ...process.env, ...definition().env, FAKE_ACP_GREETING: "bonjour" },
            launchArguments: ["acp"],
            workspace: { cwd: directory, additionalDirectories: [] },
            options: { model: null, effort: null, fastMode: false, autoCompactWindow: null },
            resume: Option.none(),
          });

          const events: EngineEvent[] = [];

          yield* session.startTurn({ prompt: JSON.stringify(steps) });

          const exit = yield* session.events.pipe(
            Stream.tap((event) => Effect.sync(() => events.push(event))),
            Stream.runDrain,
            Effect.exit,
          );

          return { events, exit };
        }),
      ),
    );

  const failure = (exit: Exit.Exit<void, unknown>) => {
    if (Exit.isSuccess(exit)) throw new Error("The turn succeeded.");

    const error = Cause.squash(exit.cause);

    return error instanceof EngineTurnFailed ? error.cause : error;
  };

  test("runs a turn with the definition's env and resumes as custom-acp", async () => {
    const { events, exit } = await run([{ echoEnv: "FAKE_ACP_GREETING" }]);

    expect(Exit.isSuccess(exit)).toBe(true);
    expect(events).toContainEqual({ type: "message.delta", text: "FAKE_ACP_GREETING=bonjour" });
    expect(events).toContainEqual({
      type: "session.ready",
      resumeToken: { engine: "custom-acp", value: "fake-session-1", cwd: directory },
    });
  });

  test("masks env values the agent echoes in an error or on stderr", async () => {
    const errored = failure((await run([{ errorLeakingEnv: "FAKE_ACP_SECRET" }])).exit);
    const crashed = failure((await run([{ leakEnv: "FAKE_ACP_SECRET" }])).exit);

    expect(errored).toMatchObject({ message: "Custom ACP agent: Bad key [redacted]" });
    expect(crashed).toBeInstanceOf(EngineCrashed);
    expect(crashed).toMatchObject({ exitCode: 5, stderrTail: "dumping [redacted]\n" });
    expect(String(crashed)).not.toContain(secret);
  });
});
