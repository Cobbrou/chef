import {
  Data,
  Deferred,
  Duration,
  Effect,
  Exit,
  Match,
  Option,
  Queue,
  Ref,
  type Scope,
  Stream,
  Cause,
} from "effect";
import { log } from "evlog";

import type { AgentApprovalDecision } from "../../agents";
import {
  EngineProtocolError,
  EngineTurnFailed,
  type EngineError,
  type EngineEvent,
  type EngineSession,
  type OpenSessionInput,
  type ResumeToken,
  type TurnInput,
} from "../Engine";
import { request, send, subscribe } from "./OpenCodeClient";
import {
  approvalRequest,
  beginOpenCodeTurn,
  initialOpenCodeTurn,
  mapOpenCodeEvent,
  sessionUsage,
  type OpenCodeOutput,
  type TurnEnd,
} from "./OpenCodeEvents";
import {
  OpenCodeMessages,
  OpenCodeSessionInfo,
  type OpenCodeEvent,
  type OpenCodePermission,
} from "./OpenCodeProtocol";
import { healthy, type OpenCodeServers } from "./OpenCodeServer";

type Envelope = Data.TaggedEnum<{
  Event: { readonly event: EngineEvent };
  End: {};
  Failure: { readonly error: EngineError };
}>;

const Envelope = Data.taggedEnum<Envelope>();

export interface OpenCodeSessionTiming {
  readonly connect: Duration.Input;
  readonly silence: Duration.Input;
  readonly abortGrace: Duration.Input;
}

export const defaultSessionTiming: OpenCodeSessionTiming = {
  connect: "15 seconds",
  silence: "45 seconds",
  abortGrace: "10 seconds",
};

export interface PermissionRule {
  readonly permission: string;
  readonly pattern: string;
  readonly action: "allow" | "ask" | "deny";
}

export type SessionPurpose =
  | { readonly kind: "conversation" }
  | { readonly kind: "generation"; readonly tools: readonly string[] };

const title = { conversation: "Chef", generation: "Chef generation" } as const;

const sideEffects = [
  "bash",
  "edit",
  "task",
  "webfetch",
  "websearch",
  "question",
  "plan_enter",
  "external_directory",
  "todowrite",
  "skill",
] as const;

// SAFETY: session rules come after the agent's and the user's, and the last match wins, so Chef's broker decides every command and edit and OpenCode never runs a subagent or asks a question Chef can't relay.
export function permissionRules(
  input: Pick<OpenSessionInput, "workspace">,
  purpose: SessionPurpose,
): PermissionRule[] {
  // SAFETY: a `*` deny would also hide OpenCode's StructuredOutput tool, and its free tier refuses requests without tools, so a generation keeps only the read-only workspace tools.
  if (purpose.kind === "generation")
    return [
      ...sideEffects.map((permission) => ({ permission, pattern: "*", action: "deny" as const })),
      ...purpose.tools.map((tool) => ({
        permission: tool.toLowerCase(),
        pattern: "*",
        action: "allow" as const,
      })),
    ];

  return [
    { permission: "bash", pattern: "*", action: "ask" },
    { permission: "edit", pattern: "*", action: "ask" },
    { permission: "task", pattern: "*", action: "deny" },
    { permission: "question", pattern: "*", action: "deny" },
    { permission: "plan_enter", pattern: "*", action: "deny" },
    ...input.workspace.additionalDirectories.map((directory) => ({
      permission: "external_directory",
      pattern: `${directory}/*`,
      action: "allow" as const,
    })),
    ...(input.workspace.protectedDirectories ?? []).map((directory) => ({
      permission: "external_directory",
      pattern: `${directory}/*`,
      action: "deny" as const,
    })),
  ];
}

export function promptModel(model: string | null): { providerID: string; modelID: string } | null {
  const separator = model?.indexOf("/") ?? -1;

  return model && separator > 0 && separator < model.length - 1
    ? { providerID: model.slice(0, separator), modelID: model.slice(separator + 1) }
    : null;
}

interface PromptBody {
  readonly parts: ReadonlyArray<
    | {
        readonly type: "file";
        readonly mime: string;
        readonly filename: string;
        readonly url: string;
      }
    | { readonly type: "text"; readonly text: string }
  >;
  model?: { readonly providerID: string; readonly modelID: string };
  system?: string;
  format?: {
    readonly type: "json_schema";
    readonly schema: NonNullable<OpenSessionInput["schema"]>;
  };
}

export function promptBody(
  input: Pick<OpenSessionInput, "systemPrompt" | "schema">,
  turn: TurnInput,
  model: PromptBody["model"] | null,
): PromptBody {
  const body: PromptBody = {
    parts: [
      ...(turn.images ?? []).map((image, index) => ({
        type: "file" as const,
        mime: image.mediaType,
        filename: `image-${index + 1}`,
        url: `data:${image.mediaType};base64,${image.base64}`,
      })),
      { type: "text", text: turn.prompt },
    ],
  };

  if (model) body.model = model;
  if (input.systemPrompt) body.system = input.systemPrompt;
  if (input.schema) body.format = { type: "json_schema", schema: input.schema };

  return body;
}

const turnFailed = (cause: unknown) => new EngineTurnFailed({ cause });

const stoppedServer = () => new Error("The OpenCode server stopped while this turn was running.");

const deniedForClosedSession: AgentApprovalDecision = {
  decision: "deny",
  message: "This request was interrupted.",
  interrupt: true,
};

const replyBody = (decision: AgentApprovalDecision) =>
  decision.decision === "allow"
    ? { reply: "once" }
    : decision.interrupt
      ? { reply: "reject" }
      : { reply: "reject", message: decision.message ?? "The user denied this request." };

export interface OpenCodeEngineSession extends EngineSession {
  readonly discard: Effect.Effect<void>;
}

export const openOpenCodeSession = (
  servers: OpenCodeServers,
  timing: OpenCodeSessionTiming,
  input: OpenSessionInput,
  purpose: SessionPurpose = { kind: "conversation" },
): Effect.Effect<OpenCodeEngineSession, EngineError, Scope.Scope> =>
  Effect.gen(function* () {
    const lease = yield* servers.acquire({
      executable: input.executable,
      environment: input.environment,
      launchArguments: input.launchArguments,
    });

    const server = lease.server;
    const directory = input.workspace.cwd;
    const scope = yield* Effect.scope;
    const queue = yield* Queue.unbounded<Envelope>();
    const connected = yield* Deferred.make<void>();
    const approvals = new Map<string, AbortController>();
    const silence = Duration.toMillis(timing.silence);
    let lastEvent = Date.now();
    let started = false;
    let completed = false;
    let finished = false;
    let closed = false;
    let interruption: { readonly reason: unknown } | undefined;
    let streamFailure: unknown;
    let turnStartedAt = 0;

    const events = yield* subscribe(server, directory);

    const fail = (cause: unknown) =>
      Effect.suspend(() => {
        if (finished) return Effect.void;
        finished = true;

        for (const controller of approvals.values()) controller.abort();
        approvals.clear();

        return Queue.offer(queue, Envelope.Failure({ error: turnFailed(cause) }));
      });

    const rules = permissionRules(input, purpose);

    const sessionID = yield* Option.match(input.resume, {
      onNone: () =>
        request(server, OpenCodeSessionInfo, {
          method: "POST",
          path: "/session",
          directory,
          body: { title: title[purpose.kind], permission: rules },
        }),
      onSome: (token) =>
        request(server, OpenCodeSessionInfo, {
          method: "PATCH",
          path: `/session/${encodeURIComponent(token.value)}`,
          directory,
          body: { permission: rules },
        }).pipe(
          Effect.mapError(
            () =>
              new EngineProtocolError({
                message: `OpenCode no longer has session ${token.value}. Start a new Thread to continue.`,
              }),
          ),
        ),
    }).pipe(Effect.map(({ id }) => id));

    const state = initialOpenCodeTurn(sessionID);
    const resumeToken: ResumeToken = { engine: "opencode", value: sessionID };
    const token = yield* Ref.make(Option.some(resumeToken));

    const usage = (complete: boolean) =>
      request(server, OpenCodeMessages, {
        path: `/session/${encodeURIComponent(sessionID)}/message`,
        directory,
      }).pipe(
        Effect.map((messages) => messages.map(({ info }) => info)),
        // SAFETY: OpenCode 1.19.3 can't encode a history holding a json_schema prompt, so the messages streamed during this turn stand in for it.
        Effect.orElseSucceed(() => [...state.messages.values()]),
        Effect.map((messages) =>
          sessionUsage(messages, { complete, durationMs: Date.now() - turnStartedAt }),
        ),
      );

    const finish = (end: TurnEnd) =>
      Effect.gen(function* () {
        if (finished) return;

        const report = yield* usage(end.status === "completed" && !interruption);

        if (finished) return;
        yield* Queue.offer(
          queue,
          Envelope.Event({ event: { type: "usage.reported", report, sessionId: sessionID } }),
        );

        if (interruption) return yield* fail(interruption.reason);
        if (end.status === "interrupted") return yield* fail(new Error(end.message));
        if (end.status === "failed") return yield* fail(new Error(end.message));

        finished = true;
        completed = true;
        yield* Queue.offerAll(queue, [
          Envelope.Event({
            event: { type: "turn.completed", structuredOutput: end.structuredOutput },
          }),
          Envelope.End(),
        ]);
      });

    const forward = (event: EngineEvent) =>
      finished ? Effect.void : Queue.offer(queue, Envelope.Event({ event })).pipe(Effect.asVoid);

    const ask = (permission: OpenCodePermission) => {
      const controller = new AbortController();

      if (finished || closed) {
        controller.abort();

        return Effect.void;
      }

      approvals.set(permission.id, controller);

      return forward({
        type: "approval.requested",
        requestId: permission.id,
        request: { ...approvalRequest(permission), signal: controller.signal },
      });
    };

    const deliver = (output: OpenCodeOutput): Effect.Effect<void> =>
      Match.value(output).pipe(
        Match.discriminatorsExhaustive("type")({
          "message.delta": forward,
          "reasoning.delta": forward,
          "tool.updated": forward,
          "permission.asked": ({ permission }) => ask(permission),
          "question.asked": ({ requestId }) =>
            Effect.sync(() =>
              log.warn({ action: "opencode_question_rejected", sessionId: sessionID }),
            ).pipe(
              Effect.andThen(
                send(server, {
                  method: "POST",
                  path: `/question/${encodeURIComponent(requestId)}/reject`,
                  directory,
                }),
              ),
              Effect.ignore,
            ),
          notice: ({ level }) =>
            Effect.sync(() => log.info({ action: "opencode_notice", level, sessionId: sessionID })),
          "turn.ended": ({ end }) => finish(end),
        }),
      );

    const handle = (event: OpenCodeEvent) =>
      Effect.suspend(() => {
        lastEvent = Date.now();

        if (event.type === "server.connected") return Deferred.succeed(connected, undefined);

        if (event.type === "permission.replied" && event.properties.sessionID === sessionID) {
          approvals.get(event.properties.requestID)?.abort();
          approvals.delete(event.properties.requestID);
        }

        return Effect.forEach(mapOpenCodeEvent(state, event), deliver, { discard: true });
      });

    yield* events.pipe(
      Stream.runForEach(handle),
      Effect.exit,
      Effect.flatMap((exit) =>
        Effect.gen(function* () {
          const cause = Exit.isFailure(exit)
            ? Cause.squash(exit.cause)
            : new Error("OpenCode closed its event stream.");

          // SAFETY: a crashed server first shows up as a broken stream; checking its health names the real cause and restarts it without waiting for the next healthcheck.
          const alive = yield* healthy(server);

          streamFailure = alive ? cause : stoppedServer();

          if (!alive) yield* lease.invalidate;
          if (state.running) yield* fail(streamFailure);
        }),
      ),
      Effect.forkIn(scope),
    );

    yield* Deferred.await(connected).pipe(
      Effect.timeoutOrElse({
        duration: timing.connect,
        orElse: () =>
          Effect.fail(
            new EngineProtocolError({ message: "OpenCode didn't open its event stream." }),
          ),
      }),
    );

    yield* lease.lost.pipe(
      Effect.andThen(
        Effect.suspend(() => {
          streamFailure ??= stoppedServer();

          return state.running ? fail(stoppedServer()) : Effect.void;
        }),
      ),
      Effect.forkIn(scope),
    );

    // SAFETY: OpenCode sends a heartbeat every 10 seconds, so a longer silence means a wedged server; restarting it beats a turn that never ends.
    yield* Effect.sleep(Duration.millis(Math.max(silence / 4, 10))).pipe(
      Effect.andThen(
        Effect.suspend(() =>
          state.running && !finished && Date.now() - lastEvent > silence
            ? Effect.andThen(
                fail(new Error("OpenCode stopped sending events; Chef restarted its server.")),
                lease.invalidate,
              )
            : Effect.void,
        ),
      ),
      Effect.forever,
      Effect.forkIn(scope),
    );

    yield* Queue.offer(queue, Envelope.Event({ event: { type: "session.ready", resumeToken } }));

    const abort = send(server, {
      method: "POST",
      path: `/session/${encodeURIComponent(sessionID)}/abort`,
      directory,
      timeout: 5000,
    }).pipe(Effect.ignore);

    const prompt = ({ prompt: text, images }: TurnInput) =>
      Effect.gen(function* () {
        if (interruption) return yield* fail(interruption.reason);
        if (streamFailure !== undefined) return yield* fail(streamFailure);

        const model = promptModel(input.options.model);

        if (input.options.model !== null && model === null)
          return yield* fail(
            new Error(
              `OpenCode model ids look like provider/model; ${input.options.model} isn't one.`,
            ),
          );

        yield* send(server, {
          method: "POST",
          path: `/session/${encodeURIComponent(sessionID)}/prompt_async`,
          directory,
          body: promptBody(input, { prompt: text, images }, model),
        }).pipe(Effect.catch(fail));

        // SAFETY: an abort that lands before OpenCode starts the loop is a no-op, so an interrupt racing the prompt request is sent again once it was accepted.
        if (interruption) yield* abort;
      });

    yield* Effect.addFinalizer(() =>
      Effect.gen(function* () {
        closed = true;

        for (const controller of approvals.values()) controller.abort();
        approvals.clear();

        finished = true;

        if (started && !completed) yield* abort;
      }),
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

    return {
      events: Stream.fromEffectRepeat(pull),
      startTurn: (turn) =>
        Effect.suspend(() => {
          if (started)
            return Effect.fail(
              new EngineProtocolError({ message: "OpenCode runs one turn per Chef session." }),
            );

          started = true;
          beginOpenCodeTurn(state);
          turnStartedAt = Date.now();

          return Queue.offerAll(queue, [
            Envelope.Event({ event: { type: "turn.started" } }),
            Envelope.Event({ event: { type: "generation.started", sessionId: sessionID } }),
          ]).pipe(Effect.andThen(Effect.forkIn(prompt(turn), scope)), Effect.asVoid);
        }),
      interrupt: (reason) =>
        Effect.suspend(() => {
          if (interruption) return Effect.void;
          interruption = { reason: reason ?? new Error("The turn was interrupted.") };

          if (!state.running || finished) return Effect.void;

          return abort.pipe(
            Effect.andThen(Effect.sleep(timing.abortGrace)),
            Effect.andThen(
              Effect.suspend(() =>
                finished ? Effect.void : finish({ status: "interrupted", message: "" }),
              ),
            ),
            Effect.forkIn(scope),
            Effect.asVoid,
          );
        }),
      respond: (requestId, response) =>
        Effect.exit(response).pipe(
          Effect.flatMap((exit) => {
            const controller = approvals.get(requestId);

            if (!controller) return Effect.void;
            approvals.delete(requestId);

            const decision = Exit.isSuccess(exit)
              ? controller.signal.aborted
                ? deniedForClosedSession
                : exit.value
              : {
                  decision: "deny" as const,
                  message: "Chef couldn't get a decision for this request.",
                };

            return send(server, {
              method: "POST",
              path: `/permission/${encodeURIComponent(requestId)}/reply`,
              directory,
              body: replyBody(decision),
            }).pipe(Effect.ignore);
          }),
        ),
      resumeToken: Ref.get(token),
      discard: send(server, {
        method: "DELETE",
        path: `/session/${encodeURIComponent(sessionID)}`,
        directory,
      }).pipe(Effect.ignore),
    };
  });
