/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";

import type { AgentAccount, AgentAccountStatus } from "@chef/domain";

import { providerState } from "../src/renderer/features/select-model/model/provider-state";

const account: AgentAccount = {
  id: "00000000-0000-4000-8000-000000000001",
  harnessId: "omp",
  name: "OMP",
  enabled: true,
  configDirectory: null,
};

const status = (overrides: Partial<AgentAccountStatus>): AgentAccountStatus => ({
  agentAccountId: account.id,
  available: true,
  authentication: "ready",
  authKind: "other",
  identity: null,
  subscriptionType: null,
  version: "1.0.0",
  message: null,
  ...overrides,
});

const state = (overrides: Partial<AgentAccountStatus>) =>
  providerState(account, { loading: false, status: status(overrides) }, true);

describe("provider state in the model picker", () => {
  test("an engine ready on its own sign-in shows no billing warning", () => {
    expect(state({ message: "Sign-in managed by OMP." })).toEqual({ disabled: false });
  });

  test("real failures keep their warning", () => {
    expect(state({ authentication: "required", authKind: "unknown" })).toEqual({
      status: "Sign-in required",
      disabled: false,
    });

    expect(state({ authentication: "unknown", authKind: "unknown" })).toEqual({
      status: "Connection unverified",
      disabled: false,
    });

    expect(state({ available: false })).toEqual({ status: "Unavailable", disabled: true });
  });

  test("billing stays labelled when it is known to be an API key or unverified", () => {
    expect(state({ authKind: "api-key" })).toEqual({ status: "API billing", disabled: false });
    expect(state({ authKind: "unknown" })).toEqual({
      status: "Billing unverified",
      disabled: false,
    });
  });
});
