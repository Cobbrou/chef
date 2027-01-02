/// <reference types="bun-types" />

import { expect, test } from "bun:test";

import type { ThreadEvent } from "@chef/domain";

import { chatBubbles, isLogged, thoughtsBehind } from "../src/chat-bubbles";
import { projectThread } from "../src/thread-projection";

type EventBody<Event = ThreadEvent> = Event extends ThreadEvent
  ? Omit<Event, "missionId" | "runId" | "sequence" | "createdAt">
  : never;

const entriesOf = (bodies: ReadonlyArray<EventBody>) =>
  projectThread(
    bodies.map((body, index): ThreadEvent => ({
      missionId: "mission",
      runId: "run",
      sequence: index + 1,
      createdAt: new Date(Date.UTC(2026, 9, 6, 14, 0, index)).toISOString(),
      ...body,
    })),
  ).entries;

const working: ReadonlyArray<EventBody> = [
  { type: "message-start", messageId: "prompt", role: "user" },
  { type: "message-delta", messageId: "prompt", text: "Fix the matcher" },
  { type: "message-end", messageId: "prompt", error: null },
  { type: "run-status", status: "running", message: null },
  { type: "thinking-delta", text: "It drops slashes." },
  {
    type: "tool-activity",
    callId: "test",
    toolName: "bash",
    status: "completed",
    operation: { command: "bun test matcher" },
  },
];

test("work in progress is not a bubble: it waits behind the answer to come, and is logged", () => {
  const entries = entriesOf(working);
  const { bubbles, unanswered } = chatBubbles(entries);

  expect(bubbles.map(({ kind }) => kind)).toEqual(["message"]);
  expect(unanswered).toHaveLength(1);
  expect(entries.filter(isLogged).map(({ kind }) => kind)).toEqual(["activity"]);
});

test("an answer keeps the thoughts that led to it", () => {
  const entries = entriesOf([
    ...working,
    { type: "message-start", messageId: "answer", role: "assistant" },
    { type: "message-delta", messageId: "answer", text: "Fixed." },
    { type: "message-end", messageId: "answer", error: null },
    { type: "run-status", status: "completed", message: null },
  ]);

  expect(chatBubbles(entries).unanswered).toEqual([]);
  expect(thoughtsBehind(entries, "answer")).toHaveLength(1);
  expect(thoughtsBehind(entries, "prompt")).toEqual([]);
  expect(thoughtsBehind(entries, "missing")).toEqual([]);
});
