import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createConnection } from "node:net";
import path from "node:path";
import { decodeCommand, decodeResponse, type Command, type Reply, type Request } from "@chef/protocol";
import WebSocket from "ws";

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

const pending = new Map<string, {
  resolve: (reply: Reply) => void;
  reject: (reason: Error) => void;
  timer: NodeJS.Timeout;
}>();
let socket: WebSocket | undefined;
let connecting: Promise<WebSocket> | undefined;

function dataDirectory(): string {
  return process.env.CHEF_DATA_DIR || app.getPath("userData");
}

function connectionState(): { connected: boolean } {
  return { connected: socket?.readyState === WebSocket.OPEN };
}

function publishConnectionState(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.webContents.isDestroyed()) {
      window.webContents.send("chef:connection-changed", connectionState());
    }
  }
}

function disconnect(reason: Error): void {
  socket = undefined;
  for (const [id, request] of pending) {
    clearTimeout(request.timer);
    request.reject(reason);
    pending.delete(id);
  }
  publishConnectionState();
}

function connectOnce(): Promise<WebSocket> {
  const address = path.join(dataDirectory(), "daemon.sock");
  const { promise, resolve, reject } = Promise.withResolvers<WebSocket>();
  const client = new WebSocket("ws://localhost/", {
    createConnection: () => createConnection(address),
    handshakeTimeout: 1500,
  });
  let opened = false;
  client.once("open", () => {
    opened = true;
    socket = client;
    publishConnectionState();
    resolve(client);
  });
  client.on("error", (error: Error) => {
    if (!opened) reject(error);
  });
  client.on("close", () => {
    if (!opened) reject(new Error("Service local indisponible"));
    else if (socket === client) disconnect(new Error("Connexion au service local interrompue"));
  });
  client.on("message", (data, isBinary) => {
    try {
      if (isBinary) throw new Error("Réponse binaire inattendue");
      const response = decodeResponse(JSON.parse(data.toString()));
      if (response.type === "snapshot-changed") {
        for (const window of BrowserWindow.getAllWindows()) {
          if (!window.webContents.isDestroyed()) window.webContents.send("chef:snapshot-changed", response.snapshot);
        }
        return;
      }
      const request = pending.get(response.id);
      if (!request) return;
      pending.delete(response.id);
      clearTimeout(request.timer);
      request.resolve(response);
    } catch {
      // A malformed message invalidates the transport, not just one request.
      client.terminate();
    }
  });
  return promise;
}

function daemonEntry(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "dist", "index.js")
    : path.resolve(app.getAppPath(), "../daemon/dist/index.js");
}

async function startDaemon(): Promise<void> {
  // A system Node process keeps the daemon independent of the Electron window.
  const child = spawn(process.env.CHEF_NODE_EXECUTABLE || "node", [daemonEntry()], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, CHEF_DATA_DIR: dataDirectory() },
  });
  await once(child, "spawn");
  child.unref();
}

async function ensureConnected(): Promise<WebSocket> {
  if (socket?.readyState === WebSocket.OPEN) return socket;
  if (!connecting) {
    connecting = (async () => {
      try {
        return await connectOnce();
      } catch {
        // Concurrent requests share the same startup through `connecting`.
        await startDaemon();
        const deadline = Date.now() + 8000;
        let lastError: unknown;
        do {
          try {
            return await connectOnce();
          } catch (error) {
            lastError = error;
            await new Promise<void>((resolve) => setTimeout(resolve, 150));
          }
        } while (Date.now() < deadline);
        throw lastError;
      }
    })().finally(() => { connecting = undefined; });
  }
  return connecting;
}

async function requestDaemon(command: Command): Promise<Reply> {
  const client = await ensureConnected();
  const { promise, resolve, reject } = Promise.withResolvers<Reply>();
  const id = randomUUID();
  const timer = setTimeout(() => {
    pending.delete(id);
    client.terminate();
    reject(new Error("Le service local ne répond pas"));
  }, "source" in command && command.source?.type === "clone" ? 180000 : command.type === "forge-repositories" ? 30000 : 10000);
  pending.set(id, { resolve, reject, timer });
  const request: Request = { id, command };
  client.send(JSON.stringify(request), (error) => {
    if (error && pending.delete(id)) {
      clearTimeout(timer);
      reject(error);
    }
  });
  return promise;
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1160,
    height: 760,
    minWidth: 720,
    minHeight: 520,
    show: false,
    backgroundColor: "#f7f6f2",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void window.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void window.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }
}

ipcMain.handle("chef:command", (_event, command: unknown) => requestDaemon(decodeCommand(command)));
ipcMain.handle("chef:choose-directory", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return null;
  const result = await dialog.showOpenDialog(window, {
    title: "Choisir un dossier", buttonLabel: "Choisir ce dossier", properties: ["openDirectory", "createDirectory"],
  });
  return result.canceled ? null : result.filePaths[0] ?? null;
});

void app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => app.quit());
