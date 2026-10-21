import type { AgentAccount, AgentAccountStatus } from "@chef/domain";
import { Duration, Effect, Result } from "effect";

import { attempt, runPromise } from "../../errors";
import {
  EngineUnavailable,
  type EngineAccounts,
  type EngineCapabilities,
  type EngineDriver,
} from "../Engine";
import { binaryProbeCache, detectExecutable, type DetectedEngine } from "../EngineDetect";
import { makeEngineProcessGroup } from "../EngineProcess";
import { connectAgent, initialize } from "./AcpConnection";
import { acpPresets, type AcpPreset } from "./AcpPresets";
import { openAcpSession } from "./AcpSession";

export interface AcpDriverOptions {
  readonly handshakeTimeout?: Duration.Duration;
}

// SAFETY: these hold for every ACP v1 agent. What depends on the handshake (session/load, image prompts) stays off here; the session checks the live handshake and refuses what the agent doesn't advertise. Options, MCP injection and structured output stay off until the adapter implements them; cost stays "none" because ACP doesn't advertise it, even though a USD cost an agent volunteers is forwarded.
const capabilities: EngineCapabilities = {
  session: {
    resume: false,
    resumeRequiresCwd: true,
    fork: false,
    list: false,
    process: "per-session",
  },
  turns: { interrupt: true, steer: false, queue: false },
  streaming: { text: true, reasoning: true, toolInput: false },
  approvals: {
    enforcement: "native",
    command: true,
    fileEdit: true,
    questions: false,
    planMode: false,
  },
  options: { modelSelection: false, effort: false, fastMode: false, autoCompactWindow: false },
  usage: { tokens: false, cost: "none", quotaWindows: false },
  tools: { mcpInjection: false, structuredOutput: false, images: false, restrictTools: false },
};

const detectTimeout = Duration.seconds(15);

const handshake = (
  preset: AcpPreset,
  executable: string,
  environment: Readonly<Record<string, string | undefined>>,
  timeout: Duration.Duration,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const processes = yield* makeEngineProcessGroup;
      const agent = connectAgent(
        processes,
        preset,
        { command: executable, args: preset.args, environment },
        {
          update: () => undefined,
          permission: () => Promise.reject(new Error("Not in a session.")),
        },
      );

      yield* Effect.addFinalizer(() => Effect.sync(() => agent.connection.close()));

      return yield* initialize(agent, timeout);
    }),
  );

// SAFETY: a binary that answers --version proves nothing; the agent must also answer `initialize` with Chef's ACP version before Chef treats it as installed. The answer is cached like --version, per unchanged binary.
const detect = (preset: AcpPreset, timeout: Duration.Duration): EngineAccounts["detect"] => {
  const handshakes = binaryProbeCache<true>();

  return async (environment, binaryPath) => {
    const detected = await detectExecutable({
      id: preset.id,
      name: preset.displayName,
      command: preset.command,
      environment,
      binaryPath,
    });

    const { executable } = detected;

    if (!executable) return detected;

    const contract = await runPromise(
      attempt(() =>
        handshakes(executable, () =>
          runPromise(handshake(preset, executable, environment, timeout).pipe(Effect.as(true))),
        ),
      ).pipe(Effect.result),
    );

    return Result.isSuccess(contract)
      ? detected
      : {
          ...detected,
          available: false,
          message:
            contract.failure instanceof Error
              ? contract.failure.message
              : `${preset.displayName} didn't answer the ACP handshake.`,
        };
  };
};

const authStatus =
  (preset: AcpPreset) =>
  async (
    account: AgentAccount,
    _environment: NodeJS.ProcessEnv,
    detected: DetectedEngine,
  ): Promise<AgentAccountStatus> => ({
    agentAccountId: account.id,
    available: detected.available,
    authentication: "unknown",
    authKind: "unknown",
    identity: null,
    subscriptionType: null,
    version: detected.version,
    message: detected.available
      ? `${preset.displayName} uses its own sign-in and model settings, which Chef can't verify. Billing unverified.`
      : (detected.message ?? `${preset.displayName} is unavailable.`),
  });

// SAFETY: Chef can't isolate an ACP agent's credentials, so each preset has one account that runs on the agent's own sign-in and configured model.
const accounts = (preset: AcpPreset, timeout: Duration.Duration): EngineAccounts => ({
  supportsProfiles: false,
  profileSubscription: null,
  profileDirectories: [],
  profileEnvironment: async () => null,
  detect: detect(preset, timeout),
  authStatus: authStatus(preset),
  models: async () => ({ models: [], defaultModel: null }),
  usage: async () => ({
    status: "not-applicable",
    subscriptionType: null,
    windows: [],
    message: `${preset.displayName} doesn't report a subscription quota over ACP.`,
  }),
  loginTarget: null,
});

export const acpDriver = (preset: AcpPreset, options: AcpDriverOptions = {}): EngineDriver => ({
  kind: preset.id,
  displayName: preset.displayName,
  capabilities,
  openSession: openAcpSession(preset),
  generate: () =>
    Effect.fail(
      new EngineUnavailable({
        message: `${preset.displayName} over ACP can't run one-shot structured generations.`,
      }),
    ),
  accounts: accounts(preset, options.handshakeTimeout ?? detectTimeout),
});

export const ompDriver = acpDriver(acpPresets.omp);

export const opencodeAcpDriver = acpDriver(acpPresets["opencode-acp"]);
