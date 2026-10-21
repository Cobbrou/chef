import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createConnection } from "node:net";
import { hostname, tmpdir } from "node:os";
import path from "node:path";

import { decodeResponse, protocolVersion, type Reply } from "@chef/protocol";
import WebSocket from "ws";

const daemonEntry = process.argv[2]!;

function startDaemon(dataDir: string, environment: NodeJS.ProcessEnv): ChildProcess {
  return spawn(process.execPath, [daemonEntry], {
    stdio: "ignore",
    env: {
      ...environment,
      CHEF_DATA_DIR: dataDir,
      CHEF_PROJECTS_DIR: path.join(dataDir, "projects"),
    },
  });
}

async function stopDaemon(daemon: ChildProcess): Promise<void> {
  if (daemon.exitCode !== null || daemon.signalCode !== null) return;
  const exited = once(daemon, "exit");
  daemon.kill("SIGTERM");
  await exited;
}

function open(socketPath: string): Promise<WebSocket> {
  const { promise, resolve, reject } = Promise.withResolvers<WebSocket>();
  const client = new WebSocket("ws://localhost/", {
    createConnection: () => createConnection(socketPath),
  });

  client.once("open", () => resolve(client));
  client.once("error", reject);

  return promise;
}

async function connect(daemon: ChildProcess, socketPath: string): Promise<WebSocket> {
  const deadline = Date.now() + 20_000;

  for (;;) {
    try {
      return await open(socketPath);
    } catch (error) {
      if (daemon.exitCode !== null) throw new Error(`The daemon exited with ${daemon.exitCode}`);
      if (Date.now() > deadline) throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
    }
  }
}

let next = 0;

function request(client: WebSocket, command: unknown): Promise<Reply> {
  const id = `request-${++next}`;
  const { promise, resolve, reject } = Promise.withResolvers<Reply>();
  const onMessage = (data: WebSocket.RawData) => {
    const response = decodeResponse(JSON.parse(data.toString()));

    if (!("id" in response) || response.id !== id) return;
    client.off("message", onMessage);
    resolve(response as Reply);
  };

  client.on("message", onMessage);
  client.once("close", () => reject(new Error("The daemon closed the connection")));
  client.send(JSON.stringify({ id, command }));

  return promise;
}

const desktopHello = {
  type: "hello",
  protocolVersion,
  client: { kind: "desktop", version: "0.0.0" },
};

const dataDir = await mkdtemp(path.join(tmpdir(), "chef-hello-"));
const socketPath = path.join(dataDir, "daemon.sock");

try {
  const environment = { ...process.env };
  delete environment.CHEF_DAEMON_MANAGED;
  const unmanaged = startDaemon(dataDir, environment);
  let environmentId: string;

  try {
    const legacy = await connect(unmanaged, socketPath);
    const legacySnapshot = await request(legacy, { type: "snapshot" });
    assert.equal(legacySnapshot.type, "snapshot", "a client without hello still gets a snapshot");
    legacy.close();

    const client = await connect(unmanaged, socketPath);
    const hello = await request(client, desktopHello);
    assert.equal(hello.type, "hello");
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
    environmentId = hello.environmentId;

    const afterHello = await request(client, { type: "snapshot" });
    assert.equal(afterHello.type, "snapshot", "commands keep working after hello");

    const future = await request(client, { ...desktopHello, protocolVersion: protocolVersion + 1 });
    assert.equal(future.type, "hello", "the daemon answers so the client can refuse the mismatch");
    assert.equal(future.protocolVersion, protocolVersion);

    const malformed = await request(client, { type: "hello", protocolVersion });
    assert.equal(malformed.type, "error", "a hello without its client is rejected");
    client.close();
  } finally {
    await stopDaemon(unmanaged);
  }

  const managed = startDaemon(dataDir, { ...environment, CHEF_DAEMON_MANAGED: "1" });

  try {
    const client = await connect(managed, socketPath);
    const hello = await request(client, desktopHello);
    assert.equal(hello.type, "hello");
    assert.equal(hello.managed, true, "a supervised daemon says it is managed");
    assert.equal(hello.environmentId, environmentId, "the environment id survives a restart");
    client.close();
  } finally {
    await stopDaemon(managed);
  }

  console.log("The daemon answered hello and kept serving clients that skip it.");
} finally {
  await rm(dataDir, { recursive: true, force: true });
}
