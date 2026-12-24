import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";

import type {
  ContentBlock,
  PromptResponse,
  RequestPermissionRequest,
  SessionUpdate,
} from "@agentclientprotocol/sdk";
import type { Message } from "@earendil-works/pi-ai";

import { Agy, ConversationLost, finalUsage, needsSignIn, reportedUsage, type Usage } from "./acp";
import { agyEnvironment, agyExecutable, lastLines } from "./agy";
import { openHooks, type HookAnswer, type HookEvent, type Hooks } from "./hooks";
import { conversationToken, newUserContent, type Prompt } from "./prompt";
import { piCall, questionCall, type PiCall } from "./tools";
import type { Turn } from "./turn";

const exitGraceMs = 2000;

const outdated =
  "This version of the Antigravity CLI doesn't work with Chef. Run agy update in a terminal, then try again.";

const ungated =
  "The Antigravity CLI ran without asking Chef for approval, so Chef stopped it. Run agy update in a terminal, then try again.";

const signedOut =
  "The Antigravity CLI isn't signed in. Sign in to Antigravity CLI again in Settings › Models, then try again.";

const ended = "This turn has ended.";

const unusableQuestion =
  "Chef can't show this question. Write it in your reply instead, then end your turn.";

const executorError = /^\s*\u26a0 agent executor error:\s*([\s\S]*)$/;

const noUsage: Usage = { input: 0, output: 0, cacheRead: 0 };

export interface ToolOutcome {
  readonly text: string;
  readonly failed: boolean;
}

interface Call {
  readonly conversationId: string;
  readonly pi: PiCall;
  readonly decision: PromiseWithResolvers<HookAnswer>;
  readonly outcome: PromiseWithResolvers<ToolOutcome>;
  decided: boolean;
}

type Pending =
  | {
      readonly type: "text";
      readonly delta: string;
      readonly messageId: string | undefined;
    }
  | { readonly type: "usage"; readonly usage: Usage }
  | { readonly type: "call"; readonly id: string; readonly call: PiCall }
  | { readonly type: "finish" }
  | { readonly type: "fail"; readonly message: string };

export interface RunRequest {
  readonly cwd: string;
  readonly sessionId: string;
  readonly model: string | undefined;
  readonly prompt: Prompt;
  readonly asks: boolean;
  readonly env: Readonly<Record<string, string>> | undefined;
  readonly ended: () => void;
  readonly lost: () => void;
}

const resultText = ({ content }: Extract<Message, { role: "toolResult" }>): string =>
  content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n");

const settledText = (update: Extract<SessionUpdate, { sessionUpdate: "tool_call_update" }>) =>
  (update.content ?? [])
    .flatMap((part) =>
      part.type === "content" && part.content.type === "text" ? [part.content.text] : [],
    )
    .join("\n");

export class Run {
  private child: ChildProcessWithoutNullStreams | undefined;
  private agy: Agy | undefined;
  private hooks: Hooks | undefined;
  private conversationId: string | undefined;
  private messageId: string | undefined;
  private turn: Turn | undefined;
  private attached = Promise.withResolvers<void>();
  private readonly pending: Pending[] = [];
  private readonly calls = new Map<string, Call>();
  private readonly questions = new Map<string, PromiseWithResolvers<string | undefined>>();
  private readonly answers = new Map<string, string>();
  private readonly gated = new Set<string>();
  private readonly approved = new Set<string>();
  private prompting: Promise<void> = Promise.resolve();
  private steered: Promise<void> = Promise.resolve();
  private updates: Promise<void> = Promise.resolve();
  private prompts = 0;
  private used = noUsage;
  private stderr = "";
  private hooked = false;
  private answered = false;
  private closed = false;
  stopped: Promise<void> = Promise.resolve();
  private readonly killNow = () => this.kill("SIGKILL");

  constructor(private readonly request: RunRequest) {}

  async start(turn: Turn): Promise<void> {
    this.attach(turn);

    const executable = agyExecutable();
    const hooks = await openHooks((event) => this.handle(event));

    this.hooks = hooks;

    if (this.closed) {
      hooks.close();

      return;
    }

    const { cwd, env } = this.request;
    const child = spawn(executable, ["acp", "--add-dir", hooks.directory], {
      cwd,
      env: agyEnvironment({ ...env, CHEF_ANTIGRAVITY_HOOKS: hooks.url }),
      detached: process.platform !== "win32",
      windowsHide: true,
    });

    this.child = child;
    process.once("exit", this.killNow);
    this.stopped = once(child, "close").then(
      () => this.exited(),
      (cause: unknown) => {
        this.fail(cause instanceof Error ? cause.message : String(cause));
        this.exited();
      },
    );

    child.stdin.on("error", () => undefined);
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-4000);
    });

    const agy = new Agy(child, {
      update: (sessionId, update) => {
        if (sessionId === this.conversationId)
          this.updates = this.updates.then(() => this.receive(update));
      },
      permitted: (request) => this.permitted(request),
      answer: (toolCallId) => this.answers.get(toolCallId),
    });

    this.agy = agy;
    void this.converse(agy);
  }

  private async converse(agy: Agy): Promise<void> {
    const { cwd, model, prompt } = this.request;

    try {
      if (!(await agy.initialize())) {
        this.fail(outdated);

        return;
      }

      this.conversationId = await agy.open(cwd, prompt.continues, model);
      this.identify();

      if (!this.closed) this.prompting = this.prompt(agy, prompt.content);
    } catch (cause) {
      if (cause instanceof ConversationLost) this.lost();
      else await this.failed(agy, cause);
    }
  }

  private async prompt(agy: Agy, content: readonly ContentBlock[]): Promise<void> {
    if (this.conversationId === undefined) return;

    this.prompts += 1;

    const prompt = this.prompts;

    try {
      const response = await agy.prompt(this.conversationId, content);

      await this.updates;

      if (prompt === this.prompts) this.finish(response);
    } catch (cause) {
      if (prompt === this.prompts) await this.failed(agy, cause);
    }
  }

  private async failed(agy: Agy, cause: unknown): Promise<void> {
    if (agy.closed) {
      await this.stopped;

      return;
    }

    this.fail(
      needsSignIn(cause) ? signedOut : cause instanceof Error ? cause.message : String(cause),
    );
  }

  attach(turn: Turn): void {
    this.turn = turn;
    this.identify();
    this.attached.resolve();
    this.drain();
  }

  issued(id: string): boolean {
    return this.calls.has(id) || this.questions.has(id);
  }

  resume(turn: Turn, messages: ReadonlyArray<Message>): void {
    for (const message of messages) {
      if (message.role !== "toolResult") continue;

      const { toolCallId } = message;
      const call = this.calls.get(toolCallId);

      this.questions.get(toolCallId)?.resolve(message.isError ? undefined : resultText(message));
      this.questions.delete(toolCallId);

      if (call && !call.decided)
        this.decide(call, {
          decision: "deny",
          reason: resultText(message) || "Chef denied this tool.",
        });

      this.calls.delete(toolCallId);
    }

    const steering = newUserContent(messages);

    if (this.agy && steering.length > 0) {
      this.steered = this.prompting;
      this.prompting = this.prompt(this.agy, steering);
    }

    this.attach(turn);
  }

  execute(id: string): Promise<ToolOutcome> | undefined {
    const call = this.calls.get(id);

    if (!call) return undefined;

    this.approved.add(id);
    this.decide(call, { decision: "auto_approve" });

    return call.outcome.promise;
  }

  abort(): void {
    this.close("aborted", "Operation aborted");
  }

  private decide(call: Call, answer: HookAnswer): void {
    call.decided = true;
    call.decision.resolve(answer);
  }

  private identify(): void {
    if (this.turn && this.conversationId !== undefined)
      this.turn.output.responseId = conversationToken({
        id: this.conversationId,
        sessionId: this.request.sessionId,
        instructions: this.request.prompt.instructions,
        messageId: this.messageId,
      });
  }

  private async handle(event: HookEvent): Promise<HookAnswer> {
    this.hooked = true;

    switch (event.hookEventName) {
      case "PreInvocation": {
        for (const call of this.calls.values())
          if (call.decided && call.conversationId === event.conversationId)
            call.outcome.resolve({ text: "Done.", failed: false });

        if (this.conversationId !== undefined && event.conversationId !== this.conversationId)
          return {};

        await this.attached.promise;

        await this.steered;

        return {};
      }
      case "PreToolUse": {
        const { id, name, args } = event.toolCall;

        this.gated.add(id);

        if (this.closed) return { decision: "deny", reason: ended };
        if (name === "ask_question") return this.ask(id, questionCall(args ?? {}));

        const call: Call = {
          conversationId: event.conversationId,
          pi: piCall(name, args ?? {}),
          decision: Promise.withResolvers<HookAnswer>(),
          outcome: Promise.withResolvers<ToolOutcome>(),
          decided: false,
        };

        this.calls.set(id, call);
        this.push({ type: "call", id, call: call.pi });

        return call.decision.promise;
      }
      case "PostToolUse":
        this.calls.get(event.toolCall.id)?.outcome.resolve({
          text: event.error || event.result || "Done.",
          failed: Boolean(event.error),
        });

        return {};
    }
  }

  private async ask(id: string, question: PiCall | undefined): Promise<HookAnswer> {
    if (!this.request.asks || !question) return { decision: "deny", reason: unusableQuestion };

    const reply = Promise.withResolvers<string | undefined>();

    this.questions.set(id, reply);
    this.push({ type: "call", id, call: question });

    const answer = await reply.promise;

    if (answer === undefined) return { decision: "deny", reason: unusableQuestion };

    this.answers.set(id, answer);
    this.approved.add(id);

    return { decision: "auto_approve" };
  }

  private permitted({ toolCall }: RequestPermissionRequest): boolean {
    if (this.approved.has(toolCall.toolCallId)) return true;

    this.fail(
      `Antigravity asked for a permission Chef can't show${toolCall.title ? `: ${toolCall.title}` : ""}. Allow it with /permissions in agy, then try again.`,
    );

    return false;
  }

  private async receive(update: SessionUpdate): Promise<void> {
    if (this.closed) return;

    await this.turn?.respond(update);

    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        if (update.content.type === "text") this.reply(update.content.text, update.messageId);

        return;
      case "usage_update":
        this.spend(reportedUsage(update));

        return;
      case "tool_call_update":
        if (update.status === "completed" || update.status === "failed") this.settled(update);
    }
  }

  private reply(text: string, messageId: string | null | undefined): void {
    const error = executorError.exec(text)?.[1]?.trim();

    if (error !== undefined) {
      this.fail(error || "Antigravity couldn't finish this turn.");

      return;
    }

    if (!this.hooked) {
      this.fail(ungated);

      return;
    }

    this.push({ type: "text", delta: text, messageId: messageId ?? undefined });
  }

  private spend(total: Usage | undefined): void {
    if (!total) return;

    const before = total.output < this.used.output ? noUsage : this.used;

    this.used = total;

    if (total.output > before.output)
      this.push({
        type: "usage",
        usage: {
          input: total.input - before.input,
          output: total.output - before.output,
          cacheRead: total.cacheRead - before.cacheRead,
        },
      });
  }

  private settled(update: Extract<SessionUpdate, { sessionUpdate: "tool_call_update" }>): void {
    const failed = update.status === "failed";

    if (!failed && !this.gated.has(update.toolCallId)) {
      this.fail(ungated);

      return;
    }

    const call = this.calls.get(update.toolCallId);

    if (call?.decided) call.outcome.resolve({ text: settledText(update) || "Done.", failed });
  }

  private finish(response: PromptResponse): void {
    if (response.stopReason !== "end_turn") {
      this.fail(`Antigravity stopped before it finished: ${response.stopReason}.`);

      return;
    }

    this.spend(finalUsage(response));
    this.answered = true;
    this.child?.stdin.end();
    this.killSoon();
    this.push({ type: "finish" });
  }

  private lost(): void {
    if (this.closed) return;

    this.closed = true;
    this.turn = undefined;
    this.killSoon();
    this.request.ended();
    this.request.lost();
  }

  private push(item: Pending): void {
    if (this.closed) return;

    this.pending.push(item);
    this.drain();
  }

  private drain(): void {
    while (this.turn && this.pending.length > 0) {
      const turn = this.turn;
      const item = this.pending.shift();

      switch (item?.type) {
        case "text":
          if (item.messageId !== this.messageId) {
            turn.endText();
            this.messageId = item.messageId;
            this.identify();
          }

          turn.text(item.delta);
          break;
        case "usage":
          turn.usage(item.usage);
          break;
        case "call":
          turn.call(item.id, item.call);

          while (this.pending[0]?.type === "call") {
            const next = this.pending.shift();

            if (next?.type === "call") turn.call(next.id, next.call);
          }

          this.detach();
          turn.done("toolUse");
          break;
        case "finish":
          this.detach();
          this.closed = true;
          this.request.ended();
          turn.done("stop");
          break;
        case "fail":
          this.close("error", item.message);
      }
    }
  }

  private detach(): void {
    this.turn = undefined;
    this.messageId = undefined;
    this.attached = Promise.withResolvers<void>();
  }

  private fail(message: string): void {
    this.push({ type: "fail", message });
  }

  private close(reason: "error" | "aborted", message: string): void {
    if (this.closed) return;

    this.closed = true;

    const turn = this.turn;

    this.turn = undefined;
    this.attached.resolve();

    for (const call of this.calls.values()) {
      this.decide(call, { decision: "deny", reason: ended });
      call.outcome.resolve({ text: "The turn ended before this tool finished.", failed: true });
    }

    for (const question of this.questions.values()) question.resolve(undefined);

    if (this.conversationId !== undefined) this.agy?.cancel(this.conversationId);

    this.request.ended();
    this.kill("SIGINT");
    this.killSoon();
    turn?.error(reason, message);
  }

  private killSoon(): void {
    const forced = setTimeout(this.killNow, exitGraceMs);

    void this.stopped.then(() => clearTimeout(forced));
  }

  private kill(signal: "SIGINT" | "SIGKILL"): void {
    const pid = this.child?.pid;

    if (pid === undefined) return;

    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });

      return;
    }

    try {
      process.kill(-pid, signal);
    } catch {
      return;
    }
  }

  private exited(): void {
    process.off("exit", this.killNow);

    if (process.platform !== "win32") this.kill("SIGKILL");

    this.hooks?.close();

    if (!this.answered && !this.closed) {
      const detail = lastLines(this.stderr);

      this.fail(
        `Antigravity stopped before it finished answering.${detail ? `\n\n${detail}` : ""}`,
      );
    }
  }
}
