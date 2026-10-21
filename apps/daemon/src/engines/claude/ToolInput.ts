import { Option } from "effect";

export const toolInputLimit = 65536;

export interface ToolInputBuffer<A> {
  readonly callId: string;
  readonly json: string;
  readonly bytes: number;
  readonly oversized: boolean;
  readonly depth: number;
  readonly inString: boolean;
  readonly escaped: boolean;
  readonly opened: boolean;
  readonly closed: boolean;
  readonly invalid: boolean;
  readonly decoded: Option.Option<Option.Option<A>>;
}

export const emptyToolInput = <A>(callId: string): ToolInputBuffer<A> => ({
  callId,
  json: "",
  bytes: 0,
  oversized: false,
  depth: 0,
  inString: false,
  escaped: false,
  opened: false,
  closed: false,
  invalid: false,
  decoded: Option.none(),
});

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

const isJsonWhitespace = (character: string) =>
  character === " " || character === "\t" || character === "\n" || character === "\r";

function scan<A>(buffer: ToolInputBuffer<A>, partial: string) {
  let { depth, inString, escaped, opened, closed, invalid } = buffer;

  for (let index = 0; index < partial.length && !invalid; index++) {
    const character = partial[index]!;

    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
    } else if (closed || !opened) {
      if (isJsonWhitespace(character)) continue;
      if (closed || (character !== "{" && character !== "[")) invalid = true;
      else {
        opened = true;
        depth = 1;
      }
    } else if (character === '"') inString = true;
    else if (character === "{" || character === "[") depth++;
    else if (character === "}" || character === "]") {
      depth--;
      closed = depth === 0;
    }
  }

  return { depth, inString, escaped, opened, closed, invalid };
}

// SAFETY: the text only parses once its top-level object or array closes, and stays parseable only while whitespace follows; every other prefix is incomplete or has an error no extension can repair. So it is decoded once, when it closes, instead of re-parsing the whole buffer on every delta.
export function appendToolInput<A>(
  buffer: ToolInputBuffer<A>,
  partial: string,
  decode: (json: string) => Option.Option<A>,
): ToolInputBuffer<A> {
  if (buffer.oversized) return buffer;

  const joinsSurrogatePair =
    buffer.json.length > 0 &&
    isHighSurrogate(buffer.json.charCodeAt(buffer.json.length - 1)) &&
    isLowSurrogate(partial.charCodeAt(0));

  const bytes = buffer.bytes + Buffer.byteLength(partial, "utf8") - (joinsSurrogatePair ? 2 : 0);

  if (bytes > toolInputLimit) return { ...emptyToolInput<A>(buffer.callId), oversized: true };

  const json = buffer.json + partial;
  const scanned = scan(buffer, partial);

  return {
    ...buffer,
    ...scanned,
    json,
    bytes,
    decoded:
      scanned.closed && !scanned.invalid && Option.isNone(buffer.decoded)
        ? Option.some(decode(json))
        : buffer.decoded,
  };
}

export const completedToolInput = <A>(buffer: ToolInputBuffer<A>): Option.Option<A> =>
  buffer.oversized || buffer.invalid ? Option.none() : Option.flatten(buffer.decoded);
