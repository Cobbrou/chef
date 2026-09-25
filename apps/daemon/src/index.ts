import { chmod, lstat, mkdir, open, readFile, unlink } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { connect } from "node:net";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { openDatabase } from "@chef/database";
import { decodeRequest, Response } from "@chef/protocol";
import { Effect, Exit, Schema, Scope } from "effect";
import { initLogger, log } from "evlog";
import { WebSocketServer, type RawData } from "ws";
import { RepositoryError, withRepository } from "./projects";
import { listForgeRepositories, listTools, ToolError } from "./tools";
initLogger({ env: { service: "chef-daemon" } });

function reportError(action: string, error: unknown): void {
  const code = error instanceof Error && "code" in error ? String(error.code)
    : error instanceof Error ? error.name : "unknown";
  log.error({ action, error: code });
}

const isNodeError = (error: unknown, code: string): boolean =>
  error instanceof Error && "code" in error && error.code === code;


// The lock serializes stale-socket recovery across simultaneous desktop launches.
async function acquireLock(path: string): Promise<(() => Promise<void>) | null> {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const handle = await open(path, "wx", 0o600);
      try {
        await handle.writeFile(String(process.pid));
        const { dev, ino } = await handle.stat();
        return async () => {
          try {
            const current = await lstat(path);
            if (current.dev === dev && current.ino === ino) await unlink(path);
          } catch (error) {
            if (!isNodeError(error, "ENOENT")) throw error;
          }
        };
      } catch (error) {
        await unlink(path);
        throw error;
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (!isNodeError(error, "EEXIST")) throw error;
    }
    const existing = await lstat(path).catch((error: unknown) => {
      if (isNodeError(error, "ENOENT")) return null;
      throw error;
    });
    if (!existing) continue;
    if (!existing.isFile() || existing.isSymbolicLink()) throw new Error("Unsafe daemon lock file");
    const contents = await readFile(path, "utf8").catch((error: unknown) => {
      if (isNodeError(error, "ENOENT")) return "";
      throw error;
    });
    const pid = Number(contents);
    if (!contents || !Number.isSafeInteger(pid) || pid <= 0) {
      if (Date.now() - existing.mtimeMs > 2000) {
        const current = await lstat(path).catch((error: unknown) => {
          if (isNodeError(error, "ENOENT")) return null;
          throw error;
        });
        if (current && current.dev === existing.dev && current.ino === existing.ino) await unlink(path);
      } else {
        await delay(150); // The other process may still be writing its PID.
      }
      continue;
    }
    try {
      process.kill(pid, 0);
      return null; // Another daemon is alive or starting; do not touch its socket.
    } catch (error) {
      if (!isNodeError(error, "ESRCH")) throw error;
    }
    const current = await lstat(path).catch((error: unknown) => {
      if (isNodeError(error, "ENOENT")) return null;
      throw error;
    });
    if (current && current.dev === existing.dev && current.ino === existing.ino) await unlink(path);
  }
  throw new Error("Daemon lock was not released");
}

function socketIsLive(path: string): Promise<boolean> {
  const { promise, resolve, reject } = Promise.withResolvers<boolean>();
  const socket = connect(path);
  const finish = (error?: Error) => {
    socket.destroy();
    if (!error || isNodeError(error, "ECONNREFUSED") || isNodeError(error, "ENOENT")) {
      resolve(!error);
    } else {
      reject(error);
    }
  };
  socket.once("connect", () => finish());
  socket.once("error", finish);
  socket.setTimeout(1000, () => finish(new Error("Timed out probing daemon socket")));
  return promise;
}

async function recoverSocket(path: string): Promise<void> {
  const stat = await lstat(path).catch((error: unknown) => {
    if (isNodeError(error, "ENOENT")) return null;
    throw error;
  });
  if (!stat) return;
  if (!stat.isSocket()) throw new Error("Daemon socket path is not a socket");
  if (await socketIsLive(path)) throw new Error("Daemon socket is already in use");
  const current = await lstat(path);
  if (current.dev !== stat.dev || current.ino !== stat.ino) throw new Error("Daemon socket changed during startup");
  await unlink(path);
}

function listen(server: Server, path: string): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  server.once("error", reject);
  server.listen(path, () => {
    server.off("error", reject);
    resolve();
  });
  return promise;
}

function closeServer(server: Server): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  server.close((error) => error ? reject(error) : resolve());
  return promise;
}

async function start(): Promise<void> {
  process.umask(0o077);
  const dataDir = resolve(process.env.CHEF_DATA_DIR ?? join(process.env.HOME ?? process.cwd(), ".chef"));
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  await chmod(dataDir, 0o700);
  const socketPath = join(dataDir, "daemon.sock");
  const releaseLock = await acquireLock(join(dataDir, "daemon.lock"));
  if (!releaseLock) return;

  const scope = await Effect.runPromise(Scope.make());
  await Effect.runPromise(Scope.addFinalizer(scope, Effect.promise(releaseLock)));
  try {
    await recoverSocket(socketPath);
    const database = await openDatabase(join(dataDir, "chef.sqlite"));
    await Effect.runPromise(Scope.addFinalizer(scope, Effect.promise(() => database.close())));
    await chmod(join(dataDir, "chef.sqlite"), 0o600);
    const server = createServer();
    const sockets = new WebSocketServer({ server, maxPayload: 64 * 1024 });
    const shutdownController = new AbortController();
    const requests = new Set<Promise<void>>();
    await Effect.runPromise(Scope.addFinalizer(scope, Effect.promise(async () => {
      shutdownController.abort(new RepositoryError("Le service local s’arrête."));
      try {
        for (const client of sockets.clients) client.terminate();
        if (server.listening) await closeServer(server);
      } finally {
        await Promise.allSettled(requests);
      }
    })));
    const store = database;
    sockets.on("connection", (socket) => {
      const handleRequest = async (data: RawData, binary: boolean) => {
        let id = "";
        try {
          if (binary) throw new Error("Binary messages are not supported");
          const payload: unknown = JSON.parse(data.toString());
          if (typeof payload === "object" && payload !== null && "id" in payload && typeof payload.id === "string") id = payload.id;
          const request = decodeRequest(payload);
          const command = request.command;
          if (command.type === "tools" || command.type === "forge-repositories") {
            const response: Response = command.type === "tools"
              ? { id, type: "tools", tools: await listTools() }
              : { id, type: "forge-repositories", page: await listForgeRepositories(command.query) };
            if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(Schema.encodeSync(Response)(response)));
            return;
          }
          let createdProjectId: string | undefined;
          if (command.type === "create-project") {
            if (command.source) await withRepository(command.source, async (repository) => { createdProjectId = await store.createProject(command.name, repository); }, shutdownController.signal);
            else createdProjectId = await store.createProject(command.name, null);
          } else if (command.type === "rename-project") {
            await store.renameProject(command.projectId, command.name);
          } else if (command.type === "attach-repository") {
            await withRepository(command.source, (repository) => store.attachRepository(command.projectId, repository), shutdownController.signal);
          } else if (command.type === "select-project") {
            await store.selectProject(command.projectId);
          }
          const snapshot = await store.snapshot();
          const response: Response = createdProjectId
            ? { id, type: "project-created", snapshot, projectId: createdProjectId }
            : { id, type: "snapshot", snapshot };
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(Schema.encodeSync(Response)(response)));
          if (command.type !== "snapshot") {
            const changed: Response = { type: "snapshot-changed", snapshot };
            const message = JSON.stringify(Schema.encodeSync(Response)(changed));
            for (const client of sockets.clients) {
              if (client.readyState === client.OPEN) client.send(message);
            }
          }
        } catch (error) {
          if (!(error instanceof RepositoryError || error instanceof ToolError)) reportError("request_failed", error);
          const response: Response = {
            id,
            type: "error",
            message: error instanceof RepositoryError || error instanceof ToolError ? error.message : "Impossible de traiter la demande. Vérifiez les champs puis réessayez.",
            ...(error instanceof RepositoryError && error.field ? { field: error.field } : {}),
          };
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(Schema.encodeSync(Response)(response)));
        }
      };
      socket.on("message", (data, binary) => {
        if (shutdownController.signal.aborted) return;
        const operation = handleRequest(data, binary);
        requests.add(operation);
        void operation.then(
          () => requests.delete(operation),
          (error: unknown) => { requests.delete(operation); reportError("request_failed", error); },
        );
      });
    });
    await listen(server, socketPath);
    await chmod(socketPath, 0o600);
    log.info({ action: "Chef daemon ready" });

    let stopping: Promise<void> | undefined;
    const shutdown = () => stopping ??= Effect.runPromise(Scope.close(scope, Exit.void));
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.once(signal, () => {
        void shutdown().catch((error: unknown) => {
          reportError("daemon_shutdown_failed", error);
          process.exitCode = 1;
        });
      });
    }
    server.on("error", (error) => {
      reportError("daemon_socket_failed", error);
      process.exitCode = 1;
      void shutdown().catch((failure: unknown) => reportError("daemon_shutdown_failed", failure));
    });
  } catch (error) {
    await Effect.runPromise(Scope.close(scope, Exit.fail(error)));
    throw error;
  }
}

start().catch((error: unknown) => {
  reportError("daemon_startup_failed", error);
  process.exitCode = 1;
});
