/// <reference types="bun-types" />

import { expect, test } from "bun:test";

import { qualify, serverOf, unqualify } from "../src/renderer/shared/api/servers";

const mission = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const thread = "0a1b2c3d-4e5f-4061-8273-94a5b6c7d8e9";

test("a remote server's daemon ids are qualified by it, and This computer's stay as they are", () => {
  const reply = {
    id: "reply-1",
    type: "thread-state",
    mission: { id: mission, name: "Plan", parentMissionId: null, botIds: [thread] },
    events: [{ threadId: thread, model: "fixture/opus", requestId: thread }],
  };

  expect(qualify("local", reply)).toBe(reply);
  expect(qualify("a1b2c3d4", reply)).toEqual({
    id: "reply-1",
    type: "thread-state",
    mission: {
      id: `a1b2c3d4~${mission}`,
      name: "Plan",
      parentMissionId: null,
      botIds: [`a1b2c3d4~${thread}`],
    },
    events: [{ threadId: `a1b2c3d4~${thread}`, model: "fixture/opus", requestId: thread }],
  });

  expect(serverOf(`a1b2c3d4~${mission}`)).toBe("a1b2c3d4");
  expect(serverOf(mission)).toBe("local");
});

test("a request goes to the server its ids name, unwrapped, and never to two servers", () => {
  expect(
    unqualify({ type: "send-message", missionId: `a1b2c3d4~${mission}`, threadId: thread }),
  ).toEqual({
    serverId: "a1b2c3d4",
    value: { type: "send-message", missionId: mission, threadId: thread },
  });

  expect(unqualify({ type: "snapshot" })).toEqual({
    serverId: "local",
    value: { type: "snapshot" },
  });

  expect(() =>
    unqualify({ missionId: `a1b2c3d4~${mission}`, threadId: `ffffffff~${thread}` }),
  ).toThrow("two servers");
});
