import { Cause, Effect, Exit } from "effect";

export async function runEffect<A, E>(effect: Effect.Effect<A, E>): Promise<A> {
  const exit = await Effect.runPromiseExit(effect);

  if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
  return exit.value;
}

export function runEffectSync<A, E>(effect: Effect.Effect<A, E>): A {
  const exit = Effect.runSyncExit(effect);

  if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
  return exit.value;
}
