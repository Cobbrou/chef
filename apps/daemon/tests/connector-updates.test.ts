/// <reference types="bun-types" />

import { test } from "bun:test";

import { runNodeDaemonFixture } from "./node-daemon";

test("connectors follow the hosted catalog, ask before a new host or sign-in method, and leave edited ones alone", async () => {
  await runNodeDaemonFixture("connector-updates");
}, 90_000);
