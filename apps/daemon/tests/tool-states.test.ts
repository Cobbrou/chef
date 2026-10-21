/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";

import type { ToolActivity } from "@chef/domain";
import { Option, Schema } from "effect";

import {
  appendToolInput,
  completedToolInput,
  emptyToolInput,
  toolInputLimit,
} from "../src/engines/claude/ToolInput";
import { advanceTool, type ToolUpdate } from "../src/engines/ToolStates";

const activity = (status: ToolActivity["status"], command?: string): ToolActivity => ({
  callId: "call",
  toolName: "Bash",
  status,
  operation: command === undefined ? {} : { command },
});

const update = (status: ToolActivity["status"], command?: string): ToolUpdate => ({
  callId: "call",
  toolName: "Bash",
  status,
  operation: command === undefined ? undefined : { command },
});

describe("tool state machine", () => {
  const rows: ReadonlyArray<{
    name: string;
    previous: ToolActivity | undefined;
    update: ToolUpdate;
    next: ToolActivity | undefined;
  }> = [
    {
      name: "a new call starts pending",
      previous: undefined,
      update: update("pending"),
      next: activity("pending"),
    },
    {
      name: "a new call may start running",
      previous: undefined,
      update: update("running", "ls"),
      next: activity("running", "ls"),
    },
    {
      name: "pending → running",
      previous: activity("pending"),
      update: update("running", "ls"),
      next: activity("running", "ls"),
    },
    {
      name: "pending → completed",
      previous: activity("pending"),
      update: update("completed"),
      next: activity("completed"),
    },
    {
      name: "running → completed keeps the operation",
      previous: activity("running", "ls"),
      update: update("completed"),
      next: activity("completed", "ls"),
    },
    {
      name: "running → failed keeps the operation",
      previous: activity("running", "ls"),
      update: update("failed"),
      next: activity("failed", "ls"),
    },
    {
      name: "running → running with a new operation",
      previous: activity("running", "ls"),
      update: update("running", "ls -la"),
      next: activity("running", "ls -la"),
    },
    {
      name: "running → running unchanged is dropped",
      previous: activity("running", "ls"),
      update: update("running"),
      next: undefined,
    },
    {
      name: "running never rewinds to pending",
      previous: activity("running", "ls"),
      update: update("pending"),
      next: undefined,
    },
    {
      name: "pending → pending is dropped",
      previous: activity("pending"),
      update: update("pending", "ls"),
      next: undefined,
    },
    {
      name: "completed never resurrects",
      previous: activity("completed", "ls"),
      update: update("running", "rm"),
      next: undefined,
    },
    {
      name: "failed never completes",
      previous: activity("failed"),
      update: update("completed"),
      next: undefined,
    },
    {
      name: "completed → completed is dropped",
      previous: activity("completed"),
      update: update("completed"),
      next: undefined,
    },
    {
      name: "the first tool name wins",
      previous: activity("pending"),
      update: { ...update("running"), toolName: "Renamed" },
      next: activity("running"),
    },
    {
      name: "an empty call id is ignored",
      previous: undefined,
      update: { ...update("pending"), callId: "" },
      next: undefined,
    },
    {
      name: "an empty tool name is ignored",
      previous: undefined,
      update: { ...update("pending"), toolName: "" },
      next: undefined,
    },
    {
      name: "a 256-character call id is kept",
      previous: undefined,
      update: { ...update("pending"), callId: "c".repeat(256) },
      next: { ...activity("pending"), callId: "c".repeat(256) },
    },
    {
      name: "a 257-character call id is ignored",
      previous: undefined,
      update: { ...update("pending"), callId: "c".repeat(257) },
      next: undefined,
    },
    {
      name: "a 257-character tool name is ignored",
      previous: undefined,
      update: { ...update("pending"), toolName: "t".repeat(257) },
      next: undefined,
    },
  ];

  for (const row of rows)
    test(row.name, () => {
      expect(advanceTool(row.previous, row.update)).toEqual(row.next);
    });
});

const Input = Schema.Struct({ command: Schema.optional(Schema.Unknown) });
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Input));

function reparsed(deltas: readonly string[]) {
  let json = "";
  let oversized = false;
  const seen: Array<Option.Option<typeof Input.Type>> = [];

  for (const delta of deltas) {
    if (!oversized) {
      const next = json + delta;

      if (Buffer.byteLength(next, "utf8") > toolInputLimit) {
        json = "";
        oversized = true;
      } else json = next;
    }

    seen.push(oversized || !json ? Option.none() : decode(json));
  }

  return seen;
}

function incremental(deltas: readonly string[]) {
  let buffer = emptyToolInput<typeof Input.Type>("call");

  return deltas.map((delta) => {
    buffer = appendToolInput(buffer, delta, decode);

    return completedToolInput(buffer);
  });
}

function chunkings(text: string, seed: number): string[][] {
  const result: string[][] = [[text], [...text]];
  let state = seed;

  for (let round = 0; round < 12; round++) {
    const chunks: string[] = [];

    for (let offset = 0; offset < text.length;) {
      state = (state * 1103515245 + 12345) % 2147483648;
      const size = 1 + (state % 7);
      chunks.push(text.slice(offset, offset + size));
      offset += size;
    }

    result.push(chunks);
  }

  return result;
}

describe("streamed tool input", () => {
  const texts = [
    '{"command":"ls -la"}',
    '  {"command":"echo \\"}\\" {[ ]}"}  ',
    '{"command":"a\\\\"}',
    '{"command":"私の棚 \u{1F600}"}',
    '{"nested":{"list":[1,{"x":"}"}]},"command":"ok"}',
    '{"command":"done"}   x',
    '{"command":"done"}{"command":"again"}',
    '{"command":"unfinished',
    '{"command":tru}',
    "{]",
    "[1,2]",
    '"scalar"',
    "42",
    "﻿{}",
    "",
    "   ",
    "{}",
  ];

  texts.forEach((text, index) =>
    test(`matches whole-buffer re-decoding after every delta: ${JSON.stringify(text)}`, () => {
      for (const deltas of chunkings(text, index + 1))
        expect(incremental(deltas)).toEqual(reparsed(deltas));
    }),
  );

  for (const row of [
    { name: "exactly 64 KiB", extra: 0 },
    { name: "one byte over 64 KiB", extra: 1 },
  ])
    test(`bounds the input in UTF-8 bytes: ${row.name}`, () => {
      const overhead = '{"command":""}'.length;
      const body = "私".repeat(Math.floor((toolInputLimit - overhead) / 3));
      const padding = "a".repeat(toolInputLimit - overhead - Buffer.byteLength(body) + row.extra);
      const json = `{"command":"${body}${padding}"}`;
      const deltas = [json.slice(0, 1000), json.slice(1000, 30001), json.slice(30001)];

      expect(Buffer.byteLength(json)).toBe(toolInputLimit + row.extra);
      expect(incremental(deltas)).toEqual(reparsed(deltas));
      expect(Option.isSome(incremental(deltas).at(-1)!)).toBe(row.extra === 0);
    });

  test("counts a surrogate pair split across deltas as one 4-byte character", () => {
    const overhead = '{"command":""}'.length;
    const json = `{"command":"${"a".repeat(toolInputLimit - overhead - 4)}\u{1F600}"}`;
    const split = json.indexOf("\u{1F600}") + 1;
    const deltas = [json.slice(0, split), json.slice(split)];

    expect(Buffer.byteLength(json)).toBe(toolInputLimit);
    expect(incremental(deltas)).toEqual(reparsed(deltas));
    expect(Option.isSome(incremental(deltas).at(-1)!)).toBe(true);
  });

  test("decodes a closed input once, however many whitespace deltas follow", () => {
    let calls = 0;
    let buffer = emptyToolInput<typeof Input.Type>("call");
    const counting = (json: string) => {
      calls++;

      return decode(json);
    };

    for (const delta of [...'{"command":"ls"}'].concat(Array(50).fill(" ")))
      buffer = appendToolInput(buffer, delta, counting);

    expect(calls).toBe(1);
    expect(completedToolInput(buffer)).toEqual(Option.some({ command: "ls" }));
  });
});
