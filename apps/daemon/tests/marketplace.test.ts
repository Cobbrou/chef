/// <reference types="bun-types" />

import { test } from "bun:test";

import { runNodeDaemonFixture } from "./node-daemon";

test("the Marketplace installs, updates and removes entries without losing the user's changes", async () => {
  await runNodeDaemonFixture("marketplace");
}, 90_000);
