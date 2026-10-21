import { chmod, copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Effect, Option, Schema, Stream, type Duration } from "effect";

import type {
  EngineDriver,
  EngineError,
  EngineEvent,
  OpenSessionInput,
} from "../src/engines/Engine";
import { makeOpenCodeDriver } from "../src/engines/opencode/OpenCodeDriver";
import { makeOpenCodeServers, type OpenCodeServers } from "../src/engines/opencode/OpenCodeServer";
import { attempt, runPromise } from "../src/errors";

export type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };

const FakeRequest = Schema.Struct({
  pid: Schema.Number,
  method: Schema.optional(Schema.String),
  path: Schema.optional(Schema.String),
  directory: Schema.optional(Schema.String),
  body: Schema.optional(Schema.Unknown),
  event: Schema.optional(Schema.String),
  args: Schema.optional(Schema.Array(Schema.String)),
  password: Schema.optional(Schema.Boolean),
});

export type FakeRequest = typeof FakeRequest.Type;

const decodeRequest = Schema.decodeUnknownSync(Schema.fromJsonString(FakeRequest));

export interface FakeOpenCode {
  readonly executable: string;
  readonly workspace: string;
  readonly environment: NodeJS.ProcessEnv;
  readonly servers: OpenCodeServers;
  readonly driver: EngineDriver;
  readonly requests: () => Promise<FakeRequest[]>;
  readonly input: (overrides?: Partial<OpenSessionInput>) => OpenSessionInput;
}

export interface FakeOptions {
  readonly environment?: Readonly<Record<string, string>>;
  readonly idle?: Duration.Input;
  readonly silence?: Duration.Input;
  readonly abortGrace?: Duration.Input;
}

export function withFakeOpenCode<T>(
  use: (fake: FakeOpenCode) => Promise<T>,
  options: FakeOptions = {},
): Promise<T> {
  const servers = makeOpenCodeServers({
    idle: options.idle ?? "30 seconds",
    startup: "10 seconds",
    healthInterval: "1 minute",
  });

  return runPromise(
    Effect.acquireUseRelease(
      attempt(() => mkdtemp(path.join(tmpdir(), "chef-fake-opencode-"))),
      (root) =>
        attempt(async () => {
          const executable = path.join(root, "bin", "opencode");
          const workspace = path.join(root, "work");
          const log = path.join(root, "requests.jsonl");

          await mkdir(path.dirname(executable));
          await mkdir(workspace);
          await copyFile(
            fileURLToPath(new URL("./fixtures/fake-opencode.mjs", import.meta.url)),
            executable,
          );

          await chmod(executable, 0o700);

          // SAFETY: HOME and XDG point into the temp root, so the fake (like a real OpenCode) can't touch the user's config or data.
          const environment: NodeJS.ProcessEnv = {
            PATH: process.env.PATH,
            HOME: path.join(root, "home"),
            XDG_CONFIG_HOME: path.join(root, "home/.config"),
            XDG_DATA_HOME: path.join(root, "home/.local/share"),
            XDG_CACHE_HOME: path.join(root, "home/.cache"),
            XDG_STATE_HOME: path.join(root, "home/.local/state"),
            FAKE_OPENCODE_LOG: log,
            ...options.environment,
          };

          const driver = makeOpenCodeDriver({
            servers,
            session: {
              connect: "5 seconds",
              silence: options.silence ?? "30 seconds",
              abortGrace: options.abortGrace ?? "5 seconds",
            },
          });

          return use({
            executable,
            workspace,
            environment,
            servers,
            driver,
            requests: () =>
              readFile(log, "utf8").then(
                (text) =>
                  text
                    .split("\n")
                    .filter(Boolean)
                    .map((line) => decodeRequest(line)),
                () => [],
              ),
            input: (overrides = {}) => ({
              executable,
              environment,
              launchArguments: [],
              workspace: { cwd: workspace, additionalDirectories: [] },
              options: { model: null, effort: null, fastMode: false, autoCompactWindow: null },
              resume: Option.none(),
              ...overrides,
            }),
          });
        }).pipe(Effect.ensuring(Effect.orDie(servers.stopAll))),
      (root) => attempt(() => rm(root, { recursive: true, force: true })).pipe(Effect.orDie),
    ),
  );
}

export interface Turn {
  readonly events: EngineEvent[];
  readonly error: EngineError | null;
}

export const collect = (
  stream: Stream.Stream<EngineEvent, EngineError>,
  events: EngineEvent[] = [],
) =>
  stream.pipe(
    Stream.runForEach((event) => Effect.sync(() => events.push(event))),
    Effect.as<Turn>({ events, error: null }),
    Effect.catch((error) => Effect.succeed<Turn>({ events, error })),
  );

type Step =
  | { readonly emit: { readonly type: string; readonly properties: Json } }
  | { readonly permission: Json }
  | { readonly awaitAbort: true }
  | { readonly sleep: number }
  | { readonly silence: true }
  | { readonly crash: number };

export const scenario = (...steps: ReadonlyArray<Step | ReadonlyArray<Step>>) =>
  JSON.stringify({ steps: steps.flat() });

export const silentScenario = (...steps: ReadonlyArray<Step | ReadonlyArray<Step>>) =>
  JSON.stringify({ steps: steps.flat(), silent: true });

const emit = (type: string, properties: Json): Step => ({ emit: { type, properties } });

export const session = "$SESSION";

export const assistant = (id: string, info: { readonly [key: string]: Json } = {}): Step =>
  emit("message.updated", {
    sessionID: session,
    info: {
      id,
      sessionID: session,
      role: "assistant",
      providerID: "opencode",
      modelID: "big-pickle",
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created: 1 },
      ...info,
    },
  });

const part = (messageID: string, fields: { readonly [key: string]: Json }): Step =>
  emit("message.part.updated", {
    sessionID: session,
    part: { sessionID: session, messageID, ...fields },
  });

export const text = (id: string, messageID: string, value: string) =>
  part(messageID, { id, type: "text", text: value });

export const reasoning = (id: string, messageID: string, value: string) =>
  part(messageID, { id, type: "reasoning", text: value, time: { start: 1 } });

export const delta = (partID: string, messageID: string, value: string) =>
  emit("message.part.delta", {
    sessionID: session,
    messageID,
    partID,
    field: "text",
    delta: value,
  });

export const tool = (
  callID: string,
  messageID: string,
  name: string,
  status: "pending" | "running" | "completed" | "error",
  input: { readonly [key: string]: Json } = {},
) =>
  part(messageID, {
    id: `prt_${callID}`,
    type: "tool",
    callID,
    tool: name,
    state: { status, input },
  });

export const stepStart = (id: string, messageID: string) =>
  part(messageID, { id, type: "step-start" });

export const sessionError = (name: string, message: string) =>
  emit("session.error", { sessionID: session, error: { name, data: { message } } });

export const idle = [
  emit("session.status", { sessionID: session, status: { type: "idle" } }),
  emit("session.idle", { sessionID: session }),
];

export const retry = (attempt: number, message: string) =>
  emit("session.status", {
    sessionID: session,
    status: { type: "retry", attempt, message, next: 0 },
  });

export const permission = (fields: { readonly [key: string]: Json }): Step => ({
  permission: fields,
});
