import { homedir } from "node:os";

import { AgentModel, ModelId, type AgentAccountStatus } from "@chef/domain";
import { Effect, Option, Schema } from "effect";

import { runPromise } from "../../errors";
import type { EngineAccounts } from "../Engine";
import {
  detectExecutable,
  harnessName,
  unverifiedAccountStatus,
  type DetectedEngine,
} from "../EngineDetect";
import { request } from "./OpenCodeClient";
import {
  OpenCodeConfig,
  OpenCodeProviders,
  openCodeVersion,
  supportedOpenCodeRange,
  supportsOpenCodeVersion,
} from "./OpenCodeProtocol";
import type { OpenCodeServer, OpenCodeServers } from "./OpenCodeServer";

const isModelId = Schema.is(ModelId);

export const unsupportedVersionMessage = (version: string | null) =>
  `OpenCode ${openCodeVersion(version) ?? version ?? "(unknown version)"} isn't supported by this Chef build (supported: ${supportedOpenCodeRange}). Update OpenCode or use the OpenCode (ACP) agent instead.`;

async function detect(
  environment: NodeJS.ProcessEnv,
  binaryPath: string | null,
): Promise<DetectedEngine> {
  const detected = await detectExecutable({
    id: "opencode",
    name: harnessName("opencode"),
    environment,
    binaryPath,
  });

  return detected.executable && !supportsOpenCodeVersion(detected.version)
    ? { ...detected, available: false, message: unsupportedVersionMessage(detected.version) }
    : detected;
}

export function modelCatalog(
  providers: typeof OpenCodeProviders.Type,
  configured: string | undefined,
): { models: AgentModel[]; defaultModel: string | null } {
  const connected = new Set(providers.connected);
  const models = providers.all
    .filter((provider) => connected.has(provider.id))
    .flatMap((provider) =>
      Object.values(provider.models)
        .filter((model) => model.status !== "deprecated")
        .map((model): AgentModel => ({
          id: `${provider.id}/${model.id}`,
          name: model.name,
          description: provider.name,
          fastMode: false,
          reasoning: model.capabilities?.reasoning ?? false,
          effortLevels: [],
        })),
    )
    .filter((model) => isModelId(model.id));

  const known = new Set(models.map((model) => model.id));
  const preferred = [
    configured,
    ...providers.connected.map((provider) =>
      Object.hasOwn(providers.default, provider)
        ? `${provider}/${providers.default[provider]}`
        : undefined,
    ),
  ].find((model) => model !== undefined && known.has(model));

  return { models, defaultModel: preferred ?? null };
}

export function makeOpenCodeAccounts(servers: OpenCodeServers): EngineAccounts {
  const withServer = <A>(
    executable: string,
    environment: NodeJS.ProcessEnv,
    use: (server: OpenCodeServer) => Effect.Effect<A, unknown>,
  ) =>
    runPromise(
      Effect.scoped(
        servers
          .acquire({ executable, environment, launchArguments: [] })
          .pipe(Effect.flatMap(({ server }) => use(server))),
      ),
    );

  async function authStatus(
    account: Parameters<EngineAccounts["authStatus"]>[0],
    environment: NodeJS.ProcessEnv,
    detected: DetectedEngine,
  ): Promise<AgentAccountStatus> {
    if (!detected.available || !detected.executable)
      return unverifiedAccountStatus(account, detected);

    const providers = await withServer(detected.executable, environment, (server) =>
      request(server, OpenCodeProviders, { path: "/provider", directory: homedir() }),
    ).then(Option.some, () => Option.none());

    const base = {
      agentAccountId: account.id,
      available: true,
      identity: null,
      subscriptionType: null,
      version: detected.version,
    };

    if (Option.isNone(providers))
      return {
        ...base,
        authentication: "unknown",
        authKind: "unknown",
        message: "Chef couldn't read OpenCode's providers. Sign-in and billing are unverified.",
      };

    const connected = providers.value.all.filter((provider) =>
      providers.value.connected.includes(provider.id),
    );

    if (connected.length === 0)
      return {
        ...base,
        authentication: "required",
        authKind: "unknown",
        message: "OpenCode has no connected provider. Run `opencode auth login`, then refresh.",
      };

    return {
      ...base,
      authentication: "ready",
      authKind: connected.every((provider) => provider.source === "env") ? "api-key" : "other",
      message: `Connected providers: ${connected.map((provider) => provider.name).join(", ")}. Billing depends on each provider.`,
    };
  }

  return {
    supportsProfiles: false,
    profileSubscription: null,
    profileDirectories: [],
    profileEnvironment: () => Promise.resolve(null),
    detect,
    authStatus,
    models: ({ executable, environment, cwd }) =>
      withServer(executable, environment, (server) =>
        Effect.all([
          request(server, OpenCodeProviders, { path: "/provider", directory: cwd }),
          request(server, OpenCodeConfig, { path: "/config", directory: cwd }).pipe(
            Effect.map((config) => config.model),
            Effect.orElseSucceed(() => undefined),
          ),
        ]).pipe(Effect.map(([providers, configured]) => modelCatalog(providers, configured))),
      ).catch(() => null),
    usage: () =>
      Promise.resolve({
        status: "not-applicable",
        subscriptionType: null,
        windows: [],
        message: "OpenCode doesn't report subscription quotas.",
      }),
    loginTarget: (executable, environment) => ({
      executable,
      arguments: ["auth", "login"],
      environment: { ...environment, NO_COLOR: "1" },
    }),
  };
}
