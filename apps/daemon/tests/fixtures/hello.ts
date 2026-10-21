import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createConnection } from "node:net";
import { hostname, tmpdir } from "node:os";
import path from "node:path";

import { type Command, decodeResponse, protocolVersion, type Response } from "@chef/protocol";
import { Effect, Option, Schedule, Schema } from "effect";
import WebSocket from "ws";

type Sent = Command | { readonly type: "hello"; readonly protocolVersion: number };

const daemonEntry = process.argv[2]!;
const decodeId = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

async function stopDaemon(daemon: ChildProcess): Promise<void> {
  if (daemon.exitCode !== null || daemon.signalCode !== null) return;
  const exited = once(daemon, "exit");
  daemon.kill("SIGTERM");
  await exited;
}

const withDaemon = <A, E>(
  dataDir: string,
  environment: NodeJS.ProcessEnv,
  use: (client: () => Effect.Effect<WebSocket, Error>) => Effect.Effect<A, E>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      spawn(process.execPath, [daemonEntry], {
        stdio: "ignore",
        env: {
          ...environment,
          CHEF_DATA_DIR: dataDir,
          CHEF_PROJECTS_DIR: path.join(dataDir, "projects"),
        },
      }),
    ),
    (daemon) =>
      use(() =>
        Effect.tryPromise({
          try: () => open(path.join(dataDir, "daemon.sock")),
          catch: (cause) =>
            daemon.exitCode === null
              ? new Error("The daemon socket isn't ready", { cause })
              : new Error(`The daemon exited with ${daemon.exitCode}`),
        }).pipe(Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 200 })),
      ),
    (daemon) => Effect.promise(() => stopDaemon(daemon)),
  );

function open(socketPath: string): Promise<WebSocket> {
  const { promise, resolve, reject } = Promise.withResolvers<WebSocket>();
  const client = new WebSocket("ws://localhost/", {
    createConnection: () => createConnection(socketPath),
  });

  client.once("open", () => resolve(client));
  client.once("error", reject);

  return promise;
}

let next = 0;

function request(client: WebSocket, command: Sent): Effect.Effect<Response, Error> {
  return Effect.tryPromise({
    try: () => {
      const id = `request-${++next}`;
      const { promise, resolve, reject } = Promise.withResolvers<Response>();
      const onMessage = (data: WebSocket.RawData) => {
        const message = JSON.parse(data.toString());

        if (Option.getOrUndefined(decodeId(message))?.id !== id) return;
        client.off("message", onMessage);
        resolve(decodeResponse(message));
      };

      client.on("message", onMessage);
      client.once("close", () => reject(new Error("The daemon closed the connection")));
      client.send(JSON.stringify({ id, command }));

      return promise;
    },
    catch: (cause) => new Error("The request failed", { cause }),
  });
}

const desktopHello: Sent = {
  type: "hello",
  protocolVersion,
  client: { kind: "desktop", version: "0.0.0" },
};

const environment = { ...process.env };

delete environment.CHEF_DAEMON_MANAGED;

await Effect.runPromise(
  Effect.acquireUseRelease(
    Effect.promise(() => mkdtemp(path.join(tmpdir(), "chef-hello-"))),
    (dataDir) =>
      Effect.gen(function* () {
        const environmentId = yield* withDaemon(dataDir, environment, (connect) =>
          Effect.gen(function* () {
            const legacy = yield* connect();
            const legacySnapshot = yield* request(legacy, { type: "snapshot" });
            assert.ok(
              legacySnapshot.type === "snapshot",
              "a client without hello still gets a snapshot",
            );

            legacy.close();

            const client = yield* connect();
            const hello = yield* request(client, desktopHello);
            assert.ok(hello.type === "hello");
            assert.equal(hello.protocolVersion, protocolVersion);
            assert.equal(hello.environmentId, legacySnapshot.snapshot.machine.id);
            assert.deepEqual(hello.machine, {
              id: hello.environmentId,
              name: hostname(),
              platform: process.platform,
            });

            assert.equal(hello.managed, false);
            assert.deepEqual(hello.scopes, ["admin"], "the Unix socket is fully trusted");
            assert.equal(hello.capabilities["tcp-listener"], false);
            assert.equal(hello.capabilities["engine:claude"], true);
            assert.equal(typeof hello.capabilities["request-payload-limit"], "number");
            assert.match(hello.daemonVersion, /^\d+\.\d+\.\d+/);

            const afterHello = yield* request(client, { type: "snapshot" });
            assert.equal(afterHello.type, "snapshot", "commands keep working after hello");

            const future = yield* request(client, {
              ...desktopHello,
              protocolVersion: protocolVersion + 1,
            });

            assert.ok(
              future.type === "hello",
              "the daemon answers so the client can refuse the mismatch",
            );

            assert.equal(future.protocolVersion, protocolVersion);

            const malformed = yield* request(client, { type: "hello", protocolVersion });
            assert.equal(malformed.type, "error", "a hello without its client is rejected");
            client.close();

            return hello.environmentId;
          }),
        );

        yield* withDaemon(dataDir, { ...environment, CHEF_DAEMON_MANAGED: "1" }, (connect) =>
          Effect.gen(function* () {
            const client = yield* connect();
            const hello = yield* request(client, desktopHello);
            assert.ok(hello.type === "hello");
            assert.equal(hello.managed, true, "a supervised daemon says it is managed");
            assert.equal(
              hello.environmentId,
              environmentId,
              "the environment id survives a restart",
            );

            client.close();
          }),
        );
      }),
    (dataDir) => Effect.promise(() => rm(dataDir, { recursive: true, force: true })),
  ),
);

console.log("The daemon answered hello and kept serving clients that skip it.");
