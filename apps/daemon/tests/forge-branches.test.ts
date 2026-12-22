/// <reference types="bun-types" />

import { afterAll, beforeAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { ForgeItemDetail } from "@chef/domain";

import { forgeItemDocument } from "../src/forge/items";
import { compareLocally, publishBranch, type LocalBranch } from "../src/forge/local-branch";

const signal = new AbortController().signal;
let directory: string;
let checkout: string;
let remote: string;

const git = (...args: string[]) =>
  execFileSync(
    "git",
    [
      "-C",
      checkout,
      "-c",
      "user.name=Ada",
      "-c",
      "user.email=ada@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ],
    { encoding: "utf8" },
  ).trim();

const branch = (): LocalBranch => ({
  missionId: "00000000-0000-4000-8000-000000000003",
  workspace: {
    repositoryId: "00000000-0000-4000-8000-000000000001",
    workspacePath: checkout,
    branch: "feature",
  },
  branch: "feature",
});

beforeAll(async () => {
  directory = await realpath(await mkdtemp(path.join(tmpdir(), "chef-forge-branches-")));
  checkout = path.join(directory, "app");
  remote = path.join(directory, "remote.git");
  execFileSync("git", ["init", "--bare", "--initial-branch=main", remote]);
  execFileSync("git", ["init", "--initial-branch=main", checkout]);
  await writeFile(path.join(checkout, "a.txt"), "one\n");
  git("add", ".");
  git("commit", "-m", "Start");
  git("remote", "add", "origin", remote);
  git("push", "origin", "main");
  git("checkout", "-b", "feature");
  await writeFile(path.join(checkout, "a.txt"), "two\n");
  await writeFile(path.join(checkout, "b.txt"), "new\n");
  git("add", ".");
  git("commit", "-m", "Change a");
  git("commit", "--allow-empty", "-m", "Second");
});

afterAll(() => rm(directory, { recursive: true, force: true }));

test("a mission's branch is compared from its workspace and published before its pull request opens", async () => {
  const before = await compareLocally(branch(), "main", signal);

  expect(before).toMatchObject({
    commitCount: 2,
    files: 2,
    additions: 2,
    deletions: 1,
    unpublished: true,
    missionId: branch().missionId,
  });

  expect(before.commits.map(({ title }) => title)).toEqual(["Change a", "Second"]);

  await publishBranch(
    branch(),
    { provider: "github", hostname: "github.com", repository: "acme/app" },
    signal,
  );

  expect(execFileSync("git", ["-C", remote, "rev-parse", "feature"], { encoding: "utf8" })).toBe(
    `${git("rev-parse", "feature")}\n`,
  );

  expect(await compareLocally(branch(), "main", signal)).toMatchObject({ unpublished: false });
});

test("comparing with a base branch the repository doesn't have says so", async () => {
  await expect(compareLocally(branch(), "release", signal)).rejects.toThrow(
    "release isn't in this repository. Choose another branch.",
  );
});

test("the document an agent reads has the description, comments, review threads and changes", () => {
  const timeline: ForgeItemDetail["timeline"] = [
    {
      type: "comment",
      id: "1",
      author: "grace",
      createdAt: "2026-10-01T09:00:00Z",
      role: null,
      body: "Looks close.",
      reactions: 0,
    },
    {
      type: "thread",
      id: "2",
      author: "linus",
      createdAt: "2026-10-01T10:00:00Z",
      path: "a.txt",
      line: 3,
      side: "new",
      diff: "@@ -1 +1 @@",
      outdated: false,
      resolved: true,
      resolvable: true,
      comments: [{ id: "3", author: "linus", createdAt: "2026-10-01T10:00:00Z", body: "Why?" }],
    },
  ];

  const document = forgeItemDocument(
    {
      title: "Add login",
      url: "https://github.com/acme/app/pull/12",
      state: "open",
      author: "ada",
      labels: [{ name: "bug", color: "d73a4a" }],
      pullRequest: null,
      linked: [],
      body: "Adds login.",
      timeline,
      timelineTruncated: false,
    },
    [
      {
        path: "a.txt",
        originalPath: null,
        status: "modified",
        additions: 1,
        deletions: 1,
        patch: "@@ -1 +1 @@\n-one\n+two",
      },
    ],
  );

  for (const part of [
    "# Add login",
    "Adds login.",
    "Looks close.",
    "Review thread on a.txt, line 3 (resolved)",
    "Why?",
    "Change: a.txt (modified, +1 −1)",
    "+two",
  ])
    expect(document).toContain(part);
});
