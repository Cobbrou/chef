import { Effect } from "effect";

import { ConversationError } from "../conversations";
import { attempt, runPromise } from "../errors";

export interface GenerationRequestsConfig {
  readonly timeout: number;
  readonly messages: {
    readonly busy: string;
    readonly stopped: string;
    readonly timedOut: string;
    readonly failed: string;
  };
}

export class GenerationRequests {
  private readonly active = new Map<string, AbortController>();

  constructor(private readonly config: GenerationRequestsConfig) {}

  cancel(requestId: string): void {
    this.active.get(requestId)?.abort(new ConversationError(this.config.messages.stopped));
  }

  close(): void {
    for (const controller of this.active.values())
      controller.abort(new ConversationError("The local service is shutting down."));
  }

  async run<A>(requestId: string, body: (signal: AbortSignal) => Promise<A>): Promise<A> {
    if (this.active.has(requestId)) throw new ConversationError(this.config.messages.busy);

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new ConversationError(this.config.messages.timedOut)),
      this.config.timeout,
    );

    this.active.set(requestId, controller);

    return runPromise(
      attempt(() => body(controller.signal)).pipe(
        Effect.catch((cause) =>
          Effect.fail(
            controller.signal.aborted && controller.signal.reason instanceof ConversationError
              ? controller.signal.reason
              : cause instanceof Error && cause.constructor === Error
                ? new ConversationError(cause.message || this.config.messages.failed)
                : cause,
          ),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            clearTimeout(timer);
            this.active.delete(requestId);
          }),
        ),
      ),
    );
  }
}
