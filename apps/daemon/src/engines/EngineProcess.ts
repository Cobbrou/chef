import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";

import { Data, Effect, Schema, type Scope, Stream } from "effect";

import { attempt, runPromise } from "../errors";
import {
  processTable,
  terminateTree,
  withoutGitEnvironment,
  type ProcessIdentity,
} from "../processes";
import { EngineProtocolError } from "./Engine";

export const stderrTailBytes = 8192;

export interface ProcessExit {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
}

export class EngineCrashed extends Data.TaggedError("EngineCrashed")<{
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderrTail: string;
}> {
  override get message(): string {
    const ending =
      this.exitCode !== null
        ? `The engine process exited with code ${this.exitCode}`
        : this.signal !== null
          ? `The engine process was terminated by signal ${this.signal}`
          : "The engine process stopped unexpectedly";

    const stderr = this.stderrTail.trim();

    return stderr ? `${ending}. stderr: ${stderr}` : ending;
  }
}

export class StderrTail {
  private readonly buffer: Buffer;
  private start = 0;
  private size = 0;
  private truncated = false;

  constructor(private readonly capacity = stderrTailBytes) {
    this.buffer = Buffer.alloc(capacity);
  }

  push(chunk: Uint8Array): void {
    const bytes = chunk.length > this.capacity ? chunk.subarray(-this.capacity) : chunk;

    if (bytes.length < chunk.length || this.size + bytes.length > this.capacity)
      this.truncated = true;

    for (let offset = 0; offset < bytes.length;) {
      const end = (this.start + this.size) % this.capacity;
      const length = Math.min(bytes.length - offset, this.capacity - end);

      this.buffer.set(bytes.subarray(offset, offset + length), end);
      offset += length;

      const overflow = this.size + length - this.capacity;

      if (overflow > 0) {
        this.start = (this.start + overflow) % this.capacity;
        this.size = this.capacity;
      } else this.size += length;
    }
  }

  text(): string {
    const ordered = Buffer.concat([
      this.buffer.subarray(this.start, Math.min(this.start + this.size, this.capacity)),
      this.buffer.subarray(0, Math.max(0, this.start + this.size - this.capacity)),
    ]);

    let first = 0;

    // SAFETY: the bound can cut a multibyte character; its leftover continuation bytes would decode as U+FFFD.
    if (this.truncated) while (first < ordered.length && (ordered[first]! & 0xc0) === 0x80) first++;

    return ordered.subarray(first).toString("utf8");
  }
}

export interface EngineSpawnOptions {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd?: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly stripGitEnvironment: boolean;
  readonly noColor?: boolean;
}

export interface EngineProcess {
  readonly child: ChildProcessWithoutNullStreams;
  readonly stderrTail: () => string;
  readonly exit: Effect.Effect<ProcessExit>;
  readonly completion: Effect.Effect<void, EngineCrashed>;
}

export interface EngineProcessGroup {
  readonly spawn: (options: EngineSpawnOptions) => EngineProcess;
  readonly terminate: Effect.Effect<void, unknown>;
}

interface Member {
  readonly child: ChildProcessWithoutNullStreams;
  readonly identity: Promise<ProcessIdentity | undefined>;
  readonly owned: Map<number, ProcessIdentity>;
  stopping?: Promise<void>;
}

function stopTree(member: Member): Promise<void> {
  member.stopping ??= runPromise(
    attempt(async () => {
      const pid = member.child.pid;

      if (pid !== undefined)
        await terminateTree(
          { pid, kill: () => member.child.kill("SIGKILL") },
          await member.identity,
          member.owned,
        );
    }),
  ).catch((cause: unknown) => {
    member.stopping = undefined;

    throw cause;
  });

  return member.stopping;
}

export const makeEngineProcessGroup: Effect.Effect<EngineProcessGroup, never, Scope.Scope> =
  Effect.gen(function* () {
    const members: Member[] = [];

    const terminate = attempt(async () => {
      for (const member of members) await stopTree(member);
    });

    yield* Effect.addFinalizer(() => Effect.orDie(terminate));

    return {
      spawn: (options) => {
        const environment = options.stripGitEnvironment
          ? withoutGitEnvironment(options.environment)
          : { ...options.environment };

        if (options.noColor) environment.NO_COLOR = "1";

        const child = spawn(options.command, [...options.args], {
          cwd: options.cwd,
          env: environment,
          stdio: ["pipe", "pipe", "pipe"],
          detached: process.platform !== "win32",
        });

        const identity =
          process.platform === "win32"
            ? Promise.resolve(undefined)
            : processTable().then((table) => table.find((entry) => entry.pid === child.pid));

        void identity.catch(() => undefined);
        members.push({ child, identity, owned: new Map() });

        const tail = new StderrTail();
        child.stderr.on("data", (data: Buffer) => tail.push(data));

        const exited = new Promise<ProcessExit>((resolve) => {
          child.once("close", (exitCode, signal) => resolve({ exitCode, signal }));
          child.once("error", () => resolve({ exitCode: null, signal: null }));
        });

        const exit = Effect.promise(() => exited);

        return {
          child,
          stderrTail: () => tail.text(),
          exit,
          completion: exit.pipe(
            Effect.flatMap(({ exitCode, signal }) =>
              exitCode === 0
                ? Effect.void
                : Effect.fail(new EngineCrashed({ exitCode, signal, stderrTail: tail.text() })),
            ),
          ),
        };
      },
      terminate,
    };
  });

export const spawnEngineProcess = (
  options: EngineSpawnOptions,
): Effect.Effect<EngineProcess, never, Scope.Scope> =>
  Effect.map(makeEngineProcessGroup, (group) => group.spawn(options));

const unreadable = () =>
  new EngineProtocolError({ message: "Chef couldn't read the engine process output." });

const oversized = () =>
  new EngineProtocolError({ message: "The engine wrote a line larger than Chef accepts." });

// SAFETY: frames on LF only; readline would also split inside JSON strings carrying U+2028 or U+2029.
export const lines = (
  readable: Readable,
  limit = Number.POSITIVE_INFINITY,
): Stream.Stream<string, EngineProtocolError> =>
  Stream.fromAsyncIterable<Buffer | string, EngineProtocolError>(readable, unreadable).pipe(
    Stream.mapAccum(
      () => ({ decoder: new StringDecoder("utf8"), rest: "" }),
      (state, chunk) => {
        const parts = state.decoder.write(Buffer.from(chunk)).split("\n");
        const rest = parts.pop()!;

        if (parts.length > 0) parts[0] = state.rest + parts[0];

        const pending = parts.length > 0 ? rest : state.rest + rest;

        // SAFETY: an unterminated line past the limit is emitted as is, so the limit check fails before it grows without bound.
        return pending.length > limit
          ? [{ ...state, rest: "" }, [...parts, pending]]
          : [{ ...state, rest: pending }, parts];
      },
      {
        onHalt: (state) => {
          const last = state.rest + state.decoder.end();

          return last ? [last] : [];
        },
      },
    ),
    Stream.mapEffect((line) =>
      line.length > limit ? Effect.fail(oversized()) : Effect.succeed(line),
    ),
  );

export const jsonLines = <A>(
  readable: Readable,
  schema: Schema.Decoder<A>,
): Stream.Stream<A, EngineProtocolError> => {
  const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(schema));

  return lines(readable).pipe(
    Stream.filter((line) => line.trim() !== ""),
    Stream.mapEffect((line) =>
      decode(line).pipe(
        Effect.mapError(
          () =>
            new EngineProtocolError({
              message: "The engine wrote a line Chef couldn't decode.",
            }),
        ),
      ),
    ),
  );
};
