import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

import type { Message } from "@earendil-works/pi-ai";
import { z } from "zod";

import { agyEnvironment, agyExecutable, lastLines } from "./agy";
import { openHooks, type HookAnswer, type HookEvent, type Hooks } from "./hooks";
import { conversationToken, newUserText, type Prompt } from "./prompt";
import { piCall, type PiCall } from "./tools";
import type { Turn } from "./turn";

const exitGraceMs = 2000;

const outdated =
  "This version of the Antigravity CLI doesn't let Chef approve its tools. Run agy update in a terminal, then try again.";

const signedOut =
  "The Antigravity CLI isn't signed in. Sign in to Antigravity CLI again in Settings › Models, then try again.";

const unusableQuestion =
  "Chef can't show this question. Write it in your reply instead, then end your turn.";

const settings = JSON.stringify({ agentMode: "", toolPermission: "request-review" });

const StepUpdate = z.object({
  conversation_id: z.string(),
  step_index: z.number(),
  state: z.string(),
  step_type: z.string(),
  text_delta: z.string().optional(),
  usage: z
    .object({
      input_tokens: z.number().default(0),
      output_tokens: z.number().default(0),
      cache_read_tokens: z.number().default(0),
    })
    .optional(),
  tool_info: z
    .object({
      output: z.string().optional(),
      error: z.object({ message: z.string().default("The tool failed.") }).optional(),
    })
    .optional(),
});

const Result = z.object({
  status: z.string(),
  response: z.string().default(""),
  error: z.union([z.string(), z.json().transform((error) => JSON.stringify(error))]).default(""),
  denied_actions: z.array(z.object({ action: z.string() })).default([]),
});

export const StreamLine = z.discriminatedUnion("event", [
  z.object({ event: z.literal("init"), conversation_id: z.string() }),
  z.object({ event: z.literal("step_update"), step_update: StepUpdate }),
  z.object({ event: z.literal("result"), result: Result }),
]);

export type StreamLine = z.infer<typeof StreamLine>;

export interface ToolOutcome {
  readonly text: string;
  readonly failed: boolean;
}

interface Call {
  readonly step: string;
  readonly conversationId: string;
  readonly pi: PiCall;
  readonly decision: PromiseWithResolvers<HookAnswer>;
  readonly outcome: PromiseWithResolvers<ToolOutcome>;
  decided: boolean;
}

type Pending =
  | { readonly type: "text"; readonly delta: string }
  | { readonly type: "text-end" }
  | { readonly type: "usage"; readonly usage: Parameters<Turn["usage"]>[0] }
  | { readonly type: "call"; readonly id: string; readonly call: Call }
  | { readonly type: "finish" }
  | { readonly type: "fail"; readonly message: string };

export interface RunRequest {
  readonly cwd: string;
  readonly sessionId: string;
  readonly model: string | undefined;
  readonly prompt: Prompt;
  readonly env: Readonly<Record<string, string>> | undefined;
  readonly ended: () => void;
  readonly lost: () => void;
}

const stepKey = (conversationId: string, step: number) => `${conversationId}:${step}`;

export class Run {
  private child: ChildProcessWithoutNullStreams | undefined;
  private hooks: Hooks | undefined;
  private conversationId: string | undefined;
  private turn: Turn | undefined;
  private attached = Promise.withResolvers<void>();
  private readonly pending: Pending[] = [];
  private readonly calls = new Map<string, Call>();
  private steering: string[] = [];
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

    const { cwd, env, model, prompt } = this.request;
    const child = spawn(
      executable,
      [
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--disable-slash-commands",
        "--settings",
        settings,
        "--add-dir",
        hooks.directory,
        ...(model === undefined ? [] : ["--model", model]),
        ...(prompt.resume === undefined ? [] : ["--conversation", prompt.resume]),
      ],
      {
        cwd,
        env: agyEnvironment({ ...env, CHEF_ANTIGRAVITY_HOOKS: hooks.url }),
        detached: process.platform !== "win32",
        windowsHide: true,
      },
    );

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

    this.send(prompt.text);
    void this.read(child);
  }

  attach(turn: Turn): void {
    this.turn = turn;
    this.identify();
    this.attached.resolve();
    this.drain();
  }

  issued(id: string): boolean {
    return this.calls.has(id);
  }

  resume(turn: Turn, messages: ReadonlyArray<Message>): void {
    for (const message of messages) {
      const call = message.role === "toolResult" ? this.calls.get(message.toolCallId) : undefined;

      if (message.role !== "toolResult" || !call) continue;

      if (!call.decided)
        this.decide(call, {
          decision: "deny",
          reason:
            message.content
              .flatMap((part) => (part.type === "text" ? [part.text] : []))
              .join("\n") || "Chef denied this tool.",
        });

      this.calls.delete(message.toolCallId);
    }

    this.steering.push(...newUserText(messages));
    this.attach(turn);
  }

  execute(id: string): Promise<ToolOutcome> | undefined {
    const call = this.calls.get(id);

    if (!call) return undefined;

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
      });
  }

  private send(content: string): void {
    this.child?.stdin.write(`${JSON.stringify({ event: "user", message: { content } })}\n`);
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

        return { injectSteps: this.steering.splice(0).map((userMessage) => ({ userMessage })) };
      }
      case "PreToolUse": {
        if (event.toolCall.name === "ask_question")
          return { decision: "deny", reason: unusableQuestion };

        if (this.closed) return { decision: "deny", reason: "This turn has ended." };

        const { id, name, args } = event.toolCall;
        const call: Call = {
          step: stepKey(event.conversationId, event.stepIdx),
          conversationId: event.conversationId,
          pi: piCall(name, args ?? {}),
          decision: Promise.withResolvers<HookAnswer>(),
          outcome: Promise.withResolvers<ToolOutcome>(),
          decided: false,
        };

        this.calls.set(id, call);
        this.push({ type: "call", id, call });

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

  private async read(child: ChildProcessWithoutNullStreams): Promise<void> {
    for await (const line of createInterface({ input: child.stdout })) {
      const parsed = this.parse(line);

      if (!parsed || this.closed) continue;

      await this.turn?.respond(parsed);
      this.receive(parsed);
    }
  }

  private parse(line: string): StreamLine | undefined {
    try {
      return StreamLine.safeParse(JSON.parse(line)).data;
    } catch {
      return undefined;
    }
  }

  private receive(line: StreamLine): void {
    switch (line.event) {
      case "init":
        this.conversationId = line.conversation_id;
        this.identify();

        return;
      case "step_update":
        this.step(line.step_update);

        return;
      case "result":
        this.result(line.result);
    }
  }

  private step(step: z.infer<typeof StepUpdate>): void {
    const settled = step.state === "DONE" || step.state === "ERROR";

    if (step.step_type === "agent_response") {
      if (!this.hooked) {
        this.fail(outdated);

        return;
      }

      if (step.text_delta) this.push({ type: "text", delta: step.text_delta });
      if (settled) this.push({ type: "text-end" });
      if (step.usage) this.push({ type: "usage", usage: step.usage });

      return;
    }

    if (!settled) return;

    const key = stepKey(step.conversation_id, step.step_index);
    const error = step.tool_info?.error?.message;

    for (const call of this.calls.values())
      if (call.decided && call.step === key)
        call.outcome.resolve({
          text: error ?? step.tool_info?.output ?? "Done.",
          failed: error !== undefined,
        });
  }

  private result(result: z.infer<typeof Result>): void {
    if (result.status !== "SUCCESS") {
      const { error } = result;

      if (this.request.prompt.resume !== undefined && /conversation .* not found/i.test(error)) {
        this.lost();

        return;
      }

      this.fail(
        /authentication|sign in|signed in/i.test(error)
          ? signedOut
          : error || `Antigravity stopped: ${result.status}.`,
      );

      return;
    }

    if (!result.response && result.denied_actions.length > 0) {
      this.fail(
        `Antigravity's own permission rules blocked ${result.denied_actions.map(({ action }) => action).join(", ")}. Change them with /permissions in agy, then try again.`,
      );

      return;
    }

    const steering = this.steering.splice(0);

    if (steering.length > 0) {
      this.send(steering.join("\n\n"));

      return;
    }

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
          turn.text(item.delta);
          break;
        case "text-end":
          turn.endText();
          break;
        case "usage":
          turn.usage(item.usage);
          break;
        case "call":
          turn.call(item.id, item.call.pi);

          while (this.pending[0]?.type === "call") {
            const next = this.pending.shift();

            if (next?.type === "call") turn.call(next.id, next.call.pi);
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
      this.decide(call, { decision: "deny", reason: "This turn has ended." });
      call.outcome.resolve({ text: "The turn ended before this tool finished.", failed: true });
    }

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
