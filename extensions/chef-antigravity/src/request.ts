import { createHash, randomUUID } from "node:crypto";

import type { Api, JsonValue, Model, SimpleStreamOptions } from "@earendil-works/pi-ai";
import { z } from "zod";

import { readRequestKey } from "./auth";
import { callAntigravity, signInAgain } from "./client";
import { isClaude, thinkingConfig, thinkingLevel } from "./models";
import { googleSchema } from "./schema";

const Part = z.record(z.string(), z.json());

const GoogleRequest = z.looseObject({
  contents: z.array(z.looseObject({ parts: z.array(Part).default([]) })),
  tools: z
    .array(
      z.object({
        functionDeclarations: z.array(
          z.object({
            name: z.string(),
            description: z.string().default(""),
            parametersJsonSchema: z.json().optional(),
          }),
        ),
      }),
    )
    .optional(),
  toolConfig: z.unknown(),
  generationConfig: z.looseObject({ maxOutputTokens: z.number().optional() }).default({}),
});

const Chunk = z.object({ response: z.json() });

const sessionNumber = (id: string): string =>
  createHash("sha256").update(id).digest().readBigInt64BE().toString();

function claudePart(part: Record<string, JsonValue>): Record<string, JsonValue> {
  if (part.functionCall === undefined) return part;

  const { thoughtSignature: _, ...rest } = part;

  return rest;
}

function envelope(
  model: Model<Api>,
  options: SimpleStreamOptions | undefined,
  project: string,
  body: string,
): string {
  const { toolConfig: _, tools, contents, ...rest } = GoogleRequest.parse(JSON.parse(body));
  const level = thinkingLevel(model, options?.reasoning);

  return JSON.stringify({
    project,
    requestId: `agent-${randomUUID()}`,
    request: {
      ...rest,
      contents: isClaude(model.id)
        ? contents.map((content) => ({ ...content, parts: content.parts.map(claudePart) }))
        : contents,
      tools: tools?.map(({ functionDeclarations }) => ({
        functionDeclarations: functionDeclarations.map(
          ({ name, description, parametersJsonSchema }) => ({
            name,
            description,
            parameters: { type: "OBJECT", ...googleSchema(parametersJsonSchema) },
          }),
        ),
      })),
      generationConfig: {
        ...rest.generationConfig,
        maxOutputTokens: rest.generationConfig.maxOutputTokens ?? model.maxTokens,
        thinkingConfig: thinkingConfig(model.id, level),
      },
      sessionId: sessionNumber(options?.sessionId ?? randomUUID()),
    },
    model: `${model.id}-${level}`,
    userAgent: "antigravity",
    requestType: "agent",
  });
}

function unwrapped(line: string): string {
  if (!line.startsWith("data:")) return line;

  const chunk = Chunk.safeParse(JSON.parse(line.slice("data:".length)));

  return chunk.success ? `data: ${JSON.stringify(chunk.data.response)}` : line;
}

function unwrapLines(): TransformStream<string, string> {
  let pending = "";

  return new TransformStream({
    transform: (chunk, controller) => {
      const lines = (pending + chunk).split(/\r?\n/);

      pending = lines.pop() ?? "";

      for (const line of lines) controller.enqueue(`${unwrapped(line)}\n`);
    },
    flush: (controller) => {
      if (pending) controller.enqueue(`${unwrapped(pending)}\n\n`);
    },
  });
}

const refusedSignIn = (): Response =>
  Response.json(
    { error: { code: 401, status: "UNAUTHENTICATED", message: signInAgain } },
    { status: 401 },
  );

export const antigravityFetch =
  (model: Model<Api>, options: SimpleStreamOptions | undefined): typeof fetch =>
  async (_input, init) => {
    const { token, project } = readRequestKey(options?.apiKey);
    const response = await callAntigravity(
      "streamGenerateContent?alt=sse",
      token,
      envelope(model, options, project, String(init?.body)),
      init?.signal,
    );

    if (response.status === 401) return refusedSignIn();
    if (!response.ok || !response.body) return response;

    return new Response(
      response.body
        .pipeThrough(new TextDecoderStream())
        .pipeThrough(unwrapLines())
        .pipeThrough(new TextEncoderStream()),
      { status: response.status, headers: { "Content-Type": "text/event-stream" } },
    );
  };
