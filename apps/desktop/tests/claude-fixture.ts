import { chmod, copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/** A clearly labelled protocol fixture, not an installed real AI harness. */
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
