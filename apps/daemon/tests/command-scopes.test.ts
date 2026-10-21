/// <reference types="bun-types" />

import { test } from "bun:test";

import { runNodeDaemonFixture } from "./node-daemon";

test("a scoped token runs only its commands and receives only its pushes", async () => {
  await runNodeDaemonFixture("command-scopes");
}, 90_000);
