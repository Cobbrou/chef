import type {
  Api,
  AssistantMessage,
  AssistantMessageEventStream,
  Model,
  SimpleStreamOptions,
  TextContent,
  ToolCall,
} from "@earendil-works/pi-ai";

import type { StreamLine } from "./run";
import type { PiCall } from "./tools";

export interface StepUsage {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_read_tokens: number;
}

export class Turn {
  readonly output: AssistantMessage;
  private started = false;
  private open: { readonly index: number; readonly block: TextContent } | undefined;

  constructor(
    private readonly stream: AssistantMessageEventStream,
    private readonly model: Model<Api>,
    private readonly options: SimpleStreamOptions | undefined,
  ) {
    this.output = {
      role: "assistant",
      content: [],
      api: model.api,
      provider: model.provider,
      model: model.id,
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
      stopReason: "pending",
      timestamp: Date.now(),
    };
  }

  async respond(event: StreamLine): Promise<void> {
    if (!this.started) await this.options?.onResponse?.({ status: 200, headers: {} }, this.model);

    await this.options?.onProviderStreamEvent?.(event, this.model);
  }

  private begin(): void {
    if (this.started) return;
    this.started = true;
    this.stream.push({ type: "start", partial: this.output });
  }

  usage(step: StepUsage): void {
    const { usage } = this.output;

    usage.input = step.input_tokens;
    usage.cacheRead = step.cache_read_tokens;
    usage.output += step.output_tokens;
    usage.totalTokens = usage.input + usage.cacheRead + usage.output;
  }

  text(delta: string): void {
    this.begin();

    if (!this.open) {
      const block: TextContent = { type: "text", text: "" };

      this.open = { index: this.output.content.push(block) - 1, block };
      this.stream.push({
        type: "text_start",
        contentIndex: this.open.index,
        partial: this.output,
      });
    }

    this.open.block.text += delta;
    this.stream.push({
      type: "text_delta",
      contentIndex: this.open.index,
      delta,
      partial: this.output,
    });
  }

  endText(): void {
    if (!this.open) return;

    this.stream.push({
      type: "text_end",
      contentIndex: this.open.index,
      content: this.open.block.text,
      partial: this.output,
    });

    this.open = undefined;
  }

  call(id: string, call: PiCall): void {
    this.endText();
    this.begin();

    const toolCall: ToolCall = { type: "toolCall", id, ...call };
    const contentIndex = this.output.content.push(toolCall) - 1;

    this.stream.push({ type: "toolcall_start", contentIndex, partial: this.output });
    this.stream.push({ type: "toolcall_end", contentIndex, toolCall, partial: this.output });
  }

  done(reason: "stop" | "toolUse"): void {
    this.endText();
    this.begin();
    this.output.stopReason = reason;
    this.stream.push({ type: "done", reason, message: this.output });
    this.stream.end();
  }

  error(reason: "error" | "aborted", message: string): void {
    this.output.stopReason = reason;
    this.output.errorMessage = message;
    this.stream.push({ type: "error", reason, error: this.output });
    this.stream.end();
  }
}
