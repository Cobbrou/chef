import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

import type { HarnessStatus } from "@chef/domain";
import { Effect, Option, Schema } from "effect";

import { attempt, runPromise } from "./errors";

const execute = promisify(execFile);

const harnesses = [
  { id: "claude", name: "Claude Code" },
  { id: "codex", name: "Codex" },
  { id: "opencode", name: "OpenCode" },
  { id: "amp", name: "Amp" },
] as const;

const Authentication = Schema.Struct({ loggedIn: Schema.Boolean });
const AuthFailureOutput = Schema.Struct({ stdout: Schema.String });

export type DiscoveredHarness = HarnessStatus & { executable: string | null };

/** cmux wrappers are launch helpers, not evidence of an installed harness. */
export function discoverHarnesses(): Promise<DiscoveredHarness[]> {
  const home = homedir();
  const directories = [
    ...new Set([
      ...(process.env.PATH ?? "")
        .split(delimiter)
        .filter((entry) => entry && !entry.includes("cmux-cli-shims")),
      join(home, ".local/bin"),
      join(home, ".bun/bin"),
      join(home, ".cargo/bin"),
      join(home, ".npm-global/bin"),
      join(home, ".amp/bin"),
      join(home, ".opencode/bin"),
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/Applications/Codex.app/Contents/Resources",
      "/Applications/Codex.app/Contents/Resources/bin",
    ]),
  ];

  const environment = { ...process.env, PATH: directories.join(delimiter), NO_COLOR: "1" };

  return runPromise(
    Effect.forEach(
      harnesses,
      ({ id, name }) =>
        Effect.gen(function* () {
          let executable: string | null = null;
          let version: string | null = null;

          for (const directory of directories) {
            const installation = yield* attempt(async () => {
              const candidate = await realpath(
                join(directory, process.platform === "win32" ? `${id}.exe` : id),
              );

              await access(candidate, constants.X_OK);

              const { stdout } = await execute(candidate, ["--version"], {
                env: environment,
                timeout: 5000,
                maxBuffer: 64 * 1024,
              });

              return { candidate, version: stdout.trim().split(/\r?\n/)[0] };
            }).pipe(Effect.option);

            if (Option.isNone(installation) || !installation.value.version) continue;
            executable = installation.value.candidate;
            version = installation.value.version;

            break;
          }

          let authentication: HarnessStatus["authentication"] = "unknown";
          let message: string | null = executable
            ? null
            : `${name} is not installed in PATH or its usual local installation directories.`;

          if (id === "claude" && executable) {
            const output = yield* attempt(() =>
              execute(executable, ["auth", "status"], {
                env: environment,
                timeout: 10000,
                maxBuffer: 64 * 1024,
              }),
            ).pipe(
              Effect.map((result) => result.stdout),
              Effect.catchAll((cause) => {
                const failure = Schema.decodeUnknownOption(AuthFailureOutput)(cause);

                return Effect.succeed(Option.isSome(failure) ? failure.value.stdout : "");
              }),
            );

            const status = Schema.decodeUnknownOption(Schema.parseJson(Authentication))(output);

            if (Option.isSome(status)) {
              authentication = status.value.loggedIn ? "ready" : "required";

              if (!status.value.loggedIn)
                message =
                  "Claude Code is installed but not signed in. Run claude auth login in a terminal, then refresh harnesses.";
            }
          }

          // Availability describes an executable integration, not just an icon.
          if (executable && id !== "claude")
            message = `${name} is installed, but this Chef build has no conversation adapter for it. Use Claude Code or run this CLI in a terminal.`;

          return {
            id,
            name,
            available: executable !== null && id === "claude",
            version,
            authentication,
            message,
            executable,
          };
        }),
      { concurrency: "unbounded" },
    ),
  );
}

export function harnessStatus(harness: DiscoveredHarness): HarnessStatus {
  const { executable: _executable, ...status } = harness;

  return status;
}
