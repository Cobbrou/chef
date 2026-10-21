import { EffortLevel, type AgentAccountStatus, type AgentModel } from "@chef/domain";
import { Effect, Match, Schema } from "effect";

import type { EngineAccounts } from "../Engine";
import { unverifiedAccountStatus, type DetectedEngine } from "../EngineDetect";
import { detectPi, piAuthStatus, piModelList, type PiInstallation, type PiModel } from "./PiProbe";

const isEffortLevel = Schema.is(EffortLevel);

const installationOf = (detected: DetectedEngine): PiInstallation | null =>
  detected.available && detected.executable && detected.version
    ? { executable: detected.executable, version: detected.version }
    : null;

export function piAgentModel(model: PiModel): AgentModel {
  const effortLevels = model.effortLevels.filter(isEffortLevel);

  return {
    id: model.id,
    name: model.name,
    description: model.provider,
    fastMode: false,
    reasoning: effortLevels.length > 0,
    effortLevels,
  };
}

export const piAccounts: EngineAccounts = {
  supportsProfiles: false,
  profileDirectories: [],
  profileEnvironment: async () => null,
  detect: (environment, binaryPath) =>
    Effect.runPromise(
      detectPi({ environment, binaryPath }).pipe(
        Effect.match({
          onFailure: (unavailable): DetectedEngine => ({
            id: "pi",
            name: "Pi",
            available: false,
            version: null,
            message: unavailable.message,
            executable: null,
          }),
          onSuccess: ({ executable, version }): DetectedEngine => ({
            id: "pi",
            name: "Pi",
            available: true,
            version,
            message: null,
            executable,
          }),
        }),
      ),
    ),
  authStatus: async (account, environment, detected) => {
    const installation = installationOf(detected);

    if (!installation) return unverifiedAccountStatus(account, detected);

    const status = await Effect.runPromise(piAuthStatus(installation, { environment }));
    const base = {
      agentAccountId: account.id,
      available: true,
      identity: null,
      subscriptionType: null,
      version: detected.version,
    };

    return Match.value(status).pipe(
      Match.discriminatorsExhaustive("state")({
        configured: ({ providers }): AgentAccountStatus => ({
          ...base,
          authentication: "ready",
          authKind: "other",
          message: `Pi uses its own provider sign-ins (${providers.join(", ")}). Billing depends on each provider.`,
        }),
        missing: (): AgentAccountStatus => ({
          ...base,
          authentication: "required",
          authKind: "unknown",
          message:
            "Pi has no provider configured. Run pi in a terminal and use /login, or set a provider API key, then refresh providers.",
        }),
        unknown: ({ reason }): AgentAccountStatus => ({
          ...base,
          authentication: "unknown",
          authKind: "unknown",
          message: `Pi's providers could not be verified. ${reason}`,
        }),
      }),
    );
  },
  models: ({ executable, environment, signal }) =>
    Effect.runPromise(
      piModelList({ executable, version: "" }, { environment }).pipe(
        Effect.map((models) => ({ models: models.map(piAgentModel), defaultModel: null })),
        Effect.orElseSucceed(() => null),
      ),
      { signal },
    ),
  usage: async () => ({
    status: "not-applicable",
    subscriptionType: null,
    windows: [],
    message: "Pi doesn't report subscription quota.",
  }),
  loginTarget: () => null,
};
