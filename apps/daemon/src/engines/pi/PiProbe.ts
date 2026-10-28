import { tmpdir } from "node:os";
import { delimiter } from "node:path";

import { Effect, Option, Schema } from "effect";

import { attempt } from "../../errors";
import { EngineProtocolError } from "../Engine";
import {
  detectExecutable,
  harnessName,
  installationDirectories,
  verifyContract,
  type DetectedEngine,
} from "../EngineDetect";
import { connectPi, type PiConnection } from "./PiRpc";

export const supportedPiVersions = ">=0.73.1 <1.0.0 || >=1.3.0 <2.0.0";

export interface PiInstallation {
  readonly executable: string;
  readonly version: string;
}

export type PiAuthStatus =
  | { readonly state: "configured"; readonly providers: ReadonlyArray<string> }
  | { readonly state: "missing" }
  | { readonly state: "unknown"; readonly reason: string };

export interface PiModel {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly effortLevels: ReadonlyArray<string>;
  readonly images: boolean;
}

export interface PiProbeInput {
  readonly environment: Readonly<Record<string, string | undefined>>;
}

export const PiModels = Schema.Struct({
  models: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      provider: Schema.String,
      reasoning: Schema.optional(Schema.Boolean),
      input: Schema.optional(Schema.Array(Schema.String)),
      thinkingLevelMap: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
    }),
  ),
});

export type PiModels = typeof PiModels.Type;

const decodeModels = Schema.decodeUnknownOption(PiModels);

const thinkingLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

export function supportedPiVersion(version: string): boolean {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(version);

  if (!match) return false;

  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])];

  // 0.73.1+ (mariozechner) and 1.3+ (earendil). `--no-approve` only from 0.79 / 1.x.
  if (major === 0) return minor > 73 || (minor === 73 && patch >= 1);

  return major === 1 && minor >= 3;
}

/** `--no-approve` arrived with project trust in Pi 0.79.0; older builds reject the flag. */
export function piSupportsNoApprove(version: string): boolean {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(version);

  if (!match) return false;

  const [major, minor] = [Number(match[1]), Number(match[2])];

  if (major >= 1) return true;

  return major === 0 && minor >= 79;
}

/**
 * Distrust project-local resources when launching Pi.
 * Prefer `--no-approve` when the CLI knows it; otherwise disable discovery flags that 0.73.x accepts.
 */
export function piWorkspaceDistrustArguments(version: string): string[] {
  if (piSupportsNoApprove(version)) return ["--no-approve"];

  return [
    "--no-extensions",
    "--no-skills",
    "--no-prompt-templates",
    "--no-themes",
    "--no-context-files",
  ];
}

export function piModels({ models }: PiModels): ReadonlyArray<PiModel> {
  return models.map((model) => ({
    id: `${model.provider}/${model.id}`,
    name: model.name ?? model.id,
    provider: model.provider,
    effortLevels: model.reasoning
      ? thinkingLevels.filter((level) => {
          const mapped = model.thinkingLevelMap?.[level];

          return (
            mapped !== null && (level === "xhigh" || level === "max" ? mapped !== undefined : true)
          );
        })
      : [],
    images: model.input?.includes("image") ?? false,
  }));
}

const probe = <A, E>(
  installation: PiInstallation,
  input: PiProbeInput,
  use: (connection: PiConnection) => Effect.Effect<A, E>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const connection = yield* connectPi({
        executable: installation.executable,
        args: ["--no-session", ...piWorkspaceDistrustArguments(installation.version)],
        cwd: tmpdir(),
        environment: input.environment,
      });

      return yield* use(connection);
    }),
  ).pipe(
    Effect.timeoutOrElse({
      duration: "15 seconds",
      orElse: () => Effect.fail(new EngineProtocolError({ message: "Pi didn't answer in time." })),
    }),
  );

const availableModels = (connection: PiConnection) =>
  connection.request({ type: "get_available_models" }).pipe(
    Effect.mapError((lost) => new EngineProtocolError({ message: lost.message })),
    Effect.flatMap((response) =>
      response.success
        ? Effect.succeed(response.data)
        : Effect.fail(new EngineProtocolError({ message: response.error })),
    ),
    Effect.flatMap((data) =>
      Option.match(Option.map(decodeModels(data), piModels), {
        onNone: () =>
          Effect.fail(
            new EngineProtocolError({ message: "Pi listed its models in an unknown shape." }),
          ),
        onSome: Effect.succeed,
      }),
    ),
  );

const answersRpc = (installation: PiInstallation, input: PiProbeInput) =>
  probe(installation, input, (connection) =>
    connection
      .request({ type: "get_state" })
      .pipe(
        Effect.flatMap((response) =>
          response.success ? Effect.void : Effect.fail(new Error(response.error)),
        ),
      ),
  );

export async function detectPi(
  environment: Readonly<Record<string, string | undefined>>,
  binaryPath: string | null,
): Promise<DetectedEngine> {
  const detected = await detectExecutable({
    id: "pi",
    name: harnessName("pi"),
    environment,
    binaryPath,
  });

  const { executable, version } = detected;

  if (!executable || !version) return detected;

  if (!supportedPiVersion(version))
    return {
      ...detected,
      available: false,
      message: `Pi ${version} is not supported; Chef supports Pi ${supportedPiVersions}.`,
    };

  const probeEnvironment = {
    ...environment,
    PATH: installationDirectories(environment.PATH).join(delimiter),
    NO_COLOR: "1",
  };

  const refusal = await Effect.runPromise(
    attempt(() =>
      verifyContract(executable, () =>
        Effect.runPromise(answersRpc({ executable, version }, { environment: probeEnvironment })),
      ),
    ).pipe(
      Effect.match({
        onFailure: (cause) => (cause instanceof Error ? cause.message : String(cause)),
        onSuccess: () => null,
      }),
    ),
  );

  return refusal === null
    ? detected
    : {
        ...detected,
        available: false,
        message: `Pi ${version} is installed but didn't answer in --mode rpc. ${refusal}`,
      };
}

export const piAuthStatus = (
  installation: PiInstallation,
  input: PiProbeInput,
): Effect.Effect<PiAuthStatus> =>
  probe(installation, input, availableModels).pipe(
    Effect.map((models): PiAuthStatus => {
      const providers = [...new Set(models.map((model) => model.provider))];

      return providers.length ? { state: "configured", providers } : { state: "missing" };
    }),
    Effect.catch((error) =>
      Effect.succeed<PiAuthStatus>({ state: "unknown", reason: error.message }),
    ),
  );

export const piModelList = (
  installation: PiInstallation,
  input: PiProbeInput,
): Effect.Effect<ReadonlyArray<PiModel>, EngineProtocolError> =>
  probe(installation, input, availableModels);
