import {
  createAssistantMessageEventStream,
  getCurrentTools,
  type Api,
  type AssistantMessageEventStream,
  type Model,
  type SimpleStreamOptions,
  type TranscriptContext,
} from "@earendil-works/pi-ai";

import { AntigravityError } from "./agy";
import { modelSlug } from "./models";
import { promptFor } from "./prompt";
import { Run, type ToolOutcome } from "./run";
import { genericTool, questionTool } from "./tools";
import { Turn } from "./turn";

const conversationsOnly =
  "Antigravity works with its own tools, so it only runs full conversations. Choose another model for this task.";

interface Session {
  readonly id: string;
  readonly cwd: string;
  run: Run | undefined;
  stopping: Promise<void>;
}

interface Request {
  readonly model: Model<Api>;
  readonly context: TranscriptContext;
  readonly options: SimpleStreamOptions | undefined;
  readonly turn: Turn;
}

const registry: unique symbol = Symbol.for("chef.antigravity-bridge.sessions");

// SAFETY: Pi loads a fresh copy of this module for every session, and the copy that registered last serves every session's requests, so turn state lives on globalThis under one registry, keyed by Pi's session id, that every copy shares.
const shared = globalThis as typeof globalThis & { [registry]?: Map<string, Session> };

const sessions = (): Map<string, Session> => (shared[registry] ??= new Map());

export function openSession(id: string, cwd: string): void {
  sessions().set(id, { id, cwd, run: undefined, stopping: Promise.resolve() });
}

export async function closeSession(id: string): Promise<void> {
  const session = sessions().get(id);

  sessions().delete(id);
  session?.run?.abort();
  await session?.stopping;
}

function sessionOf(requestId: string | undefined): Session | undefined {
  if (requestId === undefined) return undefined;

  return (
    sessions().get(requestId) ??
    [...sessions().values()].find(({ id }) => requestId.startsWith(`${id}-`))
  );
}

export function executeTool(id: string): Promise<ToolOutcome> {
  for (const { run } of sessions().values()) {
    const outcome = run?.execute(id);

    if (outcome) return outcome;
  }

  throw new AntigravityError("Only Antigravity can use this tool.");
}

const offers = (context: TranscriptContext, tool: string): boolean =>
  getCurrentTools(context.messages).some(({ name }) => name === tool);

async function serve(request: Request): Promise<void> {
  const { context, options, turn } = request;
  const session = sessionOf(options?.sessionId);

  if (!session || !offers(context, genericTool)) throw new AntigravityError(conversationsOnly);

  const waiting = session.run;
  const answered = context.messages.findLastIndex((message) => message.role === "assistant");
  const latest = context.messages.slice(answered + 1);

  if (
    waiting &&
    latest.some((message) => message.role === "toolResult" && waiting.issued(message.toolCallId))
  ) {
    waiting.resume(turn, latest);

    return;
  }

  waiting?.abort();
  await session.stopping;

  await begin(session, request, false);
}

async function begin(session: Session, request: Request, fresh: boolean): Promise<void> {
  const { model, context, options, turn } = request;
  const slug = modelSlug(model, options?.reasoning);
  const prompt = promptFor(context, model.provider, session.id, fresh);

  await options?.onPayload?.({ model: slug ?? model.id, prompt: prompt.content }, model);
  options?.signal?.throwIfAborted();

  const run = new Run({
    cwd: session.cwd,
    sessionId: session.id,
    model: slug,
    prompt,
    asks: offers(context, questionTool),
    env: options?.env,
    ended: () => {
      if (session.run === run) session.run = undefined;

      session.stopping = run.stopped;
    },
    lost: () => settle(request, begin(session, request, true)),
  });

  session.run = run;
  options?.signal?.addEventListener("abort", () => run.abort(), { once: true });
  await run.start(turn);
}

const settle = ({ options, turn }: Request, served: Promise<void>): void =>
  void served.catch((cause: unknown) =>
    turn.error(
      options?.signal?.aborted ? "aborted" : "error",
      cause instanceof Error ? cause.message : String(cause),
    ),
  );

export function streamAntigravity(
  model: Model<Api>,
  context: TranscriptContext,
  options?: SimpleStreamOptions,
): AssistantMessageEventStream {
  const stream = createAssistantMessageEventStream();
  const request = { model, context, options, turn: new Turn(stream, model, options) };

  settle(request, serve(request));

  return stream;
}
