/// <reference types="bun-types" />

import { test } from "bun:test";

import { runNodeDaemonFixture } from "./node-daemon";

test("bots are hired, patched, reordered, archived and kept across restarts", async () => {
  await runNodeDaemonFixture("bots");
}, 90_000);
