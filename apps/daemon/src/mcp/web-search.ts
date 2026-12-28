import { webFetchToolName, webSearchConnector, webSearchToolName } from "@chef/domain";
import { Effect, Schema } from "effect";

import type { PiMcp } from "../engines/pi/mcp";
import { attempt, runPromise } from "../shared/errors";
import { describe } from "./errors";

export type WebSearchState = "ask" | "on" | "off";

export interface WebSearchReply {
  readonly text: string;
  readonly isError: boolean;
}

export interface WebSearchCall {
  readonly tool: typeof webSearchToolName | typeof webFetchToolName;
  readonly args: Readonly<Record<string, Schema.Json>>;
  readonly signal: AbortSignal | undefined;
}

export interface WebSearch {
  readonly consentTimeoutMs: number;
  readonly state: () => Promise<WebSearchState>;
  readonly turnOn: () => Promise<void>;
  readonly decline: () => Promise<void>;
  readonly call: (call: WebSearchCall) => Promise<WebSearchReply>;
}

export const defaultConsentTimeoutMs = 10 * 60 * 1000;

const requestTimeoutMs = 30_000;

const replyLimit = 60_000;

const remoteTools = {
  [webSearchToolName]: "web_search_exa",
  [webFetchToolName]: "web_fetch_exa",
} as const;

const addKey = `Tell the user they can add their own ${webSearchConnector.name} API key for higher limits: Marketplace › Connectors › ${webSearchConnector.name}, edit the connection, add the header x-api-key.`;

const goOn = "Continue without web search, and tell the user what you couldn't look up.";

const limited = /rate.?limit|too many requests|quota|free.{0,20}limit/i;

const TextContent = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const isText = Schema.is(TextContent);

type Outcome = "answered" | "limit" | "key" | "unreachable";

const failure = (
  mcp: PiMcp,
  cause: unknown,
  reason: string,
): { readonly kind: Outcome; readonly text: string } => {
  const status = cause instanceof mcp.client.McpHttpError ? cause.status : undefined;

  if (status === 429 || limited.test(reason))
    return {
      kind: "limit",
      text: `${webSearchConnector.name}'s rate limit is reached. ${addKey} ${goOn}`,
    };

  if (status === 401 || status === 403)
    return {
      kind: "key",
      text: `${webSearchConnector.name} refused the request (${status}). The user can check the connection and its API key in Marketplace › Connectors; without a key, ${webSearchConnector.name} also refuses proxied connections. ${goOn}`,
    };

  return {
    kind: "unreachable",
    text: `${webSearchConnector.name} couldn't be reached: ${reason.slice(0, 300)} ${goOn}`,
  };
};

type McpClient = InstanceType<PiMcp["client"]["McpClient"]>;

export interface WebSearchConnection {
  readonly mcp: PiMcp;
  readonly client: () => McpClient;
  readonly transport: Parameters<McpClient["connect"]>[0];
  readonly secrets: ReadonlyArray<string>;
}

export function callWebSearch(
  { mcp, client: open, transport, secrets }: WebSearchConnection,
  { tool, args, signal }: WebSearchCall,
): Promise<WebSearchReply & { readonly outcome: Outcome }> {
  const hide = (value: string) =>
    secrets.reduce((hidden, secret) => hidden.replaceAll(secret, "[hidden]"), value);

  const failed = (cause: unknown, reason: string) => {
    const { kind, text } = failure(mcp, cause, reason);

    return { text, isError: true, outcome: kind };
  };

  const answered: Outcome = "answered";

  return runPromise(
    Effect.acquireUseRelease(
      Effect.sync(open),
      (client) =>
        attempt(() => client.connect(transport)).pipe(
          Effect.andThen(
            attempt(() =>
              client.callTool(
                remoteTools[tool],
                { ...args },
                { signal, timeoutMs: requestTimeoutMs },
              ),
            ),
          ),
          Effect.map((result) => {
            const content = hide(
              result.content.flatMap((part) => (isText(part) ? [part.text] : [])).join("\n\n"),
            );

            return result.isError
              ? failed(undefined, content)
              : {
                  text: content.slice(0, replyLimit),
                  isError: false,
                  outcome: answered,
                };
          }),
        ),
      (client) => attempt(() => client.close()).pipe(Effect.ignore),
    ).pipe(Effect.catch((cause) => Effect.succeed(failed(cause, hide(describe(cause)))))),
  );
}
