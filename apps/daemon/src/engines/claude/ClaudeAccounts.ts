import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

import type { AgentAccount, AgentAccountStatus } from "@chef/domain";
import { Effect, Match, Option, Schema } from "effect";

import { attempt, runPromise } from "../../errors";
import type { EngineAccounts } from "../Engine";
import {
  detectExecutable,
  harnessName,
  installationDirectories,
  unverifiedAccountStatus,
  type DetectedEngine,
} from "../EngineDetect";
import { readClaudeModels, readClaudeUsage } from "./ClaudeProbe";

const execute = promisify(execFile);

const profileSelectors = [
  "CLAUDE_CONFIG_DIR",
  "ANTHROPIC_CONFIG_DIR",
  "CLAUDE_SECURESTORAGE_CONFIG_DIR",
] as const;

const providerSelectors = [
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
  "CLAUDE_CODE_USE_ANTHROPIC_AWS",
  "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
  "CLAUDE_CODE_USE_MANTLE",
  "CLAUDE_CODE_USE_GATEWAY",
] as const;

const inheritedClaudeSources = [
  "CLAUDE_SECURESTORAGE_CONFIG_DIR",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_REFRESH_TOKEN",
  "CLAUDE_CODE_OAUTH_SCOPES",
  "CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR",
  "CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR",
  "CLAUDE_CODE_GATEWAY_TOKEN_FILE_DESCRIPTOR",
  "CCR_OAUTH_TOKEN_FILE",
  "CLAUDE_BG_AUTH_SNAPSHOT_PATH",
  "CLAUDE_CODE_HOST_CREDS_FILE",
  "CLAUDE_CODE_HOST_AUTH_ENV_VAR",
  "CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST",
  "CLAUDE_CODE_SIMPLE",
  "ANTHROPIC_CUSTOM_HEADERS",
  "ANTHROPIC_AWS_API_KEY",
  "ANTHROPIC_FOUNDRY_API_KEY",
  "ANTHROPIC_FOUNDRY_AUTH_TOKEN",
  "AWS_BEARER_TOKEN_BEDROCK",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_UNIX_SOCKET",
  "ANTHROPIC_AWS_BASE_URL",
  "ANTHROPIC_BEDROCK_BASE_URL",
  "ANTHROPIC_BEDROCK_MANTLE_BASE_URL",
  "ANTHROPIC_VERTEX_BASE_URL",
  "ANTHROPIC_FOUNDRY_BASE_URL",
  "ANTHROPIC_FOUNDRY_RESOURCE",
  "ANTHROPIC_GOOGLE_CLOUD_BASE_URL",
  ...providerSelectors,
  "ANTHROPIC_PROFILE",
  "ANTHROPIC_FEDERATION_RULE_ID",
  "ANTHROPIC_ORGANIZATION_ID",
  "ANTHROPIC_SERVICE_ACCOUNT_ID",
  "ANTHROPIC_WORKSPACE_ID",
  "ANTHROPIC_IDENTITY_TOKEN",
  "ANTHROPIC_IDENTITY_TOKEN_FILE",
  "CLAUDE_CODE_FEDERATION_CACHE_DIR",
] as const;

const nativeSourceKeys = new Set<string>([...profileSelectors, ...inheritedClaudeSources]);

function nativeSources(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (process.platform !== "win32") return environment;

  const sources: NodeJS.ProcessEnv = {};

  for (const key of Object.keys(environment).sort()) {
    const name = key.toUpperCase();

    if (nativeSourceKeys.has(name) && !Object.hasOwn(sources, name))
      sources[name] = environment[key];
  }

  return sources;
}

export const subscriptionRequiredMessage =
  "This profile uses a different authentication method. Sign in with a Claude subscription to use it.";

const Authentication = Schema.Struct({
  loggedIn: Schema.Boolean,
  authMethod: Schema.optional(Schema.NullOr(Schema.String)),
  email: Schema.optional(Schema.NullOr(Schema.String)),
  subscriptionType: Schema.optional(
    Schema.NullOr(Schema.String).pipe(Schema.catchDecoding(() => Effect.succeedSome(null))),
  ),
  apiProvider: Schema.optional(Schema.String),
});

const AuthFailureOutput = Schema.Struct({ stdout: Schema.String });

function nativeBoolean(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();

  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function environmentAuthKind(
  environment: Readonly<Record<string, string | undefined>>,
): AgentAccountStatus["authKind"] | undefined {
  if (
    providerSelectors.some((key) => nativeBoolean(environment[key])) ||
    nativeBoolean(environment.CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST) ||
    Boolean(environment.ANTHROPIC_AUTH_TOKEN) ||
    Boolean(environment.ANTHROPIC_UNIX_SOCKET) ||
    Boolean(environment.CLAUDE_CODE_GATEWAY_TOKEN_FILE_DESCRIPTOR) ||
    Boolean(environment.CLAUDE_CODE_HOST_CREDS_FILE) ||
    Boolean(environment.CLAUDE_CODE_HOST_AUTH_ENV_VAR) ||
    (environment.ANTHROPIC_CUSTOM_HEADERS ?? "")
      .split(/\r?\n/)
      .some((header) =>
        ["authorization", "x-api-key", "host", "anthropic-workspace-id"].includes(
          header.slice(0, header.indexOf(":")).trim().toLowerCase(),
        ),
      )
  )
    return "other";

  if (environment.ANTHROPIC_API_KEY || environment.CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR)
    return "api-key";

  if (environment.ANTHROPIC_CUSTOM_HEADERS) return "unknown";
  return undefined;
}

function commandEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...environment,
    PATH: installationDirectories(environment.PATH).join(delimiter),
    NO_COLOR: "1",
  };
}

async function profileEnvironment(
  directory: string,
  inherited: NodeJS.ProcessEnv,
): Promise<NodeJS.ProcessEnv | null> {
  const anthropicDirectory = join(directory, "anthropic");
  const intact = await Promise.all([
    realpath(directory),
    realpath(anthropicDirectory),
    stat(directory),
    stat(anthropicDirectory),
  ]).catch(() => null);

  if (
    !intact ||
    intact[0] !== directory ||
    intact[1] !== anthropicDirectory ||
    !intact[2].isDirectory() ||
    !intact[3].isDirectory()
  )
    return null;

  const environment = { ...inherited };

  for (const key of Object.keys(environment)) {
    const name = process.platform === "win32" ? key.toUpperCase() : key;

    if (nativeSourceKeys.has(name)) delete environment[key];
  }

  environment.CLAUDE_CONFIG_DIR = directory;
  environment.ANTHROPIC_CONFIG_DIR = anthropicDirectory;

  return environment;
}

async function authStatus(
  account: AgentAccount,
  environment: NodeJS.ProcessEnv,
  detected: DetectedEngine,
): Promise<AgentAccountStatus> {
  const { executable } = detected;

  if (!executable) return unverifiedAccountStatus(account, detected);

  const sources = nativeSources(environment);
  let authentication: AgentAccountStatus["authentication"] = "unknown";
  let authKind: AgentAccountStatus["authKind"] = "unknown";
  let identity: string | null = null;
  let subscriptionType: string | null = null;
  let message: AgentAccountStatus["message"];

  const override = environmentAuthKind(sources);
  const output = await runPromise(
    attempt(() =>
      execute(executable, ["auth", "status"], {
        env: commandEnvironment(environment),
        timeout: 10000,
        maxBuffer: 64 * 1024,
      }),
    ).pipe(
      Effect.map((result) => result.stdout),
      Effect.catch((cause) => {
        const failure = Schema.decodeUnknownOption(AuthFailureOutput)(cause);

        return Effect.succeed(Option.isSome(failure) ? failure.value.stdout : "");
      }),
    ),
  );

  const result = Schema.decodeUnknownOption(Schema.fromJsonString(Authentication))(output);

  if (Option.isSome(result)) {
    authentication = result.value.loggedIn ? "ready" : "required";
    authKind =
      result.value.loggedIn && result.value.authMethod === "claude.ai"
        ? "subscription"
        : result.value.loggedIn && result.value.authMethod === "api_key"
          ? "api-key"
          : "unknown";
  }

  const otherProvider =
    Option.isSome(result) &&
    result.value.apiProvider !== undefined &&
    result.value.apiProvider !== "firstParty";

  authKind = otherProvider ? "other" : (override ?? authKind);

  if (authentication === "ready" && authKind === "subscription" && Option.isSome(result)) {
    identity = result.value.email ?? null;
    subscriptionType = result.value.subscriptionType ?? null;
  }

  message = Match.value(authentication).pipe(
    Match.when(
      "required",
      () =>
        "Native authentication is required. Sign in to this profile, or check its native settings, then refresh providers.",
    ),
    Match.when("unknown", () => "Native authentication could not be verified. Billing unverified."),
    Match.orElse(() =>
      Match.value(authKind).pipe(
        Match.when("api-key", () => "API key authentication; API billing applies."),
        Match.when("subscription", () => null),
        Match.orElse(() => "Billing unverified."),
      ),
    ),
  );

  if (account.configDirectory !== null && authentication === "ready" && authKind !== "subscription")
    message = subscriptionRequiredMessage;

  return {
    agentAccountId: account.id,
    available: detected.available,
    authentication,
    authKind,
    identity,
    subscriptionType,
    version: detected.version,
    message,
  };
}

export const claudeAccounts: EngineAccounts = {
  supportsProfiles: true,
  profileSubscription: "Claude",
  profileDirectories: ["anthropic"],
  profileEnvironment,
  detect: (environment, binaryPath) =>
    detectExecutable({ id: "claude", name: harnessName("claude"), environment, binaryPath }),
  authStatus,
  models: ({ executable, environment, cwd, signal }) =>
    readClaudeModels(executable, environment, cwd, signal),
  usage: ({ executable, environment, cwd, signal }) =>
    readClaudeUsage(executable, environment, cwd, signal),
  loginTarget: (executable, environment) => ({
    executable,
    arguments: ["auth", "login", "--claudeai"],
    environment: commandEnvironment(environment),
  }),
};
