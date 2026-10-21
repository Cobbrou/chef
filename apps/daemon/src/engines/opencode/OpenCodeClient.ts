import { StringDecoder } from "node:string_decoder";

import { Effect, Schema, type Scope, Stream } from "effect";

import { EngineProtocolError } from "../Engine";
import { decodeOpenCodeEvent, type OpenCodeEvent } from "./OpenCodeProtocol";

export interface OpenCodeEndpoint {
  readonly url: string;
  readonly authorization: string;
}

export interface OpenCodeRequest {
  readonly method?: "GET" | "POST" | "PATCH" | "DELETE";
  readonly path: string;
  readonly directory?: string;
  readonly body?: unknown;
  readonly timeout?: number;
}

export const requestTimeout = 30_000;

const failure = (message: string) => new EngineProtocolError({ message });

function target(endpoint: OpenCodeEndpoint, path: string, directory: string | undefined): string {
  const url = new URL(path, endpoint.url);

  // SAFETY: the query parameter routes the request to the right project; a header can't carry a non-ASCII path.
  if (directory !== undefined) url.searchParams.set("directory", directory);

  return url.href;
}

export const send = (
  endpoint: OpenCodeEndpoint,
  request: OpenCodeRequest,
): Effect.Effect<string, EngineProtocolError> =>
  Effect.tryPromise({
    try: async (signal) => {
      const headers: Record<string, string> = { authorization: endpoint.authorization };

      if (request.body !== undefined) headers["content-type"] = "application/json";

      const response = await fetch(target(endpoint, request.path, request.directory), {
        method: request.method ?? "GET",
        headers,
        body: request.body === undefined ? undefined : JSON.stringify(request.body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(request.timeout ?? requestTimeout)]),
      });

      const text = await response.text();

      if (!response.ok)
        throw failure(
          `OpenCode answered ${request.method ?? "GET"} ${request.path} with HTTP ${response.status}.`,
        );

      return text;
    },
    catch: (cause) =>
      cause instanceof EngineProtocolError
        ? cause
        : failure(`Chef couldn't reach the OpenCode server for ${request.path}.`),
  });

export const request = <A>(
  endpoint: OpenCodeEndpoint,
  schema: Schema.Decoder<A>,
  options: OpenCodeRequest,
): Effect.Effect<A, EngineProtocolError> =>
  send(endpoint, options).pipe(
    Effect.flatMap((text) =>
      Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(text).pipe(
        Effect.mapError(() =>
          failure(`OpenCode answered ${options.path} with a body Chef couldn't decode.`),
        ),
      ),
    ),
  );

interface SseState {
  readonly decoder: StringDecoder;
  readonly rest: string;
}

// SAFETY: per the SSE spec, an event ends at a blank line and its data is every `data:` line joined with LF; comments and other fields carry nothing Chef reads.
export function parseSse(rest: string, chunk: string): { rest: string; data: string[] } {
  const blocks = (rest + chunk).replace(/\r\n?/g, "\n").split("\n\n");
  const remainder = blocks.pop() ?? "";
  const data = blocks.flatMap((block) => {
    const lines = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(line.startsWith("data: ") ? 6 : 5));

    return lines.length ? [lines.join("\n")] : [];
  });

  return { rest: remainder, data };
}

export const sseData = (
  body: AsyncIterable<Uint8Array>,
): Stream.Stream<string, EngineProtocolError> =>
  Stream.fromAsyncIterable(body, () => failure("The OpenCode event stream broke.")).pipe(
    Stream.mapAccum(
      (): SseState => ({ decoder: new StringDecoder("utf8"), rest: "" }),
      (state, chunk) => {
        const parsed = parseSse(state.rest, state.decoder.write(Buffer.from(chunk)));

        return [{ ...state, rest: parsed.rest }, parsed.data];
      },
    ),
  );

export const decodeEvents = (
  data: Stream.Stream<string, EngineProtocolError>,
): Stream.Stream<OpenCodeEvent, EngineProtocolError> =>
  data.pipe(
    Stream.mapEffect((text) => {
      const decoded = decodeOpenCodeEvent(text);

      return decoded.kind === "invalid"
        ? Effect.fail(
            failure(
              `OpenCode sent a ${decoded.type ?? "malformed"} event this Chef build can't read. Check the OpenCode version.`,
            ),
          )
        : Effect.succeed(decoded.kind === "event" ? [decoded.event] : []);
    }),
    Stream.flattenIterable,
  );

export const subscribe = (
  endpoint: OpenCodeEndpoint,
  directory: string,
): Effect.Effect<
  Stream.Stream<OpenCodeEvent, EngineProtocolError>,
  EngineProtocolError,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const controller = new AbortController();

    yield* Effect.addFinalizer(() => Effect.sync(() => controller.abort()));

    const response = yield* Effect.tryPromise({
      try: () =>
        fetch(target(endpoint, "/event", directory), {
          headers: { authorization: endpoint.authorization, accept: "text/event-stream" },
          signal: controller.signal,
        }),
      catch: () => failure("Chef couldn't subscribe to OpenCode events."),
    });

    if (!response.ok || !response.body)
      return yield* Effect.fail(
        failure(`OpenCode refused the event subscription with HTTP ${response.status}.`),
      );

    return decodeEvents(sseData(response.body));
  });
