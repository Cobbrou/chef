import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import type { BrowserLease, BrowserProvider } from "@e2e-dev/web";
import WebSocket, { WebSocketServer } from "ws";

/**
 * Leases one packaged Chef per attempt and hands its renderer to the web engine over CDP.
 * Each lease owns a relocated copy of `apps/desktop/out`, its own `CHEF_DATA_DIR`, Electron
 * profile and daemon, so attempts never share state with each other or with the user's Chef.
 */

const packageName = `Chef-${process.platform}-${process.arch}`;

const packageDirectory = fileURLToPath(
  new URL(`../../desktop/out/${packageName}`, import.meta.url),
);

const executable =
  process.platform === "darwin"
    ? path.join("Chef.app", "Contents", "MacOS", "Chef")
    : process.platform === "win32"
      ? "Chef.exe"
      : "Chef";

const launchTimeout = 30_000;
const exitTimeout = 10_000;
const running = new Map<string, { child: ChildProcess; relay: WebSocketServer }>();

interface ChefLease extends BrowserLease {
  readonly directory: string;
}

/** Short on purpose: the daemon socket lives under it, and macOS caps socket paths at 104 bytes. */
function leasePrefix(runId: string): string {
  return `chef-e2e-${runId.replace(/\W/g, "").slice(-12)}-`;
}

function isErrno(cause: unknown): cause is NodeJS.ErrnoException {
  return cause instanceof Error && Object.hasOwn(cause, "code");
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    if (isErrno(error) && error.code === "ESRCH") return false;
    throw error;
  }
}

async function stopProcess(pid: number): Promise<void> {
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) return;

  try {
    process.kill(pid, "SIGTERM");
  } catch (error) {
    if (isErrno(error) && error.code === "ESRCH") return;
    throw error;
  }

  const deadline = Date.now() + exitTimeout;

  while (isRunning(pid)) {
    if (Date.now() > deadline) {
      process.kill(pid, "SIGKILL");

      return;
    }

    await delay(50);
  }
}

async function readPid(file: string): Promise<number | undefined> {
  const contents = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });

  return contents === undefined ? undefined : Number(contents);
}

/** Stops the desktop, then the detached daemon it started, then removes every file of the lease. */
async function releaseDirectory(directory: string): Promise<void> {
  const electron = await readPid(path.join(directory, "electron.pid"));

  if (electron !== undefined) await stopProcess(electron);
  const daemon = await readPid(path.join(directory, "data", "daemon.lock"));

  if (daemon !== undefined) await stopProcess(daemon);
  await rm(directory, { recursive: true, force: true });
}

function waitForDevTools(child: ChildProcess, signal: AbortSignal): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const lines = createInterface({ input: child.stderr! });
  const output: string[] = [];
  const fail = (reason: string) =>
    reject(new Error(`${reason}\n${output.slice(-20).join("\n")}`.trimEnd()));

  const timer = setTimeout(() => fail("Chef did not expose DevTools in time"), launchTimeout);
  const abort = () => fail("Chef launch was cancelled");

  lines.on("line", (line) => {
    output.push(line);
    const endpoint = /DevTools listening on (ws:\/\/\S+)/.exec(line)?.[1];

    if (endpoint) resolve(endpoint);
  });

  child.once("exit", (code, exitSignal) => fail(`Chef exited early (${exitSignal ?? code})`));
  signal.addEventListener("abort", abort, { once: true });

  return promise.finally(() => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    // Keep draining stderr so Chromium never blocks on a full pipe.
    lines.removeAllListeners("line");
    child.stderr!.resume();
  });
}

/** Waits until Chef's window exists and returns the browser context Electron created it in. */
async function windowContext(endpoint: string, signal: AbortSignal): Promise<string> {
  const socket = new WebSocket(endpoint, { perMessageDeflate: false });

  try {
    await once(socket, "open", { signal });
    const deadline = Date.now() + launchTimeout;

    for (let id = 1; Date.now() < deadline; id += 1) {
      socket.send(JSON.stringify({ id, method: "Target.getTargets" }));
      let reply: {
        id?: number;
        result?: { targetInfos: { type: string; browserContextId?: string }[] };
      };

      do
        [reply] = (await once(socket, "message", { signal })).map((data) =>
          JSON.parse(String(data)),
        );
      while (reply.id !== id);

      const page = reply.result?.targetInfos.find((target) => target.type === "page");

      if (page?.browserContextId) return page.browserContextId;
      await delay(50, undefined, { signal });
    }

    throw new Error("Chef did not open its window in time");
  } finally {
    socket.terminate();
  }
}

/**
 * Relays CDP to Electron and fills the `defaultBrowserContextId` Electron leaves out of
 * `Target.getBrowserContexts`. The web engine needs it to prove it drives the browser's only
 * context; Electron cannot create others, so it is the context of Chef's window.
 */
async function relayDevTools(upstream: string, contextId: string) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0, perMessageDeflate: false });
  await once(server, "listening");

  server.on("connection", (client) => {
    const browser = new WebSocket(upstream, { perMessageDeflate: false });
    const queued: string[] = [];
    // Keyed by session and id: Playwright asks from a browser session, not the root connection.
    const contextRequests = new Set<string>();

    client.on("message", (data) => {
      const text = String(data);
      // SAFETY: Playwright only sends CDP requests, which always carry `id` and `method`.
      const message = JSON.parse(text) as { id: number; method: string; sessionId?: string };

      if (message.method === "Target.getBrowserContexts") {
        contextRequests.add(`${message.sessionId}:${message.id}`);
      }

      if (browser.readyState === WebSocket.OPEN) browser.send(text);
      else queued.push(text);
    });

    browser.on("open", () => {
      for (const text of queued.splice(0)) browser.send(text);
    });

    browser.on("message", (data) => {
      let text = String(data);

      if (contextRequests.size > 0) {
        // SAFETY: every CDP frame is a JSON object; replies carry `id`, events do not.
        const message = JSON.parse(text) as {
          id?: number;
          sessionId?: string;
          result?: { defaultBrowserContextId?: string };
        };

        if (contextRequests.delete(`${message.sessionId}:${message.id}`) && message.result) {
          message.result.defaultBrowserContextId ??= contextId;
          text = JSON.stringify(message);
        }
      }

      client.send(text);
    });

    // Either side going away ends the pair; close events follow errors.
    client.on("error", () => browser.terminate());
    browser.on("error", () => client.terminate());
    client.on("close", () => browser.terminate());
    browser.on("close", () => client.terminate());
  });

  // SAFETY: a server listening on a host and port has an AddressInfo, never a pipe name.
  const { port } = server.address() as { port: number };

  return { server, endpoint: `ws://127.0.0.1:${port}${new URL(upstream).pathname}` };
}

export function chefDesktop(): BrowserProvider {
  return {
    name: "chef-desktop",
    scope: "attempt",
    async acquire(request) {
      const directory = await mkdtemp(path.join(tmpdir(), leasePrefix(request.runId)));

      try {
        const dataDirectory = path.join(directory, "data");
        const relocatedPackage = path.join(directory, packageName);
        await mkdir(dataDirectory);
        // Relocation makes missing runtime dependencies fail instead of resolving from the workspace.
        await cp(packageDirectory, relocatedPackage, { recursive: true, verbatimSymlinks: true });

        const env: Record<string, string> = {};

        for (const [key, value] of Object.entries(request.env)) {
          if (value !== undefined) env[key] = value;
        }

        env.CHEF_DATA_DIR = dataDirectory;
        env.CHEF_PROJECTS_DIR = path.join(directory, "projects");
        // The Add project drawer browses forges on open; keep the user's accounts out of the run.
        env.GH_CONFIG_DIR = path.join(directory, "gh");
        env.GLAB_CONFIG_DIR = path.join(directory, "glab");
        delete env.GH_TOKEN;
        delete env.GITHUB_TOKEN;
        delete env.GITLAB_TOKEN;
        delete env.ELECTRON_RENDERER_URL;
        delete env.ELECTRON_RUN_AS_NODE;
        delete env.NODE_PATH;
        delete env.NODE_OPTIONS;

        const child = spawn(
          path.join(relocatedPackage, executable),
          [
            "--remote-debugging-port=0",
            `--user-data-dir=${path.join(dataDirectory, "electron-profile")}`,
          ],
          { cwd: relocatedPackage, env, stdio: ["ignore", "ignore", "pipe"] },
        );

        await once(child, "spawn");
        await writeFile(path.join(directory, "electron.pid"), String(child.pid));
        const upstream = await waitForDevTools(child, request.signal);
        const relay = await relayDevTools(upstream, await windowContext(upstream, request.signal));
        const id = path.basename(directory);
        running.set(id, { child, relay: relay.server });
        request.log(`Chef ${id} ready`);

        return { id, cdpEndpoint: relay.endpoint, directory } satisfies ChefLease;
      } catch (error) {
        await releaseDirectory(directory);

        throw error;
      }
    },
    async release(lease) {
      const leased = running.get(lease.id);
      running.delete(lease.id);

      if (leased) {
        const { child, relay } = leased;
        relay.close();

        for (const client of relay.clients) client.terminate();

        if (child.exitCode === null && child.signalCode === null) {
          const exited = once(child, "exit");
          await stopProcess(child.pid!);
          await exited;
        }
      }

      // SAFETY: release receives the very object acquire returned, a ChefLease.
      await releaseDirectory((lease as ChefLease).directory);
    },
    async sweep(context) {
      const prefix = leasePrefix(context.runId);
      const leftovers = (await readdir(tmpdir())).filter((entry) => entry.startsWith(prefix));

      for (const entry of leftovers) await releaseDirectory(path.join(tmpdir(), entry));

      return leftovers;
    },
  };
}
