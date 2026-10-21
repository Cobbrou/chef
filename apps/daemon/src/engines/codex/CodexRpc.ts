import { once } from "node:events";

import {
  Data,
  Deferred,
  type Duration,
  Effect,
  Option,
  Queue,
  Schema,
  type Scope,
  Semaphore,
  Stream,
} from "effect";

import { attempt } from "../../errors";
import { EngineProtocolError, EngineUnavailable } from "../Engine";
import { EngineCrashed, lines, makeEngineProcessGroup, type EngineProcess } from "../EngineProcess";
import {
  assertGuardHolds,
  incompatibleMessage,
  neutralBootstrap,
  projectsOverride,
  untrustedProjects,
  type UntrustedProjects,
} from "./CodexGuard";
import { Envelope, type Json, type RequestId } from "./CodexProtocol";

export const lineLimit = 8 * 1024 * 1024;

const requestTimeout: Duration.Input = "30 seconds";

export class CodexRequestFailed extends Data.TaggedError("CodexRequestFailed")<{
  readonly method: string;
  readonly code: number;
  readonly message: string;
}> {}

export type CodexClosed = EngineCrashed | EngineProtocolError;

export type CodexFailure = CodexRequestFailed | CodexClosed;

export type Incoming =
  | { readonly kind: "notification"; readonly method: string; readonly params: Json | undefined }
  | {
      readonly kind: "request";
      readonly id: RequestId;
      readonly method: string;
      readonly params: Json | undefined;
    }
  | { readonly kind: "closed"; readonly reason: CodexClosed };

export interface CodexRpc {
  readonly request: (
    method: string,
    params?: Json,
    timeout?: Duration.Input,
  ) => Effect.Effect<Json | undefined, CodexFailure>;
  readonly notify: (method: string) => Effect.Effect<void>;
  readonly reply: (id: RequestId, result: Json) => Effect.Effect<void>;
  readonly replyError: (id: RequestId, code: number, message: string) => Effect.Effect<void>;
  readonly incoming: Queue.Dequeue<Incoming>;
  readonly terminate: Effect.Effect<void>;
}

export interface CodexConnection {
  readonly rpc: CodexRpc;
  readonly projects: UntrustedProjects;
}

export interface ConnectInput {
  readonly executable: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly launchArguments?: readonly string[];
  readonly directories: readonly string[];
}

const decodeEnvelope = Schema.decodeUnknownOption(Schema.fromJsonString(Envelope));
const isOwnId = Schema.is(Schema.Number);

// SAFETY: app-server 0.163.0 answers an unknown method with -32600 "unknown variant", not the JSON-RPC -32601.
export const isIncompatible = (failure: CodexRequestFailed) =>
  failure.code === -32601 || failure.message.startsWith("Invalid request: unknown variant");

export const nativeMessage = (failure: CodexFailure, limit = 2048) =>
  failure instanceof CodexRequestFailed && isIncompatible(failure)
    ? incompatibleMessage
    : failure.message.slice(0, limit);

const makeRpc = (
  engine: EngineProcess,
  terminate: Effect.Effect<void>,
): Effect.Effect<CodexRpc, never, Scope.Scope> =>
  Effect.gen(function* () {
    const incoming = yield* Queue.unbounded<Incoming>();
    const pending = new Map<number, Deferred.Deferred<Json | undefined, CodexFailure>>();
    const writes = yield* Semaphore.make(1);
    let closed: CodexClosed | undefined;
    let nextId = 1;

    const write = (message: Json) =>
      Semaphore.withPermit(
        writes,
        Effect.suspend(() => {
          if (closed || engine.child.stdin.destroyed) return Effect.void;

          return attempt(async () => {
            if (!engine.child.stdin.write(`${JSON.stringify(message)}\n`))
              await once(engine.child.stdin, "drain");
          });
        }),
      ).pipe(Effect.ignore);

    let spawnFailure: Error | undefined;

    // SAFETY: a closed stdin (EPIPE) must not crash the daemon; the reader reports the exit.
    engine.child.stdin.on("error", () => undefined);
    engine.child.once("error", (cause) => {
      spawnFailure = cause;
    });

    const started = (reason: CodexClosed) =>
      spawnFailure
        ? new EngineProtocolError({ message: `Chef couldn't start Codex: ${spawnFailure.message}` })
        : reason;

    const close = (reason: CodexClosed) =>
      Effect.gen(function* () {
        if (closed) return;
        closed = reason;

        for (const deferred of pending.values()) yield* Deferred.fail(deferred, reason);
        pending.clear();
        yield* Queue.offer(incoming, { kind: "closed", reason });
      });

    const answer = (id: RequestId, message: Envelope) =>
      Effect.gen(function* () {
        if (!isOwnId(id)) return;
        const deferred = pending.get(id);

        if (!deferred) return;
        pending.delete(id);

        if (message.error)
          yield* Deferred.fail(
            deferred,
            new CodexRequestFailed({
              method: "",
              code: message.error.code,
              message: message.error.message,
            }),
          );
        else yield* Deferred.succeed(deferred, message.result);
      });

    const dispatch = (line: string) =>
      Effect.gen(function* () {
        const decoded = decodeEnvelope(line);

        if (Option.isNone(decoded))
          return yield* Effect.fail(
            new EngineProtocolError({ message: "Codex sent an invalid app-server message." }),
          );

        const message = decoded.value;
        const { id, method, params } = message;

        if (method === undefined)
          return id === undefined
            ? yield* Effect.fail(
                new EngineProtocolError({
                  message: "Codex sent an app-server message without id.",
                }),
              )
            : yield* answer(id, message);

        yield* Queue.offer(
          incoming,
          id === undefined
            ? { kind: "notification", method, params }
            : { kind: "request", id, method, params },
        );
      });

    yield* lines(engine.child.stdout, lineLimit).pipe(
      Stream.filter((line) => line.trim() !== ""),
      Stream.runForEach(dispatch),
      Effect.matchEffect({
        onFailure: (error) => terminate.pipe(Effect.andThen(close(started(error)))),
        onSuccess: () =>
          engine.exit.pipe(
            Effect.flatMap(({ exitCode, signal }) =>
              close(
                started(new EngineCrashed({ exitCode, signal, stderrTail: engine.stderrTail() })),
              ),
            ),
          ),
      }),
      Effect.forkScoped,
    );

    return {
      request: (method, params, timeout = requestTimeout) =>
        Effect.gen(function* () {
          if (closed) return yield* Effect.fail(closed);
          const id = nextId++;
          const deferred = yield* Deferred.make<Json | undefined, CodexFailure>();
          pending.set(id, deferred);
          yield* write(params === undefined ? { id, method } : { id, method, params });

          const result = yield* Deferred.await(deferred).pipe(
            Effect.mapError((failure) =>
              failure instanceof CodexRequestFailed
                ? new CodexRequestFailed({ method, code: failure.code, message: failure.message })
                : failure,
            ),
            Effect.timeoutOption(timeout),
            Effect.ensuring(Effect.sync(() => pending.delete(id))),
          );

          return Option.isSome(result)
            ? result.value
            : yield* Effect.fail(
                new EngineProtocolError({
                  message: `Codex did not answer ${method} in time. Check the CLI and retry.`,
                }),
              );
        }),
      notify: (method) => write({ method }),
      reply: (id, result) => write({ id, result }),
      replyError: (id, code, message) => write({ id, error: { code, message } }),
      incoming,
      terminate,
    };
  });

const unavailable = (failure: EngineUnavailable | CodexFailure) =>
  failure instanceof EngineUnavailable
    ? failure
    : new EngineUnavailable({ message: nativeMessage(failure) });

export const connectCodex = (
  input: ConnectInput,
): Effect.Effect<CodexConnection, EngineUnavailable, Scope.Scope> =>
  Effect.gen(function* () {
    const bootstrap = yield* neutralBootstrap(input.environment);
    const projects = yield* untrustedProjects(bootstrap, input.directories, input.environment);
    const group = yield* makeEngineProcessGroup;
    const engine = group.spawn({
      command: input.executable,
      args: [
        "app-server",
        "--listen",
        "stdio://",
        "--strict-config",
        "-c",
        projectsOverride(projects),
        ...(input.launchArguments ?? []),
      ],
      cwd: bootstrap,
      environment: input.environment,
      stripGitEnvironment: true,
      noColor: true,
    });

    const rpc = yield* makeRpc(engine, Effect.ignore(group.terminate));

    yield* rpc.request("initialize", {
      clientInfo: { name: "chef", title: "Chef", version: "0.0.0" },
      capabilities: { experimentalApi: true, requestAttestation: false },
    });

    yield* rpc.notify("initialized");
    yield* assertGuardHolds(yield* rpc.request("config/read", { includeLayers: true }), projects);

    return { rpc, projects };
  }).pipe(Effect.mapError(unavailable));
