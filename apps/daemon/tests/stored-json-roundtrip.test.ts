/// <reference types="bun-types" />

import { expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  AgentAccountSettings,
  ApprovalRule,
  ConversationEvent,
  RephraseSettings,
  RunUsage,
  TerminalEvent,
  ThreadLayout,
} from "@chef/domain";
import { Either, Schema } from "effect";

const corpus = fileURLToPath(new URL("./fixtures/stored-json-corpus.json", import.meta.url));
const golden = fileURLToPath(new URL("./golden/stored-json-roundtrip.json", import.meta.url));

const persistedSchemas: Record<string, Schema.Schema.AnyNoContext> = {
  AgentAccountSettings,
  ApprovalRule,
  ConversationEvent,
  RephraseSettings,
  RunUsage,
  TerminalEvent,
  ThreadLayout,
};

type Entry = { name: string; schema: string; stored: string; invalid?: true };

type Result =
  | { name: string; decodes: true; decoded: unknown; encoded: string }
  | { name: string; decodes: false };

function roundTrip({ name, schema, stored }: Entry): Result {
  const json = Schema.parseJson(persistedSchemas[schema]!);
  const decoded = Schema.decodeUnknownEither(json)(stored);

  if (Either.isLeft(decoded)) return { name, decodes: false };

  return {
    name,
    decodes: true,
    decoded: JSON.parse(JSON.stringify(decoded.right)),
    encoded: Schema.encodeSync(json)(decoded.right),
  };
}

test("stored JSON decodes and re-encodes exactly as the golden records (UPDATE_GOLDEN=1 regenerates)", async () => {
  const entries: ReadonlyArray<Entry> = JSON.parse(await readFile(corpus, "utf8"));
  const results = entries.map(roundTrip);

  if (process.env.UPDATE_GOLDEN === "1")
    await writeFile(golden, `${JSON.stringify(results, null, 2)}\n`);

  const expected: ReadonlyArray<Result> = JSON.parse(await readFile(golden, "utf8"));

  expect(results.map(({ name, decodes }) => ({ name, decodes }))).toEqual(
    entries.map(({ name, invalid }) => ({ name, decodes: !invalid })),
  );

  const serialised = (result: Result) => JSON.stringify(result);

  expect(results.map(serialised)).toEqual(expected.map(serialised));
});
