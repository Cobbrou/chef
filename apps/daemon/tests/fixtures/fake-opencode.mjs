#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";

const version = process.env.FAKE_OPENCODE_VERSION ?? "1.19.3";
const logFile = process.env.FAKE_OPENCODE_LOG;

const record = (entry) => {
  if (logFile) appendFileSync(logFile, `${JSON.stringify({ pid: process.pid, ...entry })}\n`);
};

if (process.argv.includes("--version")) {
  console.log(version);
  process.exit(0);
}

if (process.argv[2] !== "serve") {
  console.error(`fake opencode: unsupported command ${process.argv.slice(2).join(" ")}`);
  process.exit(2);
}

const password = process.env.OPENCODE_SERVER_PASSWORD;
const username = process.env.OPENCODE_SERVER_USERNAME ?? "opencode";
const expected = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;

const stateFile = join(
  process.env.XDG_DATA_HOME ?? join(process.env.HOME, ".local/share"),
  "opencode/fake-sessions.json",
);

const sessions = new Map(
  Object.entries(
    JSON.parse(
      (() => {
        try {
          return readFileSync(stateFile, "utf8");
        } catch {
          return "{}";
        }
      })(),
    ),
  ),
);

const save = () => {
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify(Object.fromEntries(sessions)));
};

const subscribers = new Set();
const waiters = new Map();
let heartbeats = true;
let sequence = 0;

if (process.env.FAKE_OPENCODE_CRASH_ON_START) {
  console.error("fake opencode: crashing on start");
  process.exit(3);
}

const providers = {
  all: [
    {
      id: "opencode",
      name: "OpenCode Zen",
      source: "custom",
      models: {
        "big-pickle": {
          id: "big-pickle",
          name: "Big Pickle",
          status: "active",
          capabilities: { reasoning: true },
        },
        "old-model": {
          id: "old-model",
          name: "Old",
          status: "deprecated",
          capabilities: { reasoning: false },
        },
      },
    },
    {
      id: "anthropic",
      name: "Anthropic",
      source: "env",
      models: { "claude-x": { id: "claude-x", name: "Claude X", status: "active" } },
    },
  ],
  default: { opencode: "big-pickle", anthropic: "claude-x" },
  connected: process.env.FAKE_OPENCODE_DISCONNECTED ? [] : ["opencode"],
};

function broadcast(directory, type, properties) {
  const payload = `data: ${JSON.stringify({ id: `evt_${++sequence}`, type, properties })}\n\n`;

  for (const subscriber of subscribers)
    if (subscriber.directory === directory) subscriber.response.write(payload);
}

const wait = (key) => new Promise((resolve) => waiters.set(key, resolve));

const settle = (key, value) => {
  const resolve = waiters.get(key);
  waiters.delete(key);
  resolve?.(value);

  return Boolean(resolve);
};

const substitute = (value, sessionID) =>
  JSON.parse(JSON.stringify(value).replaceAll("$SESSION", sessionID));

async function run(sessionID, directory, scenario) {
  const session = sessions.get(sessionID);

  for (const step of scenario.steps) {
    if (step.emit) {
      const event = substitute(step.emit, sessionID);

      if (event.type === "message.updated" && event.properties.info.role === "assistant") {
        session.messages = session.messages.filter(
          (message) => message.info.id !== event.properties.info.id,
        );

        session.messages.push({ info: event.properties.info, parts: [] });
        save();
      }

      broadcast(directory, event.type, event.properties);
    } else if (step.permission) {
      const asked = substitute(
        { sessionID, patterns: [], always: [], ...step.permission },
        sessionID,
      );

      const reply = wait(`permission:${asked.id}`);
      broadcast(directory, "permission.asked", asked);
      const body = await reply;
      broadcast(directory, "permission.replied", {
        sessionID,
        requestID: asked.id,
        reply: body.reply,
      });
    } else if (step.awaitAbort) {
      await wait(`abort:${sessionID}`);
      broadcast(directory, "session.error", {
        sessionID,
        error: { name: "MessageAbortedError", data: { message: "Aborted" } },
      });

      broadcast(directory, "session.status", { sessionID, status: { type: "idle" } });
      broadcast(directory, "session.idle", { sessionID });
    } else if (step.sleep) await new Promise((resolve) => setTimeout(resolve, step.sleep));
    else if (step.silence) heartbeats = false;
    else if (step.crash) process.exit(step.crash);
  }
}

function read(request) {
  return new Promise((resolve) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => resolve(body ? JSON.parse(body) : undefined));
  });
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const directory = url.searchParams.get("directory") ?? process.cwd();
  const body = await read(request);
  const json = (status, value) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(value === undefined ? undefined : JSON.stringify(value));
  };

  record({ method: request.method, path: url.pathname, directory, body });

  if (request.headers.authorization !== expected) return json(401, { error: "unauthorized" });

  const route = `${request.method} ${url.pathname}`;
  const match = url.pathname.match(/^\/session\/([^/]+)(?:\/(.+))?$/);

  if (route === "GET /global/health")
    return json(200, {
      healthy: true,
      version: process.env.FAKE_OPENCODE_SERVER_VERSION ?? version,
    });

  if (route === "GET /provider") return json(200, providers);
  if (route === "GET /config")
    return json(
      200,
      process.env.FAKE_OPENCODE_MODEL ? { model: process.env.FAKE_OPENCODE_MODEL } : {},
    );

  if (route === "GET /event") {
    response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    response.write(
      `data: ${JSON.stringify({ id: "evt_0", type: "server.connected", properties: {} })}\n\n`,
    );

    const subscriber = { directory, response };
    subscribers.add(subscriber);
    const interval = setInterval(
      () => {
        if (heartbeats)
          response.write(
            `data: ${JSON.stringify({ id: `evt_${++sequence}`, type: "server.heartbeat", properties: {} })}\n\n`,
          );
      },
      Number(process.env.FAKE_OPENCODE_HEARTBEAT ?? 200),
    );

    request.on("close", () => {
      clearInterval(interval);
      subscribers.delete(subscriber);
    });

    return;
  }

  if (route === "POST /session") {
    const id = `ses_${process.pid}_${sessions.size + 1}`;
    sessions.set(id, { id, directory, permission: body.permission, messages: [] });
    save();

    return json(200, { id, title: body.title });
  }

  if (match && sessions.has(match[1])) {
    const [, sessionID, action] = match;
    const session = sessions.get(sessionID);

    if (request.method === "PATCH" && !action) {
      session.permission = body.permission;
      save();

      return json(200, { id: sessionID });
    }

    if (request.method === "DELETE" && !action) {
      sessions.delete(sessionID);
      save();

      return json(200, true);
    }

    if (request.method === "GET" && action === "message") return json(200, session.messages);

    if (request.method === "POST" && action === "prompt_async") {
      const text = body.parts.find((part) => part.type === "text")?.text ?? "";
      json(204);

      if (!text.startsWith("{")) {
        broadcast(directory, "session.status", { sessionID, status: { type: "idle" } });
        broadcast(directory, "session.idle", { sessionID });

        return;
      }

      const scenario = JSON.parse(text);

      if (!scenario.silent)
        broadcast(directory, "session.status", { sessionID, status: { type: "busy" } });

      void run(sessionID, directory, scenario);

      return;
    }

    if (request.method === "POST" && action === "abort") {
      settle(`abort:${sessionID}`);

      return json(200, true);
    }
  }

  if (match) return json(404, { name: "NotFoundError", data: { message: "Session not found" } });

  const permission = url.pathname.match(/^\/permission\/([^/]+)\/reply$/);

  if (request.method === "POST" && permission)
    return json(200, settle(`permission:${permission[1]}`, body));

  const question = url.pathname.match(/^\/question\/([^/]+)\/reject$/);

  if (request.method === "POST" && question) return json(200, true);

  return json(404, { name: "NotFound" });
});

server.listen(0, "127.0.0.1", () => {
  record({ event: "listening", args: process.argv.slice(2), password: Boolean(password) });
  console.log("Performing one time database migration...");
  console.log(`opencode server listening on http://127.0.0.1:${server.address().port}`);
});

process.on("SIGTERM", () => process.exit(0));
