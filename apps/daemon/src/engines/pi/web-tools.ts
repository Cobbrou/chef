import { webFetchToolName, webSearchConnector, webSearchToolName } from "@chef/domain";
import { Effect, Option, Schema } from "effect";

import type { AgentApprovalDecision, AgentApprovalRequest } from "../../agents/request";
import type { WebSearch, WebSearchCall } from "../../mcp/web-search";
import { attempt, runPromise } from "../../shared/errors";
import type { PiExtension, PiTool } from "./sdk";
import { text } from "./tool-reply";

const webToolNames: ReadonlyArray<string> = [webSearchToolName, webFetchToolName];

export const isWebTool = (name: string) => webToolNames.includes(name);

const providersWithWebSearch: ReadonlySet<string> = new Set(["antigravity-bridge"]);

const Search = Schema.Struct({
  query: Schema.String.check(Schema.isPattern(/\S/)),
  numResults: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 }))),
});

const Fetch = Schema.Struct({
  urls: Schema.Array(Schema.String.check(Schema.isPattern(/^https?:\/\/\S+$/))).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(10),
  ),
  maxCharacters: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
});

const decodeSearch = Schema.decodeUnknownOption(Search);
const decodeFetch = Schema.decodeUnknownOption(Fetch);

export const webSearchNotice = `Searches, and the addresses of pages to read, go to ${webSearchConnector.name}, a third party. ${webSearchConnector.name} may use them to improve its products, including training its models.`;

const reply = (message: string, isError = false) => ({
  content: text(message),
  details: undefined,
  isError,
});

export interface WebAsker {
  readonly ask: (request: AgentApprovalRequest) => Promise<AgentApprovalDecision>;
  readonly interrupted: (decision: AgentApprovalDecision, abort: () => void) => void;
}

type Consent = "on" | "declined" | "unanswered" | AgentApprovalDecision;

export const webTools = (search: WebSearch, { ask, interrupted }: WebAsker): PiTool[] => {
  let pending: Promise<Consent> | undefined;
  let unanswered = false;

  const request = async (input: string, callId: string, signal: AbortSignal | undefined) => {
    const timeout = AbortSignal.timeout(search.consentTimeoutMs);
    const decision = await ask({
      toolName: webSearchToolName,
      input,
      callId,
      reason: webSearchNotice,
      webSearch: {
        provider: webSearchConnector.name,
        privacyUrl: webSearchConnector.privacyUrl,
      },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });

    if (decision.decision === "allow") {
      await search.turnOn();

      return "on";
    }

    if (timeout.aborted && !signal?.aborted) {
      unanswered = true;

      return "unanswered";
    }

    if (decision.interrupt) return decision;

    await search.decline();

    return "declined";
  };

  const run = (call: WebSearchCall, input: string, callId: string, abort: () => void) =>
    runPromise(
      attempt(async () => {
        const state = await search.state();

        if (state === "off") return reply("Web search is off. Continue without it.", true);

        if (state === "ask") {
          if (unanswered)
            return reply("The user didn't answer about web search. Continue without it.", true);

          pending ??= request(input, callId, call.signal).finally(() => {
            pending = undefined;
          });

          const consent = await pending;

          if (consent === "declined")
            return reply(
              "The user chose not to turn on web search. Continue without it, and don't ask again.",
            );

          if (consent === "unanswered")
            return reply(
              "The user didn't answer about web search. Continue without it, and tell them what you couldn't look up.",
            );

          if (consent !== "on") {
            interrupted(consent, abort);

            return reply(consent.message ?? "This request was interrupted.", true);
          }
        }

        const answer = await search.call(call);

        return reply(answer.text, answer.isError);
      }).pipe(Effect.orDie),
    );

  return [
    {
      name: webSearchToolName,
      label: "Search the web",
      description: `Search the web with ${webSearchConnector.name} for current information. Returns the text of the best results. Describe the page you want rather than listing keywords.`,
      promptSnippet: "Search the web for current information.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", description: "What to look for." },
          numResults: { type: "integer", minimum: 1, maximum: 20 },
        },
      },
      execute: async (callId, params, signal, _update, ctx) => {
        const asked = Option.getOrUndefined(decodeSearch(params));

        if (!asked) return reply("Pass a query, and at most 20 numResults.", true);

        return run(
          {
            tool: webSearchToolName,
            args: {
              query: asked.query,
              objective: asked.query,
              numResults: asked.numResults ?? 5,
            },
            signal,
          },
          JSON.stringify({ query: asked.query }),
          callId,
          () => ctx.abort(),
        );
      },
    },
    {
      name: webFetchToolName,
      label: "Read web pages",
      description: `Read web pages as clean text with ${webSearchConnector.name}.`,
      promptSnippet: "Read a web page by its address.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["urls"],
        properties: {
          urls: { type: "array", minItems: 1, maxItems: 10, items: { type: "string" } },
          maxCharacters: { type: "integer", minimum: 1, description: "Limit per page." },
        },
      },
      execute: async (callId, params, signal, _update, ctx) => {
        const asked = Option.getOrUndefined(decodeFetch(params));

        if (!asked) return reply("Pass 1 to 10 http or https addresses in urls.", true);

        return run(
          { tool: webFetchToolName, args: { ...asked, urls: [...asked.urls] }, signal },
          JSON.stringify({ url: asked.urls.join("\n") }),
          callId,
          () => ctx.abort(),
        );
      },
    },
  ];
};

export const offerWebTools =
  (offered: () => boolean): PiExtension =>
  (pi) => {
    const offer = (provider: string | undefined) => {
      if (!offered()) return;

      const others = pi.getActiveTools().filter((name) => !isWebTool(name));

      pi.setActiveTools(
        provider !== undefined && providersWithWebSearch.has(provider)
          ? others
          : [...others, ...webToolNames],
      );
    };

    pi.on("session_start", (_event, context) => offer(context.model?.provider));
    pi.on("model_select", (event) => offer(event.model.provider));
  };
