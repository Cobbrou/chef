import { Deferred, Duration, Effect, Exit, Fiber, Scope } from "effect";

import type { EngineError } from "./Engine";

export interface StartedServer<Server> {
  readonly server: Server;
  readonly exited: Effect.Effect<unknown>;
}

export interface SharedServerOptions<Input, Server> {
  readonly key: (input: Input) => string;
  readonly start: (input: Input) => Effect.Effect<StartedServer<Server>, EngineError, Scope.Scope>;
  readonly idle: Duration.Input;
  readonly healthcheck?: {
    readonly interval: Duration.Input;
    readonly attempts: number;
    readonly check: (server: Server) => Effect.Effect<boolean>;
  };
  readonly backoff?: { readonly initial: Duration.Input; readonly maximum: Duration.Input };
}

export interface SharedServerLease<Server> {
  readonly server: Server;
  readonly lost: Effect.Effect<void>;
  readonly invalidate: Effect.Effect<void>;
}

export interface SharedServers<Input, Server> {
  readonly acquire: (
    input: Input,
  ) => Effect.Effect<SharedServerLease<Server>, EngineError, Scope.Scope>;
  readonly running: () => number;
  readonly stopAll: Effect.Effect<void>;
}

interface Entry<Server> {
  readonly key: string;
  readonly scope: Scope.Closeable;
  readonly ready: Deferred.Deferred<Server, EngineError>;
  readonly lost: Deferred.Deferred<void>;
  leases: number;
  reaper: Fiber.Fiber<void> | undefined;
  stopped: boolean;
}

// SAFETY: one entry per key owns its process scope; leases only count users, so a server outlives the Run that started it and stops once idle, crashed or unhealthy.
export function makeSharedServers<Input, Server>(
  options: SharedServerOptions<Input, Server>,
): SharedServers<Input, Server> {
  const entries = new Map<string, Entry<Server>>();
  const failures = new Map<string, number>();
  const initial = Duration.toMillis(options.backoff?.initial ?? "250 millis");
  const maximum = Duration.toMillis(options.backoff?.maximum ?? "10 seconds");

  const stop = (entry: Entry<Server>, crashed: boolean) =>
    Effect.gen(function* () {
      if (entry.stopped) return;
      entry.stopped = true;

      if (entries.get(entry.key) === entry) entries.delete(entry.key);
      if (crashed) failures.set(entry.key, (failures.get(entry.key) ?? 0) + 1);
      else failures.delete(entry.key);

      const reaper = entry.reaper;
      entry.reaper = undefined;

      if (reaper) yield* Fiber.interrupt(reaper);
      yield* Deferred.succeed(entry.lost, undefined);
      yield* Scope.close(entry.scope, Exit.void);
    });

  // SAFETY: a watcher lives in the entry scope that stop() closes, so it hands the stop to a detached fiber instead of interrupting itself.
  const crash = (entry: Entry<Server>) => Effect.asVoid(Effect.forkDetach(stop(entry, true)));

  const watch = (entry: Entry<Server>, started: StartedServer<Server>) =>
    Effect.gen(function* () {
      yield* started.exited.pipe(Effect.andThen(crash(entry)), Effect.forkIn(entry.scope));

      const healthcheck = options.healthcheck;

      if (!healthcheck) return;

      let misses = 0;

      yield* Effect.sleep(healthcheck.interval).pipe(
        Effect.andThen(healthcheck.check(started.server)),
        Effect.catchCause(() => Effect.succeed(false)),
        Effect.flatMap((healthy) => {
          misses = healthy ? 0 : misses + 1;

          return misses >= healthcheck.attempts ? crash(entry) : Effect.void;
        }),
        Effect.forever,
        Effect.forkIn(entry.scope),
      );
    });

  const create = (key: string, input: Input) =>
    Effect.gen(function* () {
      const entry: Entry<Server> = {
        key,
        scope: yield* Scope.make(),
        ready: yield* Deferred.make<Server, EngineError>(),
        lost: yield* Deferred.make<void>(),
        leases: 0,
        reaper: undefined,
        stopped: false,
      };

      entries.set(key, entry);

      const attempt = failures.get(key) ?? 0;
      const delay = attempt === 0 ? 0 : Math.min(initial * 2 ** (attempt - 1), maximum);

      yield* Effect.sleep(Duration.millis(delay)).pipe(
        Effect.andThen(Scope.provide(entry.scope)(options.start(input))),
        Effect.tap((started) => watch(entry, started)),
        Effect.exit,
        Effect.flatMap((exit) =>
          Exit.isSuccess(exit)
            ? Deferred.succeed(entry.ready, exit.value.server)
            : Deferred.failCause(entry.ready, exit.cause).pipe(Effect.andThen(stop(entry, true))),
        ),
        Effect.forkDetach,
      );

      return entry;
    });

  const release = (entry: Entry<Server>) =>
    Effect.gen(function* () {
      entry.leases -= 1;

      if (entry.leases > 0 || entry.stopped) return;

      entry.reaper = yield* Effect.sleep(options.idle).pipe(
        Effect.andThen(
          Effect.suspend(() => {
            entry.reaper = undefined;

            return entry.leases === 0 ? stop(entry, false) : Effect.void;
          }),
        ),
        Effect.forkDetach,
      );
    });

  return {
    acquire: (input) =>
      Effect.gen(function* () {
        const key = options.key(input);
        const existing = entries.get(key);
        const entry = existing && !existing.stopped ? existing : yield* create(key, input);
        const reaper = entry.reaper;

        entry.leases += 1;
        entry.reaper = undefined;

        if (reaper) yield* Fiber.interrupt(reaper);
        yield* Effect.addFinalizer(() => release(entry));

        const server = yield* Deferred.await(entry.ready);

        return {
          server,
          lost: Deferred.await(entry.lost),
          invalidate: stop(entry, true),
        };
      }),
    running: () => entries.size,
    stopAll: Effect.suspend(() =>
      Effect.forEach([...entries.values()], (entry) => stop(entry, false), { discard: true }),
    ),
  };
}
