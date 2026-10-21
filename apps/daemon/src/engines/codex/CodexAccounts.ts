import { realpath, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";

import {
  AgentModel,
  EffortLevel,
  type AgentAccount,
  type AgentAccountStatus,
  type AgentAccountUsage,
} from "@chef/domain";
import { Effect, Match, Option, Result, Schema } from "effect";

import { runPromise } from "../../errors";
import type { EngineAccounts, EngineProbeInput } from "../Engine";
import {
  detectExecutable,
  harnessName,
  installationDirectories,
  unverifiedAccountStatus,
  type DetectedEngine,
  type EngineContract,
} from "../EngineDetect";
import { incompatibleMessage } from "./CodexGuard";
import {
  GetAccountResponse,
  ModelListResponse,
  RateLimitsResponse,
  type Json,
  type RateLimitSnapshot,
} from "./CodexProtocol";
import { connectCodex, nativeMessage, type CodexRpc } from "./CodexRpc";

const profileSelectors = ["CODEX_HOME"] as const;

// SAFETY: a profile must not inherit another identity through these selectors and API keys.
const inheritedCodexSources = new Set<string>([
  ...profileSelectors,
  "CODEX_API_KEY",
  "OPENAI_API_KEY",
]);

const paidPlans: ReadonlySet<string> = new Set([
  "go",
  "plus",
  "pro",
  "prolite",
  "promax",
  "team",
  "self_serve_business_prolite",
  "self_serve_business_usage_based",
  "business",
  "ent26",
  "enterprise_cbp_automation",
  "enterprise_cbp_usage_based",
  "enterprise",
  "edu",
  "edu_plus",
  "edu_pro",
]);

export const codexSubscriptionRequiredMessage =
  "This profile uses a different authentication method. Sign in with a ChatGPT subscription to use it.";

export const codexContract: EngineContract = {
  arguments: ["app-server", "--help"],
  // SAFETY: an unknown subcommand falls through to the interactive CLI and still exits 0, so only the help text proves the contract.
  accepts: (stdout) =>
    stdout.includes("--listen") &&
    stdout.includes("stdio://") &&
    stdout.includes("--strict-config"),
  message: incompatibleMessage,
};

const decodeModel = Schema.decodeUnknownOption(AgentModel);
const isEffortLevel = Schema.is(EffortLevel);

function commandEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...environment,
    PATH: installationDirectories(environment.PATH).join(delimiter),
    NO_COLOR: "1",
  };
}

const probe = <A, E>(
  executable: string,
  environment: NodeJS.ProcessEnv,
  signal: AbortSignal,
  use: (rpc: CodexRpc) => Effect.Effect<A, E>,
): Promise<A> =>
  Effect.runPromise(
    Effect.scoped(
      connectCodex({
        executable,
        environment: commandEnvironment(environment),
        directories: [],
      }).pipe(Effect.flatMap(({ rpc }) => use(rpc))),
    ).pipe(
      Effect.timeoutOrElse({
        duration: "15 seconds",
        orElse: () => Effect.fail(new Error("Codex did not answer in time.")),
      }),
    ),
    { signal },
  );

const read = <A>(
  rpc: CodexRpc,
  method: string,
  params: Json | undefined,
  schema: Schema.Decoder<A>,
) =>
  rpc.request(method, params).pipe(
    Effect.mapError((failure) => new Error(nativeMessage(failure))),
    Effect.flatMap((value) =>
      Option.match(Schema.decodeUnknownOption(schema)(value), {
        onNone: () => Effect.fail(new Error(incompatibleMessage)),
        onSome: Effect.succeed,
      }),
    ),
  );

async function profileEnvironment(
  directory: string,
  inherited: NodeJS.ProcessEnv,
): Promise<NodeJS.ProcessEnv | null> {
  const codexHome = join(directory, "codex");
  const intact = await Promise.all([
    realpath(directory),
    realpath(codexHome),
    stat(directory),
    stat(codexHome),
  ]).catch(() => null);

  if (
    !intact ||
    intact[0] !== directory ||
    intact[1] !== codexHome ||
    !intact[2].isDirectory() ||
    !intact[3].isDirectory()
  )
    return null;

  const environment = { ...inherited };

  for (const key of Object.keys(environment)) {
    const name = process.platform === "win32" ? key.toUpperCase() : key;

    if (inheritedCodexSources.has(name)) delete environment[key];
  }

  environment.CODEX_HOME = codexHome;

  return environment;
}

async function authStatus(
  account: AgentAccount,
  environment: NodeJS.ProcessEnv,
  detected: DetectedEngine,
): Promise<AgentAccountStatus> {
  const { executable } = detected;

  if (!executable || !detected.available) return unverifiedAccountStatus(account, detected);

  const result = await runPromise(
    Effect.result(
      Effect.tryPromise({
        try: (signal) =>
          probe(executable, environment, signal, (rpc) =>
            read(rpc, "account/read", { refreshToken: false }, GetAccountResponse),
          ),
        catch: (cause) => cause,
      }),
    ),
  );

  const base = {
    agentAccountId: account.id,
    available: detected.available,
    version: detected.version,
  };

  if (Result.isFailure(result))
    return {
      ...base,
      authentication: "unknown",
      authKind: "unknown",
      identity: null,
      subscriptionType: null,
      message:
        result.failure instanceof Error
          ? result.failure.message
          : "Codex native authentication could not be verified. Check the CLI and retry.",
    };

  const native = result.success.account;
  const authentication =
    native !== null || !result.success.requiresOpenaiAuth ? "ready" : "required";

  const authKind: AgentAccountStatus["authKind"] =
    authentication === "required"
      ? "unknown"
      : native?.type === "apiKey"
        ? "api-key"
        : native?.type === "chatgpt" && paidPlans.has(native.planType)
          ? "subscription"
          : "other";

  let message = Match.value(authKind).pipe(
    Match.when("api-key", () => "API key authentication; API billing applies."),
    Match.when("subscription", () => null),
    Match.orElse(() => "Billing unverified."),
  );

  if (authentication === "required")
    message =
      "Native authentication is required. Sign in to this profile, or check its native settings, then refresh providers.";

  if (account.configDirectory !== null && authentication === "ready" && authKind !== "subscription")
    message = codexSubscriptionRequiredMessage;

  return {
    ...base,
    authentication,
    authKind,
    identity: native?.type === "chatgpt" ? native.email : null,
    subscriptionType: native?.type === "chatgpt" ? native.planType : null,
    message,
  };
}

async function models({ executable, environment, signal }: EngineProbeInput) {
  return probe(executable, environment, signal, (rpc) =>
    Effect.gen(function* () {
      const found: AgentModel[] = [];
      let defaultModel: string | null = null;
      let cursor: string | null = null;

      for (let page = 0; page < 10; page++) {
        const response: typeof ModelListResponse.Type = yield* read(
          rpc,
          "model/list",
          { cursor, includeHidden: false },
          ModelListResponse,
        );

        for (const model of response.data) {
          if (model.hidden || found.some((known) => known.id === model.model)) continue;
          const efforts = model.supportedReasoningEfforts.map((option) => option.reasoningEffort);
          const decoded = decodeModel({
            id: model.model,
            name: model.displayName,
            description: model.description,
            fastMode: false,
            reasoning: efforts.length > 0,
            effortLevels: efforts.filter(isEffortLevel),
          });

          if (Option.isNone(decoded)) continue;
          found.push(decoded.value);

          if (model.isDefault) defaultModel = decoded.value.id;
        }

        cursor = response.nextCursor;

        if (cursor === null) break;
      }

      return { models: found, defaultModel };
    }),
  ).catch(() => null);
}

function windowLabel(minutes: number | null): string {
  if (minutes === null) return "Usage";
  if (minutes === 7 * 24 * 60) return "Weekly";
  if (minutes % (24 * 60) === 0) return `${minutes / 1440}-day`;
  if (minutes % 60 === 0) return `${minutes / 60}-hour`;

  return `${minutes}-minute`;
}

function windows(snapshot: RateLimitSnapshot, prefix: string | null) {
  return (
    [
      ["primary", snapshot.primary],
      ["secondary", snapshot.secondary],
    ] as const
  ).flatMap(([slot, window]) =>
    window
      ? [
          {
            id: `${snapshot.limitId ?? "codex"}:${slot}`,
            label: prefix
              ? `${prefix} ${windowLabel(window.windowDurationMins)}`
              : windowLabel(window.windowDurationMins),
            utilization: Math.min(100, Math.max(0, window.usedPercent)),
            resetsAt:
              window.resetsAt === null ? null : new Date(window.resetsAt * 1000).toISOString(),
          },
        ]
      : [],
  );
}

async function usage({
  executable,
  environment,
  signal,
}: EngineProbeInput): Promise<Omit<AgentAccountUsage, "agentAccountId">> {
  const unavailable: Omit<AgentAccountUsage, "agentAccountId"> = {
    status: "unavailable",
    subscriptionType: null,
    windows: [],
    message: "Quota unavailable. Update Codex or refresh providers.",
  };

  return probe(executable, environment, signal, (rpc) =>
    read(rpc, "account/rateLimits/read", undefined, RateLimitsResponse),
  ).then(
    ({ rateLimits, rateLimitsByLimitId }) => {
      const others = Object.values(rateLimitsByLimitId ?? {}).filter(
        (snapshot) => snapshot.limitId !== rateLimits.limitId,
      );

      const reported = [
        ...windows(rateLimits, null),
        ...others.flatMap((snapshot) =>
          windows(snapshot, snapshot.limitName ?? snapshot.limitId ?? "Other"),
        ),
      ];

      return reported.length
        ? {
            status: "available" as const,
            subscriptionType: rateLimits.planType,
            windows: reported,
            message: null,
          }
        : { ...unavailable, subscriptionType: rateLimits.planType };
    },
    () => unavailable,
  );
}

export const codexAccounts: EngineAccounts = {
  supportsProfiles: true,
  profileSubscription: "ChatGPT",
  profileDirectories: ["codex"],
  profileEnvironment,
  detect: (environment, binaryPath) =>
    detectExecutable({
      id: "codex",
      name: harnessName("codex"),
      environment,
      binaryPath,
      contract: codexContract,
    }),
  authStatus,
  models,
  usage,
  loginTarget: (executable, environment) => ({
    executable,
    arguments: ["login"],
    environment: commandEnvironment(environment),
  }),
};
