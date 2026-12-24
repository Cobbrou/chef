import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { Readable, Writable } from "node:stream";

import {
  client,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  RequestError,
  type ClientConnection,
  type ContentBlock,
  type CreateElicitationRequest,
  type CreateElicitationResponse,
  type NewSessionRequest,
  type PromptResponse,
  type RequestPermissionRequest,
  type SessionUpdate,
} from "@agentclientprotocol/sdk";
import { z } from "zod";

import { AntigravityError } from "./agy";
import type { Continuation } from "./prompt";

const forkMethod = "session/fork";
const setModelMethod = "session/set_model";
const promptedMode = "default";
const signInRequired = -32_000;

const Forked = z.object({ sessionId: z.string().min(1) });

const TurnUsage = z.object({
  inputTokens: z.number().default(0),
  outputTokens: z.number().default(0),
  cachedReadTokens: z.number().default(0),
  thoughtTokens: z.number().default(0),
});

const PromptUsage = z.object({ usage: TurnUsage });

const Forks = z.object({ fork: z.looseObject({}) });

const Form = z.object({
  mode: z.literal("form"),
  toolCallId: z.string(),
  requestedSchema: z.object({ properties: z.record(z.string(), z.unknown()) }),
});

const UsageMeta = z.object({ antigravity: z.object({ turnUsage: TurnUsage }) });

const Opened = z.object({
  sessionId: z.string().min(1),
  models: z.object({ currentModelId: z.string() }).nullish(),
  modes: z.object({ currentModeId: z.string() }).nullish(),
});

type Workspace = Pick<NewSessionRequest, "cwd" | "mcpServers">;

type Opened = z.infer<typeof Opened>;

export interface Usage {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
}

const usageOf = (turn: z.infer<typeof TurnUsage> | undefined): Usage | undefined =>
  turn && {
    input: turn.inputTokens,
    output: turn.outputTokens + turn.thoughtTokens,
    cacheRead: turn.cachedReadTokens,
  };

export const reportedUsage = (update: SessionUpdate): Usage | undefined =>
  usageOf(UsageMeta.safeParse(update._meta).data?.antigravity.turnUsage);

export const finalUsage = (response: PromptResponse): Usage | undefined =>
  usageOf(PromptUsage.safeParse(response).data?.usage);

export const needsSignIn = (cause: unknown): boolean =>
  cause instanceof RequestError && cause.code === signInRequired;

export class ConversationLost extends Error {}

export interface AgyHandlers {
  readonly update: (sessionId: string, update: SessionUpdate) => void;
  readonly permitted: (request: RequestPermissionRequest) => boolean;
  readonly answer: (toolCallId: string) => string | undefined;
}

function answered(
  request: CreateElicitationRequest,
  handlers: AgyHandlers,
): CreateElicitationResponse {
  const form = Form.safeParse(request).data;
  const answer = form && handlers.answer(form.toolCallId);

  if (answer === undefined) return { action: "decline" };

  const fields = Object.keys(form?.requestedSchema.properties ?? {}).filter((name) =>
    name.endsWith("_other"),
  );

  return {
    action: "accept",
    content: Object.fromEntries(
      fields.map((name, index) => [name, index === 0 ? answer : "Answered above."]),
    ),
  };
}

export class Agy {
  private readonly connection: ClientConnection;
  private readonly lastReplies = new Map<string, string>();

  constructor(child: ChildProcessWithoutNullStreams, handlers: AgyHandlers) {
    this.connection = client({ name: "chef" })
      .onNotification(methods.client.session.update, ({ params: { sessionId, update } }) => {
        if (update.sessionUpdate === "agent_message_chunk" && update.messageId)
          this.lastReplies.set(sessionId, update.messageId);

        handlers.update(sessionId, update);
      })
      .onRequest(methods.client.session.requestPermission, ({ params }) => {
        const wanted = handlers.permitted(params) ? "allow_once" : "reject_once";
        const option = params.options.find(({ kind }) => kind === wanted);

        return {
          outcome: option
            ? { outcome: "selected", optionId: option.optionId }
            : { outcome: "cancelled" },
        };
      })
      .onRequest(methods.client.elicitation.create, ({ params }) => answered(params, handlers))
      .connect(ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)));
  }

  get closed(): boolean {
    return this.connection.signal.aborted;
  }

  async initialize(): Promise<boolean> {
    const { protocolVersion, agentCapabilities } = await this.connection.agent.request(
      methods.agent.initialize,
      {
        protocolVersion: PROTOCOL_VERSION,
        clientInfo: { name: "chef", title: "Chef", version: "1" },
        clientCapabilities: { elicitation: { form: {} } },
      },
    );

    const sessions = agentCapabilities?.sessionCapabilities;

    return (
      protocolVersion === PROTOCOL_VERSION &&
      Boolean(sessions?.resume) &&
      Forks.safeParse(sessions).success
    );
  }

  async open(cwd: string, continues: Continuation | undefined, model?: string): Promise<string> {
    const { sessionId, models, modes } = await this.conversation(cwd, continues);

    if (modes && modes.currentModeId !== promptedMode)
      await this.connection.agent.request(methods.agent.session.setMode, {
        sessionId,
        modeId: promptedMode,
      });

    if (model !== undefined && models?.currentModelId !== model)
      await this.connection.agent.request(setModelMethod, { sessionId, modelId: model });

    return sessionId;
  }

  prompt(sessionId: string, content: readonly ContentBlock[]): Promise<PromptResponse> {
    return this.connection.agent.request(methods.agent.session.prompt, {
      sessionId,
      prompt: [...content],
    });
  }

  cancel(sessionId: string): void {
    void this.connection.agent
      .notify(methods.agent.session.cancel, { sessionId })
      .catch(() => undefined);
  }

  private async conversation(cwd: string, continues: Continuation | undefined): Promise<Opened> {
    const { agent } = this.connection;
    const workspace: Workspace = { cwd, mcpServers: [] };

    if (!continues) return Opened.parse(await agent.request(methods.agent.session.new, workspace));

    try {
      if (continues.forkAt === undefined)
        return Opened.parse({
          ...(await agent.request(methods.agent.session.resume, {
            ...workspace,
            sessionId: continues.id,
          })),
          sessionId: continues.id,
        });

      return await this.fork(workspace, continues.id, continues.forkAt);
    } catch (cause) {
      if (needsSignIn(cause) || this.closed) throw cause;

      throw new ConversationLost("Antigravity can't continue this conversation.", { cause });
    }
  }

  private async fork(workspace: Workspace, from: string, messageId: string): Promise<Opened> {
    const { agent } = this.connection;
    const { sessionId } = Forked.parse(
      await agent.request(forkMethod, {
        ...workspace,
        sessionId: from,
        _meta: { jetbrains: { air: { fork: { messageId } } } },
      }),
    );

    const loaded = await agent.request(methods.agent.session.load, { ...workspace, sessionId });

    if (this.lastReplies.get(sessionId) !== messageId)
      throw new AntigravityError("Antigravity forked the conversation at another message.");

    return Opened.parse({ ...loaded, sessionId });
  }
}
