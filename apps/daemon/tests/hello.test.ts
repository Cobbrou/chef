/// <reference types="bun-types" />

import { test } from "bun:test";

import { runNodeDaemonFixture } from "./node-daemon";

test("the daemon answers hello and still serves clients that never send it", async () => {
  await runNodeDaemonFixture("hello");
}, 90_000);
