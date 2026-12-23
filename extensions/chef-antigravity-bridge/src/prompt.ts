import { createHash } from "node:crypto";

import {
  getCurrentSystemPrompt,
  type AssistantMessage,
  type Message,
  type TranscriptContext,
} from "@earendil-works/pi-ai";

const toolTextLimit = 2000;

const replyGuidance = /<system_reminder>\s*## Talking to the user[\s\S]*?<\/system_reminder>/g;

const clip = (text: string): string =>
  text.length > toolTextLimit ? `${text.slice(0, toolTextLimit)}…` : text;

function contentText(content: Extract<Message, { role: "user" }>["content"]): string {
  const text = Array.isArray(content)
    ? content
        .map((part) =>
          part.type === "text" ? part.text : "[An image Antigravity can't receive from Chef]",
        )
        .join("\n")
    : content;

  return text.replace(replyGuidance, "").trim();
}

const assistantText = (message: AssistantMessage): string =>
  message.content
    .flatMap((part) =>
      part.type === "text"
        ? [part.text]
        : part.type === "toolCall"
          ? [`[Used ${part.name}: ${clip(JSON.stringify(part.arguments))}]`]
          : [],
    )
    .join("\n")
    .trim();

function rendered(message: Message): string[] {
  switch (message.role) {
    case "user":
      return [`User: ${contentText(message.content)}`];
    case "assistant":
      return [`Assistant: ${assistantText(message)}`];
    case "toolResult":
      return [`Tool result: ${clip(contentText(message.content))}`];
    case "system":
      return [];
  }
}

function instructions(context: TranscriptContext): string {
  const prompt = getCurrentSystemPrompt(context.messages);

  return /<addendum>\n([\s\S]*?)\n<\/addendum>/.exec(prompt)?.[1]?.trim() ?? "";
}

const digest = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);

export interface Conversation {
  readonly id: string;
  readonly sessionId: string;
  readonly instructions: string;
}

export const conversationToken = ({ id, sessionId, instructions }: Conversation): string =>
  [id, sessionId, instructions].join("|");

function readToken(token: string | undefined): Conversation | undefined {
  const [id, sessionId, instructions] = token?.split("|") ?? [];

  return id && sessionId && instructions !== undefined
    ? { id, sessionId, instructions }
    : undefined;
}

export interface Prompt {
  readonly text: string;
  readonly resume: string | undefined;
  readonly instructions: string;
}

function own(
  context: TranscriptContext,
  provider: string,
  sessionId: string,
): { readonly index: number; readonly conversation: Conversation } | undefined {
  const index = context.messages.findLastIndex(
    (message) =>
      message.role === "assistant" &&
      message.provider === provider &&
      message.responseId !== undefined,
  );

  const message = context.messages[index];
  const conversation = message?.role === "assistant" ? readToken(message.responseId) : undefined;

  return conversation?.sessionId === sessionId ? { index, conversation } : undefined;
}

export function promptFor(
  context: TranscriptContext,
  provider: string,
  sessionId: string,
  fresh = false,
): Prompt {
  const previous = fresh ? undefined : own(context, provider, sessionId);
  const unseen = context.messages.slice(previous ? previous.index + 1 : 0);
  const answered = unseen.findLastIndex((message) => message.role === "assistant");
  const earlier = answered < 0 ? [] : unseen.slice(0, answered + 1);
  const latest = unseen
    .slice(answered + 1)
    .flatMap((message) => (message.role === "user" ? [contentText(message.content)] : []))
    .join("\n\n");

  const guidance = instructions(context);
  const current = digest(guidance);
  const sections = [
    guidance && previous?.conversation.instructions !== current
      ? `<chef_instructions>\nYou work inside the Chef app. Chef shows your plain replies to the user. These instructions may name tools you don't have, such as send_message to the user: skip those and reply in plain text.\n\n${guidance}\n</chef_instructions>`
      : "",
    earlier.length > 0
      ? `<conversation_so_far>\n${earlier.flatMap(rendered).join("\n\n")}\n</conversation_so_far>`
      : "",
    latest,
  ];

  return {
    text: sections.filter(Boolean).join("\n\n") || "Continue.",
    resume: previous?.conversation.id,
    instructions: current,
  };
}

export const newUserText = (messages: ReadonlyArray<Message>): string[] =>
  messages.flatMap((message) => (message.role === "user" ? [contentText(message.content)] : []));
