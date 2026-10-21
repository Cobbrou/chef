import { createHash, randomBytes } from "node:crypto";

import { Duration, Effect } from "effect";

import { EngineUnavailable } from "../Engine";
import { makeEngineProcessGroup, type EngineProcess } from "../EngineProcess";
import { makeSharedServers, type SharedServers } from "../EngineSharedServer";
import { request, type OpenCodeEndpoint } from "./OpenCodeClient";
import {
  OpenCodeHealth,
  supportedOpenCodeRange,
  supportsOpenCodeVersion,
} from "./OpenCodeProtocol";

export interface OpenCodeServerInput {
  readonly executable: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly launchArguments: readonly string[];
}

export interface OpenCodeServer extends OpenCodeEndpoint {
  readonly version: string;
}

export type OpenCodeServers = SharedServers<OpenCodeServerInput, OpenCodeServer>;

export interface OpenCodeServerTiming {
  readonly idle: Duration.Input;
  readonly startup: Duration.Input;
  readonly healthInterval: Duration.Input;
}

export const defaultServerTiming: OpenCodeServerTiming = {
  idle: "5 minutes",
  startup: "30 seconds",
  healthInterval: "30 seconds",
};

const username = "opencode";
const announcement = /opencode server listening on (https?:\/\/\S+)/;
const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function announcedUrl(output: string): string | null {
  const url = output.match(announcement)?.[1];

  if (!url) return null;

  const parsed = URL.parse(url);

  return parsed && loopbackHosts.has(parsed.hostname) ? parsed.origin : null;
}

// SAFETY: the key covers everything that changes which credentials and config the server reads, so two accounts never share a server; the hash keeps secrets out of memory dumps of the map.
export function serverKey(input: OpenCodeServerInput): string {
  const environment = Object.entries(input.environment)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

  return createHash("sha256")
    .update(JSON.stringify([input.executable, input.launchArguments, environment]))
    .digest("hex");
}

const unavailable = (message: string) => new EngineUnavailable({ message });

const listening = (engine: EngineProcess) =>
  Effect.callback<string, EngineUnavailable>((resume) => {
    let output = "";

    const read = (chunk: Buffer) => {
      output = (output + chunk.toString("utf8")).slice(-16384);
      const url = announcedUrl(output);

      if (url === null) return;
      engine.child.stdout.off("data", read);
      // SAFETY: the server keeps logging to stdout; an unread pipe would eventually block it.
      engine.child.stdout.resume();
      resume(Effect.succeed(url));
    };

    engine.child.stdout.on("data", read);

    return Effect.sync(() => engine.child.stdout.off("data", read));
  });

// SAFETY: a shared server outlives the Runs that use it and runs in its own process group, so the daemon's exit must take it down or it would keep serving with no owner.
const orphanGuard = (pid: number | undefined) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const stop = () =>
        Effect.runSync(
          Effect.ignore(
            Effect.try(() => {
              if (pid !== undefined)
                process.kill(process.platform === "win32" ? pid : -pid, "SIGTERM");
            }),
          ),
        );

      process.once("exit", stop);

      return stop;
    }),
    (stop) => Effect.sync(() => process.off("exit", stop)),
  );

// SAFETY: a SIGKILLed daemon runs no exit handler, but the kernel still closes its end of the wrapper's stdin; the watcher reads that EOF and takes the server's process group down. A plain sh pipe works the same on Linux and macOS, where prctl(PR_SET_PDEATHSIG) doesn't exist.
// SAFETY: the watcher uses only sh builtins (read, kill, wait), so a PATH without coreutils (a minimal service PATH, the e2e harness) doesn't make it see EOF at once and take the server down.
const parentWatch = [
  "exec 3<&0 </dev/null",
  '"$@" 3<&- &',
  "child=$!",
  "{ while IFS= read -r _ <&3; do :; done; kill -TERM 0; } >/dev/null 2>&1 &",
  'wait "$child"',
  "status=$?",
  "trap '' TERM",
  "kill -TERM 0",
  'exit "$status"',
].join("\n");

const launch = (executable: string, args: readonly string[]) =>
  process.platform === "win32"
    ? { command: executable, args }
    : { command: "/bin/sh", args: ["-c", parentWatch, "opencode-serve", executable, ...args] };

const startServer = (timing: OpenCodeServerTiming) => (input: OpenCodeServerInput) =>
  Effect.gen(function* () {
    const password = randomBytes(32).toString("base64url");
    const group = yield* makeEngineProcessGroup;
    const engine = group.spawn({
      ...launch(input.executable, [
        "serve",
        "--hostname",
        "127.0.0.1",
        "--port",
        "0",
        ...input.launchArguments,
      ]),
      environment: {
        ...input.environment,
        OPENCODE_SERVER_USERNAME: username,
        OPENCODE_SERVER_PASSWORD: password,
      },
      stripGitEnvironment: true,
      noColor: true,
    });

    if (process.platform === "win32") engine.child.stdin.end();
    yield* orphanGuard(engine.child.pid);

    const url = yield* listening(engine).pipe(
      Effect.raceFirst(
        engine.exit.pipe(
          Effect.flatMap(() =>
            Effect.fail(
              unavailable(
                `OpenCode stopped before its server started.${engine.stderrTail().trim() ? ` stderr: ${engine.stderrTail().trim()}` : ""}`,
              ),
            ),
          ),
        ),
      ),
      Effect.timeoutOrElse({
        duration: timing.startup,
        orElse: () =>
          Effect.fail(unavailable("OpenCode didn't announce its server on 127.0.0.1 in time.")),
      }),
    );

    const endpoint: OpenCodeEndpoint = {
      url,
      authorization: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
    };

    const health = yield* request(endpoint, OpenCodeHealth, { path: "/global/health" }).pipe(
      Effect.mapError(() => unavailable("The OpenCode server didn't answer its health check.")),
    );

    if (!supportsOpenCodeVersion(health.version))
      return yield* Effect.fail(
        new EngineUnavailable({
          message: `OpenCode ${health.version} isn't supported by this Chef build (supported: ${supportedOpenCodeRange}). Use the OpenCode (ACP) agent instead.`,
          reason: "unsupported-api",
          found: health.version,
          supported: supportedOpenCodeRange,
        }),
      );

    return { server: { ...endpoint, version: health.version }, exited: engine.exit };
  });

export const healthy = (server: OpenCodeEndpoint) =>
  request(server, OpenCodeHealth, { path: "/global/health", timeout: 5000 }).pipe(
    Effect.map((health) => health.healthy),
    Effect.orElseSucceed(() => false),
  );

export function makeOpenCodeServers(
  timing: OpenCodeServerTiming = defaultServerTiming,
): OpenCodeServers {
  return makeSharedServers({
    key: serverKey,
    start: startServer(timing),
    idle: timing.idle,
    healthcheck: { interval: timing.healthInterval, attempts: 2, check: healthy },
  });
}
