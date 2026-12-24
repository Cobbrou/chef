import { spawn } from "node:child_process";
import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { z } from "zod";

const Config = z.object({ pathToExecutable: z.string().min(1).optional() });

export class AntigravityError extends Error {}

const configPath = (): string => join(getAgentDir(), "antigravity-bridge.json");

function configuredExecutable(): string | undefined {
  const path = configPath();
  let text: string;

  try {
    text = readFileSync(path, "utf8");
  } catch {
    return undefined;
  }

  try {
    return Config.parse(JSON.parse(text)).pathToExecutable;
  } catch {
    throw new AntigravityError(
      `${path} isn't a settings file the Antigravity plug-in can read. Fix or delete it, then try again.`,
    );
  }
}

function searchPath(): string[] {
  const inherited = (process.env.PATH ?? "").split(delimiter).filter(Boolean);

  if (process.env.CHEF_TOOLS_PATH_ONLY === "1") return [...new Set(inherited)];

  const local = process.env.LOCALAPPDATA;

  return [
    ...new Set([
      ...inherited,
      join(homedir(), ".local/bin"),
      ...(local ? [join(local, "agy", "bin")] : []),
      "/opt/homebrew/bin",
      "/usr/local/bin",
    ]),
  ];
}

const isExecutable = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK);

    return statSync(path).isFile();
  } catch {
    return false;
  }
};

export function agyExecutable(): string {
  const configured = configuredExecutable();

  if (configured !== undefined) {
    if (isExecutable(configured)) return configured;

    throw new AntigravityError(
      `The Antigravity CLI isn't at ${configured}, the path set in ${configPath()}. Fix the path or remove it, then try again.`,
    );
  }

  const name = process.platform === "win32" ? "agy.exe" : "agy";
  const found = searchPath()
    .map((directory) => join(directory, name))
    .find(isExecutable);

  if (found) return found;

  throw new AntigravityError(
    "Chef can't find the Antigravity CLI (the agy command). Install it from https://antigravity.google/download, then try again.",
  );
}

export const agyEnvironment = (
  extra: Readonly<Record<string, string | undefined>> = {},
): NodeJS.ProcessEnv => ({
  ...process.env,
  ...extra,
  PATH: searchPath().join(delimiter),
});

export interface AgyOutput {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export function runAgy(
  args: ReadonlyArray<string>,
  signal: AbortSignal,
  interact?: (output: string, answer: (line: string) => void) => void,
): Promise<AgyOutput> {
  const child = spawn(agyExecutable(), args, { env: agyEnvironment(), signal, windowsHide: true });
  const { promise, resolve, reject } = Promise.withResolvers<AgyOutput>();
  let stdout = "";
  let stderr = "";

  const observe = () =>
    interact?.(`${stdout}\n${stderr}`, (line) => {
      child.stdin.write(`${line}\n`);
    });

  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    stdout += chunk;
    observe();
  });

  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr += chunk;
    observe();
  });

  child.stdin.on("error", () => undefined);

  if (!interact) child.stdin.end();

  child.on("error", reject);
  child.on("close", (code) => resolve({ code, stdout, stderr }));

  return promise;
}

export const lastLines = (text: string, count = 5): string =>
  text.trim().split("\n").slice(-count).join("\n");
