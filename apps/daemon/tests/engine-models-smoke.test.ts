/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { AgentAccount, HarnessId } from "@chef/domain";
import { Effect, Option } from "effect";

import { clearDetectionCache } from "../src/engines/EngineDetect";
import { EngineRegistry } from "../src/engines/EngineRegistry";
import { attempt, runPromise } from "../src/errors";

// SAFETY: opt-in with CHEF_MODELS_SMOKE=1 with OMP_BIN, OPENCODE_BIN, PI_BIN, CODEX_BIN and/or CLAUDE_BIN pointing at real installs. Each engine runs on an empty HOME, so the owner's credentials are never read, except Claude, which keeps the owner's HOME because it only lists models of a signed-in install. Only listing and opening a session on a chosen model are exercised; no prompt is sent.
const enabled = process.env.CHEF_MODELS_SMOKE === "1";

const binaries = {
  omp: process.env.OMP_BIN,
  opencode: process.env.OPENCODE_BIN,
  pi: process.env.PI_BIN,
  codex: process.env.CODEX_BIN,
  claude: process.env.CLAUDE_BIN,
};

const dummyAnthropic = { ANTHROPIC_API_KEY: "sk-ant-dummy" };

function catalog(
  harnessId: HarnessId,
  binary: string,
  keys: Record<string, string> = {},
  choose = false,
) {
  if (harnessId === "claude") return listed(harnessId, binary, keys, choose, null);

  return runPromise(
    Effect.acquireUseRelease(
      attempt(() => mkdtemp(path.join(tmpdir(), "chef-models-smoke-"))),
      (home) => attempt(() => listed(harnessId, binary, keys, choose, home)),
      (home) => attempt(() => rm(home, { recursive: true, force: true })).pipe(Effect.orDie),
    ),
  );
}

async function listed(
  harnessId: HarnessId,
  binary: string,
  keys: Record<string, string>,
  choose: boolean,
  home: string | null,
) {
  clearDetectionCache();
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/(_API_KEY|_TOKEN)$/.test(key)),
  );

  const environment =
    home === null
      ? { ...process.env }
      : {
          ...inherited,
          ...keys,
          HOME: home,
          XDG_CONFIG_HOME: path.join(home, ".config"),
          XDG_DATA_HOME: path.join(home, ".local", "share"),
          XDG_CACHE_HOME: path.join(home, ".cache"),
          XDG_STATE_HOME: path.join(home, ".local", "state"),
          PI_CODING_AGENT_DIR: path.join(home, "pi"),
          PI_OFFLINE: "1",
        };

  const driver = EngineRegistry.find(harnessId)!;
  const account: AgentAccount = {
    id: crypto.randomUUID(),
    harnessId,
    name: driver.displayName,
    enabled: true,
    configDirectory: null,
  };

  const detected = await driver.accounts.detect(environment, binary);

  expect(detected.available, detected.message ?? undefined).toBe(true);

  const status = await driver.accounts.authStatus(account, environment, detected);
  const models = await driver.accounts.models({
    executable: detected.executable!,
    environment,
    cwd: home ?? tmpdir(),
    signal: new AbortController().signal,
  });

  console.log(
    `${harnessId}: ${status.authentication}/${status.authKind} "${status.message}" models=${models?.models.length ?? "none"} default=${models?.defaultModel ?? null} first=${models?.models
      .slice(0, 3)
      .map((model) => model.id)
      .join(",")}`,
  );

  const chosen = models?.models.find((model) => model.id !== models.defaultModel)?.id;

  if (choose && chosen && home) {
    const workspace = path.join(home, "workspace");
    await mkdir(workspace);

    // SAFETY: the session closes before any prompt, so only the model switch reaches the agent.
    await Effect.runPromise(
      Effect.scoped(
        driver.openSession({
          executable: detected.executable!,
          environment,
          launchArguments: [],
          workspace: { cwd: workspace, additionalDirectories: [] },
          options: { model: chosen, effort: null, fastMode: false, autoCompactWindow: null },
          resume: Option.none(),
        }),
      ),
    );

    console.log(`${harnessId}: opened a session on ${chosen}`);
  }

  return { status, models, chosen };
}

describe.skipIf(!enabled)("real engine model lists (CHEF_MODELS_SMOKE=1)", () => {
  test.skipIf(!binaries.omp)(
    "OMP with a provider key is ready, lists its models and opens a session on a chosen one",
    async () => {
      const { status, models, chosen } = await catalog("omp", binaries.omp!, dummyAnthropic, true);

      expect(status.authentication).toBe("ready");
      expect(models?.models.length).toBeGreaterThan(0);
      expect(models?.defaultModel).not.toBeNull();
      expect(chosen).toBeDefined();
    },
    120_000,
  );

  test.skipIf(!binaries.omp)(
    "OMP without credentials needs attention and lists no models",
    async () => {
      const { status, models } = await catalog("omp", binaries.omp!);

      expect(status.authentication).not.toBe("ready");
      expect(models).toBeNull();
    },
    120_000,
  );

  test.skipIf(!binaries.opencode)(
    "OpenCode over ACP lists its models and opens a session on a chosen one",
    async () => {
      const { status, models, chosen } = await catalog(
        "opencode-acp",
        binaries.opencode!,
        {},
        true,
      );

      expect(status.authentication).toBe("ready");
      expect(models?.models.length).toBeGreaterThan(0);
      expect(chosen).toBeDefined();
    },
    120_000,
  );

  test.skipIf(!binaries.opencode)(
    "native OpenCode lists its models",
    async () => {
      const { models } = await catalog("opencode", binaries.opencode!);

      expect(models?.models.length).toBeGreaterThan(0);
    },
    120_000,
  );

  test.skipIf(!binaries.pi)(
    "Pi with a provider key lists its models",
    async () => {
      const { status, models } = await catalog("pi", binaries.pi!, dummyAnthropic);

      expect(status.authentication).toBe("ready");
      expect(models?.models.length).toBeGreaterThan(0);
    },
    120_000,
  );

  test.skipIf(!binaries.codex)(
    "Codex lists its models over app-server model/list",
    async () => {
      const { models } = await catalog("codex", binaries.codex!);

      expect(models?.models.length).toBeGreaterThan(0);
      expect(models?.defaultModel).not.toBeNull();
    },
    120_000,
  );

  test.skipIf(!binaries.claude)(
    "a signed-in Claude Code lists its models",
    async () => {
      const { models } = await catalog("claude", binaries.claude!);

      expect(models?.models.length).toBeGreaterThan(0);
    },
    120_000,
  );
});
