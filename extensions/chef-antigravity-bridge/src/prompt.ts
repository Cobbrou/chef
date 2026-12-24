import { createHash } from "node:crypto";

import type { ContentBlock } from "@agentclientprotocol/sdk";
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
          part.type === "text" ? part.text : "[An image from earlier in the conversation]",
        )
        .join("\n")
    : content;

  return text.replace(replyGuidance, "").trim();
}

function contentBlocks(text: string, messages: ReadonlyArray<Message>): readonly ContentBlock[] {
  const images = messages.flatMap((message) =>
    message.role === "user" && Array.isArray(message.content)
      ? message.content.flatMap((part): ContentBlock[] =>
          part.type === "image"
            ? [{ type: "image", data: part.data, mimeType: part.mimeType }]
            : [],
        )
      : [],
  );

  const said = text.startsWith("/") ? `<user_message>\n${text}\n</user_message>` : text;

  return said || images.length === 0
    ? [{ type: "text", text: said || "Continue." }, ...images]
    : images;
}

const writtenText = (messages: ReadonlyArray<Message>): string =>
  messages
    .flatMap((message) => {
      if (message.role !== "user") return [];

      const { content } = message;

      return [
        contentText(
          Array.isArray(content) ? content.filter((part) => part.type === "text") : content,
        ),
      ];
    })
    .filter(Boolean)
    .join("\n\n");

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
  readonly messageId: string | undefined;
}

export const conversationToken = ({
  id,
  sessionId,
  instructions,
  messageId,
}: Conversation): string => [id, sessionId, instructions, messageId ?? ""].join("|");

function readToken(token: string | undefined): Conversation | undefined {
  const [id, sessionId, instructions, messageId] = token?.split("|") ?? [];

  return id && sessionId && instructions !== undefined
    ? { id, sessionId, instructions, messageId: messageId || undefined }
    : undefined;
}

export interface Continuation {
  readonly id: string;
  readonly forkAt: string | undefined;
}

export interface Prompt {
  readonly content: readonly ContentBlock[];
  readonly continues: Continuation | undefined;
  readonly instructions: string;
}

interface Previous {
  readonly index: number;
  readonly conversation: Conversation;
  readonly continues: Continuation;
}

function own(
  context: TranscriptContext,
  provider: string,
  sessionId: string,
): Previous | undefined {
  const index = context.messages.findLastIndex(
    (message) =>
      message.role === "assistant" &&
      message.provider === provider &&
      message.responseId !== undefined,
  );

  const message = context.messages[index];
  const conversation = message?.role === "assistant" ? readToken(message.responseId) : undefined;

  if (!conversation) return undefined;

  const { id, messageId } = conversation;

  if (conversation.sessionId === sessionId)
    return { index, conversation, continues: { id, forkAt: undefined } };

  return messageId === undefined
    ? undefined
    : { index, conversation, continues: { id, forkAt: messageId } };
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
  const latest = unseen.slice(answered + 1);
  const guidance = instructions(context);
  const current = digest(guidance);
  const sections = [
    guidance && previous?.conversation.instructions !== current
      ? `<chef_instructions>\nYou work inside the Chef app. Chef shows your plain replies to the user. These instructions may name tools you don't have, such as send_message to the user: skip those and reply in plain text.\n\n${guidance}\n</chef_instructions>`
      : "",
    earlier.length > 0
      ? `<conversation_so_far>\n${earlier.flatMap(rendered).join("\n\n")}\n</conversation_so_far>`
      : "",
    writtenText(latest),
  ];

  return {
    content: contentBlocks(sections.filter(Boolean).join("\n\n"), latest),
    continues: previous?.continues,
    instructions: current,
  };
}

export function newUserContent(messages: ReadonlyArray<Message>): readonly ContentBlock[] {
  return messages.some(({ role }) => role === "user")
    ? contentBlocks(writtenText(messages), messages)
    : [];
}
