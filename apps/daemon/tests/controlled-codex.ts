import { chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Effect, Option, type Schema } from "effect";

import type { OpenSessionInput } from "../src/engines/Engine";
import { attempt, runPromise } from "../src/errors";

type Json = Schema.Json;

export interface LogEntry {
  readonly pid: number;
  readonly type: string;
  readonly method?: string;
  readonly id?: string | number;
  readonly args?: readonly string[];
  readonly params?: Schema.JsonObject;
  readonly result?: Schema.JsonObject;
  readonly error?: { readonly code: number; readonly message: string };
  readonly [key: string]: Json | undefined;
}

export interface ControlledCodex {
  readonly executable: string;
  readonly directory: string;
  readonly workspace: string;
  readonly home: string;
  readonly environment: (
    scenario: string,
    extra?: Readonly<Record<string, string>>,
  ) => Record<string, string | undefined>;
  readonly session: (
    scenario: string,
    overrides?: Partial<OpenSessionInput>,
    extra?: Readonly<Record<string, string>>,
  ) => OpenSessionInput;
  readonly log: () => Promise<LogEntry[]>;
}

export function withControlledCodex<T>(use: (codex: ControlledCodex) => Promise<T>): Promise<T> {
  return runPromise(
    Effect.acquireUseRelease(
      attempt(async () => realpath(await mkdtemp(path.join(tmpdir(), "chef-codex-engine-")))),
      (directory) =>
        attempt(async () => {
          const executable = path.join(directory, "bin", "codex");
          const workspace = path.join(directory, "workspace");
          const home = path.join(directory, "codex-home");
          const logFile = path.join(directory, "protocol.jsonl");
          const temporary = path.join(directory, "tmp");

          for (const created of [path.dirname(executable), workspace, home, temporary])
            await mkdir(created, { recursive: true });

          await copyFile(
            fileURLToPath(new URL("./fixtures/controlled-codex.mjs", import.meta.url)),
            executable,
          );

          await chmod(executable, 0o700);

          const environment = (scenario: string, extra: Readonly<Record<string, string>> = {}) => ({
            PATH: process.env.PATH,
            HOME: directory,
            TMPDIR: temporary,
            CODEX_HOME: home,
            CHEF_CODEX_FIXTURE_SCENARIO: scenario,
            CHEF_CODEX_FIXTURE_LOG: logFile,
            ...extra,
          });

          return use({
            executable,
            directory,
            workspace,
            home,
            environment,
            session: (scenario, overrides = {}, extra = {}) => ({
              executable,
              environment: environment(scenario, extra),
              launchArguments: [],
              workspace: { cwd: workspace, additionalDirectories: [] },
              options: { model: null, effort: null, fastMode: false, autoCompactWindow: null },
              resume: Option.none(),
              ...overrides,
            }),
            log: async () =>
              (await readFile(logFile, "utf8").catch(() => ""))
                .split("\n")
                .filter(Boolean)
                .map((line): LogEntry => JSON.parse(line)),
          });
        }),
      (directory) =>
        attempt(() => rm(directory, { recursive: true, force: true })).pipe(Effect.orDie),
    ),
  );
}
