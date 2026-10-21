import { chmod, copyFile, mkdir, utimes, writeFile } from "node:fs/promises";
import path from "node:path";

export async function installClaudeFixture(directory: string) {
  const binDirectory = path.join(directory, "controlled-cli-bin");
  const pidFile = path.join(directory, "controlled-cli-pids.jsonl");
  const logFile = path.join(directory, "controlled-cli-log.jsonl");
  await mkdir(binDirectory, { recursive: true });
  await writeFile(pidFile, "");
  await writeFile(logFile, "");
  const executable = path.join(binDirectory, "claude");
  await copyFile(path.join(process.cwd(), "tests", "fixtures", "claude.mjs"), executable);
  await chmod(executable, 0o700);

  return { binDirectory, pidFile, logFile };
}

let versionProbes = 0;

export async function forceClaudeVersionProbe(fixture: { binDirectory: string }) {
  versionProbes += 1;
  const time = new Date(Date.now() + versionProbes * 1000);

  await utimes(path.join(fixture.binDirectory, "claude"), time, time);
}
