/// <reference types="bun-types" />

import { expect, test } from "bun:test";

import { PairingFailed, type PairingFailure as RuntimeFailure } from "@chef/client-runtime/pairing";

import { environmentAccess, failureOfPairing } from "../src/model/pairing-failure";
import type { PairingTarget } from "../src/model/pairing-input";

const target: PairingTarget = {
  url: "http://100.92.41.17:8787",
  credential: { kind: "code", code: "7KQM-4XPD" },
};

const failure = (code: RuntimeFailure, machineName: string | null = null) =>
  failureOfPairing(new PairingFailed(`daemon says ${code}`, code), target, machineName);

test("an expired, used, unknown or cancelled code shows the same screen", () => {
  for (const code of [
    "pairing-expired",
    "pairing-used",
    "pairing-unknown",
    "pairing-cancelled",
  ] as const)
    expect(failure(code, "mac-maison")).toEqual({
      kind: "code-unusable",
      machineName: "mac-maison",
    });

  expect(failure("pairing-expired")).toEqual({ kind: "code-unusable", machineName: null });
});

test("network, route and protocol failures keep their own screens", () => {
  expect(failure("unreachable")).toEqual({ kind: "unreachable", target, timedOut: false });
  expect(failure("insecure-route")).toEqual({ kind: "unsafe-address", target });
  expect(failure("unauthorized")).toEqual({ kind: "refused", target });
  expect(failure("incompatible")).toEqual({
    kind: "incompatible",
    detail: "daemon says incompatible",
  });
});

test("a locked offer, rate limiting and scope refusals show the daemon's message", () => {
  for (const code of [
    "pairing-locked",
    "rate-limited",
    "scope-not-delegable",
    "invalid-code",
    "failed",
  ] as const)
    expect(failure(code)).toEqual({ kind: "failed", detail: `daemon says ${code}` });
});

test("a revoked device is told apart from a refused token", () => {
  const since = "2026-10-21T14:32:00.000Z";

  expect(environmentAccess({ state: "revoked", stateSince: since })).toEqual({
    kind: "revoked",
    at: since,
  });

  expect(environmentAccess({ state: "unauthorized", stateSince: since })).toEqual({
    kind: "refused",
  });

  for (const state of ["idle", "connecting", "connected", "offline", "incompatible"] as const)
    expect(environmentAccess({ state, stateSince: null })).toEqual({ kind: "ok" });
});
