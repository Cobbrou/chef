/// <reference types="bun-types" />

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, realpath, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  clearDetectionCache,
  detectExecutable,
  detectUnsupportedEngine,
  harnessBinary,
  harnessName,
} from "../src/engines/EngineDetect";

describe("detectExecutable", () => {
  let directory: string;
  let executable: string;
  let counter: string;

  const script = (version: string) => `#!/bin/sh\nprintf x >> "${counter}"\necho "${version}"\n`;

  const detect = () =>
    detectExecutable({
      id: "claude",
      name: "Claude Code",
      environment: { PATH: "" },
      binaryPath: executable,
    });

  const executions = () =>
    readFile(counter, "utf8").then(
      (text) => text.length,
      () => 0,
    );

  beforeEach(async () => {
    clearDetectionCache();
    directory = await mkdtemp(join(tmpdir(), "chef-engine-detect-"));
    executable = join(directory, "claude");
    counter = join(directory, "count");
    await writeFile(executable, script("1.0.0"));
    await chmod(executable, 0o700);
  });

  afterEach(async () => {
    clearDetectionCache();
    await rm(directory, { recursive: true, force: true });
  });

  test("reuses the version of an unchanged binary", async () => {
    const first = await detect();
    const second = await detect();

    expect(first).toMatchObject({ available: true, version: "1.0.0", message: null });
    expect(second).toEqual(first);
    expect(await executions()).toBe(1);
  });

  test("re-probes a binary whose modification time or size changed", async () => {
    await detect();
    const later = new Date(Date.now() + 60_000);
    await utimes(executable, later, later);

    expect((await detect()).version).toBe("1.0.0");
    expect(await executions()).toBe(2);

    await writeFile(executable, script("2.0.0-beta"));

    expect((await detect()).version).toBe("2.0.0-beta");
    expect(await executions()).toBe(3);
  });

  test("does not cache a failed probe", async () => {
    await writeFile(executable, `#!/bin/sh\nprintf x >> "${counter}"\nexit 1\n`);

    expect(await detect()).toMatchObject({ available: false, version: null, executable: null });
    expect(await detect()).toMatchObject({ available: false });
    expect(await executions()).toBe(2);
  });
});

test("every engine id has its own display name for unsupported-engine messages", () => {
  expect(harnessName("codex")).toBe("Codex");
  expect(harnessName("pi")).toBe("Pi");
  expect(harnessName("omp")).toBe("OMP");
  expect(harnessName("opencode-acp")).toBe("OpenCode (ACP)");
});

test("every engine id looks for its own binary name", () => {
  expect(harnessBinary("claude")).toBe("claude");
  expect(harnessBinary("codex")).toBe("codex");
  expect(harnessBinary("pi")).toBe("pi");
  expect(harnessBinary("omp")).toBe("omp");
  expect(harnessBinary("opencode-acp")).toBe("opencode");
  expect(harnessBinary("opencode")).toBe("opencode");
  expect(harnessBinary("amp")).toBe("amp");
});

test("an OpenCode ACP account finds the opencode binary", async () => {
  clearDetectionCache();
  const directory = await realpath(await mkdtemp(join(tmpdir(), "chef-engine-binary-")));
  const executable = join(directory, "opencode");
  await writeFile(executable, '#!/bin/sh\necho "opencode 1.2.3"\n');
  await chmod(executable, 0o700);

  const detected = await detectUnsupportedEngine("opencode-acp", { PATH: directory }, null);

  clearDetectionCache();
  await rm(directory, { recursive: true, force: true });

  expect(detected).toMatchObject({
    id: "opencode-acp",
    name: "OpenCode (ACP)",
    version: "opencode 1.2.3",
    executable,
  });
});
