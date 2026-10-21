import { Cause, Data, Deferred, Effect, Option, Queue, Ref, type Scope, Stream } from "effect";

import type { AgentApprovalDecision, AgentApprovalRequest } from "../../agents";
import { runClaude } from "../../claude";
import { attempt, runPromise } from "../../errors";
import {
  EngineProtocolError,
  EngineTurnFailed,
  type EngineDriver,
  type EngineError,
  type EngineEvent,
  type EngineSession,
  type OpenSessionInput,
  type ResumeToken,
  type TurnInput,
} from "../Engine";

type Envelope = Data.TaggedEnum<{
  Event: { readonly event: EngineEvent; readonly consumed?: Deferred.Deferred<void> };
  End: {};
  Failure: { readonly error: EngineError };
}>;

const Envelope = Data.taggedEnum<Envelope>();

const closedApproval: AgentApprovalDecision = {
  decision: "deny",
  message: "This request was interrupted.",
  interrupt: true,
};

const openSession = (input: OpenSessionInput): Effect.Effect<EngineSession, never, Scope.Scope> =>
  Effect.gen(function* () {
    const queue = yield* Queue.unbounded<Envelope>();
    const resumeToken = yield* Ref.make(input.resume);
    const controller = new AbortController();
    const unconsumed = new Set<Deferred.Deferred<void>>();
    const approvals = new Map<string, Deferred.Deferred<AgentApprovalDecision, unknown>>();
    let requests = 0;
    let closed = false;
    let pulled: Deferred.Deferred<void> | undefined;
    let turn: Promise<void> | undefined;

    const deliver = (event: EngineEvent) =>
      Effect.gen(function* () {
        if (closed) return yield* Effect.interrupt;
        const consumed = yield* Deferred.make<void>();
        unconsumed.add(consumed);
        yield* Queue.offer(queue, Envelope.Event({ event, consumed }));
        yield* Deferred.await(consumed);
      });

    const ask = (request: AgentApprovalRequest) => {
      const requestId = String(++requests);

      return Effect.gen(function* () {
        if (closed) return closedApproval;
        const decision = yield* Deferred.make<AgentApprovalDecision, unknown>();
        approvals.set(requestId, decision);
        yield* Queue.offer(
          queue,
          Envelope.Event({ event: { type: "approval.requested", requestId, request } }),
        );

        return yield* Deferred.await(decision);
      }).pipe(Effect.ensuring(Effect.sync(() => approvals.delete(requestId))));
    };

    const start = ({ prompt, images }: TurnInput) =>
      runPromise(
        attempt(() =>
          runClaude({
            harnessId: "claude",
            executable: input.executable,
            environment: input.environment,
            model: input.options.model,
            effort: input.options.effort,
            fastMode: input.options.fastMode,
            planMode: input.options.planMode,
            launchArguments: input.launchArguments,
            autoCompactWindow: input.options.autoCompactWindow,
            prompt,
            images,
            cwd: input.workspace.cwd,
            directories: input.workspace.additionalDirectories,
            protectedDirectories: input.workspace.protectedDirectories,
            resume: Option.getOrNull(Option.map(input.resume, (token) => token.value)),
            signal: controller.signal,
            schema: input.schema,
            systemPrompt: input.systemPrompt,
            tools: input.tools,
            delegate: input.delegate,
            onSession: (sessionId) => {
              const token: ResumeToken = {
                engine: "claude-code",
                value: sessionId,
                cwd: input.workspace.cwd,
              };

              return runPromise(
                Ref.set(resumeToken, Option.some(token)).pipe(
                  Effect.andThen(deliver({ type: "session.ready", resumeToken: token })),
                ),
              );
            },
            onText: (text) => runPromise(deliver({ type: "message.delta", text })),
            onThinking: (text) => runPromise(deliver({ type: "reasoning.delta", text })),
            onToolActivity: (activity) => runPromise(deliver({ type: "tool.updated", activity })),
            // runClaude reports a null usage right before it starts the query: that is the start of the generation.
            onUsage: (report, sessionId) =>
              runPromise(
                deliver(
                  report === null
                    ? { type: "generation.started", sessionId }
                    : { type: "usage.reported", report, sessionId },
                ),
              ),
            onApproval: (request) => runPromise(ask(request)),
          }),
        ).pipe(
          Effect.matchEffect({
            onFailure: (cause) =>
              Queue.offer(queue, Envelope.Failure({ error: new EngineTurnFailed({ cause }) })),
            onSuccess: ({ structuredOutput }) =>
              Queue.offerAll(queue, [
                Envelope.Event({ event: { type: "turn.completed", structuredOutput } }),
                Envelope.End(),
              ]),
          }),
          Effect.asVoid,
        ),
      );

    const pull = Effect.suspend(() => {
      const previous = pulled;
      pulled = undefined;

      return previous
        ? Effect.sync(() => unconsumed.delete(previous)).pipe(
            Effect.andThen(Deferred.succeed(previous, undefined)),
          )
        : Effect.void;
    }).pipe(
      Effect.andThen(Queue.take(queue)),
      Effect.flatMap(
        Envelope.$match({
          Event: ({ event, consumed }): Effect.Effect<EngineEvent, EngineError | Cause.Done> =>
            Effect.sync(() => {
              pulled = consumed;

              return event;
            }),
          End: () => Cause.done(),
          Failure: ({ error }) => Effect.fail(error),
        }),
      ),
    );

    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        const running = turn;

        closed = true;

        if (!running) return;
        controller.abort();

        for (const consumed of unconsumed) yield* Deferred.interrupt(consumed);
        for (const decision of approvals.values())
          yield* Deferred.succeed(decision, closedApproval);

        yield* Effect.promise(() => running);
      }),
    );

    return {
      events: Stream.fromEffectRepeat(pull),
      startTurn: (turnInput) =>
        Effect.suspend(() => {
          if (turn)
            return Effect.fail(
              new EngineProtocolError({ message: "Claude Code runs one turn per session." }),
            );

          return Queue.offer(queue, Envelope.Event({ event: { type: "turn.started" } })).pipe(
            Effect.andThen(
              Effect.sync(() => {
                turn = start(turnInput);
              }),
            ),
          );
        }),
      interrupt: (reason) => Effect.sync(() => controller.abort(reason)),
      respond: (requestId, response) =>
        Effect.exit(response).pipe(
          Effect.flatMap((exit) => {
            const decision = approvals.get(requestId);

            return decision ? Deferred.done(decision, exit) : Effect.void;
          }),
          Effect.asVoid,
        ),
      resumeToken: Ref.get(resumeToken),
    };
  });

export const claudeCodeDriver: EngineDriver = {
  kind: "claude-code",
  displayName: "Claude Code",
  capabilities: {
    session: {
      resume: true,
      resumeRequiresCwd: true,
      fork: false,
      list: false,
      process: "per-turn",
    },
    turns: { interrupt: true, steer: false, queue: false },
    streaming: { text: true, reasoning: true, toolInput: true },
    approvals: {
      enforcement: "native",
      command: true,
      fileEdit: true,
      questions: true,
      planMode: true,
    },
    options: { modelSelection: true, effort: true, fastMode: true, autoCompactWindow: true },
    usage: { tokens: true, cost: "engine", quotaWindows: true },
    tools: { mcpInjection: true, structuredOutput: true, images: true, restrictTools: true },
  },
  openSession,
};
