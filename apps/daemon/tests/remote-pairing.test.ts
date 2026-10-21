/// <reference types="bun-types" />

import { test } from "bun:test";

import { runNodeDaemonFixture } from "./node-daemon";

test("devices pair once, keep their scopes, get revoked and the listener toggles at runtime", async () => {
  await runNodeDaemonFixture("remote-pairing");
}, 120_000);
