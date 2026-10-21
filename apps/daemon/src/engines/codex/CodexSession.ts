import {
  Cause,
  Data,
  Deferred,
  Effect,
  Exit,
  Option,
  Queue,
  Ref,
  Schema,
  type Scope,
  Stream,
} from "effect";

import type { AgentApprovalDecision } from "../../agents";
import {
  EngineProtocolError,
  EngineTurnFailed,
  EngineUnavailable,
  type EngineError,
  type EngineEvent,
  type EngineRequestId,
  type EngineRunOptions,
  type EngineSession,
  type OpenSessionInput,
  type ResumeToken,
  type TurnInput,
} from "../Engine";
import {
  approvalMethods,
  approvalReply,
  automaticReplies,
  closedApproval,
  mapApproval,
  type NativeApproval,
} from "./CodexApprovals";
import { makeCodexTurn, type CodexOutcome, type CodexTurn } from "./CodexEvents";
import type { UntrustedProjects } from "./CodexGuard";
import {
  GetAccountResponse,
  RequestId,
  ServerRequestResolved,
  ThreadResponse,
  TurnScoped,
  TurnStartResponse,
  TurnSteerResponse,
  type Json,
  type NativeParams,
} from "./CodexProtocol";
import {
  connectCodex,
  nativeMessage,
  type CodexClosed,
  type CodexFailure,
  type CodexRpc,
  type Incoming,
} from "./CodexRpc";

type Envelope = Data.TaggedEnum<{
  Event: { readonly event: EngineEvent };
  End: {};
  Failure: { readonly error: EngineError };
}>;

const Envelope = Data.taggedEnum<Envelope>();

interface PendingApproval {
  readonly approval: NativeApproval;
  readonly decision: Deferred.Deferred<AgentApprovalDecision, unknown>;
  readonly withdrawn: AbortController;
}

export interface CodexSessionOptions {
  readonly ephemeral?: boolean;
}

const interruptGrace = "5 seconds";

export const unauthenticatedMessage =
  "Codex native authentication is required. Sign in with the native CLI, then retry this Thread.";

const isNumericId = Schema.is(Schema.Number);

// SAFETY: a JSON-RPC id may be a number or a string; 17 and "17" are different requests.
const requestKey = (id: RequestId): EngineRequestId =>
  isNumericId(id) ? `number:${id}` : `string:${id}`;

const decoded = <A>(schema: Schema.Decoder<A>, value: Json | undefined, method: string) =>
  Option.match(Schema.decodeUnknownOption(schema)(value), {
    onNone: () =>
      Effect.fail(
        new EngineProtocolError({
          message: `Codex answered ${method} in a shape Chef can't read.`,
        }),
      ),
    onSome: Effect.succeed,
  });

const protocolFailure = (failure: CodexFailure | EngineProtocolError) =>
  failure instanceof EngineProtocolError
    ? failure
    : new EngineProtocolError({ message: nativeMessage(failure) });

const decodeStructured = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

function userInput({ prompt, images }: TurnInput): Json[] {
  return [
    { type: "text", text: prompt, text_elements: [] },
    ...(images ?? []).map((image) => ({
      type: "image",
      url: `data:${image.mediaType};base64,${image.base64}`,
    })),
  ];
}

function threadParams(input: OpenSessionInput, projects: UntrustedProjects): NativeParams {
  const config: NativeParams = {
    // SAFETY: Chef can't supervise native child agents or their approvals yet, so Codex may not spawn them.
    "features.multi_agent": false,
    "agents.enabled": false,
    projects,
  };

  if (input.tools !== undefined && input.tools.length === 0) {
    config["features.shell_tool"] = false;
    config.web_search = "disabled";
  }

  const params: NativeParams = {
    cwd: input.workspace.cwd,
    approvalPolicy: "on-request",
    approvalsReviewer: "user",
    sandbox: "read-only",
    config,
  };

  if (input.options.model) params.model = input.options.model;
  if (input.systemPrompt) params.developerInstructions = input.systemPrompt;

  return params;
}

const startThread = (
  rpc: CodexRpc,
  input: OpenSessionInput,
  projects: UntrustedProjects,
  options: CodexSessionOptions,
) =>
  Effect.gen(function* () {
    const account = yield* rpc.request("account/read", { refreshToken: false }).pipe(
      Effect.mapError((failure) => new EngineUnavailable({ message: nativeMessage(failure) })),
      Effect.flatMap((value) => decoded(GetAccountResponse, value, "account/read")),
    );

    if (account.account === null && account.requiresOpenaiAuth)
      return yield* Effect.fail(new EngineUnavailable({ message: unauthenticatedMessage }));

    const params = threadParams(input, projects);

    return yield* Option.match(input.resume, {
      onNone: () =>
        rpc.request("thread/start", { ...params, ephemeral: options.ephemeral === true }).pipe(
          Effect.mapError((failure) => new EngineUnavailable({ message: nativeMessage(failure) })),
          Effect.flatMap((value) => decoded(ThreadResponse, value, "thread/start")),
        ),
      onSome: (token) =>
        rpc.request("thread/resume", { ...params, threadId: token.value, excludeTurns: true }).pipe(
          Effect.mapError(
            (failure) =>
              new EngineProtocolError({
                message: `Codex couldn't resume this conversation: ${nativeMessage(failure)}`,
              }),
          ),
          Effect.flatMap((value) => decoded(ThreadResponse, value, "thread/resume")),
        ),
    });
  });

export const openCodexSession = (
  input: OpenSessionInput,
  sessionOptions: CodexSessionOptions = {},
): Effect.Effect<EngineSession, EngineError, Scope.Scope> =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope;
    const { rpc, projects } = yield* connectCodex({
      executable: input.executable,
      environment: input.environment,
      launchArguments: input.launchArguments,
      directories: [
        input.workspace.cwd,
        ...input.workspace.additionalDirectories,
        ...(input.workspace.protectedDirectories ?? []),
      ],
    });

    const thread = yield* startThread(rpc, input, projects, sessionOptions);
    const threadId = thread.thread.id;
    const token: ResumeToken = { engine: "codex", value: threadId };
    const resumeToken = yield* Ref.make(Option.some(token));
    const queue = yield* Queue.unbounded<Envelope>();
    const approvals = new Map<EngineRequestId, PendingApproval>();
    let options: EngineRunOptions = { model: input.options.model, effort: input.options.effort };
    let turn: CodexTurn | undefined;
    let interruption: Option.Option<unknown> = Option.none();
    let closed: CodexClosed | undefined;

    const offer = (event: EngineEvent) => Queue.offer(queue, Envelope.Event({ event }));

    const withdrawAll = Effect.suspend(() => {
      const pending = [...approvals.values()];
      approvals.clear();

      return Effect.forEach(
        pending,
        (entry) =>
          Effect.sync(() => entry.withdrawn.abort()).pipe(
            Effect.andThen(Deferred.interrupt(entry.decision)),
          ),
        { discard: true },
      );
    });

    const finish = (ending: Exit.Exit<unknown, unknown>) =>
      Effect.gen(function* () {
        if (!turn) return;
        const reason = interruption;

        turn = undefined;
        interruption = Option.none();
        yield* withdrawAll;

        // SAFETY: once Chef interrupted, the turn fails with that reason whatever Codex reports.
        if (Option.isSome(reason))
          return yield* Queue.offer(
            queue,
            Envelope.Failure({ error: new EngineTurnFailed({ cause: reason.value }) }),
          );

        yield* Exit.match(ending, {
          onSuccess: (structuredOutput) =>
            Queue.offerAll(queue, [
              Envelope.Event({ event: { type: "turn.completed", structuredOutput } }),
              Envelope.End(),
            ]),
          onFailure: (cause) =>
            Queue.offer(
              queue,
              Envelope.Failure({ error: new EngineTurnFailed({ cause: Cause.squash(cause) }) }),
            ),
        });
      });

    const structured = (finalText: string | undefined) => {
      if (!input.schema) return Exit.succeed(undefined);
      const value = decodeStructured(finalText ?? "");

      return Option.isSome(value)
        ? Exit.succeed(value.value)
        : Exit.fail(new Error("Codex did not return the structured result."));
    };

    const conclude = (outcome: CodexOutcome) =>
      finish(
        outcome.kind === "completed"
          ? structured(outcome.finalText)
          : Exit.fail(
              new Error(
                outcome.kind === "failed" ? outcome.message : "Codex interrupted this turn.",
              ),
            ),
      );

    const sendInterrupt = (active: CodexTurn) =>
      Effect.gen(function* () {
        if (!active.turnId) return;
        yield* rpc
          .request("turn/interrupt", { threadId, turnId: active.turnId }, "2 seconds")
          .pipe(Effect.ignore);

        yield* Effect.sleep(interruptGrace);

        // SAFETY: a turn that ignores turn/interrupt is stopped with its process.
        if (turn === active) yield* rpc.terminate;
      });

    const awaitDecision = (id: RequestId, requestId: EngineRequestId, entry: PendingApproval) =>
      Deferred.await(entry.decision).pipe(
        Effect.exit,
        Effect.flatMap((exit) => {
          // SAFETY: a withdrawn or ended request is never answered; Codex already moved on.
          if (approvals.get(requestId) !== entry) return Effect.void;
          approvals.delete(requestId);

          if (Exit.isSuccess(exit)) return rpc.reply(id, approvalReply(entry.approval, exit.value));
          if (Option.isNone(interruption)) interruption = Option.some(Cause.squash(exit.cause));

          return rpc.reply(id, approvalReply(entry.approval, closedApproval));
        }),
      );

    const handleRequest = (id: RequestId, method: string, params: Json | undefined) =>
      Effect.gen(function* () {
        const automatic = automaticReplies.get(method);

        if (automatic !== undefined) return yield* rpc.reply(id, automatic);

        if (!approvalMethods.has(method))
          return yield* rpc.replyError(
            id,
            -32601,
            "Chef does not support this native server request.",
          );

        const scoped = Schema.decodeUnknownOption(TurnScoped)(params);
        const active = turn;

        if (
          Option.isNone(scoped) ||
          !active ||
          !active.current(scoped.value.threadId, scoped.value.turnId)
        )
          return yield* rpc.replyError(
            id,
            -32602,
            "This native request does not belong to Chef's current turn.",
          );

        const mapped = mapApproval(method, params, active.changedPaths);

        if (Option.isNone(mapped))
          return yield* rpc.replyError(id, -32602, "Chef couldn't read this native request.");

        const requestId = requestKey(id);
        const entry: PendingApproval = {
          approval: mapped.value.native,
          decision: yield* Deferred.make<AgentApprovalDecision, unknown>(),
          withdrawn: new AbortController(),
        };

        approvals.set(requestId, entry);
        yield* offer({
          type: "approval.requested",
          requestId,
          request: { ...mapped.value.request, signal: entry.withdrawn.signal },
        });

        yield* awaitDecision(id, requestId, entry).pipe(Effect.forkIn(scope));
      });

    const withdraw = (params: Json | undefined) =>
      Effect.gen(function* () {
        const resolved = Schema.decodeUnknownOption(ServerRequestResolved)(params);

        if (Option.isNone(resolved) || resolved.value.threadId !== threadId) return;
        const requestId = requestKey(resolved.value.requestId);
        const entry = approvals.get(requestId);

        if (!entry) return;
        approvals.delete(requestId);
        entry.withdrawn.abort();
        yield* Deferred.interrupt(entry.decision);
      });

    const handleNotification = (method: string, params: Json | undefined) =>
      Effect.gen(function* () {
        if (method === "serverRequest/resolved") return yield* withdraw(params);

        const active = turn;

        if (!active) return;
        const step = active.notification(method, params);

        if (step instanceof EngineProtocolError) return yield* finish(Exit.fail(step));

        for (const event of step.events) yield* offer(event);
        if (step.outcome) yield* conclude(step.outcome);
      });

    const handle = (item: Incoming) => {
      if (item.kind === "request") return handleRequest(item.id, item.method, item.params);
      if (item.kind === "notification") return handleNotification(item.method, item.params);

      return Effect.suspend(() => {
        closed = item.reason;

        return finish(Exit.fail(item.reason));
      });
    };

    yield* Effect.gen(function* () {
      for (;;) {
        const item = yield* Queue.take(rpc.incoming);
        yield* handle(item);

        if (item.kind === "closed") return;
      }
    }).pipe(Effect.forkIn(scope));

    yield* offer({ type: "session.ready", resumeToken: token });

    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        const active = turn;

        interruption = Option.orElse(interruption, () =>
          Option.some(new Error("The Codex session was closed.")),
        );

        if (active?.turnId && !closed)
          yield* rpc
            .request("turn/interrupt", { threadId, turnId: active.turnId }, "2 seconds")
            .pipe(Effect.ignore);

        yield* finish(Exit.void);
      }),
    );

    const turnParams = (turnInput: TurnInput): NativeParams => {
      const params: NativeParams = {
        threadId,
        input: userInput(turnInput),
        cwd: input.workspace.cwd,
        approvalPolicy: "on-request",
        approvalsReviewer: "user",
        sandboxPolicy: { type: "readOnly", networkAccess: false },
      };

      if (options.model) params.model = options.model;
      if (options.effort) params.effort = options.effort;
      if (input.schema) params.outputSchema = input.schema;

      return params;
    };

    const runTurn = (active: CodexTurn, turnInput: TurnInput) =>
      Effect.gen(function* () {
        const started = yield* rpc.request("turn/start", turnParams(turnInput)).pipe(
          Effect.mapError(protocolFailure),
          Effect.flatMap((value) => decoded(TurnStartResponse, value, "turn/start")),
        );

        active.turnId ??= started.turn.id;

        if (turn === active && Option.isSome(interruption))
          yield* sendInterrupt(active).pipe(Effect.forkIn(scope));
      }).pipe(
        Effect.catch((failure) => (turn === active ? finish(Exit.fail(failure)) : Effect.void)),
      );

    const pull = Queue.take(queue).pipe(
      Effect.flatMap(
        Envelope.$match({
          Event: ({ event }): Effect.Effect<EngineEvent, EngineError | Cause.Done> =>
            Effect.succeed(event),
          End: () => Cause.done(),
          Failure: ({ error }) => Effect.fail(error),
        }),
      ),
    );

    const session: EngineSession = {
      events: Stream.fromEffectRepeat(pull),
      startTurn: (turnInput) =>
        Effect.suspend(() => {
          if (turn)
            return Effect.fail(
              new EngineProtocolError({
                message:
                  "Codex runs one turn at a time in a session. Steer the running turn instead.",
              }),
            );

          if (closed) return Effect.fail(protocolFailure(closed));

          const active = makeCodexTurn(threadId, options.model ?? thread.model, threadId);
          turn = active;

          return Effect.gen(function* () {
            yield* offer({ type: "turn.started" });
            yield* offer({ type: "generation.started", sessionId: threadId });

            if (Option.isSome(interruption)) return yield* finish(Exit.void);

            yield* runTurn(active, turnInput).pipe(Effect.forkIn(scope));
          });
        }),
      steer: (turnInput) =>
        Effect.suspend(() => {
          const turnId = turn?.turnId;

          if (!turnId)
            return Effect.fail(
              new EngineProtocolError({ message: "No Codex turn is running to steer." }),
            );

          return rpc
            .request("turn/steer", {
              threadId,
              input: userInput(turnInput),
              expectedTurnId: turnId,
            })
            .pipe(
              Effect.mapError(protocolFailure),
              Effect.flatMap((value) => decoded(TurnSteerResponse, value, "turn/steer")),
              Effect.asVoid,
            );
        }),
      setOptions: (next) =>
        Effect.sync(() => {
          options = next;
        }),
      interrupt: (reason) =>
        Effect.suspend(() => {
          if (Option.isSome(interruption)) return Effect.void;
          interruption = Option.some(reason ?? new Error("Codex interrupted this turn."));
          const active = turn;

          if (!active) return Effect.void;

          // SAFETY: Codex settles its own pending requests on interrupt; Chef's waiters must not hold the turn.
          return withdrawAll.pipe(
            Effect.andThen(sendInterrupt(active).pipe(Effect.forkIn(scope))),
            Effect.asVoid,
          );
        }),
      respond: (requestId, response) =>
        Effect.exit(response).pipe(
          Effect.flatMap((exit) => {
            const entry = approvals.get(requestId);

            return entry ? Deferred.done(entry.decision, exit) : Effect.void;
          }),
          Effect.asVoid,
        ),
      resumeToken: Ref.get(resumeToken),
    };

    return session;
  });
