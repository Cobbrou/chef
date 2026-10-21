/// <reference types="bun-types" />

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { listTools, updateHarness } from "../src/tools";

describe("harness versions and updates", () => {
  let directory: string;
  let requests: string[];
  let environment: Record<string, string>;

  const latest: Record<string, string> = {
    "@earendil-works/pi-coding-agent": "1.4.0",
    "@oh-my-pi/pi-coding-agent": "18.13.0",
    "opencode-ai": "1.20.0",
  };

  const fetchLatest = async (url: URL) => {
    requests.push(url.href);
    const name = decodeURIComponent(url.pathname.replace(/^\/npm\/|\/latest$/g, ""));
    const version = latest[name];

    return version ? Response.json({ name, version }) : new Response("not found", { status: 404 });
  };

  const installUpdatableCli = async (
    name: string,
    prefix: string,
    version: string,
    next: string,
  ) => {
    const state = join(directory, `${name}.version`);

    await writeFile(state, version);
    await writeFile(
      join(directory, "bin", name),
      [
        "#!/bin/sh",
        `if [ "$1" = "--version" ]; then printf '${prefix}%s\\n' "$(cat '${state}')"; exit 0; fi`,
        `printf '%s|%s\\n' "$*" "$PWD" >> '${join(directory, `${name}.log`)}'`,
        `if [ -n "$FAIL_UPDATE" ]; then echo 'checking…' >&2; echo 'EACCES: permission denied' >&2; exit 1; fi`,
        `printf '${next}' > '${state}'`,
      ].join("\n"),
    );

    await chmod(join(directory, "bin", name), 0o700);
  };

  const calls = (name: string) =>
    readFile(join(directory, `${name}.log`), "utf8").then(
      (text) => text.trim().split("\n"),
      () => [],
    );

  const tool = async (id: string, tools: Promise<ReadonlyArray<{ id: string }>>) =>
    (await tools).find((entry) => entry.id === id);

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "chef-harness-tools-"));
    await mkdir(join(directory, "bin"));
    requests = [];
    environment = {
      PATH: `${join(directory, "bin")}:/usr/bin:/bin`,
      NPM_CONFIG_REGISTRY: "https://registry.example.test/npm",
    };

    await installUpdatableCli("pi", "", "1.3.0", "1.4.0");
    await installUpdatableCli("omp", "omp/", "18.12.5", "18.13.0");
    await installUpdatableCli("opencode", "", "1.19.3", "1.20.0");
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  test("Pi, OMP and OpenCode report their version and the latest release of the package their updater installs", async () => {
    const tools = listTools({ environment, fetch: fetchLatest });

    expect(await tool("pi", tools)).toEqual({
      id: "pi",
      category: "harness",
      status: "installed",
      version: "1.3.0",
      latestVersion: "1.4.0",
    });

    expect(await tool("omp", tools)).toEqual({
      id: "omp",
      category: "harness",
      status: "installed",
      version: "omp/18.12.5",
      latestVersion: "18.13.0",
    });

    expect(await tool("opencode", tools)).toMatchObject({
      version: "1.19.3",
      latestVersion: "1.20.0",
    });

    expect(requests).toEqual(
      expect.arrayContaining([
        "https://registry.example.test/npm/@earendil-works/pi-coding-agent/latest",
        "https://registry.example.test/npm/@oh-my-pi/pi-coding-agent/latest",
        "https://registry.example.test/npm/opencode-ai/latest",
      ]),
    );
  });

  test("an unreachable registry leaves the installed version without a latest release", async () => {
    const offline = () => Promise.reject(new TypeError("fetch failed"));

    expect(await tool("omp", listTools({ environment, fetch: offline }))).toMatchObject({
      status: "installed",
      version: "omp/18.12.5",
      latestVersion: null,
    });
  });

  test("each engine updates through its own CLI updater, outside any Repository, then reports the new version", async () => {
    const afterPi = updateHarness("pi", { environment, fetch: fetchLatest });

    expect(await tool("pi", afterPi)).toMatchObject({ version: "1.4.0", latestVersion: "1.4.0" });
    expect(await calls("pi")).toEqual([`update --self --no-approve|${tmpdir()}`]);

    const afterOmp = updateHarness("omp", { environment, fetch: fetchLatest });

    expect(await tool("omp", afterOmp)).toMatchObject({ version: "omp/18.13.0" });
    expect(await calls("omp")).toEqual([`update|${tmpdir()}`]);

    const afterOpenCode = updateHarness("opencode-acp", { environment, fetch: fetchLatest });

    expect(await tool("opencode", afterOpenCode)).toMatchObject({ version: "1.20.0" });
    expect(await calls("opencode")).toEqual([`upgrade|${tmpdir()}`]);
  });

  test("a failed update reports the updater's last line and keeps the installed version", async () => {
    await expect(
      updateHarness("omp", { environment: { ...environment, FAIL_UPDATE: "1" } }),
    ).rejects.toThrow("Couldn't update omp. EACCES: permission denied");

    expect(await tool("omp", listTools({ environment, fetch: fetchLatest }))).toMatchObject({
      version: "omp/18.12.5",
      latestVersion: "18.13.0",
    });
  });
});
