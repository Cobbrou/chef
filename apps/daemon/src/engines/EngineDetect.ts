import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, extname, isAbsolute, join, resolve, sep } from "node:path";
import { promisify } from "node:util";

import type { AgentAccount, AgentAccountStatus, HarnessId } from "@chef/domain";
import { Effect, Option } from "effect";

import { attempt, runPromise } from "../errors";

const execute = promisify(execFile);

const harnesses = [
  { id: "claude", name: "Claude Code" },
  { id: "codex", name: "Codex" },
  { id: "opencode", name: "OpenCode" },
  { id: "amp", name: "Amp" },
  { id: "pi", name: "Pi" },
] as const;

export interface DetectedEngine {
  id: HarnessId;
  name: string;
  available: boolean;
  version: string | null;
  message: string | null;
  executable: string | null;
}

export function installationDirectories(inheritedPath: string | undefined): string[] {
  const home = homedir();

  return [
    ...new Set([
      ...(inheritedPath ?? "")
        .split(delimiter)
        .filter((entry) => entry && !entry.includes("cmux-cli-shims")),
      join(home, ".local/bin"),
      join(home, ".bun/bin"),
      join(home, ".cargo/bin"),
      join(home, ".npm-global/bin"),
      join(home, ".amp/bin"),
      join(home, ".opencode/bin"),
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/Applications/Codex.app/Contents/Resources",
      "/Applications/Codex.app/Contents/Resources/bin",
    ]),
  ];
}

function binaryCandidates(binaryPath: string, directories: readonly string[]): string[] {
  const configured = binaryPath.trim();

  if (configured === "~" || configured.startsWith("~/") || configured.startsWith(`~${sep}`))
    return [join(homedir(), configured.slice(1))];

  if (isAbsolute(configured) || configured.includes("/") || configured.includes(sep))
    return [resolve(configured)];

  const name =
    process.platform === "win32" && !extname(configured) ? `${configured}.exe` : configured;

  return directories.map((directory) => join(directory, name));
}

function missingExecutableMessage(name: string, binaryPath: string | null): string {
  return binaryPath === null
    ? `${name} is not installed in PATH or its usual local installation directories.`
    : `${name} was not found at ${binaryPath.trim()}. Check this account's binary path in Provider settings.`;
}

interface VersionProbe {
  readonly mtimeMs: number;
  readonly size: number;
  readonly version: string;
}

const versionsByRealpath = new Map<string, VersionProbe>();
const contractsByRealpath = new Map<string, Omit<VersionProbe, "version">>();

export function clearDetectionCache(): void {
  versionsByRealpath.clear();
  contractsByRealpath.clear();
}

export async function verifyContract(
  executable: string,
  check: () => Promise<void>,
): Promise<void> {
  const { mtimeMs, size } = await stat(executable);
  const verified = contractsByRealpath.get(executable);

  if (verified && verified.mtimeMs === mtimeMs && verified.size === size) return;
  contractsByRealpath.delete(executable);
  await check();
  contractsByRealpath.set(executable, { mtimeMs, size });
}

async function probeVersion(
  candidate: string,
  environment: Readonly<Record<string, string | undefined>>,
): Promise<string> {
  const { mtimeMs, size } = await stat(candidate);
  const cached = versionsByRealpath.get(candidate);

  if (cached && cached.mtimeMs === mtimeMs && cached.size === size) return cached.version;

  const { stdout } = await execute(candidate, ["--version"], {
    env: environment,
    timeout: 5000,
    maxBuffer: 64 * 1024,
  });

  const version = stdout.trim().split(/\r?\n/)[0] ?? "";

  if (version) versionsByRealpath.set(candidate, { mtimeMs, size, version });
  else versionsByRealpath.delete(candidate);

  return version;
}

export function harnessName(id: HarnessId): string {
  return harnesses.find((harness) => harness.id === id)?.name ?? id;
}

export function detectExecutable({
  id,
  name,
  environment: inheritedEnvironment,
  binaryPath,
}: {
  readonly id: HarnessId;
  readonly name: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly binaryPath: string | null;
}): Promise<DetectedEngine> {
  const directories = installationDirectories(inheritedEnvironment.PATH);
  const environment = {
    ...inheritedEnvironment,
    PATH: directories.join(delimiter),
    NO_COLOR: "1",
  };

  return runPromise(
    Effect.gen(function* () {
      let executable: string | null = null;
      let version: string | null = null;

      for (const path of binaryCandidates(binaryPath ?? id, directories)) {
        const installation = yield* attempt(async () => {
          const candidate = await realpath(path);

          await access(candidate, constants.X_OK);

          return { candidate, version: await probeVersion(candidate, environment) };
        }).pipe(Effect.option);

        if (Option.isNone(installation) || !installation.value.version) continue;
        executable = installation.value.candidate;
        version = installation.value.version;

        break;
      }

      return {
        id,
        name,
        available: executable !== null,
        version,
        message: executable ? null : missingExecutableMessage(name, binaryPath),
        executable,
      };
    }),
  );
}

export async function detectUnsupportedEngine(
  id: HarnessId,
  environment: Readonly<Record<string, string | undefined>>,
  binaryPath: string | null,
): Promise<DetectedEngine> {
  const detected = await detectExecutable({ id, name: harnessName(id), environment, binaryPath });

  return detected.executable
    ? {
        ...detected,
        available: false,
        message: `${detected.name} is installed, but this Chef build has no conversation adapter for it. Use Claude Code or run this CLI in a terminal.`,
      }
    : detected;
}

export function unverifiedAccountStatus(
  account: AgentAccount,
  detected: DetectedEngine,
): AgentAccountStatus {
  return {
    agentAccountId: account.id,
    available: detected.available,
    authentication: "unknown",
    authKind: "unknown",
    identity: null,
    subscriptionType: null,
    version: detected.version,
    message: detected.message ?? "This agent account is unavailable.",
  };
}
