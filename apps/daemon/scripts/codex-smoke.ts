import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { AgentAccount } from "@chef/domain";
import { Cause, Effect, Exit, Option, Stream } from "effect";

import { codexDriver } from "../src/engines/codex/CodexDriver";
import { EngineTurnFailed, type EngineEvent } from "../src/engines/Engine";
import { attempt, runPromise } from "../src/errors";

const account: AgentAccount = {
  id: "00000000-0000-4000-8000-000000000000",
  harnessId: "codex",
  name: "Codex smoke",
  enabled: true,
  configDirectory: null,
};

const report = (step: string, json: string) => process.stdout.write(`${step}: ${json}\n`);

const outcome = (exit: Exit.Exit<void, Error>) => {
  if (Exit.isSuccess(exit)) return "succeeded";
  const error = Cause.squash(exit.cause);

  return error instanceof EngineTurnFailed
    ? `EngineTurnFailed: ${String(error.cause)}`
    : String(error);
};

const smoke = (root: string) =>
  attempt(async () => {
    const home = path.join(root, "home");
    const workspace = path.join(root, "workspace");

    // SAFETY: an isolated HOME and CODEX_HOME keep the smoke test away from the real Codex account and config.
    const environment = {
      PATH: process.env.PATH,
      HOME: home,
      CODEX_HOME: path.join(home, ".codex"),
      TMPDIR: root,
    };

    await mkdir(environment.CODEX_HOME, { recursive: true });
    await mkdir(workspace, { recursive: true });

    const detected = await codexDriver.accounts.detect(environment, process.argv[2] ?? null);

    report("detect", JSON.stringify(detected, null, 2));

    const executable = detected.executable;

    if (!executable) return;

    const probe = { executable, environment, cwd: root, signal: AbortSignal.timeout(30_000) };

    report(
      "authStatus",
      JSON.stringify(
        await codexDriver.accounts.authStatus(account, environment, detected),
        null,
        2,
      ),
    );

    const models = await codexDriver.accounts.models(probe);

    report(
      "models",
      JSON.stringify(
        {
          defaultModel: models?.defaultModel ?? null,
          ids: models?.models.map((model) => `${model.id} [${model.effortLevels.join(",")}]`) ?? [],
        },
        null,
        2,
      ),
    );

    report("usage", JSON.stringify(await codexDriver.accounts.usage(probe), null, 2));

    // SAFETY: a deliberately invalid key only gets the session past Chef's sign-in gate; Codex's own 401 then ends the turn.
    if (process.env.CHEF_CODEX_SMOKE_FAKE_KEY === "1") {
      const login = spawnSync(executable, ["login", "--with-api-key"], {
        env: environment,
        input: "sk-chef-smoke-invalid\n",
        encoding: "utf8",
      });

      report("fake API key login", JSON.stringify({ exitCode: login.status }, null, 2));
      report(
        "authStatus after",
        JSON.stringify(
          await codexDriver.accounts.authStatus(account, environment, detected),
          null,
          2,
        ),
      );
    }

    const events: EngineEvent["type"][] = [];
    const session = await Effect.runPromiseExit(
      Effect.scoped(
        Effect.gen(function* () {
          const opened = yield* codexDriver.openSession({
            executable,
            environment,
            launchArguments: [],
            workspace: { cwd: workspace, additionalDirectories: [] },
            options: { model: null, effort: null, fastMode: false, autoCompactWindow: null },
            resume: Option.none(),
          });

          report(
            "resumeToken",
            JSON.stringify(Option.getOrNull(yield* opened.resumeToken), null, 2),
          );

          yield* opened.startTurn({ prompt: "Reply with the single word OK." });
          yield* opened.events.pipe(
            Stream.runForEach((event) =>
              Effect.sync(() => {
                events.push(event.type);

                if (event.type === "usage.reported")
                  report("usage.reported", JSON.stringify(event.report, null, 2));
              }),
            ),
          );
        }),
      ).pipe(Effect.timeout("90 seconds")),
    );

    report("openSession + turn", JSON.stringify({ outcome: outcome(session), events }, null, 2));
  });

await runPromise(
  Effect.acquireUseRelease(
    attempt(async () => realpath(await mkdtemp(path.join(tmpdir(), "chef-codex-smoke-")))),
    smoke,
    (root) => attempt(() => rm(root, { recursive: true, force: true })).pipe(Effect.orDie),
  ),
);
