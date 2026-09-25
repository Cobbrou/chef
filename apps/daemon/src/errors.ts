import { Cause, Effect, Exit, Option, Schema } from "effect";

const SystemErrorFields = Schema.Struct({
  code: Schema.Union(Schema.String, Schema.Number),
  syscall: Schema.optional(Schema.String),
});

/** A Node.js error carrying a `code` such as `ENOENT`, or a child process exit code. */
export type SystemError = Error & typeof SystemErrorFields.Type;

const hasSystemErrorFields = Schema.is(SystemErrorFields);

export const isSystemError = (cause: unknown): cause is SystemError =>
  cause instanceof Error && hasSystemErrorFields(cause);

export const hasErrorCode = (cause: unknown, code: string): boolean =>
  isSystemError(cause) && cause.code === code;

/** Recovers a failure carrying the system error `code` as `Option.none()`. */
export const noneOnErrorCode =
  (code: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<Option.Option<A>, E, R> =>
    effect.pipe(
      Effect.asSome,
      Effect.catchIf(
        (cause) => hasErrorCode(cause, code),
        () => Effect.succeedNone,
      ),
    );

/** Lifts a Promise-returning call, failing with its rejection value untouched. */
export const attempt = <A>(evaluate: () => PromiseLike<A>): Effect.Effect<A, unknown> =>
  Effect.tryPromise({ try: evaluate, catch: (cause) => cause });

/** Runs `effect` at a Promise boundary, rejecting with the original error instead of a `FiberFailure`. */
export const runPromise = <A, E>(effect: Effect.Effect<A, E>): Promise<A> =>
  Effect.runPromiseExit(effect).then(
    Exit.match({
      onSuccess: (value) => value,
      onFailure: (cause) => Promise.reject(Cause.squash(cause)),
    }),
  );
