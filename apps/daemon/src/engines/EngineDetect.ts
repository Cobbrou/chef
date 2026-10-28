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

const harnessNames: Readonly<Record<HarnessId, string>> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  amp: "Amp",
  pi: "Pi",
  omp: "OMP",
  "opencode-acp": "OpenCode (ACP)",
  "custom-acp": "Custom ACP agent",
};

const harnessBinaries: Readonly<Record<HarnessId, string>> = {
  claude: "claude",
  codex: "codex",
  opencode: "opencode",
  amp: "amp",
  pi: "pi",
  omp: "omp",
  "opencode-acp": "opencode",
  // SAFETY: a custom ACP agent always detects with the command from its own definition; this is only the fallback name.
  "custom-acp": "custom-acp",
};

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
  const inherited = (inheritedPath ?? "")
    .split(delimiter)
    .filter((entry) => entry && !entry.includes("cmux-cli-shims"));

  // SAFETY: a daemon launched with CHEF_TOOLS_PATH_ONLY=1 sees exactly the tools on its PATH, so a test sandbox can't pick up CLIs installed on the host.
  if (process.env.CHEF_TOOLS_PATH_ONLY === "1") return [...new Set(inherited)];

  return [
    ...new Set([
      ...inherited,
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
      "/Applications/ChatGPT.app/Contents/Resources",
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

interface BinaryProbe<A> {
  readonly mtimeMs: number;
  readonly size: number;
  readonly value: A;
}

const probeCaches: (() => void)[] = [];

const verifiedContractsByRealpath = new Map<string, Omit<BinaryProbe<null>, "value">>();

export interface EngineContract {
  readonly arguments: readonly string[];
  readonly accepts: (stdout: string) => boolean;
  readonly message: string;
}

interface ContractProbe {
  readonly mtimeMs: number;
  readonly size: number;
  readonly key: string;
  readonly accepted: boolean;
}

const contractsByRealpath = new Map<string, ContractProbe>();

export function clearDetectionCache(): void {
  for (const clear of probeCaches) clear();
  contractsByRealpath.clear();
  verifiedContractsByRealpath.clear();
}

export async function verifyContract(
  executable: string,
  check: () => Promise<void>,
): Promise<void> {
  const { mtimeMs, size } = await stat(executable);
  const verified = verifiedContractsByRealpath.get(executable);

  if (verified && verified.mtimeMs === mtimeMs && verified.size === size) return;
  verifiedContractsByRealpath.delete(executable);
  await check();
  verifiedContractsByRealpath.set(executable, { mtimeMs, size });
}

// SAFETY: a probe result is reused only while the binary keeps its mtime and size, and only for the same variant (how it was launched); a failed probe (null or thrown) is never cached.
export function binaryProbeCache<A>(): (
  candidate: string,
  probe: () => Promise<A | null>,
  variant?: string,
) => Promise<A | null> {
  const cache = new Map<string, BinaryProbe<A>>();
  probeCaches.push(() => cache.clear());

  return async (candidate, probe, variant = "") => {
    const { mtimeMs, size } = await stat(candidate);
    const key = `${candidate}\0${variant}`;
    const cached = cache.get(key);

    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) return cached.value;

    const value = await probe();

    if (value === null) cache.delete(key);
    else cache.set(key, { mtimeMs, size, value });

    return value;
  };
}

const versions = binaryProbeCache<string>();

async function probeVersion(
  candidate: string,
  environment: Readonly<Record<string, string | undefined>>,
): Promise<string> {
  const version = await versions(candidate, async () => {
    const { stdout } = await execute(candidate, ["--version"], {
      env: environment,
      timeout: 5000,
      maxBuffer: 64 * 1024,
    });

    return stdout.trim().split(/\r?\n/)[0] || null;
  });

  return version ?? "";
}

async function probeContract(
  candidate: string,
  environment: Readonly<Record<string, string | undefined>>,
  contract: EngineContract,
): Promise<boolean> {
  const { mtimeMs, size } = await stat(candidate);
  const key = JSON.stringify(contract.arguments);
  const cached = contractsByRealpath.get(candidate);

  if (cached && cached.mtimeMs === mtimeMs && cached.size === size && cached.key === key)
    return cached.accepted;

  const { stdout } = await execute(candidate, [...contract.arguments], {
    env: environment,
    timeout: 5000,
    maxBuffer: 256 * 1024,
  });

  const accepted = contract.accepts(stdout);

  contractsByRealpath.set(candidate, { mtimeMs, size, key, accepted });

  return accepted;
}

export function harnessName(id: HarnessId): string {
  // SAFETY: only own keys; an inherited key like `constructor` must not resolve to a name.
  return Object.hasOwn(harnessNames, id) ? harnessNames[id] : id;
}

export function harnessBinary(id: HarnessId): string {
  // SAFETY: only own keys; an inherited key like `constructor` must not resolve to a binary.
  return Object.hasOwn(harnessBinaries, id) ? harnessBinaries[id] : id;
}

export function detectExecutable({
  id,
  name,
  command = harnessBinary(id),
  environment: inheritedEnvironment,
  binaryPath,
  versionProbe = true,
  contract,
}: {
  readonly id: HarnessId;
  readonly name: string;
  readonly command?: string;
  // SAFETY: off only for an engine whose contract check proves the binary instead; a custom agent may not answer --version.
  readonly versionProbe?: boolean;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly binaryPath: string | null;
  readonly contract?: EngineContract;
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

      for (const path of binaryCandidates(binaryPath ?? command, directories)) {
        const installation = yield* attempt(async () => {
          const candidate = await realpath(path);

          await access(candidate, constants.X_OK);

          return {
            candidate,
            version: versionProbe ? await probeVersion(candidate, environment) : null,
          };
        }).pipe(Effect.option);

        if (Option.isNone(installation) || (versionProbe && !installation.value.version)) continue;
        executable = installation.value.candidate;
        version = installation.value.version;

        break;
      }

      const compatible =
        executable === null || contract === undefined
          ? true
          : yield* attempt(() => probeContract(executable!, environment, contract)).pipe(
              Effect.orElseSucceed(() => false),
            );

      return {
        id,
        name,
        available: executable !== null && compatible,
        version,
        message: executable
          ? compatible
            ? null
            : contract!.message
          : missingExecutableMessage(name, binaryPath),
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
        message: `${detected.name} is installed, but this Chef build has no conversation adapter for it. Use another agent or run this CLI in a terminal.`,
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
