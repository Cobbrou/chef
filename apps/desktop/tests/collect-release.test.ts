/// <reference types="bun-types" />

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { diskImageUrl } from "../src/main/update-feed";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "chef-release-"));
});

afterEach(() => rm(directory, { recursive: true, force: true }));

async function macBuild(arch: string, version: string) {
  const build = path.join(directory, "artifacts", `release-mac-${arch}`);

  await mkdir(build, { recursive: true });
  await writeFile(path.join(build, `Chef-${version}-mac-${arch}.dmg`), arch);
  await writeFile(path.join(build, `Chef-${version}-mac-${arch}.zip`), arch);
  await writeFile(
    path.join(build, "latest-mac.yml"),
    [
      `version: ${version}`,
      "files:",
      `  - url: Chef-${version}-mac-${arch}.zip`,
      `    sha512: ${arch}zip==`,
      "    size: 5",
      `  - url: Chef-${version}-mac-${arch}.dmg`,
      `    sha512: ${arch}dmg==`,
      "    size: 5",
      `path: Chef-${version}-mac-${arch}.zip`,
      `sha512: ${arch}zip==`,
      "releaseDate: '2026-01-01T00:00:00.000Z'",
      "",
    ].join("\n"),
  );
}

const collect = () =>
  execFileSync(
    "node",
    [
      path.join(import.meta.dir, "../tooling/collect-release.mjs"),
      path.join(directory, "artifacts"),
      path.join(directory, "release"),
    ],
    { encoding: "utf8", stdio: "pipe" },
  );

describe("collecting a release", () => {
  test("publishes both Mac processors' builds under one feed", async () => {
    await macBuild("arm64", "1.2.0");
    await macBuild("x64", "1.2.0");

    collect();

    const feed = await readFile(path.join(directory, "release", "latest-mac.yml"), "utf8");
    const files = [...feed.matchAll(/url: (\S+)/g)].map(([, url]) => url ?? "");

    expect(feed).toContain("version: 1.2.0");
    expect(diskImageUrl("https://updates.example", files, "arm64")).toBe(
      "https://updates.example/Chef-1.2.0-mac-arm64.dmg",
    );

    expect(diskImageUrl("https://updates.example", files, "x64")).toBe(
      "https://updates.example/Chef-1.2.0-mac-x64.dmg",
    );

    expect((await readdir(path.join(directory, "release"))).sort()).toEqual([
      "Chef-1.2.0-mac-arm64.dmg",
      "Chef-1.2.0-mac-arm64.zip",
      "Chef-1.2.0-mac-x64.dmg",
      "Chef-1.2.0-mac-x64.zip",
      "latest-mac.yml",
    ]);
  });

  test("refuses Mac builds of different releases", async () => {
    await macBuild("arm64", "1.2.0");
    await macBuild("x64", "1.1.0");

    expect(collect).toThrow("disagree on the version");
  });
});
