import { webFetchToolName, webSearchToolName, type WebSearchProvider } from "@chef/domain";
import { Effect, Schema } from "effect";

import type { PiMcp } from "../engines/pi/mcp";
import { attempt, runPromise } from "../shared/errors";
import { describe } from "./errors";

export type WebSearchState = "ask" | "on" | "off";

export interface WebSearchReply {
  readonly text: string;
  readonly isError: boolean;
}

export type WebSearchCall = { readonly signal: AbortSignal | undefined } & (
  | {
      readonly tool: typeof webSearchToolName;
      readonly query: string;
      readonly numResults: number;
    }
  | {
      readonly tool: typeof webFetchToolName;
      readonly urls: ReadonlyArray<string>;
      readonly maxCharacters?: number | undefined;
    }
);

export interface WebSearch {
  readonly consentTimeoutMs: number;
  readonly state: () => Promise<WebSearchState>;
  readonly turnOn: (provider: WebSearchProvider) => Promise<void>;
  readonly decline: () => Promise<void>;
  readonly call: (call: WebSearchCall) => Promise<WebSearchReply>;
}

export const defaultConsentTimeoutMs = 10 * 60 * 1000;

const requestTimeoutMs = 30_000;

const replyLimit = 60_000;

interface RemoteCall {
  readonly name: string;
  readonly args: Record<string, Schema.Json>;
}

interface ProviderAdapter {
  readonly remote: (call: WebSearchCall) => RemoteCall;
  readonly limited: RegExp;
  readonly refusedHint?: string;
  readonly clean?: (content: string) => string;
}

const pages = (
  { urls, maxCharacters }: Extract<WebSearchCall, { tool: typeof webFetchToolName }>,
  limitName: string,
): RemoteCall["args"] => {
  const args: RemoteCall["args"] = { urls: [...urls] };

  if (maxCharacters !== undefined) args[limitName] = maxCharacters;

  return args;
};

const exa: ProviderAdapter = {
  remote: (call) =>
    call.tool === webSearchToolName
      ? {
          name: "web_search_exa",
          args: { query: call.query, objective: call.query, numResults: call.numResults },
        }
      : { name: "web_fetch_exa", args: pages(call, "maxCharacters") },
  limited: /rate.?limit|too many requests|quota|free.{0,20}limit/i,
  refusedHint: "without a key, Exa also refuses proxied connections",
};

const keenable: ProviderAdapter = {
  remote: (call) =>
    call.tool === webSearchToolName
      ? { name: "search_web_pages", args: { query: call.query, max_results: call.numResults } }
      : { name: "fetch_page_content", args: pages(call, "max_chars") },
  limited: /\b(?:public_)?rate_limit_(?:per_second|hourly)\b|keyless_monthly_budget_exhausted/,
  clean: (content) => content.replace(/^session_id: .*\n/, ""),
};

const adapters: Readonly<Record<WebSearchProvider["slug"], ProviderAdapter>> = { exa, keenable };

const adapterOf = ({ slug }: WebSearchProvider) => adapters[slug];

const addKey = (name: string) =>
  `Tell the user they can add their own ${name} API key for higher limits: Marketplace › Connectors › ${name}, edit the connection, add the header x-api-key.`;

const goOn = "Continue without web search, and tell the user what you couldn't look up.";

const TextContent = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const isText = Schema.is(TextContent);

type Outcome = "answered" | "limit" | "key" | "failed" | "unreachable";

const failure = (
  mcp: PiMcp,
  provider: WebSearchProvider,
  cause: unknown,
  reason: string,
): { readonly kind: Outcome; readonly text: string } => {
  const { name } = provider;
  const { limited, refusedHint } = adapterOf(provider);
  const status = cause instanceof mcp.client.McpHttpError ? cause.status : undefined;

  if (status === 429 || limited.test(reason))
    return {
      kind: "limit",
      text: `${name}'s rate limit is reached. ${addKey(name)} ${goOn}`,
    };

  if (status === 401 || status === 403)
    return {
      kind: "key",
      text: `${name} refused the request (${status}). The user can check the connection and its API key in Marketplace › Connectors${refusedHint ? `; ${refusedHint}` : ""}. ${goOn}`,
    };

  if (cause === undefined)
    return { kind: "failed", text: `${name} returned an error: ${reason.slice(0, 600)}` };

  return {
    kind: "unreachable",
    text: `${name} couldn't be reached: ${reason.slice(0, 300)} ${goOn}`,
  };
};

type McpClient = InstanceType<PiMcp["client"]["McpClient"]>;

export interface WebSearchConnection {
  readonly provider: WebSearchProvider;
  readonly mcp: PiMcp;
  readonly client: () => McpClient;
  readonly transport: Parameters<McpClient["connect"]>[0];
  readonly secrets: ReadonlyArray<string>;
}

export function callWebSearch(
  { provider, mcp, client: open, transport, secrets }: WebSearchConnection,
  call: WebSearchCall,
): Promise<WebSearchReply & { readonly outcome: Outcome }> {
  const hide = (value: string) =>
    secrets.reduce((hidden, secret) => hidden.replaceAll(secret, "[hidden]"), value);

  const failed = (cause: unknown, reason: string) => {
    const { kind, text } = failure(mcp, provider, cause, reason);

    return { text, isError: true, outcome: kind };
  };

  const answered: Outcome = "answered";
  const { remote, clean } = adapterOf(provider);
  const { name, args } = remote(call);

  return runPromise(
    Effect.acquireUseRelease(
      Effect.sync(open),
      (client) =>
        attempt(() => client.connect(transport)).pipe(
          Effect.andThen(
            attempt(() =>
              client.callTool(name, args, {
                signal: call.signal,
                timeoutMs: requestTimeoutMs,
              }),
            ),
          ),
          Effect.map((result) => {
            const content = hide(
              result.content.flatMap((part) => (isText(part) ? [part.text] : [])).join("\n\n"),
            );

            return result.isError
              ? failed(undefined, content)
              : {
                  text: (clean?.(content) ?? content).slice(0, replyLimit),
                  isError: false,
                  outcome: answered,
                };
          }),
        ),
      (client) => attempt(() => client.close()).pipe(Effect.ignore),
    ).pipe(Effect.catch((cause) => Effect.succeed(failed(cause, hide(describe(cause)))))),
  );
}
