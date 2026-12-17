/// <reference types="bun-types" />

import { test } from "bun:test";

import { runNodeDaemonFixture } from "./node-daemon";

test("accounts: setup code, invites, roles, device tokens and mission ownership", async () => {
  await runNodeDaemonFixture("accounts");
}, 120_000);
